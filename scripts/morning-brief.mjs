/* Morning brief: what the app shows on I dag, as an e-mail. node scripts/morning-brief.mjs data.json out.html
   data.json = { profile, log, activities } (the runner's row from Supabase; recent weeks are enough).
   The app itself computes the day – the coach plan, the +25 % cap, the coach advice, Dagsform, Syg – so the e-mail
   never disagrees with the app: the script builds the app, opens I dag in a headless browser with the data in
   localStorage at today's date (Europe/Copenhagen), reads the screen and writes a small HTML e-mail.
   Prints a JSON summary { subject, text } on stdout. Nothing is sent from here. */
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from "node:fs";
import { execSync, spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const [, , dataPath, outPath] = process.argv;
if (!dataPath || !outPath) { console.error("usage: node scripts/morning-brief.mjs data.json out.html"); process.exit(2); }
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(dataPath, "utf8"));
const { chromium } = await import(existsSync("/opt/node22/lib/node_modules/playwright/index.mjs") ? "/opt/node22/lib/node_modules/playwright/index.mjs" : "playwright");

const out = mkdtempSync(join(tmpdir(), "brief-"));
execSync(`npx vite build --outDir "${out}" --emptyOutDir`, { cwd: root, stdio: "ignore", env: { ...process.env, VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "" } });
const port = 4190 + Math.floor(Math.random() * 50);
const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort", "--outDir", out], { cwd: root, stdio: "ignore", detached: true });
const url = `http://localhost:${port}/`;
for (let i = 0; i < 40; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Europe/Copenhagen", serviceWorkers: "block" });
  await ctx.addInitScript((d) => {
    localStorage.setItem("ultraplan-profile", JSON.stringify({ ...d.profile, onboarded: true }));
    localStorage.setItem("ultraplan-log", JSON.stringify(d.log || {}));
    localStorage.setItem("ultraplan-activities", JSON.stringify(d.activities || {}));
    localStorage.setItem("ultraplan-lang", "da");
  }, data);
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  await page.locator("nav.tabbar").waitFor({ timeout: 15000 });
  await page.addStyleTag({ content: "main .today-kind { text-transform: none !important; }" }); // the mail names the session as it is written
  const brief = await page.evaluate(() => {
    // innerText needs layout, so it is read on the live element; the lines of buttons, fields and chips are dropped.
    const clean = (el) => { if (!el) return ""; const skip = new Set([...el.querySelectorAll("button, input, textarea, select, .rpe-chips, .quick-rpe, .weekfields, .sick-actions")].flatMap((x) => (x.innerText || x.value || "").split("\n")).map((s) => s.trim()).filter(Boolean)); return el.innerText.split("\n").map((s) => s.trim()).filter((s) => s && !skip.has(s)).join("\n"); };
    const lines = (el) => clean(el).split("\n").map((s) => s.trim()).filter(Boolean);
    const head = document.querySelector(".today-head");
    const days = [...document.querySelectorAll(".week-panel .thisweek > *, .week-panel .days > *")].map((d) => d.innerText.replace(/\s+/g, " ").trim()).filter(Boolean);
    return {
      date: head?.querySelector("h1, h2, .today-date, b")?.innerText?.trim() || lines(head)[0] || "",
      chips: [...document.querySelectorAll(".week-panel .meta-chip, .today-head .meta-chip")].map((c) => c.innerText.trim()),
      readiness: lines(document.querySelector("#readiness summary")),
      advice: [...document.querySelectorAll("main .advice")].map((a) => clean(a).replace(/\s+/g, " ")).filter((x) => x && !/Ny udgave/.test(x)),
      card: lines(document.querySelector("main .today")),
      week: lines(document.querySelector(".week-panel .panel-head")).join(" "),
      days,
      food: lines(document.querySelector(".nut-card summary, .nutrition summary, .food summary")).join(" "),
      race: document.querySelector(".topbar-race")?.innerText.replace(/\s+/g, " ").trim() || "",
    };
  });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const kind = brief.card[0] || "I dag";
  const kmLine = brief.card.find((l) => /^\d+([.,]\d+)?\s*(km)?$/.test(l)); const km = kmLine ? kmLine.replace(/\s*km$/, "") : null;
  const subject = `Ultraplan ${brief.date ? `· ${brief.date.split(" ").slice(0, 3).join(" ")} ` : ""}· ${kind}${km ? ` ${km} km` : ""}`;
  const block = (title, body) => body ? `<tr><td style="padding:14px 20px;border-top:1px solid #2a2a2a"><div style="font:600 12px/1.4 system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#9a9a9a;margin-bottom:6px">${esc(title)}</div>${body}</td></tr>` : "";
  const p = (s, style = "") => `<p style="margin:0 0 6px;font:15px/1.45 system-ui,sans-serif;color:#f5f5f5;${style}">${esc(s)}</p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#0b0b0b"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0b0b"><tr><td align="center" style="padding:16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#161616;border-radius:16px;overflow:hidden">
<tr><td style="padding:18px 20px 8px"><div style="font:800 20px/1 system-ui,sans-serif;letter-spacing:.04em;color:#f5f5f5">ULTRAPLAN</div>
<div style="font:14px/1.4 system-ui,sans-serif;color:#9a9a9a;margin-top:6px">${esc([brief.date, ...brief.chips, brief.race].filter(Boolean).join(" · "))}</div></td></tr>
${block("I dag", `<div style="font:700 15px/1.3 system-ui,sans-serif;color:#f5f5f5">${esc(kind)}</div>${km ? `<div style="font:800 44px/1.1 system-ui,sans-serif;color:#d7ff3a">${esc(km)} <span style="font-size:18px;color:#9a9a9a">km</span></div>` : ""}${brief.card.slice(1).filter((l) => l !== kmLine && l !== "km").map((l) => p(l)).join("")}`)}
${block("Dagsform", brief.readiness.length ? p(brief.readiness.join(" · ")) : "")}
${block("Ugen", (brief.week ? p(brief.week, "font-weight:600") : "") + (brief.days.length ? p(brief.days.join(" · "), "color:#c8c8c8;font-size:14px") : ""))}
${block("Råd", brief.advice.map((a) => p(a)).join(""))}
${block("Kost", brief.food ? p(brief.food) : "")}
<tr><td style="padding:14px 20px 18px;border-top:1px solid #2a2a2a;font:12px/1.4 system-ui,sans-serif;color:#9a9a9a">Fra dine tal i Ultraplan, som de lå i skyen i morges. Åbn appen for at hente nye ture fra uret.</td></tr>
</table></td></tr></table></body></html>`;
  writeFileSync(outPath, html);
  const text = [brief.date, ...brief.chips, "", kind + (km ? ` ${km} km` : ""), ...brief.card.slice(1).filter((l) => l !== kmLine && l !== "km"), "", brief.readiness.join(" · "), brief.week, brief.days.join(" · "), "", ...brief.advice].filter((x, i, a) => x !== "" || a[i - 1] !== "").join("\n");
  console.log(JSON.stringify({ subject, text }));
} finally {
  await browser.close();
  try { process.kill(-server.pid); } catch { /* gone */ }
}
