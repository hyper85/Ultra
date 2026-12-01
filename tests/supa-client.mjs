/* The slim Supabase client (src/supa.js) talks to the database like supabase-js did: every request carries the apikey
   and the logged-in runner's token, a logged-in runner stays logged in (same storage key), and the push is an upsert
   on user_id. Without a login the anon key is the bearer. Auth build on :4175. node tests/supa-client.mjs */
import { chromium, base, log, acts, check } from "./seed.mjs";
const { ok, done } = check();
const URL0 = process.env.ULTRA_AUTH_URL || "http://localhost:4175/";
const user = { id: "00000000-0000-4000-8000-000000000001", email: "runner@example.com", aud: "authenticated", role: "authenticated" };
const session = { access_token: "sess", refresh_token: "ref", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 * 24 * 300, user };
const open = async ({ loggedIn }) => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Europe/Copenhagen", serviceWorkers: "block" });
  await ctx.addInitScript(({ p, l, a, s, loggedIn }) => {
    if (sessionStorage.getItem("seeded")) return; sessionStorage.setItem("seeded", "1");
    localStorage.setItem("ultraplan-profile", JSON.stringify(p)); localStorage.setItem("ultraplan-log", JSON.stringify(l)); localStorage.setItem("ultraplan-activities", JSON.stringify(a)); localStorage.setItem("ultraplan-lang", "da");
    if (loggedIn) { localStorage.setItem("sb-localhost-auth-token", JSON.stringify(s)); localStorage.setItem("ultraplan-owner", JSON.stringify(s.user.id)); }
  }, { p: base, l: log, a: acts, s: session, loggedIn });
  const rest = []; const auth = [];
  await ctx.route("**/sb/auth/v1/**", (r) => { auth.push({ url: r.request().url(), h: r.request().headers() }); const u = r.request().url(); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(/\/user/.test(u) ? user : session) }); });
  await ctx.route("**/sb/rest/v1/**", (r) => { const q = r.request(); rest.push({ method: q.method(), url: q.url(), h: q.headers(), body: q.postData() }); return r.fulfill({ status: q.method() === "GET" ? 200 : 201, contentType: "application/json", body: q.method() === "GET" ? "null" : "[]" }); });
  for (const api of ["strava", "garmin"]) await ctx.route(`**/api/${api}`, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"connected":false}' }));
  const page = await ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL0, { waitUntil: "load" }); await page.waitForTimeout(1800);
  return { browser, page, rest, auth, errors };
};
{
  const a = await open({ loggedIn: true });
  const get = a.rest.find((x) => x.method === "GET" && /ultraplan_user_data/.test(x.url));
  ok(!!get && get.h.apikey === "anon" && get.h.authorization === "Bearer sess" && /user_id=eq\.00000000-0000-4000-8000-000000000001/.test(get.url), `the pull carries apikey and the runner's token, for this runner's row (${get?.h.authorization})`);
  ok(await a.page.locator("nav.tabbar").count() === 1 && !(await a.page.locator(".landing").count()), "a runner logged in with supabase-js stays logged in (same storage key)");
  const inp = a.page.locator(".week-panel .weekfields input").nth(3); await inp.fill("88"); await a.page.waitForTimeout(2600);
  const push = a.rest.find((x) => x.method === "POST" && /ultraplan_user_data/.test(x.url));
  ok(!!push && push.h.authorization === "Bearer sess" && push.h.apikey === "anon" && /on_conflict=user_id/.test(push.url) && /resolution=merge-duplicates/.test(push.h.prefer || "") && JSON.parse(push.body).user_id === user.id, `the push is an upsert on user_id with the runner's token (${push?.url.split("?")[1]})`);
  ok(a.errors.length === 0, `no errors ${a.errors.join(";")}`);
  await a.browser.close();
}
{
  const b = await open({ loggedIn: false });
  ok(await b.page.locator(".landing").count() === 1 && b.rest.length === 0, "without a login: the landing page, and no database request");
  await b.browser.close();
}
done();
