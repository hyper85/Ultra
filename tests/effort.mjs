/* km-effort: climb counts as distance, 100 m of ascent ≈ 1 km on the flat. node tests/effort.mjs
   - kmEffort per activity (runs only; a walk keeps its km; a treadmill run without ascent equals its km)
   - weeklyTotals sums it per week; a hike counted as km adds its km but not its climb
   - the week card, "Denne uge", "Snit sidste 4 uger" and the Log show "N km-effort" beside the km when the week has
     climb, with the tooltip "100 højdemeter ≈ 1 km fladt"; a flat week reads as before */
import { openApp, check, mk } from "./seed.mjs";
import { kmEffort, weekEffort, weeklyTotals } from "../src/import.js";
const { ok, done } = check();
const tab = (page, i) => page.locator(`[data-tab="${["today", "plan", "overblik", "coach", "more"][i]}"]`).click().then(() => page.waitForTimeout(300));
const body = async (page) => (await page.locator("main").innerText()).replace(/\s+/g, " ");
{
  const run = (day, km, vert, type = "Run") => ({ ...mk(day, km, Math.round(km * 7), type), vert });
  ok(kmEffort(run("2026-11-28", 6.05, 362)) === 9.67, `6.05 km / 362 m+ → ${kmEffort(run("2026-11-28", 6.05, 362))} km-effort`);
  ok(kmEffort(run("2026-11-28", 9.64, 320)) === 12.84, `9.64 km / 320 m+ → ${kmEffort(run("2026-11-28", 9.64, 320))} km-effort`);
  ok(kmEffort({ ...mk("2026-11-27", 5, 24, "Treadmill Running") }) === 5 && kmEffort(run("2026-11-27", 5, 0, "Treadmill Running")) === 5, "a treadmill run with no ascent equals its km");
  ok(kmEffort(run("2026-11-26", 4, 200, "Walk")) === 4 && kmEffort(run("2026-11-26", 12, 800, "Hike")) === 12, "walking and hiking keep their plain km");
  const A = Object.fromEntries([{ ...run("2026-11-28", 6.05, 362), id: "a" }, { ...run("2026-11-28", 9.64, 320), id: "b" }, { ...mk("2026-11-27", 5, 24, "Treadmill Running"), id: "c" }, { ...run("2026-11-26", 4, 200, "Walk"), id: "d" }, { ...run("2026-11-18", 10, 150), id: "e" }].map((a) => [a.id, a]));
  const w = weeklyTotals(A)["2026-11-23"];
  ok(w.km === 20.7 && w.vert === 682 && w.ekm === 27.5 && Math.abs(w.ekm - (9.67 + 12.84 + 5)) < 0.06, `the week sums its activities: ${w.km} km · ${w.ekm} km-effort (9.67 + 12.84 + 5)`);
  const h = weeklyTotals(A, { includeHikes: true })["2026-11-23"];
  ok(h.km === 24.7 && h.vert === 682 && h.ekm === 31.5, `a walk counted as km adds its 4 km, not its climb: ${h.km} km · ${h.ekm} km-effort`);
  ok(weeklyTotals(A)["2026-11-16"].ekm === 11.5 && weekEffort({ km: 20.7, vert: 682 }) === 27.5 && weekEffort({ km: 20 }) === 20 && weekEffort({}) === null && weekEffort({ km: 18, ekm: 27.5 }) === 27.5, "the log week: km + climb / 100; a flat week equals its km; no km → nothing");
}
// ---- the screens: a week with climb shows km-effort, a flat week does not
{
  const a = await openApp({ lang: "da", logPatch: { "2026-09-28": { km: 20, rpe: 5, hr: 50, xmin: 663, vert: 900, ekm: 29 }, "2026-10-05": { km: 20.7, hr: 50, vert: 682, ekm: 27.5 } } });
  let x = await body(a.page);
  ok(/20[.,]7 \/ 25 km 28 km-effort/.test(x) && await a.page.locator(".panel-num .eff").first().getAttribute("title") === "100 højdemeter ≈ 1 km fladt", `I dag: the week card shows km and km-effort, with the tooltip (${(x.match(/UGEN[^M]{0,40}/i) || [""])[0]})`);
  await tab(a.page, 1); x = await body(a.page);
  ok(/20[.,]7 \/ 25 km 28 km-effort/.test(x), "Plan: the week card shows it too");
  await tab(a.page, 2); await a.page.locator("#records").waitFor({ timeout: 5000 }).catch(() => {}); x = await body(a.page);
  ok(/Denne uge 20[.,]7 \/ 25 km 28 km-effort · 83 % af planen/.test(x) && /Snit sidste 4 uger 22 km\/uge 25 km-effort\/uge · 4 uger med data/.test(x), `Fremgang: Denne uge and Snit sidste 4 uger (${(x.match(/Denne uge.{0,150}/) || [""])[0]})`);
  await a.page.getByRole("tab", { name: "Log", exact: true }).click(); await a.page.waitForTimeout(300);
  const rows = await a.page.locator("#log tbody tr:not(.dayrow)").allInnerTexts();
  const row = (n) => (rows.find((r) => new RegExp(`^\\s*▸?\\s*${n}\\b`).test(r.replace(/\s+/g, " ").trim())) || "").replace(/\s+/g, " ");
  ok(/28 km-effort/.test(row(7)) && /29 km-effort/.test(row(6)) && !/km-effort/.test(row(5)) && await a.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Log: weeks 7 and 6 show km-effort, the flat week 5 does not (${row(7).slice(0, 60)})`);
  ok(a.errors.length === 0, `no errors ${a.errors.join(";")}`);
  await a.browser.close();
  const f = await openApp({ lang: "da" });
  ok(await f.page.locator(".eff").count() === 0 && !/km-effort/.test(await body(f.page)), "a runner without climb sees plain km, as before");
  await f.browser.close();
  const e = await openApp({ lang: "en", logPatch: { "2026-10-05": { km: 20.7, hr: 50, vert: 682, ekm: 27.5 } } });
  ok(/28 km-effort/.test(await body(e.page)) && await e.page.locator(".panel-num .eff").first().getAttribute("title") === "100 m of climb ≈ 1 km on the flat", "English: km-effort and the tooltip");
  await e.browser.close();
}
done();
