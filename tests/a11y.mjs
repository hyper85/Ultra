/* Accessibility basics found by an axe-core run: every chart has a name, the questionnaire is the page's main region
   with a real progress bar, and the version line under Indstillinger is readable (contrast ≥ 4.5:1). node tests/a11y.mjs */
import { openApp, fresh, check } from "./seed.mjs";
const { ok, done } = check();
const contrast = () => {
  const rgb = (c) => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bg = (el) => { while (el) { const c = getComputedStyle(el).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; el = el.parentElement; } return "rgb(255,255,255)"; };
  return (el) => { const st = getComputedStyle(el); const fg = rgb(st.color); const op = +st.opacity; const b = rgb(bg(el)); const mix = fg.map((v, i) => v * op + b[i] * (1 - op)); const [L1, L2] = [lum(mix), lum(b)].sort((x, y) => y - x); return (L1 + 0.05) / (L2 + 0.05); };
};
{
  const { browser, page, errors } = await openApp({ lang: "da", patch: { wellness: Object.fromEntries(Array.from({ length: 10 }, (_, k) => [`2026-09-${String(20 + k).padStart(2, "0")}`, { hr: 50, sleep: 7 }])) } });
  await page.locator('[data-tab="overblik"]').click(); await page.waitForTimeout(500);
  const unnamed = await page.evaluate(() => [...document.querySelectorAll("svg[role=img]")].filter((s) => !(s.getAttribute("aria-label") || s.querySelector("title"))).length);
  const n = await page.locator("svg[role=img]").count();
  ok(n >= 3 && unnamed === 0, `every chart has a name (${n} charts)`);
  await page.locator('[data-tab="more"]').click(); await page.waitForTimeout(400);
  const ratio = await page.locator("main p.foot span").last().evaluate((el, f) => new Function(`return (${f})()`)()(el), contrast.toString());
  ok(ratio >= 4.5, `the version line under Indstillinger has contrast ${ratio.toFixed(2)}:1`);
  ok(errors.length === 0, `no errors ${errors.join(";")}`);
  await browser.close();
}
{
  const { browser, page } = await fresh({ lang: "da" });
  const bar = page.locator("main.ob [role=progressbar]");
  ok(await page.locator("main.ob").count() === 1 && await bar.count() === 1 && await bar.getAttribute("aria-valuenow") === "1" && +(await bar.getAttribute("aria-valuemax")) >= 5 && /Trin 1 af/.test(await bar.getAttribute("aria-label")), "the questionnaire is the main region, with a progress bar (step 1 of n)");
  await browser.close();
}
done();
