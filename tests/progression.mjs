/* Progression cap: a week is at most 25 % above what was actually run the week before. node tests/progression.mjs
   - progression.js: the cap (last week × 1.25, never under 30 km, a missed week → the 3-week average, no data and
     the race week → no cap) and the scaling (long run and back-to-back first, long run ≥ 70 %, easy days ≥ 4 km,
     the hard session untouched, no day removed)
   - the coach plan's 72 km week after a 47 km week shows 59 km with the badge and "Vis original"; the adjustment is
     kept in log[week].adjusted with reason "progression"; a normal step shows nothing; the ACWR rule still wins when
     it gives the lower week */
import { openApp, check } from "./seed.mjs";
import { progressionCap, scaleWeek, PROG } from "../src/progression.js";
const { ok, done } = check();
const tab = (page, i) => page.locator(`[data-tab="${["today", "plan", "overblik", "coach", "more"][i]}"]`).click().then(() => page.waitForTimeout(300));
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
// ---- the rule
{
  // 1. last week 47 km, plan 72 → 59 km
  const c = progressionCap({ planKm: 72, lastActual: 47, recent: [47, 42, 61] });
  const plan = [8, 0, 6, 7, 0, 35, 16];
  const s = scaleWeek({ days: plan, longDay: 5, b2bDay: 6, qDay: 2, cap: c.cap });
  ok(c.cap === 59 && c.basis === "last" && s.km === 59 && s.reached, `47 km then a 72 km plan → ${s.km} km (${s.days.join(" ")})`);
  ok(s.days[5] >= 24.5 && s.days[2] === 6 && s.days.every((v, i) => (plan[i] ? v >= 4 : v === 0)) && s.days.filter((v) => v > 0).length === 5, `long run ${s.days[5]} ≥ 24.5, hard session 6 unchanged, no day under 4 km, no day removed`);
  ok(s.days[0] === 8 && s.days[3] === 7 && s.days[5] < 35 && s.days[6] < 16, "the long run and the back-to-back run give first; the easy days are untouched while those two have room");
  // 2. last week 61, plan 62 → unchanged
  ok(progressionCap({ planKm: 62, lastActual: 61, recent: [61, 60, 58] }) === null && progressionCap({ planKm: 76, lastActual: 61, recent: [61] }) === null && progressionCap({ planKm: 77, lastActual: 61, recent: [61] }).cap === 76, "61 km then 62 → unchanged; exactly +25 % (76) passes, 77 is capped to 76");
  // 3. a deload week of 47 after a 30 km week: the cap only ever lowers a week, and it lowers this one too (47 is
  //    +57 % on what was run – not a deload for this runner). A deload already under its cap keeps its own km.
  const d = progressionCap({ planKm: 47, lastActual: 30, recent: [30, 55, 60] });
  const ds = scaleWeek({ days: [10, 0, 8, 7, 0, 22, 0], longDay: 5, b2bDay: 6, qDay: 2, cap: d.cap });
  ok(d.cap === 38 && ds.km === 38 && ds.days[2] === 8 && ds.days[5] >= 22 * 0.7, `deload 47 after 30 km → 38 (${ds.days.join(" ")}): capped like any other week`);
  ok(progressionCap({ planKm: 47, lastActual: 45, recent: [45] }) === null, "a deload of 47 after 45 km is under its cap (56): it keeps its 47 and is never raised");
  // 4. a sick week does not crush the plan
  const m = progressionCap({ planKm: 70, lastActual: 10, recent: [10, 70, 70] });
  ok(m.cap === 63 && m.basis === "avg3" && m.avg === 50, "10 km (sick) then a 70 km plan, 3-week average 50 → cap 63");
  ok(progressionCap({ planKm: 70, lastActual: 34, recent: [34, 40, 40] }).basis === "avg3" && progressionCap({ planKm: 70, lastActual: 34, recent: [34, 40, 40] }).cap === 48 && progressionCap({ planKm: 70, lastActual: 35, recent: [35, 40, 40] }).cap === 44, "under half of the plan counts as missed (34 of 70 → 3-week average); exactly half does not (35 → 44)");
  ok(progressionCap({ planKm: 70, lastActual: 34, recent: [34, 70, 70] }) === null, "a missed week after two full ones: the average (58) allows 73, so the 70 km week stands");
  // floor, no data, race week
  ok(progressionCap({ planKm: 40, lastActual: 12, recent: [12, 14, 10] }).cap === PROG.floor && progressionCap({ planKm: 28, lastActual: 5, recent: [5] }) === null, "never capped below 30 km");
  ok(progressionCap({ planKm: 40, lastActual: null }) === null && progressionCap({ planKm: 50, lastActual: 0, recent: [] }) === null && progressionCap({ planKm: 83, lastActual: 20, recent: [20], isRace: true }) === null, "no running data → no cap; the race week is never touched");
  // floors: the long run stops at 70 %, easy days at 4 km, the back-to-back run at 4 km; then the week stays above
  const f = scaleWeek({ days: [4, 0, 8, 4, 0, 10, 6], longDay: 5, b2bDay: 6, qDay: 2, cap: 20 });
  ok(!f.reached && f.days.join() === "4,0,8,4,0,7,4" && f.km === 27, `floors hold when the cap cannot be met (${f.days.join(" ")} = ${f.km})`);
  const e = scaleWeek({ days: [6, 5, 8, 6, 0, 18, 0], longDay: 5, qDay: 2, cap: 33 });
  ok(e.km === 33 && e.days[5] >= 12.6 && e.days[2] === 8 && Math.min(e.days[0], e.days[1], e.days[3]) >= 4 && sum(e.days) === 33, `no back-to-back: long run to 70 %, then the easy days by the same share (${e.days.join(" ")})`);
  const ev = scaleWeek({ days: [8, 0, 6, 7, 0, 35, 16], longDay: 5, b2bDay: 6, qDay: 2, fixed: [5], cap: 62 });
  ok(ev.days[5] === 35 && ev.days[6] < 16 && ev.km === 62, "an event day is not touched");
}
// ---- the coach plan: week 15 (30 November, 72 km) after 47 km. The weeks before are steady, so the ACWR rule is quiet.
const calm = { "2026-10-12": { km: 54, rpe: 5 }, "2026-10-19": { km: 56, rpe: 5 }, "2026-10-26": { km: 58, rpe: 5 }, "2026-11-02": { km: 55, rpe: 5 }, "2026-11-09": { km: 61, rpe: 5 }, "2026-11-16": { km: 42, rpe: 5 } };
{
  const a = await openApp({ lang: "da", at: "2026-11-30T09:00:00", once: true, logPatch: { ...calm, "2026-11-23": { km: 47, rpe: 5 } } });
  const main = async () => (await a.page.locator("main").innerText()).replace(/\s+/g, " ");
  let x = await main();
  ok(/Ugen er sat til 59 km: højst 25 % over sidste uges 47 km\. Den hårde session står som planlagt/.test(x) && /0 \/ 59 km/.test(x), "I dag: the week is 59 km and says why");
  await tab(a.page, 1); x = await main();
  ok(/Justeret: \+25 %-loft \(sidste uge 47 km\)/.test(x) && /Vis original/.test(x) && /0 \/ 59 km/.test(x), "Plan: the badge 'Justeret: +25 %-loft (sidste uge 47 km)' with Vis original");
  const strip = async () => (await a.page.locator(".thisweek").innerText()).replace(/\s+/g, " ");
  ok(/Man 8 /.test(await strip()) && /Ons 6 hård/.test(await strip()) && /Tor 7 /.test(await strip()) && /Lør 26 lang/.test(await strip()) && /Søn 12 /.test(await strip()), `the week: 8 · 6 hård · 7 · 26 lang · 12 (${await strip()})`);
  ok(/Race-pace|Løbstempo|2 ?× ?15/i.test(x), "the hard session is the planned one");
  const stored = await a.page.evaluate(() => JSON.parse(localStorage.getItem("ultraplan-log"))["2026-11-30"]?.adjusted);
  ok(stored?.reason === "progression" && stored.cap === 59 && stored.lastKm === 47 && stored.originalKm === 72 && stored.km === 59, `kept in log[week].adjusted (${JSON.stringify(stored)})`);
  await a.page.getByRole("button", { name: "Vis original" }).click(); await a.page.waitForTimeout(200);
  ok(/Lør 35 lang/.test(await strip()) && /Søn 16 /.test(await strip()) && /Original plan · 72 km/.test(await main()) && await a.page.getByRole("button", { name: "Vis justeret" }).count() === 1, "Vis original shows the 72 km week; Vis justeret brings the cap back");
  ok(await a.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth) && a.errors.length === 0, `no sideways scroll, no errors ${a.errors.join(";")}`);
  await a.browser.close();
}
// a normal step: nothing shown, nothing stored
{
  const a = await openApp({ lang: "da", at: "2026-11-30T09:00:00", logPatch: { ...calm, "2026-11-23": { km: 61, rpe: 5 } } });
  await tab(a.page, 1);
  const x = (await a.page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(!/Justeret/.test(x) && /0 \/ 72 km/.test(x) && !(await a.page.evaluate(() => JSON.parse(localStorage.getItem("ultraplan-log"))["2026-11-30"]?.adjusted)), "61 km then 72 (+18 %): the week stands, no badge, nothing in the log");
  await a.browser.close();
}
// a sick week: the 3-week average sets the cap (10 + 61 + 61 → 44 × 1.25 = 55)
{
  const a = await openApp({ lang: "da", at: "2026-11-30T09:00:00", logPatch: { "2026-11-02": { km: 60, rpe: 5 }, "2026-11-09": { km: 61, rpe: 5 }, "2026-11-16": { km: 61, rpe: 5 }, "2026-11-23": { km: 10, rpe: 3 } } });
  await tab(a.page, 1);
  const x = (await a.page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(/Justeret: \+25 %-loft \(snit af 3 uger 44 km\)/.test(x) && /0 \/ 55 km/.test(x), `a 10 km week: the cap comes from the 3-week average (${(x.match(/Justeret[^)]*\)/) || [""])[0]})`);
  await a.browser.close();
}
// both rules: last week far above its plan (ACWR rule: 66 × 0.75 = 50) and the cap (… × 1.25): the lower week wins
{
  const a = await openApp({ lang: "da", at: "2026-11-30T09:00:00", logPatch: { "2026-11-02": { km: 20, rpe: 5 }, "2026-11-09": { km: 20, rpe: 5 }, "2026-11-16": { km: 20, rpe: 5 }, "2026-11-23": { km: 52, rpe: 7 } } });
  await tab(a.page, 1);
  const x = (await a.page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(/Justeret af trænerråd/.test(x) && !/\+25 %-loft/.test(x), `ACWR and the cap (65) both apply: the lower one, the coach advice, is shown (${(x.match(/Justeret[^)]*\)/) || [""])[0]})`);
  await a.browser.close();
}
// km-effort: a hilly 47 km week counts as the load it was. 600 m+ → 53 km-effort → cap 66; 1300 m+ → 60 → cap 75, the 72 km week stands
{
  const a = await openApp({ lang: "da", at: "2026-11-30T09:00:00", logPatch: { ...calm, "2026-11-23": { km: 47, rpe: 5, vert: 600, ekm: 53 } } });
  await tab(a.page, 1);
  let x = (await a.page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(/Justeret: \+25 %-loft \(sidste uge 53 km-effort\)/.test(x) && /0 \/ 66 km/.test(x), `47 km with 600 m+ is 53 km-effort: the cap is 66, not 59 (${(x.match(/Justeret[^)]*\)/) || [""])[0]})`);
  await a.browser.close();
  const b = await openApp({ lang: "da", at: "2026-11-30T09:00:00", logPatch: { ...calm, "2026-11-23": { km: 47, rpe: 5, vert: 1300, ekm: 60 } } });
  await tab(b.page, 1);
  x = (await b.page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(!/\+25 %-loft/.test(x) && /0 \/ 72 km/.test(x), "47 km with 1300 m+ is 60 km-effort: the 72 km week stands");
  await b.browser.close();
}
{
  const e = await openApp({ lang: "en", at: "2026-11-30T09:00:00", logPatch: { ...calm, "2026-11-23": { km: 47, rpe: 5 } } });
  await tab(e.page, 1);
  ok(/Adjusted: \+25 % cap \(last week 47 km\)/.test((await e.page.locator("main").innerText()).replace(/\s+/g, " ")), "English badge");
  await e.browser.close();
}
done();
