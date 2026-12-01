/* A server call that never answers (the phone lost its connection mid-request) ends with a clear message instead of
   "Tænker…" forever, and the runner can ask again. src/net.js; the limit is shortened for the test. node tests/timeout.mjs */
import { openApp, check } from "./seed.mjs";
const { ok, done } = check();
const { browser, ctx, page, errors } = await openApp({ lang: "da" });
await ctx.addInitScript(() => { globalThis.__ULTRA_NET_TIMEOUT = 1500; });
await page.reload({ waitUntil: "networkidle" });
let calls = 0;
await page.route("**/api/coach", () => { calls++; /* never answers */ });
await page.locator("nav.tabbar button").nth(3).click(); await page.waitForTimeout(300);
await page.locator(".composer textarea").fill("Hvordan griber jeg denne uge an?");
await page.locator(".composer button[type=submit]").click();
await page.waitForTimeout(400);
ok(/Tænker…/.test(await page.locator("main").innerText()), "while waiting: Tænker…");
await page.waitForTimeout(2200);
const x = (await page.locator("main").innerText()).replace(/\s+/g, " ");
ok(!/Tænker…/.test(x) && /Kunne ikke kontakte AI-træneren/.test(x), `after the limit: a clear message (${(x.match(/Kunne ikke[^.]*\./) || [""])[0]})`);
ok(await page.locator(".composer textarea").isEnabled() && calls === 1, "the runner can ask again");
ok(errors.length === 0, `no errors ${errors.join(";")}`);
await browser.close();
done();
