/* Today's strength suggestion (suggest.js), the AI's answer kept inside the frame, the server's parsing (api/coach.js),
   the builder and the full-screen session (Lift.jsx). The coach plan is never changed. node tests/suggest.mjs */
import { check, openApp, steady } from "./seed.mjs";
import { build, canSwap, fitWorkout, frame, groupOfExercise, lastTrained, library, minutesOf, swap } from "../src/suggest.js";
import { readiness } from "../src/readiness.js";
import handler, { parseWorkout } from "../api/coach.js";
const { ok, done } = check();
const T = "2026-10-22", good = readiness({ hr: 52, normal: 52, sleep: 7.5 }), okay = readiness({ hr: 56, normal: 52, sleep: 7 }), low = readiness({ hr: 59, normal: 52, sleep: 6.5 }), floor = readiness({ hr: 62, normal: 52, sleep: 5 });
const F = (x) => frame({ today: T, dagsform: good, ...x }); const ks = (f) => f.why.map((w) => w.k).join();
const lifts = { "Bænkpres": [["2026-10-12", 60], ["2026-10-15", 60]], "Roning med stang": [["2026-10-10", 50], ["2026-10-17", 52.5]], "Back squat": [["2026-10-13", 80]] };
{ // the frame
  ok(F({}).level === "normal" && F({ dagsform: okay }).level === "hold" && F({ dagsform: low }).level === "light" && F({ dagsform: floor }).level === "rest", "Dagsform decides: normal, hold, light, rest");
  ok(F({}).sets === 3 && F({ dagsform: okay }).sets === 2 && !F({ dagsform: okay }).allowStep && F({}).allowStep && !F({ deload: true }).allowStep, "holding back: a set less and no extra weight; none in a deload week either");
  ok(F({ sick: { phase: "sick" } }).level === "rest" && F({ sick: { phase: "return" } }).level === "light" && F({ raceWeek: true }).level === "rest" && F({ day: { today: { event: true } } }).level === "rest", "ill, race week and race day: rest; back from illness: light");
  ok(F({ dagsform: readiness({ hr: 52, normal: 52, sleep: 8, acwr: 1.52 }) }).level === "hold", "a load over 1.5 holds back even with a good night");
  const long = { long: true, km: 20 }; for (const [n, d] of [["tomorrow", { tomorrow: long }], ["today", { today: { hard: true } }], ["yesterday", { yesterday: long }]]) { const f = F({ day: d, lifts: { "Bænkpres": [["2026-10-20", 60]] } }); ok(f.blockLegs?.when === n && f.focus !== "legs" && f.focus !== "full", `no legs with a big day ${n} (${f.focus})`); }
  ok(F({ eventIn: 2 }).blockLegs?.when === "near" && F({ eventIn: 2 }).focus === "back" && !F({ eventIn: 9 }).blockLegs, "no legs in the days before a race");
  const s = lastTrained({ lifts, today: T, acts: { a: { type: "WeightTraining", day: "2026-10-21" }, b: { type: "Run", day: T }, c: { sport: "strength", type: "Strength", day: "2026-10-20", sets: [{ n: "Dead bug", s: [["", "8"]] }] } }, focusByDay: { 2: "legs" } });
  ok(s.legs === 1 && s.back === 2 && s.upper === 7, `days since: from the log, the sets, and the plan's focus for a watch session (${JSON.stringify(s)})`);
  ok(F({ lifts }).focus === "legs" && ks(F({ lifts })) === "form-good,due", "the group that waited longest is suggested, with the reason");
  ok(F({ planned: { ex: [] } }).focus === "plan" && F({ planned: { ex: [] }, dagsform: low }).focus === "light", "the plan's session comes first, except on a low day");
  const f = F({ weekPlan: 1, acts: { a: { type: "Strength", day: "2026-10-20" } } }); ok(f.week.done === 1 && ks(f).includes("extra"), "it says when the plan's strength for the week is done");
}
{ // the session
  const f = F({ lifts }); const up = build({ frame: f, focus: "upper", length: "normal", gear: "gym", week: 3, lifts, today: T });
  ok(up.length === 4 && up.find((e) => e.id === "Bænkpres").kg === 62.5 && new Set(up.map((e) => e.id)).size === 4, "the same weight twice: 2,5 kg more");
  ok(build({ frame: F({ dagsform: okay }), focus: "upper", gear: "gym", lifts, today: T }).find((e) => e.id === "Bænkpres").kg === 60, "but not on a day to hold back");
  for (const gear of ["none", "home", "gym"]) for (const focus of ["legs", "upper", "back", "full", "light"]) { const l = build({ frame: f, focus, length: "long", gear, today: T }); if (l.length < 4 || new Set(l.map((e) => e.id)).size !== l.length || l.some((e) => !groupOfExercise(e.id))) ok(false, `${gear} ${focus}: ${l.map((e) => e.id)}`); }
  const l = build({ frame: f, focus: "legs", gear: "gym", today: T }); const sw = swap(l, 0, { frame: f, gear: "gym", lifts, today: T }); ok(canSwap(l, 0, "gym") && sw[0].id !== l[0].id && sw[0].pattern === l[0].pattern, `swap gives another exercise for the same movement (${l[0].id} → ${sw[0].id})`);
  ok(minutesOf(up, 90) === 31 && minutesOf([], 90) === 0, "minutes from the sets and the rest");
}
{ // the AI inside the frame
  const f = F({ lifts, day: { tomorrow: { long: true } } }), env = { frame: f, gear: "gym", lifts, today: T };
  const r = fitWorkout({ type: "strength", why: "x", exercises: [{ name: "Roning med stang", sets: 9, reps: 6, kg: 120 }, { name: "Back squat", sets: 3, reps: 5, kg: 80 }, { name: "Opfundet", sets: 3, reps: 8 }, { name: "bænkpres", sets: 3, reps: 8, kg: 40 }, { name: "Dead bug", sets: 3, reps: 8, kg: 20 }] }, env);
  ok(r.list.map((e) => e.id).join() === "Roning med stang,Bænkpres,Dead bug" && r.changed, "legs before a long run and invented exercises are dropped");
  ok(r.list[0].sets === 3 && r.list[0].kg === 52.5 && r.list[1].kg === 40 && r.list[2].kg === null, "never more sets or kilos than the log allows; lighter is fine");
  ok(fitWorkout({ exercises: [{ name: "Back squat" }] }, env) === null && fitWorkout("x", env) === null && fitWorkout({ type: "rest", why: "Sov." }, env).rest, "nothing usable: null; rest is an answer");
  const lib = library({ frame: F({ dagsform: low }), gear: "gym", lifts, today: T }); ok(lib.length > 4 && lib.every((e) => ["core", "back"].includes(e.pattern)), "a light day offers the AI core and back only");
  ok(!library(env).some((e) => groupOfExercise(e.id) === "legs"), "and no leg exercise is on its list on a guarded day");
  const w = parseWorkout('Her: ```json\n{"type":"strength","why":"y","exercises":[{"name":"Dead bug","sets":"99","reps":"8-10","kg":"x"},{"sets":3},{"name":"A","kg":9999}]}\n```');
  ok(w.exercises.length === 2 && w.exercises[0].sets === 6 && w.exercises[0].reps === 8 && w.exercises[0].kg === null && w.exercises[1].kg === 500, "server: fenced JSON is read and clamped");
  ok(parseWorkout("Nej") === null && parseWorkout('{"exercises":[]}') === null && parseWorkout('{"type":"rest","why":"z"}').type === "rest", "server: no session, no answer");
}
{ // the server's own handler with a stand-in for the AI provider
  for (const k of ["SUPABASE_URL", "VITE_SUPABASE_URL", "ANTHROPIC_API_KEY", "ZAI_API_KEY", "COACH_PROVIDER", "COACH_MODEL"]) delete process.env[k]; process.env.OPENCODE_API_KEY = "test";
  const real = globalThis.fetch; let prompt = "", reply = '{"type":"strength","why":"ok","exercises":[{"name":"Dead bug","sets":3,"reps":8,"kg":null}]}';
  globalThis.fetch = async (_, o) => { prompt = JSON.parse(o.body).messages.at(-1).content; return new Response(JSON.stringify({ choices: [{ message: { content: reply }, finish_reason: "stop" }] }), { status: 200 }); };
  const call = async (body) => { let out; const res = { status(s) { this.s = s; return this; }, setHeader() { return this; }, end(b) { out = { s: this.s, ...JSON.parse(b) }; } }; await handler({ method: "POST", headers: {}, body }, res); return out; };
  const a = await call({ mode: "workout", question: "20 min", lang: "en", context: { pas_i_dag: {} }, history: [{ role: "user", text: "GAMMEL" }] }); ok(a.s === 200 && a.workout.exercises[0].name === "Dead bug" && /Write "why" in English/.test(prompt) && /Ønske: "20 min"/.test(prompt) && !/GAMMEL/.test(prompt), "server: workout mode answers with a session, in English when asked, without the chat");
  reply = "Det kan jeg ikke"; const b = await call({ mode: "workout", question: "x", context: {} }); ok(b.s === 502 && /brugbart pas/.test(b.error), "server: no session is an error the app can show"); globalThis.fetch = real; delete process.env.OPENCODE_API_KEY;
}
const well = (end, hr, sleep) => { const w = {}; const e = new Date(`${end}T12:00:00Z`); for (let i = 1; i <= 30; i++) w[new Date(e - i * 864e5).toISOString().slice(0, 10)] = { hr: 52, sleep: 7.4, hrv: 60 }; w[end] = { hr, sleep, hrv: 59 }; return w; };
const text = async (page, sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, " "); const tab = (page, k) => page.locator(`[data-tab="${k}"]`).click().then(() => page.waitForTimeout(400));
const noScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth); const store = (page, k) => page.evaluate((x) => JSON.parse(localStorage[x] || "null"), k);
const AI = { type: "strength", why: "Hvilepulsen er normal.", exercises: [{ name: "Roning med stang", sets: 9, reps: 6, kg: 90 }, { name: "Dead bug", sets: 2, reps: 8 }] };
await Promise.all([
  (async () => { // Danish phone: I dag → builder → AI → full screen → saved
    const { browser, page, errors } = await openApp({ once: true, logPatch: steady, at: "2026-10-15T18:00:00", patch: { name: "Hemmelig Navn", wellness: well("2026-10-15", 52, 7.2), lifts: { "Roning med stang": [["2026-10-02", 50], ["2026-10-08", 50]] } } });
    const sent = []; let mode = "ok"; await page.route("**/api/coach", (r) => { sent.push(r.request().postDataJSON()); return r.fulfill(mode === "ok" ? { status: 200, contentType: "application/json", body: JSON.stringify({ workout: AI }) } : mode === "login" ? { status: 401, contentType: "application/json", body: '{"login":true,"error":"Log ind"}' } : { status: 200, contentType: "application/json", body: '{"workout":{"type":"strength","exercises":[{"name":"Volapyk"}]}}' }); });
    await tab(page, "plan"); const weeks = await text(page, ".weeks"); await tab(page, "today");
    await page.locator(".today-lift").click(); await page.waitForTimeout(500); ok(/Styrke i dag/.test(await text(page, ".builder h1")) && await page.locator(".build-list li").count() === 4 && await noScroll(page), "Tilføj styrke on I dag opens the suggestion");
    ok(await page.locator(".builder svg.figure").count() === 0, "no stick figures on the new screen");
    const first = await text(page, ".build-list li"); await page.locator(".build-list li").first().locator(".icon-btn").first().click(); ok(await text(page, ".build-list li") !== first, "an exercise can be swapped");
    await page.locator(".build-list li").first().locator(".icon-btn").last().click(); ok(await page.locator(".build-list li").count() === 3, "and removed");
    mode = "bad"; await page.locator(".ai-actions .btn").click(); await page.waitForTimeout(300); ok(/Appens forslag står stadig/.test(await text(page, ".ai-card")) && await page.locator(".build-list li").count() === 3, "a useless answer changes nothing");
    mode = "login"; await page.locator(".ai-actions .btn").click(); await page.waitForTimeout(300); ok(/Log ind/.test(await text(page, ".ai-card .advice")), "not logged in: it says so");
    mode = "ok"; await page.locator(".ai-card input").fill("kort pas"); await page.locator(".ai-actions .btn").click(); await page.waitForTimeout(300);
    ok(/Hvilepulsen er normal\. Appen har rettet/.test(await text(page, ".ai-why")) && await page.locator(".build-list li").count() === 2 && /3 × 6 · 52,5 kg/.test(await text(page, ".build-list li")), `the AI's session, cut to the frame (${await text(page, ".build-list li")})`);
    const b = sent.at(-1), raw = JSON.stringify(b); ok(b.mode === "workout" && b.question === "kort pas" && b.context.nætter[0].søvn_t === 7.2 && b.context.nætter[0].hvilepuls === 52 && b.context.pas_i_dag.øvelser_du_må_vælge.length > 5 && raw.length < 30000, `it gets sleep, resting HR and the frame (${raw.length} characters)`);
    ok(!/Hemmelig|@/.test(raw), "but no name and no e-mail");
    await page.locator(".builder > .btn.ghost").click(); await page.locator(".builder > .btn.big").click(); await page.waitForTimeout(300);
    ok(await page.locator(".lm-set").count() === 1 && await page.locator(".lm-num input").first().inputValue() === "52,5" && await page.evaluate(() => document.getElementById("root").inert), "Start: full screen, first set, 52,5 kg");
    await page.locator(".lm-num").first().locator(".rt-btn").last().click(); ok(await page.locator(".lm-num input").first().inputValue() === "55", "+ is 2,5 kg"); await page.locator(".rt-go").click(); await page.waitForTimeout(300);
    ok(await page.locator(".lm-pr").count() === 1 && /Ny rekord/.test(await text(page, ".lm")) && /55 kg × 6/.test(await text(page, ".lm")), "a heavier set is a record; the next one follows the new weight");
    await page.locator(".rt-go").click(); await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(600); ok(await page.locator(".lm").count() === 1 && /1\/5/.test(await text(page, ".lm-count")), "a reload keeps the place");
    for (let i = 0; i < 14 && !(await page.locator(".lm-over").count()); i++) { await page.locator(".rt-go").click(); await page.waitForTimeout(50); }
    ok(/990 kg/.test(await text(page, ".lm")), "3 × 6 × 55 = 990 kg lifted"); await page.locator(".rt-go").click(); await page.waitForTimeout(300); await page.locator(".finish input[type=number]").fill("30"); await page.locator(".finish .btn.big").click(); await page.waitForTimeout(400);
    const a = Object.values(await store(page, "ultraplan-activities")).find((x) => x.sport === "strength"); const p = await store(page, "ultraplan-profile");
    ok(a.sets[0].s.length === 3 && !a.live && p.lifts["Roning med stang"].at(-1)[1] === 55 && p.workouts.length === 1 && p.workouts[0].rest > 0, "saved with its sets, the strength log, and Mine pas"); ok(await page.locator(".hero").count() === 0, "done today: no more suggestion");
    await tab(page, "plan"); ok(await text(page, ".weeks").then((x) => x.slice(x.indexOf("19.–25. okt."))) === weeks.slice(weeks.indexOf("19.–25. okt.")), "the coach plan's coming weeks are untouched"); ok(errors.length === 0, `no errors ${errors}`); await browser.close();
  })(),
  (async () => { // the plan's strength day, a tired body
    const day = "2026-10-13"; const { browser, page, errors } = await openApp({ logPatch: steady, at: `${day}T09:00:00`, patch: { wellness: well(day, 56, 6.9) } });
    ok(/Start styrken Hold lidt igen/.test(await text(page, ".today-lift")), "a strength day on the plan starts from I dag"); await page.locator(".today-lift").click(); await page.waitForTimeout(500);
    ok(/Styrke B/.test(await text(page, ".build-name")) && /^1 .* 2 × 6/.test(await text(page, ".build-list li")) , `the plan's own session, a set less (${await text(page, ".build-list li")})`); ok(errors.length === 0, `no errors ${errors}`); await browser.close();
  })(),
  ...[["en", 360, 740], ["da", 1280, 800], ["en", 844, 390]].map(async ([lang, width, height]) => {
    const { browser, page, errors } = await openApp({ lang, width, height, logPatch: steady, at: "2026-10-15T18:00:00", patch: { wellness: well("2026-10-15", 52, 7.2), lifts: { "Roning med stang": [["2026-10-08", 102.5]] } } }); await tab(page, "train");
    const x = await text(page, ".hero"); ok(await noScroll(page) && (lang === "da" || !/[æøå]/i.test(x)), `${lang} ${width}: the suggestion (${x.slice(0, 90)})`); await page.locator(".hero .btn.big").click(); await page.waitForTimeout(300); await page.locator(".chips button").nth(2).click(); await page.waitForTimeout(150);
    const y = await text(page, ".builder"); ok(await noScroll(page) && (lang === "da" || !/[æøå]/i.test(y)), `${lang} ${width}: the builder`); await page.locator(".builder > .btn.big").click(); await page.waitForTimeout(300);
    await page.locator(".lm-num input").first().fill("102,5"); await page.waitForTimeout(100);
    ok(await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const h = r(".lm header").bottom, f = r(".lm footer").top; return f < innerHeight && [...document.querySelectorAll(".lm-num, .lm-name")].every((e) => { const b = e.getBoundingClientRect(); return b.top >= h - 4 && b.bottom <= f + 4 && b.left >= 0 && b.right <= innerWidth; }) && [...document.querySelectorAll(".lm-num")].every((e) => { const [a, i, b] = ["button", "input", "button:last-child"].map((s) => e.querySelector(s).getBoundingClientRect()); return a.right <= i.left && i.right <= b.left && e.querySelector("input").scrollWidth <= e.querySelector("input").clientWidth + 1; }); }), `${lang} ${width}×${height}: everything fits in full screen`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lm-${lang}-${width}.png` }); await page.keyboard.press("Escape"); await page.waitForTimeout(200); ok(await page.locator(".lm").count() === 0 && await page.locator(".session").count() === 1 && errors.length === 0, `${lang} ${width}: Escape goes back to the list, no errors ${errors}`); await browser.close();
  }),
  (async () => { const { browser, page } = await openApp({ empty: true, patch: { coachMode: false, mode: "strength", gear: "none" }, at: "2026-10-15T18:00:00" }); await tab(page, "train"); ok(/Ingen hvilepuls fra uret endnu|fra planen/.test(await text(page, ".hero")) && !/undefined|NaN/.test(await text(page, "main")), "a new user without a watch gets a suggestion too"); await browser.close(); })(),
]);
done();
