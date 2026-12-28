/* Weekly scan 28 December. node tests/scan-1228.mjs
   - ACWR was written with toFixed, so Danish screens said "ACWR 0.11" next to "søvn 6,4 t" and "ACWR 0,65" in the
     Dagsform card. ACWR now follows the reader's language everywhere: 0,11 in Danish, 0.11 in English */
import { openApp, check } from "./seed.mjs";
const { ok, done } = check();
const L = { "2026-11-30": { km: 58, rpe: 6 }, "2026-12-07": { km: 44, rpe: 4 }, "2026-12-14": { km: 62, rpe: 6 }, "2026-12-21": { km: 12, rpe: 3 } };
for (const lang of ["da", "en"]) {
  const { browser, page, errors } = await openApp({ lang, at: "2026-12-28T09:00:00", logPatch: L });
  const today = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  const recap = (today.match(/(Sidste uge|Last week):.*?ACWR \d[.,]\d\d/) || [""])[0];
  await page.locator("nav.tabbar button").nth(2).click(); await page.waitForTimeout(500);
  const v = (await page.locator(".tiles .tile", { has: page.locator("small", { hasText: "ACWR" }) }).first().locator("b").innerText()).replace(/^~/, "").trim();
  const sep = lang === "da" ? "," : ".";
  ok(/ACWR \d[.,]\d\d/.test(recap) && recap.includes(`ACWR 0${sep}`), `${lang}: the recap writes ACWR with "${sep}" (${recap})`);
  ok(v.includes(sep) && !v.includes(sep === "," ? "." : ","), `${lang}: the ACWR tile writes ${v}`);
  ok(errors.length === 0, `${lang}: no errors ${errors.join(";")}`);
  await browser.close();
}
done();
