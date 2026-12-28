/* Weekly scan 21 December. node tests/scan-1221.mjs
   - race morning showed "I går: 3 km planlagt, ikke løbet. Lad den ligge …" above the race card: the missed-run note
     is about the plan, and on race day (or another event day) the morning is about the race */
import { openApp, check } from "./seed.mjs";
const { ok, done } = check();
const today = async (at, lang = "da") => { const { browser, page, errors } = await openApp({ lang, at }); const x = (await page.locator("main").innerText()).replace(/\s+/g, " "); await browser.close(); return { x, errors }; };
{
  const race = await today("2027-01-30T07:00:00");
  ok(/Løbsdag 83 ?km/i.test(race.x) && !/I går:/.test(race.x) && race.errors.length === 0, `race day: the race card, no note about yesterday (${race.x.slice(0, 110)})`);
  const fri = await today("2027-01-29T07:00:00");
  ok(/I går: 4 km planlagt, ikke løbet/.test(fri.x), `the day before: the note about Thursday's 4 km is still there (${(fri.x.match(/I går:[^.]*\./) || [""])[0]})`);
  const en = await today("2027-01-30T07:00:00", "en");
  ok(!/Yesterday:/.test(en.x) && /Race day/i.test(en.x), "English race day: no note about yesterday");
}
done();
