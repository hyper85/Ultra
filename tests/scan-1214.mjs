/* Weekly scan 14 December. node tests/scan-1214.mjs
   - one Danish key had two English texts: "løbet" meant "the race" in one file and "run" in another, so the km
     chart's legend read "plan · the race" in English. The legends now say "løbet km" / "km run", and
     scripts/i18n-check.mjs fails on any key with two English texts
   - "Aerob effektivitet" with no easy run in the last 8 weeks showed three dashes and a months-old trend as if it
     were today's; it now waits for a recent run */
import { openApp, check, mk } from "./seed.mjs";
import { aerobicEfficiency } from "../src/aerobic.js";
import en from "../src/lang/en.js";
const { ok, done } = check();
const tab = (page, i) => page.locator(`[data-tab="${["today", "plan", "overblik", "coach", "more"][i]}"]`).click().then(() => page.waitForTimeout(400));
{
  ok(en["løbet km"] === "km run" && en["løbet"] === "the race", "løbet km → km run; løbet (a race) → the race");
  const easy = (day, hr = 128) => mk(day, 8, 52, "Run", hr);
  const old = Object.fromEntries(["2026-09-01", "2026-09-08", "2026-09-15", "2026-09-22"].map((d) => [d, easy(d)]));
  ok(aerobicEfficiency(old, { today: new Date(2026, 11, 14) }).enough === false, "easy runs only from September: no panel in December");
  ok(aerobicEfficiency({ ...old, n: easy("2026-12-01") }, { today: new Date(2026, 11, 14) }).enough === true && aerobicEfficiency(old, { today: new Date(2026, 9, 1) }).enough === true, "one recent easy run, or a date close to them: the panel is back");
}
{
  const a = await openApp({ lang: "en", at: "2026-12-14T09:00:00" });
  await tab(a.page, 2); await a.page.locator("#records").waitFor({ timeout: 5000 }).catch(() => {});
  const x = (await a.page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(/KM PER WEEK plan km run/i.test(x) && !/the race/.test(x), `the km chart legend: plan · km run (${(x.match(/KM PER WEEK.{0,24}/i) || [""])[0]})`);
  ok(!/AEROBIC EFFICIENCY/i.test(x), "the seeded runner's easy runs end in October: no aerobic panel in December");
  await tab(a.page, 1);
  ok(/km run/.test(await a.page.locator(".legend").last().innerText()), "the plan ribbon's legend says km run too");
  ok(a.errors.length === 0, `no errors ${a.errors.join(";")}`);
  await a.browser.close();
  const b = await openApp({ lang: "da", at: "2026-10-08T09:00:00" });
  await tab(b.page, 2); await b.page.locator("#records").waitFor({ timeout: 5000 }).catch(() => {});
  const y = (await b.page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(/AEROB EFFEKTIVITET/i.test(y) && /KM PR\. UGE plan løbet km/i.test(y), "in October the same runner still sees the panel; Danish legend: plan · løbet km");
  await b.browser.close();
}
done();
