/* ACWR = this week's load ÷ the average of the 4 weeks before. A week inside the plan with nothing logged (sick, lost
   week) counts as 0, not skipped: 40, 40, 40, –, then 50 km gives 250 ÷ 150 = 1.67 (red), not 250 ÷ 200 = 1.25.
   The trænerråd then cuts the next week with that reason. node tests/acwr.mjs */
import { openApp, check } from "./seed.mjs";
const { ok, done } = check();
const w = (km) => ({ km, rpe: 5 });
const logPatch = { "2026-10-19": w(40), "2026-10-26": w(40), "2026-11-02": w(40), "2026-11-16": w(50) }; // 9 Nov: nothing
{
  const { browser, page, errors } = await openApp({ lang: "da", at: "2026-11-23T09:00:00", logPatch });
  const txt = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(/Trænerråd \(ACWR 1,67\)/.test(txt) || /ACWR 1,67/.test(txt), `the week after the jump is cut for ACWR 1,67 (Danish decimal comma) (${(txt.match(/Trænerråd[^.]*\./) || [""])[0]})`);
  await page.locator('[data-tab="overblik"]').click(); await page.waitForTimeout(400);
  const over = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(/1[.,]67/.test(over), "Fremgang shows the same 1.67 for the last full week");
  ok(errors.length === 0, `no errors ${errors.join(";")}`);
  await browser.close();
}
{ // no gap: 40, 40, 40, 40, then 50 → 1.25, and no trænerråd
  const { browser, page } = await openApp({ lang: "da", at: "2026-11-23T09:00:00", logPatch: { ...logPatch, "2026-11-09": w(40) } });
  const txt = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(!/Trænerråd/.test(txt), "a steady block then 50 km: ACWR 1.25, no trænerråd");
  await page.locator('[data-tab="overblik"]').click(); await page.waitForTimeout(400);
  ok(/1[.,]25/.test((await page.locator("main").innerText()).replace(/\s+/g, " ")), "Fremgang shows 1.25");
  await browser.close();
}
{ // the cut is a balance, not a crash: coach week of 9 Nov (7 · 5 · 5 · long 30 · back-to-back 14 = 61 km) after a
  // jump to 60 km. Down to last week's plan × 0.75 (56 → 42), the back-to-back goes, the short days stay, the long run
  // is at most half. Before: every day under 4 km was dropped and the week ended at 28 km.
  const r6 = (km) => ({ km, rpe: 6 });
  const { browser, page, errors } = await openApp({ lang: "da", at: "2026-11-09T09:00:00", logPatch: { "2026-10-05": r6(30), "2026-10-12": r6(40), "2026-10-19": r6(45), "2026-10-26": r6(42), "2026-11-02": r6(60) } });
  const txt = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  const km = +((txt.match(/ugen er skåret ned til (\d+) km/) || [])[1] || 0);
  ok(km >= 38 && km <= 42, `the week is cut to about 75 % of last week's plan (${km} km)`);
  const strip = (txt.match(/UGEN 0 \/ \d+ km .*?(Man \S+ .*?Søn \S+)/) || [])[1] || "";
  const day = (d) => +((strip.match(new RegExp(`${d} (\\d+)`)) || [])[1] || 0);
  ok(day("Ons") >= 6 && day("Tor") >= 6, `the short weekday runs stay and take the extra km (${strip})`);
  ok(day("Man") > 0 && day("Man") <= 5, `Monday after last week's Sunday back-to-back is the lightest day: at most its plan × 0.75 (${strip})`);
  ok(day("Lør") > 0 && day("Lør") <= Math.ceil(km / 2) && day("Søn") === 0, `long run kept at most half the week, no back-to-back (${strip})`);
  ok(/Belastningen steg for hurtigt/.test(txt) && !/Lige på planen/.test(txt), "last week's line says the load rose too fast, not 'on plan'");
  ok(errors.length === 0, `no errors ${errors.join(";")}`);
  await browser.close();
}
{ // Tuesday after a skipped Monday: the week is the same (cut from Monday), Monday's km are not moved onto other days
  const r6 = (km) => ({ km, rpe: 6 });
  const lp = { "2026-10-05": r6(30), "2026-10-12": r6(40), "2026-10-19": r6(45), "2026-10-26": r6(42), "2026-11-02": r6(60) };
  const view = async (at) => { const { browser, page } = await openApp({ lang: "da", at, logPatch: lp }); const t = (await page.locator("main").innerText()).replace(/\s+/g, " "); await browser.close(); return { x: (t.match(/UGEN 0 \/ (\d+ km .*?Man \S+ .*?Søn \S+)/) || [])[1] || "", t }; };
  const mon = await view("2026-11-09T09:00:00"), tue = await view("2026-11-10T09:00:00");
  ok(mon.x && mon.x === tue.x, `same week on Monday and Tuesday after a skipped Monday (${mon.x} / ${tue.x})`);
  ok(/I går: \d+ km planlagt, ikke løbet\. Lad den ligge/.test(tue.t), "Tuesday: yesterday's run is let go, not made up");
}
done();
