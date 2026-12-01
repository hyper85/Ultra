/* A slim Supabase client for the browser: login (auth-js) and the one table (postgrest-js) – the two parts the app
   uses. createClient from @supabase/supabase-js also bundles Realtime, Storage, Functions and their helpers, about
   100 KB of the first download that the app never calls. The server functions in api/ keep supabase-js.
   Built to behave like supabase-js 2.x for these two parts: the same auth storage key (sb-<host>-auth-token, so a
   runner who is logged in stays logged in), the same implicit login flow, and every database request carries the
   apikey plus the logged-in runner's token (the anon key when nobody is logged in). */
import { AuthClient } from "@supabase/auth-js";
import { PostgrestClient } from "@supabase/postgrest-js";

export function createSlimClient(url, key, { persistSession = true, autoRefreshToken = true, detectSessionInUrl = true } = {}) {
  const base = new URL(url.trim().endsWith("/") ? url.trim() : `${url.trim()}/`);
  const auth = new AuthClient({
    url: new URL("auth/v1", base).href,
    headers: { Authorization: `Bearer ${key}`, apikey: key },
    storageKey: `sb-${base.hostname.split(".")[0]}-auth-token`,
    persistSession, autoRefreshToken, detectSessionInUrl, flowType: "implicit",
  });
  const authFetch = async (input, init = {}) => {
    let token = null;
    try { token = (await auth.getSession()).data?.session?.access_token || null; } catch { /* no session */ }
    const headers = new Headers(init.headers);
    if (!headers.has("apikey")) headers.set("apikey", key);
    if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${token || key}`);
    return fetch(input, { ...init, headers });
  };
  const rest = new PostgrestClient(new URL("rest/v1", base).href, { schema: "public", fetch: authFetch });
  return { auth, from: (table) => rest.from(table) };
}
