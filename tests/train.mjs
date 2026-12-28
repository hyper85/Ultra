/* Træning: free sessions in any sport (workouts.js, sports.js, Train.jsx) and the sport panels on Fremgang.
   - pure: finish, kilometres, records, minutes per sport, the evening-long "Workout" from the watch, duplicates, cleaning
   - on screen: a strength session with a record, survives a reload, correct it, delete it; boxing; an own sport;
     Mine pas; the coach plan's weeks and days stay exactly as they were. node tests/train.mjs */
import { check, chromium, openApp, steady } from "./seed.mjs";
import { SPORTS, SCHEMAS } from "../src/sports.js";
import { addSet, cleanSession, cleanSets, cleanSports, cleanWorkouts, finishSession, lastTime, liftsAfter, newSession, num, ownMinutes, reopen, secs, setSet, sportOf, sportRecords, suggestMin, weeklyMinutes } from "../src/workouts.js";
import { mergeActivities, kind, actLabel, manualActivity, weeklyTotals } from "../src/import.js";
import { cleanActs } from "../src/sanitize.js";
const { ok, done } = check();
const at = (d, h = 18, m = 0) => new Date(`${d}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`);
const strava = (id, d, h, min, type, km = 0) => ({ id, date: at(d, h).toISOString(), day: d, km, min, hr: 130, type, kind: kind(type), name: type, source: "Strava", file: id });
{ // pure logic
  ok(num("62,5") === 62.5 && num("") === null && secs("2:05") === 125 && secs("1:02:05") === 3725 && secs("x") === null, "numbers: 62,5 · 2:05 · blanks");
  let s = newSession({ sport: "swim", ex: [{ n: "Crawl", s: [["100", "2:05"]] }] }, at("2026-10-08").getTime());
  s = addSet(setSet(s, 0, 0, { done: true }), 0); s = setSet(s, 0, 1, { done: true });
  const a = finishSession(s, { min: 30, rpe: 6 });
  ok(a.km === 0.2 && a.kind === "other" && a.type === "Swim" && a.sets[0].s.length === 2 && a.rpe === 6 && a.day === "2026-10-08", "swim: 2 × 100 m is 0.2 km, stored with its sets");
  ok(finishSession(newSession({ sport: "run", ex: [{ n: "Tur", s: [["8", "48"]] }] }), { min: 48 }).km === 0, "a set that is not ticked does not count");
  const late = { ...newSession({ sport: "run", ex: [{ n: "Tur", s: [["8", "48"]] }] }, 0) }; const l2 = setSet({ ...late, start: 1e12 }, 0, 0, { done: true });
  ok(suggestMin(l2, [], 1e12 + 60000) === 48 && suggestMin({ ...l2, ex: [] }, [], 1e12 + 9 * 3600000) === null, "typed afterwards: 48 min from the sets; a clock forgotten overnight proposes nothing");
  const re = finishSession(reopen(a), { min: 35 }); ok(re.id === a.id && JSON.stringify(re.sets) === JSON.stringify(a.sets), "correcting a session keeps its id and sets");
  ok(finishSession(s, { min: 30, day: "2026-10-05" }).day === "2026-10-05", "a session can be logged on an earlier day");
}
{ // every sport can be stored, labelled and read back
  const bad = SPORTS.filter((sp) => { const a = finishSession(newSession({ sport: sp.k, ex: [] }), { min: 30 }); return sportOf(a) !== sp.k || !SCHEMAS[sp.s] || !actLabel(a) || (sp.k !== "run" && a.kind === "run"); });
  ok(bad.length === 0 && new Set(SPORTS.map((s) => s.k)).size === SPORTS.length, `all ${SPORTS.length} sports round-trip and none is taken for a run (${bad.map((b) => b.k)})`);
}
{ // the week: a "Workout" from the watch around the whole evening is counted once
  const evening = strava("e", "2026-10-06", 17, 240, "Workout"), run = strava("r", "2026-10-06", 17, 40, "Run", 7), lift = strava("l", "2026-10-06", 18, 60, "WeightTraining");
  ok(ownMinutes(evening, [evening, run, lift]) === 140, "240 min that cover a 40 min run and 60 min strength add 140, not 240");
  const w = weeklyMinutes({ evening, run, lift }, { today: "2026-10-08", weeks: 2 });
  ok(w.length === 2 && w[1].total === 240 && w[1].by.run === 40 && w[1].by.strength === 60 && w[1].by.other === 140 && w[0].total === 0, "minutes per week and sport");
}
{ // the watch and Træning have the same session
  const box = { ...finishSession(newSession({ sport: "boxing", ex: [{ n: "Sæk", s: [["3", "7"]] }] }, at("2026-10-07").getTime()), { min: 58, rpe: 8 }), sets: [{ n: "Sæk", s: [["3", "7"]] }] };
  const m1 = mergeActivities({ [box.id]: box }, [strava("w1", "2026-10-07", 18, 61, "Workout")]);
  const x1 = Object.values(m1.next); ok(x1.length === 1 && x1[0].source === "Strava" && x1[0].sport === "boxing" && x1[0].sets && x1[0].rpe === 8 && x1[0].hr === 130 && actLabel(x1[0]) === "Boksning", "the watch's Workout replaces the typed boxing and keeps sport, sets and RPE");
  const m2 = mergeActivities({ w1: strava("w1", "2026-10-07", 18, 61, "Workout") }, [box]); const x2 = Object.values(m2.next);
  ok(x2.length === 1 && x2[0].sport === "boxing" && x2[0].sets.length === 1 && x2[0].source === "Strava", "saved after the watch has synced: the sets go on the watch's session");
  ok(Object.keys(mergeActivities({ [box.id]: box }, [strava("r1", "2026-10-07", 18, 60, "Run", 10)]).next).length === 2, "a run at the same time is not the boxing session");
  ok(Object.keys(mergeActivities({ [box.id]: box }, [{ ...box, id: "w-2" }]).next).length === 2, "two sessions in one sport on one day are two");
  const run = { ...finishSession(newSession({ sport: "run" }, at("2026-10-07", 20).getTime()), { min: 48 }), km: 8 };
  ok(Object.keys(mergeActivities({ [run.id]: run }, [strava("r2", "2026-10-07", 7, 49, "Run", 8.1)]).next).length === 1, "a run typed in the evening and the watch's morning run of the same length are one run");
}
{ // the load: a session from Træning weighs exactly what the same session weighed when logged on I dag
  const a = finishSession(newSession({ sport: "strength" }, at("2026-10-07", 12).getTime()), { min: 42, rpe: 8 }), b = manualActivity({ day: "2026-10-07", min: 42, rpe: 8, type: "Strength" });
  const W = (x) => JSON.stringify(weeklyTotals({ [x.id]: x }, {})); ok(W(a) === W(b) && W(a).length > 20, `same week load as the day form (${W(a).slice(0, 90)})`);
}
{ // records, last time, strength log, cleaning
  const mkS = (d, sport, s, id) => ({ ...finishSession(newSession({ sport }, at(d).getTime()), { min: 40 }), sets: [{ n: id, id, s }] });
  const A = Object.fromEntries([mkS("2026-10-01", "boxing", [["3", ""], ["3", ""]], "Sæk"), mkS("2026-10-02", "strength", [["60", "8"], ["62,5", "5"]], "Bænkpres"), mkS("2026-10-03", "swim", [["100", "2:05"], ["200", "4:30"]], "Crawl")].map((a, i) => [`${i}`, a]));
  const r = Object.fromEntries(sportRecords(A).map((x) => [`${x.sport}-${x.what}`, x.value]));
  ok(r["boxing-rounds"] === 2 && r["strength-kg"] === 62.5 && r["swim-p100"] === 125, `records per sport (${JSON.stringify(r)})`);
  ok(lastTime(A, "strength", { n: "Bench", id: "Bænkpres" }).s.length === 2 && lastTime(A, "boxing", { id: "Bænkpres" }) === null, "last time is found by exercise and sport");
  ok(JSON.stringify(liftsAfter({ "Bænkpres": [["2026-10-02", 70]] }, A[1])) === '{"Bænkpres":[["2026-10-02",70]]}' && liftsAfter({}, A[1])["Bænkpres"][0][1] === 62.5, "the heaviest set goes into the strength log, never over a heavier one");
  ok(cleanSets([{ n: "x", s: [["1", "2"], 5] }, 3]).length === 1 && cleanWorkouts("x").length === 0 && cleanSports([{ k: "x-a", n: "A", s: "nope" }, { k: "x-b", n: "B", s: "time" }]).length === 1 && cleanSession({ id: "a" }) === null, "broken stored data is dropped");
  ok(cleanActs({ a: { ...A[0], id: "a", sport: 5 } }).a?.sets === undefined, "a session with a broken sport loses its sets, not itself");
}

const tab = (page, k) => page.locator(`[data-tab="${k}"]`).click().then(() => page.waitForTimeout(350));
const text = async (page, sel = "main") => (await page.locator(sel).innerText()).replace(/\s+/g, " ");
const store = (page) => page.evaluate(() => ({ p: JSON.parse(localStorage["ultraplan-profile"]), a: JSON.parse(localStorage["ultraplan-activities"]), s: localStorage["ultraplan-session"] || null }));
const noScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
{ // strength, start to finish
  const { browser, page, errors } = await openApp({ once: true, logPatch: steady, at: "2026-10-22T18:00:00", patch: { lifts: { "Rumænsk dødløft": [["2026-10-08", 55], ["2026-10-15", 55]] } } });
  await tab(page, "plan"); const planBefore = await text(page, ".weeks"); await tab(page, "today");
  await tab(page, "train"); await page.locator(".sport", { hasText: "Styrke" }).first().click();
  await page.locator(".ex-add .chips button", { hasText: "Rumænsk dødløft" }).click();
  ok(/Sidst: 55 kg\. Prøv 57,5 kg\./.test(await text(page, ".ex-card")), "the exercise shows last time and what to try");
  ok(await page.locator("nav.tabbar").isHidden() && await noScroll(page), "during a session the tabs make room");
  await page.locator(".set-row input").nth(0).fill("57,5"); await page.locator(".set-row .set-btn").nth(0).click();
  ok(await page.locator(".pr-badge").count() === 1 && await page.locator(".rest-main.on").count() === 1, "a heavier set is a record, and the rest starts");
  await page.locator(".dash-btn").click(); ok(await page.locator(".set-row input").nth(2).inputValue() === "57,5", "the next set starts from the last one");
  await page.locator(".ses-name").fill("Ben tirsdag");
  await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(500);
  ok(await page.locator(".session").count() === 1 && await page.locator(".ses-name").inputValue() === "Ben tirsdag" && await page.locator(".set-btn[aria-pressed=true]").count() === 1, "the session survives a reload");
  await page.locator('[aria-label="Tilbage til Træning"]').click(); ok(/I gang · 1 af 2 sæt klaret/.test(await text(page)), "Træning shows the session in progress");
  await page.locator(".sport", { hasText: "Boksning" }).click(); ok(/Du har et pas i gang/.test(await text(page)), "a second session does not wipe the first");
  await page.locator(".running .btn").click(); await page.locator(".ses-foot .btn").last().click();
  ok(/1 sæt er ikke sat flueben ved/.test(await text(page, ".finish")), "sets without a tick are named before saving");
  await page.locator(".finish input[type=number]").fill("42"); await page.locator(".rpe-chips button").nth(3).click(); await page.locator(".check-row input").check(); await page.locator(".finish .btn.big").click(); await page.waitForTimeout(300);
  let x = await text(page); ok(/Passet er gemt\. Ny rekord i Rumænsk dødløft/.test(x) && /Ben tirsdag/.test(await text(page, ".tpl-list")) && /I dag · Ben tirsdag 42 min · 1 sæt/.test(x), "saved: record, Mine pas and Seneste");
  let s = await store(page); const act = Object.values(s.a).find((a) => a.sport); ok(s.s === null && act.rpe === 8 && act.min === 42 && act.sets[0].s.length === 1 && s.p.lifts["Rumænsk dødløft"].at(-1)[1] === 57.5 && s.p.workouts.length === 1, "stored on the device with sets, RPE and the strength log");
  await tab(page, "plan"); const planAfter = await text(page, ".weeks"); await tab(page, "today");
  /* a hard session counts in the load, so this week may be cut by the ACWR rule as with any logged session; the plan's coming weeks may not move */
  const coming = (x) => x.slice(x.indexOf("26. okt."));
  ok(coming(planAfter).length > 100 && coming(planAfter) === coming(planBefore), "the coach plan's coming weeks are untouched"); ok(/Styrke 42 min/.test(await text(page, ".today")), "I dag shows the session");
  await tab(page, "train"); await page.locator(".recent button", { hasText: "Ben tirsdag" }).click(); await page.locator(".panel-foot .btn", { hasText: "Ret" }).click();
  await page.locator(".set-row input").nth(0).fill("50"); await page.locator(".ses-foot .btn").last().click(); await page.locator(".finish .btn.big").click(); await page.waitForTimeout(300);
  s = await store(page); ok(Object.values(s.a).filter((a) => a.sport).length === 1 && s.p.lifts["Rumænsk dødløft"].at(-1)[1] === 50, "correcting it changes the session and the strength log, no copy");
  await page.locator(".recent button", { hasText: "Ben tirsdag" }).click(); await page.locator(".panel-foot .btn", { hasText: "Slet" }).click(); await page.locator(".ses-drop .danger").click(); await page.waitForTimeout(300);
  s = await store(page); ok(!Object.values(s.a).some((a) => a.sport) && s.p.lifts["Rumænsk dødløft"].length === 2, "deleting it takes the weight back too");
  await page.locator(".tpl-list button", { hasText: "Ben tirsdag" }).click(); await page.locator(".btn", { hasText: "Start passet" }).click(); ok(await page.locator(".set-row:not(.head)").count() === 2, "a session from Mine pas starts with its sets");
  await page.locator(".linkbtn.center").click(); await page.locator(".ses-drop .danger").click(); ok((await store(page)).s === null, "a session can be thrown away");
  ok(errors.length === 0, `no page errors ${errors}`); await browser.close();
}
for (const lang of ["da", "en"]) for (const width of [360, 1280]) { // boxing, an own sport, Fremgang
  const da = lang === "da"; const { browser, page, errors } = await openApp({ lang, width, once: true, logPatch: steady, at: "2026-10-22T18:00:00" });
  await tab(page, "train"); await page.locator(".sport", { hasText: da ? /^Boksning$/ : /^Boxing$/ }).click();
  for (let i = 0; i < 3; i++) { await page.locator(".set-btn").nth(i).click(); if (i < 2) await page.locator(".dash-btn").click(); }
  await page.locator(".ses-foot .btn").last().click(); ok(await page.locator(".finish input[type=number]").inputValue() === "9", `${lang} ${width}: 3 rounds of 3 min propose 9 min`); await page.locator(".finish .btn.big").click(); await page.waitForTimeout(250);
  await page.locator(".sport.more").click(); await page.locator(".pick > .btn.soft").click(); await page.locator("#sport-n").fill("Kajakpolo"); await page.locator(".pick .chips button").nth(4).click(); ok(await noScroll(page), `${lang} ${width}: picking a sport does not scroll sideways`);
  await page.locator(".pick form .btn.big").click(); await page.locator(".set-row input").nth(0).fill("4"); await page.locator(".set-row input").nth(1).fill("2"); await page.locator(".set-btn").click(); await page.locator(".ses-foot .btn").last().click(); await page.locator(".finish input[type=number]").fill("50"); await page.locator(".finish .btn.big").click(); await page.waitForTimeout(250);
  const x = await text(page); ok(/Kajakpolo/.test(x) && await noScroll(page), `${lang} ${width}: an own sport is saved and shown`);
  await page.locator(".icon-btn[aria-expanded]").click(); await page.locator(".train-find").fill("kajak"); ok(/Kajakpolo/.test(await text(page, ".sport-grid")) && await page.locator(".recent li").count() === 1, `${lang} ${width}: search finds the sport and the session`);
  await tab(page, "overblik"); const f = await text(page); ok((da ? /TRÆNINGSTID PR\. UGE/i : /TRAINING TIME PER WEEK/i).test(f) && (da ? /Kampsport/ : /Combat sports/).test(f) && (da ? /Boksning 3 runder/ : /Boxing 3 rounds/).test(f) && await noScroll(page), `${lang} ${width}: Fremgang shows time per sport and the boxing record`);
  if (!da) { await tab(page, "train"); const all = await text(page); await page.locator(".icon-btn[aria-expanded]").click().catch(() => {}); ok(!/[æøå]/i.test(all.replace(/Kajakpolo/g, "")), `en ${width}: no Danish left on Træning`); }
  ok(errors.length === 0, `${lang} ${width}: no page errors ${errors}`); await browser.close();
}
{ // the gym without a connection: Træning was never opened, but its code was fetched in the background
  const seed = await openApp({}); const ls = await seed.page.evaluate(() => ({ ...localStorage })); await seed.browser.close();
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); await ctx.addInitScript((d) => { if (!localStorage["ultraplan-profile"]) for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v); }, ls);
  const page = await ctx.newPage(); await page.goto(process.env.ULTRA_URL || "http://localhost:4174/"); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(4000);
  await ctx.setOffline(true); await page.reload(); await page.locator('[data-tab="train"]').click(); await page.locator(".sport").first().waitFor({ timeout: 5000 }).catch(() => {});
  ok(await page.locator(".sport").count() === 8, "offline: Træning opens with its sports"); await browser.close();
}
done();
