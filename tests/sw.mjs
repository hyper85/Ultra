/* The service worker (public/sw.js): the app opens offline, only this site's own files are cached, nothing from
   /api or another origin (Supabase, Strava, Garmin carry the runner's data and login) is stored, and the old cache
   versions are dropped. node tests/sw.mjs */
import { chromium, check } from "./seed.mjs";
const { ok, done } = check();
const URL0 = process.env.ULTRA_URL || "http://localhost:4174/";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Europe/Copenhagen" }); // service workers allowed
const page = await ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(e.message));
// an old cache from the previous worker version, with a stored answer from another origin
await page.goto(URL0, { waitUntil: "load" });
await page.evaluate(async () => { const c = await caches.open("ultraplan-v2"); await c.put("https://example.supabase.co/rest/v1/ultraplan_user_data?user_id=eq.x", new Response("[{\"secret\":1}]")); });
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload({ waitUntil: "load" }); await page.waitForTimeout(800);
ok(await page.evaluate(() => !!navigator.serviceWorker.controller), "the service worker controls the page");
// a GET to /api and one to another origin while controlled
await page.evaluate(async () => { try { await fetch("/api/strava"); } catch {} try { await fetch("http://127.0.0.1:" + location.port + "/manifest.webmanifest", { mode: "no-cors" }); } catch {} });
await page.waitForTimeout(600);
const keys = await page.evaluate(async () => { const out = {}; for (const k of await caches.keys()) out[k] = (await (await caches.open(k)).keys()).map((r) => r.url); return out; });
const all = Object.values(keys).flat();
ok(Object.keys(keys).join() === "ultraplan-v3", `old cache versions are dropped (${Object.keys(keys).join(", ")})`);
ok(all.length > 0 && all.every((u) => u.startsWith(new URL(URL0).origin)) && !all.some((u) => /\/api\/|supabase|127\.0\.0\.1/.test(u)), `only this site's own files are cached, no /api and no other origin (${all.length} files)`);
ok(all.some((u) => /\/assets\/index-.*\.js$/.test(u)) && all.some((u) => u === URL0 || u.endsWith("/index.html")), "the app's code and page are cached");
// offline: the app still opens
await ctx.setOffline(true);
await page.reload({ waitUntil: "load" }).catch(() => {});
await page.waitForTimeout(1200);
ok(await page.locator(".ob, nav.tabbar").count() > 0, "offline the app still opens");
await ctx.setOffline(false);
ok(errors.length === 0, `no errors ${errors.join(";")}`);
await browser.close();
done();
