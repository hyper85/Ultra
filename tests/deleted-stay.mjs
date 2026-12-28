/* What the runner deletes stays deleted, and the strength log does not depend on the language. node tests/deleted-stay.mjs
   - removed.js: a deleted imported session leaves a tombstone (id + start minute + km); the same session from the
     same or another source is dropped; a session typed by hand is never blocked
   - UI: "Slet" on an imported run, the same file again → the run stays away and its km are not in the week;
     "Hent slettede ture igen" lets it in; a run typed by hand leaves no tombstone
   - "Slet historik": an older run in a file comes back neither as an activity nor as km in its week
   - lifts: the series is keyed by the exercise's id, so Danish and English share it; a series saved under the
     English name is picked up and moved */
import { openApp, check, mk } from "./seed.mjs";
import { addRemoved, isRemoved, dropRemoved, cleanRemoved, REMOVED_KEEP } from "../src/removed.js";
import { foldAlias, addLift, liftInfo } from "../src/lifts.js";
const { ok, done } = check();
const tab = (page, i) => page.locator(`[data-tab="${["today", "plan", "overblik", "coach", "more"][i]}"]`).click().then(() => page.waitForTimeout(300));
const store = (page) => page.evaluate(() => ({ acts: JSON.parse(localStorage.getItem("ultraplan-activities") || "{}"), log: JSON.parse(localStorage.getItem("ultraplan-log") || "{}"), p: JSON.parse(localStorage.getItem("ultraplan-profile") || "{}") }));
const upload = async (page, csv) => { await tab(page, 4); const f = page.locator("#files"); if (!(await f.evaluate((e) => e.open))) await f.locator("> summary").click(); await f.locator("input[type=file]").setInputFiles({ name: "Activities.csv", mimeType: "text/csv", buffer: Buffer.from(csv) }); await page.waitForTimeout(900); };
const HEAD = "Activity Type,Date,Title,Distance,Time,Avg HR\n";
// the local (Copenhagen) clock time of an ISO instant, as Garmin's CSV writes it
const local = (iso) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" });
{
  const a = { ...mk("2026-11-28", 0, 297, "Workout"), id: "strava-1", source: "Strava" };
  const r = addRemoved({}, a);
  ok(isRemoved(a, r) && isRemoved({ ...a, id: "garmin-9", source: "Garmin" }, r) && !isRemoved({ ...a, id: "x", date: new Date("2026-11-28T09:30:00").toISOString() }, r) && !isRemoved({ ...a, id: "y", km: 5 }, r), "a tombstone blocks the same id, and the same start minute + km from another source; another time or distance passes");
  ok(!isRemoved({ ...a, id: "typed", source: "Manuel" }, r) && Object.keys(dropRemoved({ [a.id]: a, z: { ...a, id: "z", km: 3 } }, r)).join() === "z" && dropRemoved({ q: a }, {}).q === a, "a session typed by hand is never blocked; dropRemoved keeps the rest");
  let many = {}; for (let i = 0; i < REMOVED_KEEP + 20; i++) many = addRemoved(many, { id: `id-${i}`, date: "2026-01-01T10:00:00.000Z", km: i });
  ok(Object.keys(many).length === REMOVED_KEEP && !many["id-0"] && many[`id-${REMOVED_KEEP + 19}`], `the newest ${REMOVED_KEEP} tombstones are kept`);
  ok(JSON.stringify(cleanRemoved({ a: ["2026-11-28T04:05", 0], b: "x", c: [1, 2], d: ["t", "n"] })) === '{"a":["2026-11-28T04:05",0]}' && Object.keys(cleanRemoved(null)).length === 0, "stored junk is dropped");
  const L = { "Bench press": [["2026-11-11", 40], ["2026-11-18", 42.5]], "Bænkpres": [["2026-11-18", 45]] };
  const f = foldAlias(L, "Bænkpres", "Bench press");
  ok(JSON.stringify(f) === '{"Bænkpres":[["2026-11-11",40],["2026-11-18",45]]}' && foldAlias(L, "Bænkpres", "Bænkpres") === L && liftInfo(addLift(f, "Bænkpres", "2026-11-25", 47.5), "Bænkpres", "2026-11-25").record, "lifts: a series under the screen name moves to the id; the id's own day wins");
}
// ---- Slet on an imported run: the same file again does not bring it back
{
  const a = await openApp({ lang: "da", once: true });
  a.page.on("dialog", (x) => x.accept());
  const seedRun = (await store(a.page)).acts["2026-10-07-Run"];
  await tab(a.page, 1);
  await a.page.locator(".thisweek > *").nth(2).click(); await a.page.waitForTimeout(300); // Wednesday 7 October
  await a.page.locator(".dayform").getByRole("button", { name: "Slet" }).first().click(); await a.page.waitForTimeout(400);
  let s = await store(a.page);
  ok(!s.acts["2026-10-07-Run"] && Array.isArray(s.p.removed?.["2026-10-07-Run"]), `Slet removes the Strava run and leaves a tombstone (${JSON.stringify(s.p.removed)})`);
  const csv = `${HEAD}Running,${local(seedRun.date)},Samme tur,6.00,00:40:00,132\nRunning,2026-10-06 08:00:00,Ny tur,5.00,00:31:00,130\n`;
  await upload(a.page, csv); s = await store(a.page);
  const week = Object.values(s.acts).filter((x) => x.day >= "2026-10-05" && x.day <= "2026-10-11");
  ok(week.length === 1 && week[0].day === "2026-10-06" && s.log["2026-10-05"].km === 5, `the same run from a file stays away, the other run comes in, and the week is 5 km (${week.map((x) => `${x.day} ${x.km}`).join(", ")} · ${s.log["2026-10-05"].km} km)`);
  await a.page.reload({ waitUntil: "networkidle" }); await upload(a.page, csv); s = await store(a.page);
  ok(Object.values(s.acts).filter((x) => x.day === "2026-10-07").length === 0, "also after a reload and one more import");
  const reset = a.page.locator("details.acc", { has: a.page.locator("h2", { hasText: /^Nulstil$/ }) }); if (!(await reset.evaluate((e) => e.open))) await reset.locator("> summary").click();
  ok(/1 slettet tur hentes ikke igen/.test(await reset.innerText()), "Nulstil says one deleted session is kept away");
  await reset.getByRole("button", { name: "Hent slettede ture igen" }).click(); await a.page.waitForTimeout(300);
  await upload(a.page, csv); s = await store(a.page);
  ok(!s.p.removed && Object.values(s.acts).filter((x) => x.day === "2026-10-07").length === 1, "Hent slettede ture igen: the next import brings it back");
  ok(a.errors.length === 0, `no errors ${a.errors.join(";")}`);
  await a.browser.close();
}
// a run typed by hand: deleting it leaves no tombstone, typing it again works
{
  const a = await openApp({ lang: "da", once: true });
  await a.page.locator(".today .btn").first().click(); await a.page.waitForTimeout(250);
  if (await a.page.locator(".quicklog").count() === 0) { await a.page.getByRole("button", { name: "Skift" }).click(); await a.page.waitForTimeout(150); }
  const typeRun = async () => { await a.page.locator(".quicklog input").fill("5 km 30 min"); await a.page.locator(".quicklog input").press("Enter"); await a.page.waitForTimeout(200); await a.page.locator(".dayform").getByRole("button", { name: /^Gem/ }).click(); await a.page.waitForTimeout(400); };
  await typeRun();
  let s = await store(a.page); const mine = Object.values(s.acts).find((x) => x.source === "Manuel");
  ok(!!mine && mine.km === 5, "a run typed by hand is saved");
  await a.page.locator(".today .btn").first().click(); await a.page.waitForTimeout(250);
  await a.page.locator(".dayform").getByRole("button", { name: "Slet" }).first().click(); await a.page.waitForTimeout(400);
  s = await store(a.page);
  ok(!Object.values(s.acts).some((x) => x.source === "Manuel") && !s.p.removed, "deleting it leaves no tombstone");
  await a.browser.close();
}
// ---- Slet historik: an older run in a file comes back neither as an activity nor as km in its week
{
  const a = await openApp({ lang: "da", once: true, patch: { historyFrom: "2026-10-01" } });
  await upload(a.page, `${HEAD}Running,2026-08-12 07:00:00,Gammel,9.00,00:55:00,140\nRunning,2026-10-06 08:00:00,Ny,5.00,00:31:00,130\n`);
  const s = await store(a.page);
  ok(!Object.values(s.acts).some((x) => x.day === "2026-08-12") && !(s.log["2026-08-10"]?.km > 0) && Object.values(s.acts).some((x) => x.day === "2026-10-06"), `a run from before the history start is in neither the activities nor its week's km (${JSON.stringify(s.log["2026-08-10"] || null)})`);
  await a.browser.close();
}
// ---- the strength log follows the exercise, not the language
{
  const d = (avail) => ({ avail, time: "", note: "" }); const wk = [d("normal"), d("normal"), d("normal"), d("normal"), d("normal"), d("long"), d("normal")];
  const strength = { coachMode: false, mode: "strength", style: "hybrid", gear: "gym", raceDate: "", raceKm: "", raceName: "", startDate: "2026-11-02", liftDays: [0, 2, 4], sched: { A: wk, B: wk } };
  const da = await openApp({ lang: "da", at: "2026-11-25T09:00:00", patch: strength });
  const first = da.page.locator(".today .ex-kg input").first(); await first.fill("60"); await first.blur(); await da.page.waitForTimeout(300);
  const key = Object.keys((await store(da.page)).p.lifts)[0];
  await da.browser.close();
  const en = await openApp({ lang: "en", at: "2026-11-25T09:00:00", once: true, patch: { ...strength, lifts: { [key]: [["2026-11-11", 60], ["2026-11-18", 60]] } } });
  const f = en.page.locator(".today .ex-kg").first();
  ok(await f.locator("input").getAttribute("placeholder") === "62.5" && /same weight twice: try 62\.5/.test(await f.innerText()), `English finds the series logged in Danish (${key})`);
  await f.locator("input").fill("65"); await f.locator("input").blur(); await en.page.waitForTimeout(300);
  const l = (await store(en.page)).p.lifts;
  ok(Object.keys(l).length === 1 && l[key].length === 3 && l[key][2][1] === 65, `and saves under the same key (${Object.keys(l).join(", ")})`);
  await tab(en.page, 2); await en.page.locator("#exercise").waitFor({ timeout: 5000 }).catch(() => {});
  const shown = await en.page.locator("#exercise svg").getAttribute("aria-label");
  ok(/from 60 to 65 kg over 3 sessions/.test(shown) && !shown.includes(key) && !/[æøå]/i.test(shown), `Progress shows the English name (${shown.slice(0, 70)})`);
  await en.browser.close();
  // a series saved under the English name by the earlier version is picked up and moved
  const enName = shown.split(":")[0];
  const old = await openApp({ lang: "en", at: "2026-11-25T09:00:00", patch: { ...strength, lifts: { [enName]: [["2026-11-18", 40]] } } });
  const g = old.page.locator(".today .ex-kg").first();
  ok(/last 40/.test(await g.innerText()), `a series under the English name (${enName}) is found`);
  await g.locator("input").fill("42.5"); await g.locator("input").blur(); await old.page.waitForTimeout(300);
  const m = (await store(old.page)).p.lifts;
  ok(Object.keys(m).join() === key && m[key].length === 2, `and moved to the id when the next weight is saved (${Object.keys(m).join(", ")})`);
  await old.browser.close();
}
done();
