import { createSlimClient } from "./supa.js";
import { timeoutSignal } from "./net.js";
import { t } from "./i18n.js";

/* Cloud sync via Supabase. The app is local-first: everything lives in localStorage and works without an account.
   When VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set (Vercel → Settings → Environment Variables) and the user
   logs in, profile, log and activities are mirrored to the ultraplan_user_data table (see supabase/schema.sql). */

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase = url && key ? createSlimClient(url, key, { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }) : null;
export const syncEnabled = !!supabase;

export const sendLoginLink = async (email) => {
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin + window.location.pathname } });
  if (error) throw error;
};

export const signOut = () => supabase.auth.signOut();

export const pullRemote = async (userId) => {
  const { data, error } = await supabase.from("ultraplan_user_data").select("profile, log, activities, updated_at").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data ? { ...data, updatedAt: new Date(data.updated_at).getTime() } : null;
};

// Only the cloud row's time stamp: is there something newer than what this device last saw?
export const pullRemoteMeta = async (userId) => {
  const { data, error } = await supabase.from("ultraplan_user_data").select("updated_at").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data ? { updatedAt: new Date(data.updated_at).getTime() } : null;
};

export const pushRemote = async (userId, { profile, log, activities, updatedAt }) => {
  const { error } = await supabase.from("ultraplan_user_data").upsert({ user_id: userId, profile, log, activities, updated_at: new Date(updatedAt || Date.now()).toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
};

// Sign in with the 6-digit code from the email (the Magic Link template must include {{ .Token }}).
export const verifyCode = async (email, token) => {
  const { data, error } = await supabase.auth.verifyOtp({ email, token: String(token).replace(/\D/g, ""), type: "email" });
  if (error) throw error;
  return data;
};

/* A 200 answer that is not JSON (a captive portal on hotel wifi, a proxy, a platform error page) is an error, not
   "no data": the callers read fields of the answer, and a null read during a React state update crashed the app. */
const unexpected = (status) => { const e = new Error(t("Serveren svarede ikke som forventet. Prøv igen om lidt.")); e.status = status; return e; };
const isObj = (b) => !!b && typeof b === "object" && !Array.isArray(b);

// Invite a friend: the signed-in user's token proves who is asking; api/invite.js sends the branded invitation mail.
export const inviteFriend = async (email) => {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error(t("Log ind for at invitere."));
  let r;
  try { r = await fetch("/api/invite", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ email }), signal: timeoutSignal() }); }
  catch { throw new Error(t("Kunne ikke kontakte serveren. Tjek din internetforbindelse.")); }
  let body = null; try { body = await r.json(); } catch { /* not json */ }
  if (r.status === 404) throw new Error(t("Invitationer findes kun i den udgave, der kører på Vercel."));
  if (!r.ok) throw new Error(body?.error || t("Invitationen kunne ikke sendes ({status}).", { status: r.status }));
  if (!isObj(body)) throw unexpected(r.status);
  return body;
};

/* Strava (api/strava.js). The app builds the authorize URL itself; the code Strava sends back is exchanged on the
   server, where the tokens stay. Every call carries the Supabase session, so the server knows whose Strava it is. */
const stravaCall = async (op, extra = {}) => {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token && op !== "config") throw new Error(t("Log ind under Indstillinger → Konto for at forbinde Strava."));
  let r;
  try { r = await fetch("/api/strava", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ op, ...extra }), signal: timeoutSignal() }); }
  catch { throw new Error(t("Kunne ikke kontakte serveren. Tjek din internetforbindelse.")); }
  let body = null; try { body = await r.json(); } catch { /* not json */ }
  if (r.status === 404 && !body) throw new Error(t("Strava findes kun i den udgave, der kører på Vercel."));
  if (!r.ok) { const e = new Error(body?.error || t("Strava-forbindelsen fejlede ({status}).", { status: r.status })); e.status = r.status; e.connected = body?.connected; throw e; }
  if (!isObj(body)) throw unexpected(r.status);
  return body;
};
export const STRAVA_STATE_KEY = "ultraplan-strava-state";
export const stravaConnectURL = async () => {
  const cfg = await stravaCall("config");
  if (!cfg?.clientId) throw new Error(t("Strava er ikke sat op endnu. Sæt STRAVA_CLIENT_ID og STRAVA_CLIENT_SECRET i Vercel."));
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  try { localStorage.setItem(STRAVA_STATE_KEY, state); } catch { /* ignore */ }
  const redirect = window.location.origin + window.location.pathname;
  return `https://www.strava.com/oauth/authorize?client_id=${encodeURIComponent(cfg.clientId)}&response_type=code&redirect_uri=${encodeURIComponent(redirect)}&approval_prompt=auto&scope=read,activity:read_all&state=${state}`;
};
export const stravaExchange = (code, scope) => stravaCall("exchange", { code, scope });
export const stravaStatus = () => stravaCall("status");
export const stravaSync = (since) => stravaCall("sync", since ? { since } : {});
export const stravaDisconnect = () => stravaCall("disconnect");

/* Garmin (api/garmin.js): the runner's own Personal API key goes to the server once, is checked at Garmin and stored
   there per user; it never comes back. Sync returns resting HR, sleep and HRV per day. */
const garminCall = async (op, extra = {}) => {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error(t("Log ind under Indstillinger → Konto for at forbinde Garmin."));
  let r;
  try { r = await fetch("/api/garmin", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ op, ...extra }), signal: timeoutSignal() }); }
  catch { throw new Error(t("Kunne ikke kontakte serveren. Tjek din internetforbindelse.")); }
  let body = null; try { body = await r.json(); } catch { /* not json */ }
  if (r.status === 404 && !body) throw new Error(t("Garmin findes kun i den udgave, der kører på Vercel."));
  if (!r.ok) { const e = new Error(body?.error || t("Garmin-forbindelsen fejlede ({status}).", { status: r.status })); e.status = r.status; e.connected = body?.connected; e.keyRejected = !!body?.keyRejected; throw e; }
  if (!isObj(body)) throw unexpected(r.status);
  return body;
};
export const garminStatus = () => garminCall("status");
export const garminConnect = (key) => garminCall("connect", { key });
export const garminSync = (opts = {}) => garminCall("sync", opts); // { full: true } fetches the whole first range again
export const garminDisconnect = () => garminCall("disconnect");

/* Delete the account (api/account.js): Strava and Garmin connections, the synced data and the login itself. */
export const deleteMyAccount = async () => {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error(t("Log ind igen for at slette din konto."));
  let r;
  try { r = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ op: "delete" }), signal: timeoutSignal() }); }
  catch { throw new Error(t("Kunne ikke kontakte serveren. Tjek din internetforbindelse.")); }
  let body = null; try { body = await r.json(); } catch { /* not json */ }
  if (!r.ok) throw new Error(body?.error || t("Kontoen kunne ikke slettes ({status}).", { status: r.status }));
  // Only the server's own "ok" means the account is gone; anything else must not sign out and wipe the device.
  if (!isObj(body) || body.ok !== true) throw new Error(t("Kontoen kunne ikke slettes ({status}).", { status: r.status }));
  try { await supabase.auth.signOut(); } catch { /* the login is gone already */ }
  return body;
};
