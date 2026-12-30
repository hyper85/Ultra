/* Floors on a stair-stepper session: typed after Strava has fetched it (floors.js, Floors.jsx), kept through every merge,
   in the elevation totals but never in run km. node tests/floors.mjs */
import { check, openApp, steady } from "./seed.mjs";
import { cleanFloors, climbOf, climbSince, floorsSince, isStairs, withFloors } from "../src/floors.js";
import { activityFromStrava, manualActivity, mergeActivities, dedupeStore, weeklyTotals } from "../src/import.js";
import { cleanActs } from "../src/sanitize.js";
import { records } from "../src/records.js";
import { parseQuick } from "../src/quicklog.js";
import { actsToCSV } from "../src/export.js";
import { finishSession, newSession, reopen } from "../src/workouts.js";
const { ok, done } = check();
const strava = (h = 17) => activityFromStrava({ startLocal: `2026-12-30T${h}:00:00Z`, km: 0, min: 31, hr: 133, type: "StairStepper", name: "Stairs", stravaId: 1 });
{
  const a = strava(), b = withFloors(a, "121");
  ok(isStairs(a) && isStairs({ type: "Stair Stepper" }) && isStairs({ type: "Workout", sport: "stairs" }) && !isStairs({ type: "Run" }) && !isStairs({ type: "Trappeløb" }) && !isStairs({ type: "Strength", sport: "strength" }), "a stair session is known by its type, also from the watch");
  ok(b.floors === 121 && climbOf(121) === 363 && !("floors" in withFloors(b, "")) && cleanFloors("-4") === 0 && cleanFloors("abc") === 0 && cleanFloors(99999) === 0, "121 floors = 363 m; empty clears; nonsense is not stored");
  const again = mergeActivities({ [b.id]: b }, [a]); ok(again.added === 0 && again.next[b.id].floors === 121, "the next Strava sync keeps the floors");
  const typed = manualActivity({ day: "2026-12-30", min: 30, type: "StairStepper", floors: 121 }); const m = mergeActivities({ [typed.id]: typed }, [a]);
  ok(m.replaced === 1 && Object.values(m.next).length === 1 && Object.values(m.next)[0].floors === 121 && Object.values(m.next)[0].hr === 133, "typed first, Strava later: one session, with heart rate and floors");
  ok(Object.values(dedupeStore({ [typed.id]: typed, [a.id]: a }).next)[0].floors === 121, "and the same when both were stored");
  const w = finishSession(newSession({ sport: "stairs", ex: [] }), { min: 31, floors: "121" }); ok(w.floors === 121 && w.type === "StairStepper" && w.kind !== "run" && reopen(w).floors === 121, "a session from Træning has them too, also when it is corrected");
  ok(cleanActs({ x: { ...b, floors: "90" } })[b.id].floors === 90 && !("floors" in cleanActs({ x: { ...b, floors: -3 } })[b.id]), "damaged data is cleaned");
  ok(JSON.stringify(weeklyTotals({ [a.id]: a })) === JSON.stringify(weeklyTotals({ [b.id]: b })), "km, climb and load of the week are the same with and without floors");
  const s = floorsSince({ [b.id]: b, y: { ...b, day: "2026-11-01", floors: 80 } }, "2026-12-03"); ok(s.floors === 121 && s.climb === 363 && s.n === 1 && records({ [b.id]: b }).floors.n === 121, "four weeks and the record");
  const r = { type: "Run", km: 8, vert: 120, incline: 1.5, day: "2026-12-29" }, runs = (x) => x.type === "Run"; const c = climbSince({ [b.id]: b, r, old: { ...r, day: "2026-11-01" }, ride: { type: "Ride", vert: 500, day: "2026-12-29" } }, { from: "2026-12-03", counts: runs });
  ok(c.total === 483 && c.stairs === 363 && climbSince({ x: { ...b, vert: 300 } }, { counts: runs }).total === 363 && climbSince({ x: { ...a, vert: 300 } }, { counts: runs }).total === 300, "elevation: treadmill 120 m + stairs 363 m; the watch's own climb is not added on top");
  ok(parseQuick("121 floors in 31 min").floors === 121 && parseQuick("121 etager på 31 min, hårdt").type === "StairStepper" && parseQuick("trappemaskine 31 min").type === "StairStepper" && parseQuick("8 km på 48 min").type === "Run", "the quick log understands floors");
  ok(/;etager\r\n/.test(actsToCSV({ [b.id]: b })) && /;121\r\n/.test(actsToCSV({ [b.id]: b })), "the CSV has a column");
}
const a = strava(); const store = (page) => page.evaluate(() => JSON.parse(localStorage["ultraplan-activities"])); const flat = async (l) => (await l.innerText()).replace(/\s+/g, " "); const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
await Promise.all([["en", 360], ["da", 390], ["da", 1280]].map(async ([lang, width]) => {
  const en = lang === "en"; const { browser, page, errors } = await openApp({ lang, width, once: true, at: "2026-12-30T21:37:00", logPatch: steady, extraActs: { [a.id]: a, hill: { ...a, id: "hill", type: "Run", kind: "run", km: 20, min: 130, day: "2026-12-20", date: "2026-12-20T09:00:00.000Z", incline: 0.5, vert: 100, treadmill: true } } });
  const weeks = async () => { await page.locator('[data-tab="plan"]').click(); await page.waitForTimeout(300); const x = await flat(page.locator(".weeks")); await page.locator('[data-tab="today"]').click(); await page.waitForTimeout(300); return x; }; const before = await weeks();
  const b = page.locator(".today .floors-btn"); ok(await b.count() === 1 && (await flat(b)) === (en ? "+ Add floors" : "+ Skriv etager"), `${lang} ${width}: Today asks for the floors`); await b.click();
  const f = page.locator(".floors input"); await f.fill("-5"); ok(await page.locator(".floors .btn").isDisabled(), "a negative number cannot be saved"); await f.fill("121"); const note = await flat(page.locator(".floors .incline-note"));
  ok((en ? /About 363 m up · 3\.9 floors a minute That is 11% of the race's 3,400 m\+/ : /Ca\. 363 m op · 3,9 etager i minuttet Det er 11 % af løbets 3\.400 m\+/).test(note) && await fits(page), `${lang} ${width}: ${note}`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fl1-${lang}-${width}.png`, fullPage: true });
  await f.press("Enter"); await page.waitForTimeout(200); ok((await store(page))[a.id].floors === 121 && (en ? /31 min · 121 floors/ : /31 min · 121 etager/).test(await flat(page.locator(".today"))) && await page.locator(".today .floors-btn").count() === 0, "saved and shown on Today, and the question is gone");
  await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(300); await page.getByRole("button", { name: en ? "Add a session" : /Tilføj et pas|Andet pas/ }).first().click(); await page.waitForTimeout(400);
  const e = page.locator(".dayform .floors-btn"); ok(await e.count() === 1 && /121/.test(await flat(e)), "after a reload the day form can change it"); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fl2-${lang}-${width}.png`, fullPage: true });
  await e.click(); await page.locator(".dayform .floors input").fill("130"); await page.locator(".dayform .floors .btn").click(); await page.waitForTimeout(200); ok((await store(page))[a.id].floors === 130 && Object.keys(await store(page)).filter((k) => k.startsWith("2026-12-30")).length === 1, "changed on the same session");
  await page.locator('[data-tab="train"]').click(); await page.waitForTimeout(400); await page.locator(".recent button").first().click(); await page.waitForTimeout(200); ok(/130/.test(await flat(page.locator(".act-facts"))) && await page.locator(".floors-btn").count() === 1 && await fits(page), "and in the session under Træning");
  await page.locator('[data-tab="overblik"]').click(); await page.waitForTimeout(500); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fl3-${lang}-${width}.png`, fullPage: true }); const x = await flat(page.locator("main")); ok((en ? /Floors, 4 weeks ?130 ?About 390 m up · 1 session/i : /Etager, 4 uger ?130 ?Ca\. 390 m op · 1 pas/i).test(x) && await fits(page), "Progress has the four weeks");
  ok((en ? /490 m\+ ?25 m\/km · the race asks 41 m\/km · 390 m of it on stairs/i : /Højdemeter, 4 uger ?490 m\+ ?25 m\/km · løbet kræver 41 m\/km · heraf 390 m på trapper/i).test(x), `${lang} ${width}: the floors add to the elevation`);
  await page.locator('[data-tab="today"]').click(); ok(await weeks() === before, "the plan is the same as before"); ok(errors.length === 0, `${lang} ${width}: no errors ${errors}`); await browser.close();
}));
done();
