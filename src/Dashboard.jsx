import { ymd, parseLocal, addDays, kind, restingHRSeries, weekEffort } from "./import.js";
import { watchHistory, hrZoneWeeks } from "./insights.js";
import { aerobicEfficiency, fmtPace, AE } from "./aerobic.js";
import { predictFinish, fmtTime, stopMin } from "./race.js";
import { t, tn, locale, getLang } from "./i18n.js";
import { COACH_DA } from "./coachplan.js";
import { hrAt, karvonen } from "./hr.js";
import { climbSince, floorsSince } from "./floors.js";
import { records, equivalents, fmtRaceTime } from "./records.js";
import { liftProgress } from "./lifts.js";
import { fmtKg } from "./Strength.jsx";
import { GROUPS, SCHEMAS, findSport } from "./sports.js";
import { groupsIn, mmss, sportRecords, weeklyMinutes } from "./workouts.js";
import { useState } from "react";

/* Fremgang → Overblik: the runner's numbers on one screen (App.jsx renders the title and the Overblik · Log segment
   above). One grid of stat tiles (the ACWR tile scrolls to its chart), then the pictures: weekly km against the plan,
   ACWR over time, pace on easy runs, months from the watch, and sleep / resting heart rate when the log has them.
   Inline SVG, one accent for "you", muted for the plan, the app's green/amber/red for the ACWR states. */

const r1 = (x) => Math.round(x * 10) / 10;
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const acwrClass = (v) => (v == null ? "" : v > 1.5 ? "bad" : v > 1.3 ? "warn" : v >= 0.8 ? "good" : "low");
// The fitness categories as the engine names them (Danish); shown through t().
const CATS = ["Meget lav", "Lav", "Middel", "God", "Fremragende", "Elite"];

const exLabel = (name) => (getLang() === "da" && COACH_DA[name.toLowerCase()]) || t(name);
/* Minutes in training per week, stacked by sport: everything the runner does, not only the kilometres. */
function SportTime({ acts, today, custom }) {
  const rows = weeklyMinutes(acts, { today, weeks: 6, custom }); if (!rows.some((r) => r.total > 0)) return null;
  const max = Math.max(...rows.map((r) => r.total)); const groups = groupsIn(rows);
  const h = (m) => (m >= 60 ? t("{h} t", { h: (Math.round((m / 60) * 10) / 10).toLocaleString(locale()) }) : `${m} min`);
  return (
    <div className="panel" id="sport-time">
      <div className="row-between"><h2 style={{ margin: 0 }}>{t("Træningstid pr. uge")}</h2><span className="muted">{t("al sport")}</span></div>
      <div className="sp-bars" role="img" aria-label={`${t("Træningstid pr. uge")}: ${rows.map((r) => h(r.total)).join(", ")}`}>
        {rows.map((r) => <div key={r.key} title={groups.filter(([g]) => r.by[g]).map(([g, l]) => `${t(l)} ${h(r.by[g])}`).join(" · ")}><b>{r.total ? h(r.total) : "–"}</b><div className="sp-stack">{GROUPS.filter(([g]) => r.by[g] > 0).map(([g]) => <i key={g} style={{ height: `${Math.round((r.by[g] / max) * 108)}px`, background: `var(--sp-${g})` }} />)}</div><small>{parseLocal(r.key).toLocaleDateString(locale(), { day: "numeric", month: "numeric" })}</small></div>)}
      </div>
      <div className="sp-legend">{groups.map(([g, l]) => <span key={g}><i style={{ background: `var(--sp-${g})` }} aria-hidden="true" />{t(l)}</span>)}</div>
    </div>
  );
}
/* One exercise over time (kilos per session), with a chip per exercise that has at least two sessions. */
function ExerciseProgress({ lifts }) {
  const rows = liftProgress(lifts).slice(0, 12); const [pick, setPick] = useState(null); if (!rows.length) return null;
  const r = rows.find((x) => x.name === pick) || rows[0]; const pts = lifts[r.name]; const kg = pts.map(([, k]) => k); const lo = Math.min(...kg), hi = Math.max(...kg), W = 326, H = 84;
  const T = pts.map(([d]) => parseLocal(d).getTime()); const span = T[T.length - 1] - T[0] || 1; const xy = kg.map((k, i) => [6 + ((T[i] - T[0]) / span) * (W - 16), hi === lo ? H / 2 : 10 + (1 - (k - lo) / (hi - lo)) * (H - 24)]);
  return (
    <div className="panel" id="exercise">
      <div className="ex-prog"><div><h2>{exLabel(r.name)}</h2><small>{t("{n} pas siden {d}", { n: r.n, d: parseLocal(pts[0][0]).toLocaleDateString(locale(), { day: "numeric", month: "short" }) })}</small></div><div><b>{fmtKg(r.latest)} kg</b><small className={r.change > 0 ? "up" : ""}>{r.change > 0 ? t("{kg} kg mere", { kg: fmtKg(r.change) }) : r.change < 0 ? t("{kg} kg mindre", { kg: fmtKg(-r.change) }) : t("samme vægt")}</small></div></div>
      <svg className="ex-line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("{name}: fra {a} til {b} kg over {n} pas", { name: exLabel(r.name), a: fmtKg(r.first), b: fmtKg(r.latest), n: r.n })}>
        <path d={`M0 ${H - 2}h${W}`} stroke="#2e2f2a" /><path d={`M${xy.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}`} fill="none" stroke="var(--sp-strength)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /><circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r="5" fill="var(--volt)" />
      </svg>
      {rows.length > 1 && <div className="chips" role="group" aria-label={t("Vælg øvelse")}>{rows.map((x) => <button type="button" key={x.name} className={x.name === r.name ? "on" : ""} aria-pressed={x.name === r.name} onClick={() => setPick(x.name)}>{exLabel(x.name)}</button>)}</div>}
    </div>
  );
}
/* The best of every sport that is not running (those are under Rekorder already). */
function SportRecords({ acts, custom }) {
  const best = {}; for (const r of sportRecords(acts, custom)) { if (!best[r.sport] || (r.what === "kg" && best[r.sport].what !== "kg") || r.what === "p100") best[r.sport] = r; }
  const rows = Object.values(best).slice(0, 8); if (!rows.length) return null;
  const val = (r) => r.what === "kg" ? `${fmtKg(r.value)} kg` : r.what === "rounds" ? tn(r.value, SCHEMAS.rounds.one, SCHEMAS.rounds.many) : r.what === "p100" ? mmss(r.value) : r.what === "km" ? `${r.value.toLocaleString(locale())} km` : `${r.value} min`;
  const sub = (r) => r.what === "kg" ? exLabel(r.name) : r.what === "rounds" ? t("flest i ét pas") : r.what === "p100" ? t("bedste 100 m") : r.what === "km" ? t("længste") : t("længste pas");
  return (
    <div className="panel" id="sport-records"><h2 style={{ margin: 0 }}>{t("Rekorder i din sport")}</h2>
      <div className="sport-records">{rows.map((r) => { const sp = findSport(r.sport, custom); return <div key={r.sport}><span style={{ color: `var(--sp-${sp.g})` }}>{sp.custom ? sp.n : t(sp.n)}</span><b>{val(r)}</b><small>{sub(r)}, {parseLocal(r.day).toLocaleDateString(locale(), { day: "numeric", month: "short" })}</small></div>; })}</div>
    </div>
  );
}

/* Grouped bars: plan (muted) and ran (accent) per week. */
function Bars({ rows, height = 150, cur }) {
  const W = 640, H = height, padL = 30, padB = 22, padT = 8;
  const max = Math.max(10, ...rows.flatMap((r) => [r.plan || 0, r.ran || 0]));
  const iw = (W - padL) / rows.length, bw = Math.max(3, iw * 0.34);
  const y = (v) => padT + (H - padB - padT) * (1 - v / max);
  const ticks = [0, Math.round(max / 2), Math.round(max)];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Km pr. uge, plan og løbet")}>
      {ticks.map((v) => <g key={v}><line x1={padL} x2={W} y1={y(v)} y2={y(v)} className="grid" /><text x={padL - 6} y={y(v) + 4} className="tick" textAnchor="end">{v}</text></g>)}
      {rows.map((r, i) => {
        const x = padL + i * iw + (iw - 2 * bw - 2) / 2;
        return (
          <g key={r.key}>
            {r.plan > 0 && <rect x={x} y={y(r.plan)} width={bw} height={H - padB - y(r.plan)} className="bar plan" />}
            {r.ran > 0 && <rect x={x + bw + 2} y={y(r.ran)} width={bw} height={H - padB - y(r.ran)} className={`bar ran ${r.key === cur ? "cur" : ""}`} />}
            {(i % Math.ceil(rows.length / 8) === 0 || r.key === cur) && <text x={x + bw + 1} y={H - 6} className={`tick ${r.key === cur ? "cur" : ""}`} textAnchor="middle">{r.label}</text>}
            {r.deload && <circle cx={x + bw + 1} cy={H - padB + 4} r={2} className="dot" />}
          </g>
        );
      })}
    </svg>
  );
}

/* Run minutes per week, stacked by the zone of each run's average heart rate: easy at the base, hard on top. One hue,
   light to bright (brighter = harder), a 2 px gap between segments, a hover title per week, a legend above. */
const ZONES = [["easy", "Rolig · Z1–Z2"], ["mid", "Z3"], ["hard", "Z4–Z5"]];
function ZoneBars({ rows, height = 230, cur }) {
  const W = 640, H = height, padL = 34, padB = 22, padT = 8, gap = 2;
  const tot = (r) => r.easy + r.mid + r.hard;
  const max = Math.ceil(Math.max(60, ...rows.map(tot)) / 60) * 60; // whole hours on the axis
  const iw = (W - padL) / rows.length, bw = Math.max(4, iw * 0.56);
  const y = (v) => padT + (H - padB - padT) * (1 - v / max);
  const ticks = [0, Math.round(max / 2), Math.round(max)];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Løbeminutter pr. uge efter pulszone")}>
      {ticks.map((v) => <g key={v}><line x1={padL} x2={W} y1={y(v)} y2={y(v)} className="grid" /><text x={padL - 6} y={y(v) + 4} className="tick" textAnchor="end">{v}</text></g>)}
      {rows.map((r, i) => {
        const x = padL + i * iw + (iw - bw) / 2; let base = 0;
        const segs = ZONES.map(([z]) => { const v = r[z]; const s = { z, y0: base, y1: base + v }; base += v; return s; }).filter((s) => s.y1 > s.y0);
        return (
          <g key={r.key} className="zbar">
            <title>{`${r.label}: ${ZONES.map(([z, n]) => `${t(n)} ${r[z]} min`).join(" · ")}${r.none ? ` · ${t("uden puls")} ${r.none} min` : ""}`}</title>
            <rect x={padL + i * iw} y={padT} width={iw} height={H - padB - padT} className="hit" />
            {segs.map((s, k) => { const top = y(s.y1), bot = y(s.y0) - (k > 0 ? gap : 0); return bot - top > 0.5 ? <rect key={s.z} x={x} y={top} width={bw} height={bot - top} className={`zone-${s.z}`} /> : null; })}
            {(i % Math.ceil(rows.length / 8) === 0 || r.key === cur) && <text x={x + bw / 2} y={H - 6} className={`tick ${r.key === cur ? "cur" : ""}`} textAnchor="middle">{r.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/* A line with an optional good band. */
const fmtDay = (d) => parseLocal(d).toLocaleDateString(locale(), { day: "numeric", month: "short" });
function Line({ rows, height = 130, band, color = "accent", format = (v) => v, cur, label }) {
  const W = 640, H = height, padL = 34, padB = 22, padT = 8;
  const vals = rows.map((r) => r.v).filter((v) => v != null);
  if (vals.length < 2) return null;
  let lo = Math.min(...vals, band ? band[0] : Infinity), hi = Math.max(...vals, band ? band[1] : -Infinity);
  if (hi - lo < 0.2) { lo -= 0.2; hi += 0.2; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const iw = (W - padL) / rows.length;
  const x = (i) => padL + i * iw + iw / 2, y = (v) => padT + (H - padB - padT) * (1 - (v - lo) / (hi - lo));
  const pts = rows.map((r, i) => (r.v == null ? null : `${x(i)},${y(r.v)}`));
  const d = pts.reduce((acc, p, i) => (p == null ? acc : acc + (acc && pts[i - 1] != null ? " L" : " M") + p), "");
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {band && <rect x={padL} y={y(band[1])} width={W - padL} height={y(band[0]) - y(band[1])} className="band" />}
      {[lo + pad, hi - pad].map((v) => <g key={v}><line x1={padL} x2={W} y1={y(v)} y2={y(v)} className="grid" /><text x={padL - 6} y={y(v) + 4} className="tick" textAnchor="end">{format(r1(v))}</text></g>)}
      <path d={d.trim()} className={`line ${color}`} />
      {rows.map((r, i) => r.v != null && <circle key={r.key} cx={x(i)} cy={y(r.v)} r={r.key === cur ? 4 : 2.5} className={`pt ${color} ${r.cls || ""} ${r.key === cur ? "cur" : ""}`} />)}
      {rows.map((r, i) => (i % Math.ceil(rows.length / 8) === 0 || r.key === cur) && <text key={"t" + r.key} x={x(i)} y={H - 6} className={`tick ${r.key === cur ? "cur" : ""}`} textAnchor="middle">{r.label}</text>)}
    </svg>
  );
}

const Tile = ({ label, value, unit, sub, cls = "", onClick, title }) => (
  <div className={`tile ${cls}`} title={title} {...(onClick ? { role: "button", tabIndex: 0, onClick, onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } } } : {})}><small>{label}</small><b>{value}{unit && <span>{unit}</span>}</b>{sub && <small className="sub">{sub}</small>}</div>
);


/* Pace of easy runs over time: dots per run, a straight trend line; faster is up. */
function PaceTrend({ ae }) {
  const W = 360, H = 170, padL = 38, padB = 22, padT = 10, padR = 8; // narrow viewBox so the labels stay readable on a phone
  const runs = ae.runs; const first = new Date(runs[0].day).getTime(); const last = new Date(runs[runs.length - 1].day).getTime();
  const span = Math.max(1, (last - first) / 86400000);
  const ps = runs.map((r) => r.pace); const lo = Math.min(...ps) - 0.1, hi = Math.max(...ps) + 0.1;
  const x = (day) => padL + (W - padL - padR) * (((new Date(day).getTime() - first) / 86400000) / span);
  const y = (pace) => padT + (H - padB - padT) * ((pace - lo) / Math.max(0.2, hi - lo)); // slower is lower on the chart
  const ticks = [lo + 0.1, (lo + hi) / 2, hi - 0.1];
  const tr = ae.trend; const ty = (d) => tr.a + tr.b * d;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Tempo på rolige ture over tid")}>
      {ticks.map((v) => <g key={v}><line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} className="grid" /><text x={padL - 6} y={y(v) + 4} className="tick" textAnchor="end">{fmtPace(v)}</text></g>)}
      {tr && <line x1={x(runs[0].day)} x2={x(runs[runs.length - 1].day)} y1={y(ty(0))} y2={y(ty(span))} className="line trend" />}
      {runs.map((r) => <circle key={r.day + r.km} cx={x(r.day)} cy={y(r.pace)} r={4} className="pt ae"><title>{`${r.day} · ${r.km} km · ${fmtPace(r.pace)}/km · ${t("puls")} ${r.hr}`}</title></circle>)}
      <text x={padL} y={H - 6} className="tick">{runs[0].day.slice(5)}</text>
      <text x={W - padR} y={H - 6} className="tick" textAnchor="end">{runs[runs.length - 1].day.slice(5)}</text>
    </svg>
  );
}

export default function Dashboard({ hasRace = true, strengthWeek = null, plan, cur, log, acts, p, acwrFor, insights, liftDays = [], todayKey, includeHikes, fitness, onRaceDay, maxHR }) {
  const counted = (a) => { const k = kind(a.type); return k === "run" || (includeHikes && k === "hike"); };
  const runs = Object.values(acts).filter(counted);
  const curLog = log[cur.key] || {};
  // A new user (no runs, nothing logged) gets one tile and a short "what comes here" list instead of five dashes.
  const isNew = runs.length === 0 && !Object.values(log || {}).some((l) => l?.km > 0);
  // The fitness age needs something measured: VO2 max from the watch, or at least five runs with heart rate. From the
  // two profile numbers alone (resting HR and a max HR that is usually the age formula) it told every new user with a
  // low resting HR "under 20, elite" before they had logged a single run.
  const fitnessBased = !!fitness?.measured || runs.filter((a) => a.hr > 0).length >= 5;
  const upTo = plan.rows.filter((r) => r.key <= cur.key);
  const weekLabel = (r) => t("U{i}", { i: r.i });
  const shown = upTo.slice(-16).map((r) => ({ key: r.key, label: weekLabel(r), plan: r.km, ran: log[r.key]?.km || 0, deload: r.deload, acwr: acwrFor(r.key)?.v ?? null }));
  const done = upTo.filter((r) => r.key < cur.key);
  // Walks and hikes counted as km (the "Tæl vandring og gang med" switch) are named on the plan-so-far tile.
  const hikeKmDone = includeHikes && done.length ? Object.values(acts).filter((a) => kind(a.type) === "hike" && a.day >= done[0].key && a.day < cur.key).reduce((s, a) => s + (a.km || 0), 0) : 0;
  const last4 = done.slice(-4).map((r) => log[r.key]?.km).filter((v) => v > 0);
  // km-effort (km + climb on runs / 100) beside the plain km, only when the climb makes a difference
  const eff4 = done.slice(-4).filter((r) => log[r.key]?.km > 0).map((r) => weekEffort(log[r.key]));
  const effNote = (e, km, per = "") => (e != null && Math.round(e) !== Math.round(km) ? `${t("{n} km-effort", { n: Math.round(e) })}${per} · ` : "");
  const curEff = effNote(weekEffort(curLog), +curLog.km || 0);
  const todayStr = ymd(new Date()); // today's date – todayKey is this week's Monday
  const d28 = ymd(addDays(parseLocal(todayStr), -27)); // 28 days including today
  const recent = runs.filter((a) => a.day >= d28);
  const longest = recent.length ? r1(Math.max(...recent.map((a) => a.km))) : null;
  const acwr = acwrFor(cur.key);
  const planKmToDate = done.reduce((s, r) => s + r.km, 0), ranToDate = done.reduce((s, r) => s + (log[r.key]?.km || 0), 0);
  const rated = done.filter((r) => r.km > 0);
  const hit = rated.filter((r) => (log[r.key]?.km || 0) >= r.km * 0.85 && (log[r.key]?.km || 0) <= r.km * 1.2).length;
  const over = rated.filter((r) => (log[r.key]?.km || 0) > r.km * 1.2).length, under = rated.length - hit - over;
  // ACWR is judged on completed weeks; the week in progress is provisional until most of it is run.
  const lastDone = done[done.length - 1];
  const acwrLast = lastDone ? acwrFor(lastDone.key) : null;
  const weekYoung = (curLog.km || 0) < (cur.km || 1) * 0.6;
  const series = (field, weeks = 12) => plan.rows.filter((r) => r.key <= cur.key).slice(-weeks).map((r) => ({ key: r.key, label: weekLabel(r), v: log[r.key]?.[field] != null && log[r.key]?.[field] !== "" ? +log[r.key][field] : null }));
  const sleep = series("sleep"), hr = series("hr"), wt = series("wt"), vo2 = series("vo2");
  const latest = (rows) => [...rows].reverse().find((r) => r.v != null)?.v ?? null;
  const avg = (rows) => { const v = rows.map((r) => r.v).filter((x) => x != null); return v.length ? r1(mean(v)) : null; };
  const hist = watchHistory(acts, { includeHikes, months: 12 });
  const monthly = hist.måneder.map((m) => ({ key: m.måned, label: m.måned.slice(5) + "/" + m.måned.slice(2, 4), plan: 0, ran: m.km }));
  const loadRows = shown.map((r) => ({ key: r.key, label: r.label, v: r.acwr, cls: acwrClass(r.acwr) }));
  const pct = cur.km ? Math.min(999, Math.round(((curLog.km || 0) / cur.km) * 100)) : null;
  const est = fitness?.measured ? ` ${t("(målt)")}` : ` ${t("(anslået)")}`;
  const category = fitness ? t(fitness.category) : "";
  return (
    <>
      <SportTime acts={acts} today={todayStr} custom={p.sports} />
      <div className="tiles">
        {strengthWeek ? <Tile label={t("Denne uge")} value={strengthWeek.done} unit={` / ${tn(strengthWeek.n, "1 styrkepas", "{n} styrkepas")}`} sub={t("uge {i}", { i: cur.i })} />
          : <Tile label={t("Denne uge")} value={curLog.km || 0} unit={` / ${cur.km} km`} title={curEff ? t("100 højdemeter ≈ 1 km fladt") : undefined} sub={curEff + (plan.rolling ? (pct != null ? t("{pct} % af planen · uge {i}", { pct, i: cur.i }) : t("uge {i}", { i: cur.i })) : pct != null ? t("{pct} % af planen · uge {i} af {n}", { pct, i: cur.i, n: plan.weeks }) : t("uge {i} af {n}", { i: cur.i, n: plan.weeks }))} />}
        {!isNew && <>
        <Tile label={t("Snit sidste 4 uger")} value={last4.length ? Math.round(mean(last4)) : "–"} unit={` ${t("km/uge")}`} title={last4.length && effNote(mean(eff4), mean(last4)) ? t("100 højdemeter ≈ 1 km fladt") : undefined} sub={last4.length ? effNote(mean(eff4), mean(last4), t("/uge")) + tn(last4.length, "1 uge med data", "{n} uger med data") : t("log en uge først")} />
        {(() => { const a = weekYoung && acwrLast ? acwrLast : acwr; const label = weekYoung && acwrLast ? t("ACWR, uge {i}", { i: lastDone.i }) : t("ACWR nu"); const rec = cur.recovery; const verdict = a ? (a.v > 1.5 && rec ? t("Højt, men ventet efter {name}", { name: rec.after }) : a.v > 1.5 ? t("Rødt: skær ned, ingen hårde pas") : a.v > 1.3 ? t("Gult: hold igen") : a.v >= 0.8 ? t("Grønt: belastningen passer") : t("Lavt: der er plads")) + (a.est ? ` · ${t("estimat")}` : "") : t("kommer, når ugen har km og RPE"); return (
          <Tile onClick={loadRows.filter((r) => r.v != null).length >= 2 ? () => document.getElementById("chart-acwr")?.scrollIntoView({ behavior: "smooth", block: "start" }) : undefined} title={loadRows.filter((r) => r.v != null).length >= 2 ? t("Se grafen") : undefined} label={label} value={a ? a.v.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "–"} sub={weekYoung && acwrLast ? `${verdict} · ${t("denne uge er i gang")}` : verdict} cls={a && a.v > 1.5 && rec ? "warn" : acwrClass(a?.v)} />); })()}
        <Tile label={t("Længste tur, 4 uger")} value={longest ?? "–"} unit=" km" sub={recent.length ? tn(recent.length, "1 tur · {per} pr. uge", "{n} ture · {per} pr. uge", { per: r1(recent.length / 4).toLocaleString(locale()) }) : t("ingen ture i loggen")} />
        {(() => { const { total: v28, stairs } = climbSince(acts, { from: d28, to: todayStr, counts: (x) => runs.includes(x) }); const k28 = recent.reduce((a, x) => a + x.km, 0); const race = p.raceKm > 0 && p.raceVert > 0 ? Math.round(p.raceVert / p.raceKm) : null; const mine = k28 > 0 ? Math.round(v28 / k28) : null; return v28 > 0 ? <Tile label={t("Højdemeter, 4 uger")} value={v28.toLocaleString(locale())} unit=" m+" sub={[mine == null ? null : race ? t("{mine} m/km · løbet kræver {race} m/km", { mine, race }) : t("{mine} m/km", { mine }), stairs ? t("heraf {m} m på trapper", { m: stairs.toLocaleString(locale()) }) : null].filter(Boolean).join(" · ")} cls={race && mine != null ? (mine >= race * 0.6 ? "good" : mine >= race * 0.3 ? "warn" : "bad") : ""} /> : null; })()}
        {(() => { const f = floorsSince(acts, d28); return f.n ? <Tile label={t("Etager, 4 uger")} value={f.floors.toLocaleString(locale())} sub={`${t("Ca. {m} m op", { m: f.climb.toLocaleString(locale()) })} · ${tn(f.n, "1 pas", "{n} pas")}`} /> : null; })()}
        {!strengthWeek && <Tile label={t("Planen indtil nu")} value={done.length ? `${Math.round((ranToDate / Math.max(1, planKmToDate)) * 100)} %` : "–"} sub={done.length ? t("{ran} af {plan} km i alt · uge for uge: {hit} på planen", { ran: Math.round(ranToDate), plan: Math.round(planKmToDate), hit }) + (over ? t(", {n} over", { n: over }) : "") + (under ? t(", {n} under", { n: under }) : "") + (hikeKmDone >= 5 ? t(" · heraf {km} km gang", { km: Math.round(hikeKmDone) }) : "") : t("første uge er i gang")} cls={rated.length && hit === 0 && over > 0 ? "warn" : ""} />}
        {hasRace && p.raceKm > 0 && (() => { const pace = insights.summary.racePaceMinKm; const basis = insights.summary.racePaceBasis; const min = predictFinish({ km: p.raceKm, vert: p.raceVert || 0, easyPaceMinKm: pace, level: p.level || 2 }); return (
          <Tile label={t("Prognose")} value={fmtTime(min)} sub={`${p.raceGoal ? t("dit mål {goal} · ", { goal: p.raceGoal }) : ""}${stopMin(+p.raceKm) ? t("inkl. ca. {n} min i depoter · ", { n: stopMin(+p.raceKm) }) : ""}${basis?.kind === "long" ? t("ud fra dine {n} lange ture de sidste 8 uger", { n: basis.n }) : pace ? (insights.summary.easyPaceEst ? t("ud fra dit tempo (uden puls)") : t("ud fra dit rolige tempo")) : t("standardtempo, indtil loggen har rolige ture")}`} onClick={onRaceDay} title={onRaceDay ? t("Åbn Løbsdag") : undefined} />); })()}
        {fitness && fitnessBased && <Tile label={t("Fitnessalder")} value={fitness.ageFloor ? t("under 25") : fitness.fitnessAge} unit={fitness.ageFloor ? "" : ` ${t("år")}`} title={fitness.ageFloor ? t("Over snittet for 20–29-årige. Tabellen går ikke yngre.") : undefined} sub={t("VO2 max {vo2}{est} · {cat}, bedre end {pct} % på din alder", { vo2: fitness.vo2.toLocaleString(locale()), est, cat: category.toLowerCase(), pct: fitness.percentile })} cls={fitness.percentile >= 50 ? "good" : ""} />}
        {latest(vo2) != null && !fitness?.measured && <Tile label="VO2 max" value={latest(vo2)} sub={t("fra dit ur")} />}
        </>}
      </div>
      {isNew && (
        <div className="panel" id="soon">
          <h2 style={{ margin: 0 }}>{t("Det kommer her")}</h2>
          <ul className="soon">
            {strengthWeek ? <li><b>{t("Når du logger kg")}</b><span>{t("Fremgang pr. øvelse, fra første til seneste vægt.")}</span></li>
              : <li><b>{t("Efter første tur")}</b><span>{t("Ugens km mod planen, din længste tur og dine rekorder.")}</span></li>}
            {!strengthWeek && <li><b>{t("Efter to uger")}</b><span>{t("Belastning (ACWR): viser, om du øger hurtigere, end kroppen kan følge med.")}</span></li>}
            <li><b>{t("Med puls fra uret")}</b><span>{t("Pulszoner, hvilepuls dag for dag og dagsform.")}</span></li>
          </ul>
        </div>
      )}

      <div className="dash-grid">
        {(() => { const rec = records(acts, { includeHikes }); if (rec.n < 3) return null; const eq = equivalents(acts, { today: todayStr }); const yr = (d) => parseLocal(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "2-digit" }); return (
          <div className="panel" id="records">
            <div className="row-between"><h2 style={{ margin: 0 }}>{t("Rekorder")}</h2><span className="muted">{tn(rec.n, "1 tur", "{n} ture")}</span></div>
            <dl className="records">
              <div><dt>{t("Længste tur")}</dt><dd><b>{rec.longest.km} km</b><small>{yr(rec.longest.day)}</small></dd></div>
              <div><dt>{t("Største uge")}</dt><dd><b>{rec.week.km} km</b><small>{t("uge fra {d}", { d: yr(rec.week.key) })}</small></dd></div>
              {rec.vert && <div><dt>{t("Mest stigning")}</dt><dd><b>{rec.vert.m} m+</b><small>{yr(rec.vert.day)}</small></dd></div>}
              {rec.floors && <div><dt>{t("Flest etager")}</dt><dd><b>{rec.floors.n}</b><small>{yr(rec.floors.day)}</small></dd></div>}
              {rec.fastest && <div><dt>{t("Hurtigste tur, 5 km+")}</dt><dd><b>{fmtPace(rec.fastest.pace)}<small>/km</small></b><small>{rec.fastest.km} km · {yr(rec.fastest.day)}</small></dd></div>}
            </dl>
            {eq && <>
              <h3 className="sub" style={{ margin: "14px 0 6px" }}>{t("Det kan du løbe")}</h3>
              <div className="equiv">{eq.rows.map((r) => <div key={r.km}><span className="muted">{r.km === 21.1 ? t("Halvmaraton") : r.km === 42.2 ? t("Maraton") : `${r.km} km`}</span><b>{fmtRaceTime(r.min)}</b><small className="muted">{t("fra {km} km · {d}", { km: r.basis.km, d: fmtDay(r.basis.day) })}</small></div>)}</div>
              <p className="muted" style={{ margin: "8px 0 0" }}>{t("Anslået ud fra dine hurtigste ture det seneste år. Løber du sjældent hurtigt, kan du mere.")}</p>
            </>}
          </div>); })()}
        <ExerciseProgress lifts={p.lifts} />
        <SportRecords acts={acts} custom={p.sports} />
        {shown.some((r) => r.ran > 0) && <div className="panel">
          <div className="row-between"><h2 style={{ margin: 0 }}>{t("Km pr. uge")}</h2><span className="muted"><i className="sw plan" /> {t("plan")} <i className="sw ran" /> {t("løbet km")}</span></div>
          <Bars rows={shown} cur={cur.key} />
        </div>}
        {loadRows.filter((r) => r.v != null).length >= 2 && <div className="panel" id="chart-acwr">
          <div className="row-between"><h2 style={{ margin: 0 }}>ACWR</h2><span className="muted">{t("grønt bånd 0,8–1,3")}</span></div>
          <Line rows={loadRows} band={[0.8, 1.3]} color="acwr" format={(v) => v.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} cur={cur.key} label={t("ACWR pr. uge, grønt bånd 0,8–1,3")} />
        </div>}
        {(() => { const hp = { maxHR, restHR: p.restHR }; const zw = hrZoneWeeks(acts, { ...hp, until: todayStr, weeks: 12, includeHikes }); const withHR = zw.rows.filter((r) => r.easy + r.mid + r.hard > 0); if (withHR.length < 3) return null;
          const byKey = Object.fromEntries(plan.rows.map((r) => [r.key, r])); const rows = zw.rows.map((r) => ({ ...r, label: byKey[r.key] ? weekLabel(byKey[r.key]) : fmtDay(r.key) }));
          const l = zw.last4; const cap = hrAt(0.7, hp); const unknown = zw.rows.reduce((s, r) => s + r.none, 0); return (
          <div className="panel" id="chart-zones">
            <h2 style={{ margin: 0 }}>{t("Pulszoner pr. uge")}</h2>
            <div className="muted legend">{ZONES.map(([z, n]) => <span key={z}><i className={`sw zone-${z}`} /> {t(n)}</span>)}</div>
            {l && <p className={`zone-sum ${l.easy >= 70 ? "good" : l.easy >= 50 ? "warn" : "bad"}`}>{t("Sidste 4 uger: {easy} % roligt, {mid} % Z3, {hard} % Z4–Z5.", l)} {l.easy >= 70 ? t("Godt: det meste er roligt.") : t("Målet er omkring 80 % roligt. Hold de rolige ture under {cap} i puls.", { cap })}</p>}
            <ZoneBars rows={rows} cur={cur.key} />
            <p className="muted">{karvonen(hp) ? t("Minutter løb pr. uge. Hvert løb tæller i zonen for sin gennemsnitspuls. Zonerne er pulsreserve (Karvonen) med hvilepuls {rest} og makspuls {max}: rolig under {cap}, Z3 {cap}–{z4}, Z4–Z5 fra {z4}.", { rest: hp.restHR, max: maxHR, cap, z4: hrAt(0.8, hp) }) : t("Minutter løb pr. uge. Hvert løb tæller i zonen for sin gennemsnitspuls, med makspuls {max}. Rolig er under {cap}, Z3 {cap}–{z4}, Z4–Z5 fra {z4}.", { max: maxHR, cap, z4: hrAt(0.8, hp) })}{unknown > 0 ? " " + t("{n} min løb uden puls er ikke med.", { n: unknown }) : ""}</p>
            <details className="zone-table"><summary>{t("Vis tallene")}</summary>
              <table><thead><tr><th>{t("Uge")}</th>{ZONES.map(([z, n]) => <th key={z} className="num">{t(n)}</th>)}</tr></thead>
                <tbody>{rows.filter((r) => r.easy + r.mid + r.hard + r.none > 0).map((r) => <tr key={r.key}><td>{r.label}</td>{ZONES.map(([z]) => <td key={z} className="num">{r[z]}</td>)}</tr>)}</tbody></table>
            </details>
          </div>); })()}
        {(() => { const ae = aerobicEfficiency(acts); if (!ae.enough) return null; return (
          <div className="panel">
            <div className="row-between"><h2 style={{ margin: 0 }}>{t("Aerob effektivitet")}</h2><span className="muted">{t("rolige ture, puls {lo}–{hi}, min. {km} km", { lo: AE.hrLo, hi: AE.hrHi, km: AE.minKm })}</span></div>
            {ae.enough ? <>
              <div className="ae-compare">
                <div><span className="muted">{t("Tempo ved puls 130, nu")}</span><b>{fmtPace(ae.nowPace)}<small>/km</small></b><small className="muted">{tn(ae.nNow, "1 tur, sidste 4 uger", "{n} ture, sidste 4 uger")}</small></div>
                <div><span className="muted">{t("For 4 uger siden")}</span><b>{fmtPace(ae.thenPace)}<small>/km</small></b><small className="muted">{ae.nThen ? tn(ae.nThen, "1 tur, uge 5–8 tilbage", "{n} ture, uge 5–8 tilbage") : t("ingen ture")}</small></div>
                <div className={ae.deltaSec == null ? "" : ae.deltaSec < 0 ? "good" : ae.deltaSec > 0 ? "bad" : ""}><span className="muted">{t("Forskel")}</span><b>{ae.deltaSec == null ? "–" : `${ae.deltaSec > 0 ? "+" : ""}${ae.deltaSec} s`}</b><small className="muted">{ae.deltaSec == null ? t("for få ture endnu") : ae.deltaSec < 0 ? t("hurtigere ved samme puls") : ae.deltaSec > 0 ? t("langsommere ved samme puls") : t("uændret")}</small></div>
              </div>
              <PaceTrend ae={ae} />
              <p className="muted">{ae.trendPer4w != null ? (ae.trendPer4w < 0 ? t("Trend: {s} s/km hurtigere pr. 4 uger på rolige ture.", { s: -ae.trendPer4w }) : ae.trendPer4w > 0 ? t("Trend: {s} s/km langsommere pr. 4 uger. Træthed, varme eller mere trail kan forklare det.", { s: ae.trendPer4w }) : t("Trend: stabilt tempo.")) : ""}</p>
            </> : null}
          </div>); })()}
        {monthly.length >= 3 && (
          <div className="panel">
            <div className="row-between"><h2 style={{ margin: 0 }}>{t("Måned for måned")}</h2><span className="muted">{t("{total} km i alt · længste {longest} km", { total: hist.km_i_alt, longest: hist.længste_tur_nogensinde_km })}</span></div>
            <Bars rows={monthly} height={130} />
          </div>
        )}
        {sleep.filter((r) => r.v != null).length >= 3 && (
          <div className="panel">
            <h2 style={{ margin: 0 }}>{t("Søvn, timer pr. nat")}</h2>
            <Line rows={sleep} band={[7, 9]} color="sleep" cur={cur.key} label={t("Søvn, timer pr. nat")} />
          </div>
        )}
        {(() => { const d = restingHRSeries(p.wellness, { days: 28, until: todayStr }); if (d.rows.length < 7) return null; const rows = d.rows.map((r) => ({ key: r.day, label: String(+r.day.slice(8, 10)), v: r.hr })); const last = d.rows[d.rows.length - 1]; const diff = last.hr - d.normal; return (
          <div className="panel" id="chart-hr-days">
            <div className="row-between"><h2 style={{ margin: 0 }}>{t("Hvilepuls, dag for dag")}</h2><span className="muted">{t("{n} dage · normal {hr}", { n: d.rows.length, hr: d.normal })}</span></div>
            <p className="muted" style={{ margin: "4px 0 0" }}>{diff >= 7 ? t("Seneste {hr} ({d}): {delta} over normal. Hold igen og sov mere.", { hr: last.hr, d: fmtDay(last.day), delta: diff }) : diff >= 4 ? t("Seneste {hr} ({d}): {delta} over normal. Mærk efter.", { hr: last.hr, d: fmtDay(last.day), delta: diff }) : t("Seneste {hr} ({d}): på normalen.", { hr: last.hr, d: fmtDay(last.day) })}</p>
            <Line rows={rows} band={[d.normal - 3, d.normal + 3]} color="hr" cur={last.day} label={t("Hvilepuls, dag for dag")} />
          </div>); })()}
        {hr.filter((r) => r.v != null).length >= 3 && (
          <div className="panel">
            <h2 style={{ margin: 0 }}>{t("Hvilepuls")}</h2>
            <Line rows={hr} color="hr" cur={cur.key} label={t("Hvilepuls")} />
          </div>
        )}
      </div>
    </>
  );
}
