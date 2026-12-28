/* Syg: the plan pauses while the runner is ill and comes back gently (src/sick.js). node tests/sick.mjs
   - sickState: ill from a date; healthy again → a return as long as the illness (3–14 days), then the plan as before
   - applySick: ill → every day from the first sick day is rest; return → 50 % then 75 %, long run at most half,
     no hard session, no back-to-back, never under 3 km; days before the illness and event days are untouched
   - I dag: "Syg? Sæt planen på pause" → the card says what to do, no strength; "Jeg er rask igen" → the gentle week;
     the coach plan's own numbers are untouched ("Vis original"); the AI coach is told; English */
import { openApp, check } from "./seed.mjs";
import { sickState, applySick, RETURN } from "../src/sick.js";
const { ok, done } = check();
const tab = (page, i) => page.locator(`[data-tab="${["today", "plan", "overblik", "coach", "more"][i]}"]`).click().then(() => page.waitForTimeout(350));
{
  const row = { days: [8, 0, 6, 6, 0, 40, 20], longDay: 5, qDay: 2, sun: 20, km: 80, lng: 40, quality: "Tempo" };
  const ill = sickState({ from: "2026-12-17" }, "2026-12-22");
  const a = applySick(row, ill, "2026-12-21");
  ok(ill.phase === "sick" && ill.day === 6 && a.km === 0 && a.qDay == null && a.sun === 0, "ill since Thursday: the whole week rests (day 6)");
  const b = applySick(row, sickState({ from: "2026-12-23" }, "2026-12-23"), "2026-12-21");
  ok(b.days.join() === "8,0,0,0,0,0,0", `ill from Wednesday: Monday's run stays, the rest is rest (${b.days.join(" ")})`);
  const st = sickState({ from: "2026-12-17", to: "2026-12-23" }, "2026-12-24");
  const c = applySick(row, st, "2026-12-21");
  ok(st.phase === "return" && st.len === 6 && st.day === 2 && st.end === "2026-12-29", "six days ill → six days back (day 2 of 6, the plan as before from the 29th)");
  ok(c.days.join() === "0,0,3,3,0,20,0" && c.qDay == null && c.sun === 0 && c.km === 26 && c.quality === "Rolig – ingen hård session", `the return week: no hard session, long run at most half, no back-to-back (${c.days.join(" ")} = ${c.km} km)`);
  ok(sickState({ from: "2026-12-17", to: "2026-12-23" }, "2026-12-29") === null && applySick(row, null, "2026-12-21") === null, "after the return: the plan as it was");
  const short = sickState({ from: "2026-12-20", to: "2026-12-21" }, "2026-12-21");
  ok(short.len === RETURN.min && applySick(row, short, "2026-12-21").days.join() === "4,0,4.5,6,0,40,20", "one day ill → at least three days back, 50 % then 75 %; the weekend is outside the return");
  ok(sickState({ from: "2026-12-30" }, "2026-12-22") === null && sickState({ from: "x" }, "2026-12-22") === null && sickState({ from: "2026-12-20", to: "2026-12-19" }, "2026-12-22") === null, "a future or broken date does nothing");
  const ev = applySick({ ...row, events: { 5: { name: "Juleløb" } } }, ill, "2026-12-21");
  ok(ev.days[5] === 40, "an event day the runner entered is left to the runner");
}
{
  const a = await openApp({ lang: "da", at: "2026-12-22T09:00:00", once: true });
  const main = async () => (await a.page.locator("main").innerText()).replace(/\s+/g, " ");
  await a.page.getByRole("button", { name: "Syg? Sæt planen på pause" }).click(); await a.page.waitForTimeout(400);
  let x = await main();
  const p1 = await a.page.evaluate(() => JSON.parse(localStorage.getItem("ultraplan-profile")).sick);
  ok(p1?.from === "2026-12-22" && !p1.to, "the pause is saved in the profile from today");
  ok(/Syg, dag 1/.test(x) && /tryk i brystet: hvil helt/.test(x) && /Syg: planen holder pause/.test(x) && /0 \/ 8 km/.test(x) && !/Styrke [AB]/.test((await a.page.locator(".today").innerText())), `I dag: what to do, the week from today is rest, no strength (${(x.match(/UGEN \d+ \/ \d+ km/i) || [""])[0]})`);
  await tab(a.page, 1); x = await main();
  ok(/Syg siden 22\. dec/.test(x) && /Vis original/.test(x), "Plan: the badge says ill since, with Vis original");
  await a.page.getByRole("button", { name: "Vis original" }).click(); await a.page.waitForTimeout(200);
  ok(/Original plan · 80 km/.test(await main()), "the coach plan's own 80 km week is untouched");
  await tab(a.page, 0);
  await a.page.getByRole("button", { name: "Jeg er rask igen" }).click(); await a.page.waitForTimeout(400);
  const p2 = await a.page.evaluate(() => JSON.parse(localStorage.getItem("ultraplan-profile")).sick);
  x = await main();
  ok(p2?.to === "2026-12-22" && /Tilbage efter sygdom: kun roligt i 3 dage/.test(x) && /Afslut den rolige start/.test(x), "Jeg er rask igen: three easy days, the button to end them early");
  await a.page.getByRole("button", { name: "Afslut den rolige start" }).click(); await a.page.waitForTimeout(400);
  ok(!(await a.page.evaluate(() => JSON.parse(localStorage.getItem("ultraplan-profile")).sick)) && /Syg\? Sæt planen på pause/.test(await main()), "ending it removes the pause; the plan is back");
  ok(a.errors.length === 0 && await a.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no errors, no sideways scroll ${a.errors.join(";")}`);
  await a.browser.close();
}
{
  const a = await openApp({ lang: "da", at: "2026-12-22T09:00:00", patch: { sick: { from: "2026-12-17" } } });
  let sent = null;
  await a.page.route("**/api/coach", (r) => { sent = JSON.parse(r.request().postData()); r.fulfill({ status: 200, contentType: "application/json", body: '{"text":"Hvil."}' }); });
  await tab(a.page, 3);
  await a.page.locator(".composer textarea").fill("Skal jeg løbe i dag?"); await a.page.locator(".composer button[type=submit]").click(); await a.page.waitForTimeout(500);
  ok(sent?.context && JSON.stringify(sent.context).includes('"syg":{"status":"syg nu","siden":"2026-12-17","dag":6}'), "the AI coach is told: ill since the 17th, day 6");
  await a.browser.close();
  const e = await openApp({ lang: "en", at: "2026-12-22T09:00:00", patch: { sick: { from: "2026-12-17" } } });
  const t = (await e.page.locator("main").innerText()).replace(/\s+/g, " ");
  ok(/Ill, day 6/.test(t) && /I'm well again/.test(t) && !/Syg/.test(t), "English: Ill, day 6 · I'm well again");
  await e.browser.close();
}
done();
