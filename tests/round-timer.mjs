/* The round timer in Træning (roundtimer.js, RoundTimer.jsx): order and arithmetic, ticks, sounds, settings, reload.
   The page's clock is moved by hand, so eight rounds take no time. node tests/round-timer.mjs */
import { check, openApp, steady } from "./seed.mjs";
import { cleanTimer, cues, makeTimer, openRounds, pause, resume, roundSecs, roundText, setRounds, skip, step, tickDone, where, PREP } from "../src/roundtimer.js";
import { cleanWorkouts, finishSession, newSession, templateFrom } from "../src/workouts.js";
const { ok, done } = check();
const mk = (...ex) => newSession({ sport: "boxing", ex: ex.map(([n, s]) => ({ n, s })) }, 1e12);
{ // arithmetic
  ok(roundSecs("3") === 180 && roundSecs("2,5") === 150 && roundSecs("0:40") === 40 && roundSecs("") === null && roundSecs("999") === 1800 && [180, 150, 40, 90].every((s) => roundSecs(roundText(s)) === s), "round lengths read and written: 3 · 2,5 · 0:40");
  ok(step(60, -1, 10, 1800) === 50 && step(60, 1, 10, 1800) === 90 && step(10, -1, 10, 1800) === 10 && step(180, 1, 10, 1800) === 210, "− and +: 10 s under a minute, 30 s above");
  const s = mk(["Sæk", [["3", ""], ["3", ""]]], ["Skygge", [["", ""], ["0:40", ""]]]); const tm = makeTimer(s, 60, 0);
  ok(tm.segs.map((x) => `${x.k}${x.secs}`).join() === "prep10,work180,rest60,work180,rest60,work180,rest60,work40", `10 s to get ready, rounds with rest between, none after the last; a blank round takes the one before (${tm.segs.length})`);
  const w = where(tm, (PREP + 100) * 1000); ok(w.seg.k === "work" && w.left === 80 && w.round === 1 && w.rounds === 4, "1:20 left of round 1 of 4");
  const r = where(tm, (PREP + 180) * 1000); ok(r.seg.k === "rest" && r.left === 60 && r.round === 2, "the rest says which round comes next");
  const p = pause(tm, 50000); ok(where(p, 9e9).left === where(tm, 50000).left && where(resume(p, 1e6), 1e6 + 5000).left === where(tm, 55000).left, "a pause stops the clock and goes on from there");
  ok(where(skip(tm, 50000), 50000).seg.k === "rest" && where(skip(p, 9e9), 9e10).seg.k === "rest" && skip(p, 9e9).paused != null, "next: from the round to the rest, also while paused");
  const t1 = tickDone({ ...s, timer: tm }, (PREP + 180 + 60 + 90) * 1000); ok(t1.ex[0].sets.map((x) => x.done).join() === "true,false" && tickDone({ ...s, timer: tm }, 1000).ex === s.ex, "only finished rounds get a tick");
  const all = tickDone({ ...s, timer: tm }, 9e6); ok(all.ex[1].sets[0].a === "3" && all.ex.every((e) => e.sets.every((x) => x.done)) && openRounds(all).length === 0 && makeTimer(all, 60, 0) === null, "all done: a blank round has its length written in; nothing left to time");
  const c = cues(tm); ok(c.filter((x) => x.k === "start").length === 4 && c.filter((x) => x.k === "warn").length === 4 && c.filter((x) => x.k === "end").length === 3 && c.filter((x) => x.k === "over").length === 1 && c.find((x) => x.k === "warn").at === PREP + 170, "bell at the start, clapper 10 s before the end, two bells after, three at the very end");
  ok(!cues(makeTimer(mk(["x", [["0:20", ""]]]), 0, 0)).some((x) => x.k === "warn") && makeTimer(mk(["x", [["1", ""], ["1", ""]]]), 0, 0).segs.length === 3, "no clapper in a 20 s round; no rest when it is 0");
  const g = setRounds({ ...mk(["Sæk", [["3", "7"], ["3", "7"]]]) }, 5, 120); ok(g.ex[0].sets.length === 5 && g.ex[0].sets.every((x) => x.a === "2" && x.b === "7"), "5 rounds of 2 min keep the RPE");
  const half = { ...g, ex: [{ ...g.ex[0], sets: g.ex[0].sets.map((x, i) => ({ ...x, done: i < 2 })) }] }; ok(setRounds(half, 3, 60).ex[0].sets.map((x) => x.a).join() === "2,2,1", "rounds already done are never changed");
  ok(cleanTimer(tm, s, 60000) && !cleanTimer(tm, s, 9e6) && !cleanTimer({ segs: [{ k: "work", secs: 5, i: 9, j: 9 }, { k: "rest", secs: 5 }], t0: 0 }, s, 0) && !cleanTimer("x", s, 0), "read back: a timer that ran out over an hour ago, or points at nothing, is dropped");
  const f = finishSession(all, { min: 20 }); ok(!f.timer && !f.rest && f.sets.length === 2, "the saved session has its rounds, not the timer");
  const tp = templateFrom({ ...s, rest: 45 }, "Boks"); ok(cleanWorkouts([tp])[0].rest === 45 && cleanWorkouts([{ ...tp, rest: -5 }])[0].rest === undefined, "Mine pas remembers the rest");
}
const text = async (page, sel) => (await page.locator(sel).innerText()).replace(/\s+/g, " ");
const ahead = (page, s) => page.evaluate((x) => { if (!window.__D) { const B = Date; window.__add = 0; window.__D = 1; window.Date = class extends B { constructor(...a) { super(...(a.length ? a : [B.now() + window.__add])); } static now() { return B.now() + window.__add; } }; } window.__add += x * 1000; }, s).then(() => page.waitForTimeout(450));
const spy = (page) => page.evaluate(() => { window.__osc = []; const f = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { const o = f.call(this); setTimeout(() => window.__osc.push(o.frequency.value)); return o; }; });
const osc = (page) => page.evaluate(() => { const n = window.__osc; window.__osc = []; return n; });
const more = (page, i) => page.locator(".stepper").nth(i).locator("button").nth(1).click(), less = (page, i) => page.locator(".stepper").nth(i).locator("button").nth(0).click();
const open = async (lang, width, height = 844) => { const o = await openApp({ lang, width, logPatch: steady, once: true, at: "2026-10-22T18:00:00" }); await o.page.setViewportSize({ width, height }); await o.page.locator('[data-tab="train"]').click(); await o.page.locator(".sport", { hasText: lang === "da" ? /^Boksning$/ : /^Boxing$/ }).click(); await spy(o.page); return o; };
const stored = (page) => page.evaluate(() => JSON.parse(localStorage["ultraplan-session"] || "null"));
await Promise.all([
  (async () => { // Danish phone: settings, a whole session, sound, reload
    const { browser, page, errors } = await open("da", 390);
    ok(await page.locator(".stepper").count() === 3, "the first time, the settings are open"); const have = (await stored(page)).ex[0].sets.length;
    for (let i = have; i < 3; i++) await more(page, 0); await less(page, 1); await less(page, 2);
    ok(/3 × 2:30 · 0:50 pause|3 × 2:30 · 0:30 pause/.test(await text(page, ".timer-card")), `rounds, length and rest are set with − and + (${(await text(page, ".timer-card")).slice(0, 60)})`);
    ok(await page.locator(".set-row:not(.head)").count() === 3 && await page.locator(".set-row input").first().inputValue() === "2:30", "the rounds under the exercise follow");
    const rest = (await stored(page)).rest; await page.locator(".timer-card .btn.big").click(); await page.waitForTimeout(400);
    ok(/Gør dig klar/.test(await text(page, ".rt")) && /Så runde 1 af 3/.test(await text(page, ".rt")) && await page.evaluate(() => document.getElementById("root").inert), "10 s to get ready; the page behind is out of reach");
    await osc(page); await ahead(page, 8.4); await page.waitForTimeout(900); ok(/Runde 1 af 3/.test(await text(page, ".rt-say")) && (await osc(page)).includes(660), "round 1 starts with a bell");
    await ahead(page, 138.6); await page.waitForTimeout(900); ok(await page.locator(".rt.warn").count() === 1 && (await osc(page)).includes(1150), "the last 10 seconds: orange, and the clapper");
    await page.locator(".rt-go").click(); const a = await text(page, ".rt-time"); await ahead(page, 60); ok(await text(page, ".rt-time") === a && /Sat på pause/.test(await text(page, ".rt-say")), "paused, the time stands still");
    await page.locator(".rt-go").click(); await ahead(page, 10); ok(await page.locator(".rt-rest").count() === 1 && (await stored(page)).ex[0].sets.map((s) => s.done).join() === "true,false,false", "round 1 over: rest, and its tick");
    await page.locator(".rt-btn").nth(1).click(); await osc(page); await ahead(page, rest); ok(/Runde 2 af 3/.test(await text(page, ".rt-say")) && (await osc(page)).length === 0, "sound off: round 2 starts in silence");
    await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(500);
    // the reload puts the page's clock back to the seed's, before round 2: the timer is simply where the clock says
    ok(await page.locator(".rt").count() === 1 && await page.locator(".rt-btn").nth(1).getAttribute("aria-pressed") === "false", "a reload keeps the timer, and says that the sound is off");
    for (let i = 0; i < 8 && !(await page.locator(".rt-over").count()); i++) { await page.locator(".rt-skip").click(); await page.waitForTimeout(60); }
    ok(/3 runder klaret/.test(await text(page, ".rt")), "to the end: 3 rounds done"); await page.locator(".rt-go").click();
    ok(await page.locator(".rt").count() === 0 && await page.locator(".set-btn[aria-pressed=true]").count() === 3 && /Alle runder er klaret/.test(await text(page, ".timer-card")) && !(await page.evaluate(() => document.getElementById("root").inert)), "back in the session with every round ticked");
    await page.locator(".ses-foot .btn").last().click(); await page.locator(".finish .btn.big").click(); await page.waitForTimeout(300); const act = await page.evaluate(() => Object.values(JSON.parse(localStorage["ultraplan-activities"])).find((x) => x.sport === "boxing" && x.sets));
    ok(act.sets[0].s.length === 3 && act.sets[0].s[0][0] === "2:30" && !act.timer, "saved with its 3 rounds"); ok(errors.length === 0, `no errors ${errors}`); await browser.close();
  })(),
  ...[["en", 360, 740], ["da", 844, 390], ["da", 1280, 800]].map(async ([lang, width, height]) => {
    const { browser, page, errors } = await open(lang, width, height); await page.locator(".timer-card .btn.big").click(); await ahead(page, 12);
    const box = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const t = r(".rt-time"), h = r(".rt header"), f = r(".rt footer"); return t.left >= 0 && t.right <= innerWidth && t.top >= h.bottom - 2 && t.bottom <= f.top && f.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; });
    ok(box, `${lang} ${width}×${height}: the time fits between the buttons`); const x = await text(page, ".rt"); if (lang === "en") ok(/Round 1 of/.test(x) && /Pause/.test(x) && !/[æøå]|Runde/i.test(x), `English (${x.slice(0, 80)})`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rt-${lang}-${width}.png` });
    await page.keyboard.press("Escape"); await page.waitForTimeout(150); ok(await page.locator(".rt").count() === 0 && !(await stored(page)).timer, `${lang} ${width}: Escape closes it`); if (process.env.SHOTS) { await page.screenshot({ path: `${process.env.SHOTS}/rtc-${lang}-${width}.png` }); }
    ok(errors.length === 0, `${lang} ${width}: no errors ${errors}`); await browser.close();
  }),
  (async () => { // two exercises: the timer takes their rounds in order and names them
    const { browser, page } = await open("da", 390); await page.locator(".btn", { hasText: "Tilføj øvelse" }).click(); await page.locator(".ex-add .chips button").first().click(); const name = (await stored(page)).ex[1].n;
    await page.locator(".timer-card .btn.big").click(); await page.waitForTimeout(300); const n1 = await text(page, ".rt-name"); for (let i = 0; i < 3; i++) await page.locator(".rt-skip").click(); await page.waitForTimeout(300);
    ok(n1 !== name && await text(page, ".rt-name") === name && /Runde 2 af 2/.test(await text(page, ".rt-say")), `the timer names the exercise (${n1} → ${name})`); await browser.close();
  })(),
  (async () => { // strength has its own rest timer, not this one
    const { browser, page } = await openApp({ logPatch: steady, at: "2026-10-22T18:00:00" }); await page.locator('[data-tab="train"]').click(); await page.locator(".sport", { hasText: "Styrke" }).first().click(); ok(await page.locator(".timer-card").count() === 0, "no round timer in strength"); await browser.close();
  })(),
]);
done();
