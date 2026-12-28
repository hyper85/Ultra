/* The morning brief (scripts/morning-brief.mjs) reads I dag from the app itself and writes an HTML e-mail.
   Synthetic runner, the real clock: the subject names today's session, the e-mail carries the card, the week and the
   advice, and no button text. node tests/morning-brief.mjs */
import { check, base, log, acts } from "./seed.mjs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { ok, done } = check();
const dir = mkdtempSync(join(tmpdir(), "brief-test-"));
writeFileSync(join(dir, "data.json"), JSON.stringify({ profile: { ...base, coachMode: false, mode: "fitness", raceDate: "", raceKm: "", raceName: "", startDate: "2026-11-02" }, log, activities: acts }));
const out = JSON.parse(execFileSync("node", ["scripts/morning-brief.mjs", join(dir, "data.json"), join(dir, "brief.html")], { encoding: "utf8", timeout: 120000 }));
const html = readFileSync(join(dir, "brief.html"), "utf8");
ok(/^Ultraplan · \S+ \d{1,2}\. \S+ · (Rolig tur|Hård session|Lang tur|Back-to-back|Hvile|Styrke [A-F])/.test(out.subject), `the subject names the day and today's session (${out.subject})`);
ok(/<!doctype html>/i.test(html) && /ULTRAPLAN/.test(html) && /UGEN|Ugen/.test(html) && /Uge \d+/.test(out.text), "the e-mail has the header, the session and the week");
ok(!/Log dagens tur|Log et pas|Syg\? Sæt planen på pause|Send til træner|Del ugen/.test(out.text + html), "no button text in the e-mail");
ok(!/<script/i.test(html) && html.length < 20000, `plain, small HTML (${html.length} bytes)`);
done();
