import { useEffect, useMemo, useRef, useState } from "react";
import { t, tn, locale, getLang } from "./i18n.js";
import { parseLocal, actLabel } from "./import.js";
import { SPORTS, SCHEMAS, SCHEMA_NAMES, FIRST, suggestFor, findSport } from "./sports.js";
import { addExercise, addSet, dropSet, finishSession, groupOf, lastTime, liftsAfter, mmss, newSession, newSport, num, progressOf, reopen, setSet, setText, sportOf, suggestMin, templateFrom, WORKOUT_KEEP } from "./workouts.js";
import { addLift, liftInfo } from "./lifts.js";
import { COACH_DA } from "./coachplan.js";
import Icon from "./icons.jsx";
import SportIcon from "./sporticons.jsx";
import FloorsEdit, { FloorsNote, floorsText } from "./Floors.jsx";
import { cleanFloors, isStairs, MAX_FLOORS } from "./floors.js";
import RoundTimer, { openSound } from "./RoundTimer.jsx";
import { Builder, LiftMode, SuggestCard } from "./Lift.jsx";
import { makeTimer, openRounds, REST_MAX, ROUND_MAX, ROUND_MIN, setRounds, step } from "./roundtimer.js";

/* Træning: free training in any sport. The home (sports, Mine pas, Seneste), one session with its sets (running, an old
   one being corrected, or a template being written), and one template. The numbers live in workouts.js. */

const dk = (v) => (getLang() === "da" ? String(v).replace(".", ",") : String(v).replace(",", "."));
const exName = (e) => (e.id ? (getLang() === "da" && COACH_DA[e.id.toLowerCase()]) || t(e.id) : e.n);
const sportName = (sp) => (sp?.custom ? sp.n : t(sp?.n || "Andet"));
// What a session is called: its sport when the app knows it ("Run" from the watch reads "Løb"), else the watch's own type.
const actName = (a, custom) => { const k = sportOf(a, custom); return a.label || (k ? sportName(findSport(k, custom)) : actLabel(a)); };
const EFFORT = [[2, "Let"], [4, "Rolig"], [6, "Jævn"], [8, "Hård"], [10, "Max"]];
const count = (sp, n) => { const s = SCHEMAS[sp.s]; return tn(n, s.one, s.many); };
const exCount = (n) => tn(n, "1 øvelse", "{n} øvelser");
const dayWord = (day, today) => { const d = Math.round((parseLocal(today) - parseLocal(day)) / 86400000); return d === 0 ? t("I dag") : d === 1 ? t("I går") : parseLocal(day).toLocaleDateString(locale(), { day: "numeric", month: "short" }); };

function Clock({ start }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(id); }, []);
  return <span className="ses-clock" role="timer" aria-label={t("Tid")}>{mmss((Date.now() - start) / 1000)}</span>;
}
/* The rest after a set: counts down from the moment the set was ticked, buzzes at zero. A tap starts or stops it. */
function Rest({ rest, secs, setRest }) {
  const [, tick] = useState(0); const buzzed = useRef(null);
  const left = rest ? Math.ceil((rest.until - Date.now()) / 1000) : null;
  useEffect(() => { if (!rest) return; const id = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(id); }, [rest]);
  useEffect(() => { if (rest && left <= 0 && buzzed.current !== rest.until) { buzzed.current = rest.until; try { navigator.vibrate?.([200, 100, 200]); } catch { /* not supported */ } } });
  const on = rest && left > 0;
  return (
    <div className="ses-rest">
      <button type="button" className={`rest-main ${on ? "on" : ""}`} onClick={() => setRest(on ? null : { until: Date.now() + (secs || 60) * 1000 })} aria-label={on ? t("Stop pausen") : t("Start pausen")}>
        <small>{rest && !on ? t("Pausen er slut") : t("Pause")}</small><b>{mmss(on ? left : secs || 60)}</b>
      </button>
      {on && <button type="button" className="rest-more" onClick={() => setRest({ until: rest.until + 30000 })} aria-label={t("30 sekunder mere pause")}>+30</button>}
    </div>
  );
}

function AddExercise({ sp, known, onAdd, onClose }) {
  const [q, setQ] = useState("");
  const list = [...known, ...suggestFor(sp).filter((n) => !known.some((k) => k.id === n || k.n === t(n))).map((n) => ({ id: n, n: t(n) }))];
  const hit = list.filter((e) => exName(e).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 14);
  const add = (e) => { onAdd(e); setQ(""); };
  return (
    <section className="panel ex-add">
      <label className="field-label" htmlFor="ex-q">{t("Hvilken øvelse?")}</label>
      <form className="ex-add-row" onSubmit={(e) => { e.preventDefault(); const v = q.trim(); if (!v) return; add(list.find((x) => exName(x).toLowerCase() === v.toLowerCase()) || { n: v }); }}>
        <input id="ex-q" type="text" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} placeholder={t("Skriv eller vælg herunder")} autoComplete="off" enterKeyHint="done" />
        <button type="submit" className="btn" disabled={!q.trim()}>{t("Tilføj")}</button>
      </form>
      {hit.length > 0 && <div className="chips">{hit.map((e) => <button type="button" key={e.id || e.n} onClick={() => add(e)}>{exName(e)}</button>)}</div>}
      {onClose && <button type="button" className="linkbtn" onClick={onClose}>{t("Luk")}</button>}
    </section>
  );
}

/* What the runner chose last: how long the rest is, and whether the timer sounds. Per device. */
const tPrefs = () => { try { const v = JSON.parse(localStorage.getItem("ultraplan-timer") || "{}"); return { rest: v.rest >= 0 && v.rest <= REST_MAX ? v.rest : null, sound: v.sound !== false }; } catch { return { rest: null, sound: true }; } };
const keepPrefs = (v) => { try { localStorage.setItem("ultraplan-timer", JSON.stringify({ ...tPrefs(), ...v })); } catch { /* only for now */ } };
function Stepper({ label, value, onLess, onMore, less, more }) {
  return <div className="stepper" role="group" aria-label={label}><span>{label}</span><div><button type="button" onClick={onLess} disabled={!less} aria-label={t("{what}: mindre", { what: label })}><SportIcon sport="minus" size={22} /></button><b aria-live="polite">{value}</b><button type="button" onClick={onMore} disabled={!more} aria-label={t("{what}: mere", { what: label })}><Icon name="add" size={22} /></button></div></div>;
}
/* The way into the round timer. One exercise: rounds, length and rest are set here. Several: the timer takes the rounds
   as they stand under each exercise, and only the rest is set here. */
function TimerCard({ ses, setSes, rest, onStart }) {
  const rounds = openRounds(ses); const [open, setOpen] = useState(rounds.length === 1); /* a first session has one round: show where more are added */ const n = rounds.length; const one = ses.ex.length === 1; const doneN = ses.ex[0].sets.filter((s) => s.done).length;
  const len = rounds[0]?.secs || 180; const same = rounds.every((r) => r.secs === len);
  const setRest = (v) => { keepPrefs({ rest: v }); setSes({ ...ses, rest: v }); };
  return (
    <section className="panel timer-card">
      <button type="button" className="tpl-row" aria-expanded={open} onClick={() => setOpen(!open)}><span className="sport-box"><SportIcon sport="timer" /></span><span className="tpl-text"><b>{t("Rundetimer")}</b><small>{n ? `${same ? `${n} × ${mmss(len)}` : tn(n, "1 runde", "{n} runder")} · ${rest ? t("{time} pause", { time: mmss(rest) }) : t("ingen pause")}` : t("Alle runder er klaret")}</small></span><Icon name={open ? "close" : "tune"} size={22} /></button>
      {open && <div className="steppers">
        {one && <><Stepper label={t("Runder")} value={n + doneN} less={n > 1} more={n + doneN < 40} onLess={() => setSes(setRounds(ses, n + doneN - 1, len))} onMore={() => setSes(setRounds(ses, n + doneN + 1, len))} />
          <Stepper label={t("Rundetid")} value={mmss(len)} less={n > 0 && len > ROUND_MIN} more={n > 0 && len < ROUND_MAX} onLess={() => setSes(setRounds(ses, n + doneN, step(len, -1, ROUND_MIN, ROUND_MAX)))} onMore={() => setSes(setRounds(ses, n + doneN, step(len, 1, ROUND_MIN, ROUND_MAX)))} /></>}
        <Stepper label={t("Pause")} value={mmss(rest)} less={rest > 0} more={rest < REST_MAX} onLess={() => setRest(rest <= 10 ? 0 : step(rest, -1, 0, REST_MAX))} onMore={() => setRest(step(rest, 1, 0, REST_MAX))} />
        {!one && <p className="muted">{t("Timeren tager runderne fra øvelserne herunder i rækkefølge.")}</p>}
      </div>}
      <button type="button" className="btn big" disabled={!n} onClick={onStart}><SportIcon sport="play" size={24} />{t("Start timeren")}</button>
    </section>
  );
}

/* ---- one session: running, an old one being corrected (ses.of), or a template being written (ses.edit) ---- */
function Session({ ses, setSes, acts, lifts, custom, today, onSave, onTemplate, onDrop, onBack }) {
  const sp = findSport(ses.sport, custom) || findSport("strength"); const sc = SCHEMAS[sp.s];
  const tplMode = !!ses.edit, old = !!ses.of;
  const [adding, setAdding] = useState(ses.ex.length === 0); const [ending, setEnding] = useState(false); const [rest, setRest] = useState(null);
  const [dropAsk, setDropAsk] = useState(false); const [sound, setSoundRaw] = useState(() => tPrefs().sound);
  const breakS = ses.rest ?? (sp.s === "rounds" ? tPrefs().rest : null) ?? sc.pause; // the rest between rounds or sets
  const timed = sp.s === "rounds" && !tplMode && !old && ses.ex.length > 0; const tm = ses.timer;
  const { done, total } = progressOf(ses);
  // Exercises of this sport used before, newest first, so a name is typed once.
  const known = useMemo(() => { const seen = new Map(); for (const a of Object.values(acts).filter((x) => x.sport === ses.sport && x.sets).sort((x, y) => (x.date < y.date ? 1 : -1))) for (const e of a.sets) { const k = e.id || e.n; if (!seen.has(k)) seen.set(k, { n: e.n, ...(e.id ? { id: e.id } : {}) }); } return [...seen.values()]; }, [acts, ses.sport]);
  const free = known.filter((k) => !ses.ex.some((e) => (e.id || e.n) === (k.id || k.n)));
  const tick = (i, j, s) => { const on = !s.done; setSes(setSet(ses, i, j, { done: on })); if (on && breakS && !old) setRest({ until: Date.now() + breakS * 1000 }); };
  const field = (i, j, k, s, name) => (
    <input type="text" inputMode={sp.s === "swim" && k === "b" ? "text" : "decimal"} value={s[k]} maxLength={8} placeholder={sp.s === "swim" && k === "b" ? "2:05" : "–"} aria-label={`${name}, ${t(sc.unit).toLowerCase()} ${j + 1}, ${t(k === "a" ? sc.a : sc.b)}`} onChange={(e) => setSes(setSet(ses, i, j, { [k]: e.target.value }))} />);
  return (
    <section className="session" aria-label={ses.name || sportName(sp)}>
      <header className="ses-head">
        <button type="button" className="icon-btn" onClick={onBack} aria-label={t("Tilbage til Træning")}><Icon name="back" size={22} /></button>
        <div className="ses-title">
          <input className="ses-name" type="text" value={ses.name} maxLength={60} placeholder={sportName(sp)} aria-label={t("Navn på passet")} onChange={(e) => setSes({ ...ses, name: e.target.value })} />
          <span className="muted">{tplMode ? `${sportName(sp)} · ${t("skabelon")}` : old ? `${sportName(sp)} · ${t("rettes")}` : `${ses.name ? `${sportName(sp)} · ` : ""}${t("{a} af {b} klaret", { a: done, b: count(sp, total) })}`}</span>
        </div>
        {!tplMode && !old && <Clock start={ses.start} />}
      </header>

      {timed && !ending && <TimerCard ses={ses} setSes={setSes} rest={breakS} onStart={() => { openSound(); setRest(null); const timer = makeTimer(ses, breakS, Date.now()); if (timer) setSes({ ...ses, timer }); }} />}
      {timed && tm && <RoundTimer ses={ses} setSes={setSes} sound={sound} setSound={(v) => { setSoundRaw(v); keepPrefs({ sound: v }); }} names={(i) => (ses.ex.length > 1 && ses.ex[i] ? exName(ses.ex[i]) : "")} onClose={() => { const { timer: _t, ...rest0 } = ses; setSes(rest0); }} />}

      {sp.s === "kg" && !tplMode && !old && !ending && ses.ex.length > 0 && done < total && <button type="button" className="btn big live-btn" onClick={() => { openSound(); setRest(null); setSes({ ...ses, live: true }); }}><SportIcon sport="play" size={26} />{done ? t("Fortsæt i fuld skærm") : t("Kør passet i fuld skærm")}</button>}
      {sp.s === "kg" && ses.live && !tplMode && !old && ses.ex.length > 0 && <LiftMode ses={ses} setSes={setSes} rest={breakS || 90} lifts={lifts} today={today} sound={sound} exName={exName} onClose={() => { const { live: _l, ...r0 } = ses; setSes(r0); }} onFinish={() => { const { live: _l, ...r0 } = ses; setSes(r0); setEnding(true); }} />}

      {ses.ex.map((e, i) => {
        const key = e.id || e.n, name = exName(e); const last = lastTime(acts, ses.sport, e, ses.start); const li = sp.s === "kg" ? liftInfo(lifts, key, today) : null;
        const before = Math.max(li?.best || 0, ...(last ? last.s.map(([a]) => (sp.s === "kg" ? num(a) || 0 : 0)) : [0])); const top = Math.max(0, ...e.sets.filter((s) => s.done).map((s) => num(s.a) || 0));
        const heavy = last && sp.s === "kg" ? last.s.reduce((m, x) => ((num(x[0]) || 0) > (num(m[0]) || 0) ? x : m), last.s[0]) : null;
        const lastText = heavy ? setText([dk(heavy[0]), heavy[1]], "kg") : last ? `${last.s.length > 1 ? `${last.s.length} × ` : ""}${setText(last.s[0].map(dk), sp.s)}` : li?.last ? `${dk(li.last[1])} kg` : "";
        return (
          <section className="panel ex-card" key={`${key}-${i}`}>
            <div className="ex-card-head">
              <div><h2>{name}</h2>{(lastText || li?.next) && <span className="muted">{lastText ? t("Sidst: {what}.", { what: lastText }) : ""}{li?.next && !old ? ` ${t("Prøv {kg} kg.", { kg: dk(li.next) })}` : ""}</span>}</div>
              {sp.s === "kg" && before > 0 && top > before && !old && <span className="pr-badge">{t("Ny rekord")}</span>}
            </div>
            <div className="set-row head" aria-hidden="true"><span>{t(sc.unit)}</span><span>{t(sc.a)}</span><span>{t(sc.b)}</span><span /></div>
            {e.sets.map((s, j) => (
              <div className={`set-row ${s.done ? "done" : ""}`} key={j}>
                <b>{j + 1}</b>{field(i, j, "a", s, name)}{field(i, j, "b", s, name)}
                {tplMode ? <button type="button" className="set-btn" onClick={() => setSes(dropSet(ses, i, j))} aria-label={t("Fjern {what} {n}", { what: t(sc.unit).toLowerCase(), n: j + 1 })}><Icon name="close" size={20} /></button>
                  : <button type="button" className="set-btn" aria-pressed={s.done} onClick={() => tick(i, j, s)} aria-label={t("{name}, {what} {n} klaret", { name, what: t(sc.unit).toLowerCase(), n: j + 1 })}><Icon name="check" /></button>}
              </div>
            ))}
            <div className="ex-card-foot">
              <button type="button" className="dash-btn" onClick={() => setSes(addSet(ses, i))}>{t(sc.add)}</button>
              {!tplMode && <button type="button" className="linkbtn quiet" onClick={() => setSes(dropSet(ses, i, e.sets.length - 1))}>{e.sets.length > 1 ? t("Fjern sidste") : t("Fjern øvelse")}</button>}
            </div>
          </section>);
      })}

      {adding ? <AddExercise sp={sp} known={free} onAdd={(e) => { setSes(addExercise(ses, e.n, custom, e.id)); setAdding(false); }} onClose={ses.ex.length ? () => setAdding(false) : null} />
        : <button type="button" className="btn soft" onClick={() => setAdding(true)}>{t("Tilføj øvelse")}</button>}

      {!ending && (dropAsk
        ? <div className="ses-drop"><span>{tplMode ? t("Smid ændringerne væk?") : old ? t("Luk uden at gemme rettelserne?") : t("Slet passet uden at gemme?")}</span><button type="button" className="btn ghost danger" onClick={onDrop}>{t("Ja")}</button><button type="button" className="btn ghost" onClick={() => setDropAsk(false)}>{t("Nej")}</button></div>
        : <button type="button" className="linkbtn quiet center" onClick={() => setDropAsk(true)}>{tplMode || old ? t("Fortryd") : t("Slet passet")}</button>)}

      {ending && <Finish ses={ses} setSes={setSes} sp={sp} custom={custom} today={today} old={old} open={total - done} onClose={() => setEnding(false)} onSave={onSave} />}

      {!ending && <footer className="ses-foot">
        {tplMode || old ? <span className="muted ses-foot-note">{tplMode ? exCount(ses.ex.length) : t("{a} af {b} klaret", { a: done, b: count(sp, total) })}</span> : <Rest rest={rest} secs={breakS} setRest={setRest} />}
        <button type="button" className="btn" disabled={tplMode && (!ses.name.trim() || !ses.ex.length)} onClick={() => { if (tplMode) onTemplate(templateFrom(ses, ses.name, ses.edit)); else { setEnding(true); setTimeout(() => document.getElementById("finish")?.scrollIntoView({ block: "start", behavior: "smooth" }), 50); } }}>{tplMode ? t("Gem pas") : old ? t("Videre") : t("Afslut pas")}</button>
      </footer>}
    </section>
  );
}

function Finish({ ses, setSes, sp, custom, today, old, open, onClose, onSave }) {
  const [floors, setFloors] = useState(ses.floors ? String(ses.floors) : ""); const badFloors = floors !== "" && !cleanFloors(floors);
  const own = useMemo(() => new Date(ses.start), [ses.start]); const started = `${own.getFullYear()}-${String(own.getMonth() + 1).padStart(2, "0")}-${String(own.getDate()).padStart(2, "0")}`;
  const [min, setMin] = useState(() => suggestMin(ses, custom) ?? ""); const [rpe, setRpe] = useState(ses.rpe || null);
  const [day, setDay] = useState(started > today ? today : started); const [keep, setKeep] = useState(false);
  const touched = useRef(false); const ok = +min > 0 && +min <= 1440 && day && day <= today && !badFloors;
  const tickAll = () => setSes({ ...ses, ex: ses.ex.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, done: true })) })) });
  useEffect(() => { if (!touched.current) setMin(suggestMin(ses, custom) ?? ""); }, [ses, custom]);
  return (
    <form id="finish" className="panel finish" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(finishSession(ses, { min, rpe, day, floors, custom }), keep ? templateFrom(ses, ses.name || sportName(sp)) : null); }}>
      <h2>{old ? t("Gem rettelsen") : t("Hvordan gik det?")}</h2>
      {open > 0 && <div className="advice amber"><span>{t("{what} er ikke sat flueben ved og gemmes ikke.", { what: count(sp, open) })}</span> <button type="button" className="linkbtn" onClick={tickAll}>{t("Sæt flueben ved alle")}</button></div>}
      <div className="finish-row">
        <label>{t("Minutter")}<input type="number" inputMode="numeric" min="1" max="1440" value={min} onChange={(e) => { touched.current = true; setMin(e.target.value); }} required /></label>
        <label>{t("Dato")}<input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} required /></label>
      </div>
      {sp.k === "stairs" && <div className="incline floors"><label>{t("Etager")}<input type="number" min="1" max={MAX_FLOORS} step="1" inputMode="numeric" value={floors} onChange={(e) => setFloors(e.target.value)} placeholder={t("valgfri")} /></label><div className="incline-note"><FloorsNote floors={floors} min={+min} /></div></div>}
      <div className="quick-rpe"><span>{t("Hvor hårdt var det?")}</span>
        <div className="rpe-chips" role="group" aria-label={t("Hvor hårdt var det?")}>{EFFORT.map(([n, l]) => <button key={n} type="button" className={rpe === n ? "on" : ""} aria-pressed={rpe === n} onClick={() => setRpe(rpe === n ? null : n)}><b>{n}</b><small>{t(l)}</small></button>)}</div>
      </div>
      {!old && !ses.tpl && ses.ex.length > 0 && <label className="check-row"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> {t("Gem i Mine pas, så jeg kan tage det igen")}</label>}
      <button type="submit" className="btn big" disabled={!ok}>{t("Gem passet")}</button>
      <button type="button" className="btn ghost" onClick={onClose}>{t("Tilbage til sættene")}</button>
    </form>
  );
}

/* ---- pick a sport, or make one ---- */
function PickSport({ custom, onPick, onNew, onRemove, onBack, title }) {
  const [make, setMake] = useState(false); const [name, setName] = useState(""); const [schema, setSchema] = useState("rounds");
  const groups = [["fight", "Kampsport"], ["strength", "Styrke og fitness"], ["ride", "Kondition"], ["ball", "Boldspil og ketsjer"], ["other", "Andet"]];
  const inGroup = (g) => SPORTS.filter((s) => (g === "ride" ? ["run", "ride", "swim"].includes(s.g) : s.g === g));
  return (
    <section className="pick">
      <header className="ses-head"><button type="button" className="icon-btn" onClick={onBack} aria-label={t("Tilbage til Træning")}><Icon name="back" size={22} /></button><h1 className="screen-title">{title}</h1></header>
      {custom.length > 0 && <><h2 className="eyebrow">{t("Mine sportsgrene")}</h2><div className="sport-grid">{custom.map((s) => <button type="button" key={s.k} className="sport" onClick={() => onPick(s.k)}><SportIcon sport={s.k} size={30} />{s.n}</button>)}</div></>}
      {groups.map(([g, l]) => <div key={g}><h2 className="eyebrow">{t(l)}</h2><div className="sport-grid">{inGroup(g).map((s) => <button type="button" key={s.k} className="sport" onClick={() => onPick(s.k)}><SportIcon sport={s.k} size={30} />{t(s.n)}</button>)}</div></div>)}
      {make ? (
        <form className="panel" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onNew(newSport(name, schema)); }}>
          <h2 style={{ marginTop: 0 }}>{t("Ny sportsgren")}</h2>
          <label className="field-label" htmlFor="sport-n">{t("Navn")}</label><input id="sport-n" type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Fx kajakpolo")} />
          <div className="field-label" style={{ marginTop: 12 }}>{t("Hvad vil du skrive ned?")}</div>
          <div className="chips" role="group" aria-label={t("Hvad vil du skrive ned?")}>{SCHEMA_NAMES.map(([k, l]) => <button type="button" key={k} className={schema === k ? "on" : ""} aria-pressed={schema === k} onClick={() => setSchema(k)}>{t(l)}</button>)}</div>
          <button type="submit" className="btn big" disabled={!name.trim()}>{t("Opret")}</button>
        </form>
      ) : <button type="button" className="btn soft" onClick={() => setMake(true)}>{t("Lav din egen sportsgren")}</button>}
      {custom.length > 0 && <details className="ex-how"><summary>{t("Fjern en af mine sportsgrene")}</summary><p className="muted">{t("Pas, du har gemt, bliver liggende.")}</p><div className="chips">{custom.map((s) => <button type="button" key={s.k} onClick={() => onRemove(s.k)}>{t("Fjern {name}", { name: s.n })}</button>)}</div></details>}
    </section>
  );
}

export default function Train({ acts, p, today, ses, setSes, planned, onSaveAct, onRemoveAct, setProfile, fr, form, gear, week, askAI, at, onAt, onLogin, onFloors }) {
  const custom = p.sports || [], tpls = p.workouts || [];
  const [screen, setScreen] = useState(() => (ses ? "session" : at === "lift" ? "lift" : "home")); // home | lift | session | pick | pickTpl | tpl | act
  const [open, setOpen] = useState(null); const [find, setFind] = useState(null); const [saved, setSaved] = useState(null); const [ask, setAsk] = useState(null);
  const go = (s) => { setScreen(s); setAsk(null); window.scrollTo(0, 0); };
  const own = useMemo(() => Object.values(acts).filter((a) => a.sport).sort((a, b) => (a.date < b.date ? 1 : -1)), [acts]);
  // What can be shown under Seneste: every session with km or minutes, also from the watch.
  const recent = useMemo(() => Object.values(acts).filter((a) => a && (a.km > 0 || a.min > 0)).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 200), [acts]);
  useEffect(() => { if (at) onAt(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const start = ({ live, ...args }) => { setSes({ ...newSession({ custom, ...args }), ...(live ? { live } : {}) }); setSaved(null); go("session"); };
  /* A sport starts with what was done there last time (or one row to fill in), so a tap is enough. */
  const startSport = (k) => { const sp = findSport(k, custom); const last = own.find((a) => a.sport === k && a.sets?.length); start({ sport: k, ex: last ? last.sets.map((e) => ({ ...e })) : FIRST[sp.s] ? [{ id: FIRST[sp.s], n: t(FIRST[sp.s]) }] : [] }); };
  const running = ses && !ses.edit && !ses.of;
  const guard = (fn) => () => { if (running && progressOf(ses).done > 0) { setSaved({ warn: true, text: t("Du har et pas i gang. Afslut eller slet det først.") }); go("home"); } else fn(); };
  const saveAct = (act, tpl) => {
    const heavier = act.sets && findSport(act.sport, custom)?.s === "kg" ? act.sets.filter((e) => { const li = liftInfo(p.lifts, e.id || e.n, act.day); const top = Math.max(0, ...e.s.map(([a]) => num(a) || 0)); return li.best && top > li.best; }).map((e) => exName(e)) : [];
    onSaveAct(act, ses?.of || null);
    setProfile((prev) => { const lifts = liftsAfter(ses?.of ? dropLifts(prev.lifts, acts[ses.of]) : prev.lifts, act, custom); const next = { ...prev }; if (lifts !== prev.lifts && Object.keys(lifts).length) next.lifts = lifts; if (tpl) next.workouts = [tpl, ...(prev.workouts || [])].slice(0, WORKOUT_KEEP); return next; });
    setSes(null); setSaved({ text: heavier.length ? t("Passet er gemt. Ny rekord i {names}.", { names: heavier.join(", ") }) : t("Passet er gemt.") }); go("home");
  };
  // Correcting or deleting a session takes back the weight it put in the strength log that day.
  const dropLifts = (lifts, a) => { let l = lifts || {}; if (findSport(a?.sport, custom)?.s !== "kg") return l; for (const e of a.sets || []) { const k = e.id || e.n; const top = Math.max(0, ...e.s.map(([x]) => num(x) || 0)); if ((l[k] || []).some(([d, kg]) => d === a.day && kg === top)) l = addLift(l, k, a.day, null); } return l; };

  if (screen === "session" && ses) return <Session ses={ses} setSes={setSes} acts={acts} lifts={p.lifts} custom={custom} today={today} onBack={() => go("home")} onDrop={() => { setSes(null); go("home"); }} onSave={saveAct}
    onTemplate={(tpl) => { setProfile((prev) => { const l = prev.workouts || []; return { ...prev, workouts: (l.some((x) => x.id === tpl.id) ? l.map((x) => (x.id === tpl.id ? tpl : x)) : [tpl, ...l]).slice(0, WORKOUT_KEEP) }; }); setSes(null); setSaved({ text: t("{name} ligger nu i Mine pas.", { name: tpl.name }) }); go("home"); }} />;
  if (screen === "lift") return <Builder f={fr} form={form} planned={planned} gear={gear} week={week} lifts={p.lifts} today={today} askAI={askAI} onLogin={onLogin} onBack={() => go("home")}
    onStart={(x) => { openSound(); start({ sport: "strength", ...x, live: true }); }} onKeep={(x) => setProfile((prev) => ({ ...prev, workouts: [templateFrom(newSession({ sport: "strength", custom, ...x }), x.name), ...(prev.workouts || [])].slice(0, WORKOUT_KEEP) }))} />;
  if (screen === "pick" || screen === "pickTpl") { const pick = (k) => { if (screen === "pick") startSport(k); else { const s = newSession({ sport: k, custom, ex: [] }); setSes({ ...s, edit: s.id }); go("session"); } };
    return <PickSport title={screen === "pick" ? t("Hvad vil du træne?") : t("Lav et nyt pas")} custom={custom} onBack={() => go("home")} onPick={pick}
      onNew={(s) => { setProfile((prev) => ({ ...prev, sports: [...(prev.sports || []), s] })); if (screen === "pick") start({ sport: s.k, custom: [...custom, s], ex: FIRST[s.s] ? [{ id: FIRST[s.s], n: t(FIRST[s.s]) }] : [] }); else { const x = newSession({ sport: s.k, custom: [...custom, s], ex: [] }); setSes({ ...x, edit: x.id }); go("session"); } }}
      onRemove={(k) => setProfile((prev) => ({ ...prev, sports: (prev.sports || []).filter((s) => s.k !== k) }))} />; }
  const lastOf = (w) => own.find((a) => a.title === w.name && a.sport === w.sport);
  if (screen === "tpl" && open) { const w = open; const sp = findSport(w.sport, custom) || SPORTS[1]; return (
    <section className="pick">
      <header className="ses-head"><button type="button" className="icon-btn" onClick={() => go("home")} aria-label={t("Tilbage til Træning")}><Icon name="back" size={22} /></button><div className="ses-title"><h1 className="screen-title">{w.name}</h1><span className="muted">{sportName(sp)}{lastOf(w) ? ` · ${t("sidst {d}", { d: dayWord(lastOf(w).day, today).toLowerCase() })}` : ""}</span></div></header>
      <button type="button" className="btn big" onClick={guard(() => start({ sport: w.sport, name: w.name, ex: w.ex, tpl: w.id, rest: w.rest }))}>{t("Start passet")}</button>
      <SetList ex={w.ex} schema={sp.s} />
      {!w.plan && (ask === "tpl" ? <div className="ses-drop"><span>{t("Slet {name} fra Mine pas?", { name: w.name })}</span><button type="button" className="btn ghost danger" onClick={() => { setProfile((prev) => ({ ...prev, workouts: (prev.workouts || []).filter((x) => x.id !== w.id) })); go("home"); }}>{t("Ja")}</button><button type="button" className="btn ghost" onClick={() => setAsk(null)}>{t("Nej")}</button></div>
        : <div className="panel-foot"><button type="button" className="btn ghost" onClick={guard(() => { setSes({ ...newSession({ sport: w.sport, name: w.name, ex: w.ex, custom, rest: w.rest }), edit: w.id }); go("session"); })}>{t("Ret")}</button><button type="button" className="btn ghost" onClick={() => setAsk("tpl")}>{t("Slet")}</button></div>)}
    </section>); }
  if (screen === "act" && open && acts[open.id]) { const a = acts[open.id]; const sp = findSport(a.sport, custom) || { ...SPORTS[1], s: "time", n: actLabel(a) }; const mine = String(a.id).startsWith("w-"); return (
    <section className="pick">
      <header className="ses-head"><button type="button" className="icon-btn" onClick={() => go("home")} aria-label={t("Tilbage til Træning")}><Icon name="back" size={22} /></button><div className="ses-title"><h1 className="screen-title">{a.title || actName(a, custom)}</h1><span className="muted">{[a.title ? actName(a, custom) : null, parseLocal(a.day).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })].filter(Boolean).join(" · ")}</span></div></header>
      <div className="act-facts">{[a.min ? [a.min, "min"] : null, a.km > 0 ? [dk(a.km), "km"] : null, a.hr ? [a.hr, t("puls")] : null, a.rpe ? [a.rpe, "RPE"] : null, a.floors ? [a.floors, t("etager")] : null].filter(Boolean).map(([v, l]) => <div key={l}><b>{v}</b><small>{l}</small></div>)}</div>
      {isStairs(a) && <FloorsEdit a={a} raceVert={p.raceVert} onSave={onFloors} />}
      {a.sets?.length > 0 ? <SetList ex={a.sets} schema={sp.s} /> : <p className="muted">{t("Ingen sæt på dette pas.")}</p>}
      {a.sport && <button type="button" className="btn" onClick={guard(() => start({ sport: a.sport, name: a.title || "", ex: a.sets || [] }))}>{t("Tag det igen")}</button>}
      {mine && (ask === "act" ? <div className="ses-drop"><span>{t("Slet passet?")}</span><button type="button" className="btn ghost danger" onClick={() => { setProfile((prev) => ({ ...prev, lifts: dropLifts(prev.lifts, a) })); onRemoveAct(a.id); go("home"); }}>{t("Ja")}</button><button type="button" className="btn ghost" onClick={() => setAsk(null)}>{t("Nej")}</button></div>
        : <div className="panel-foot"><button type="button" className="btn ghost" onClick={guard(() => { setSes(reopen(a)); go("session"); })}>{t("Ret")}</button><button type="button" className="btn ghost" onClick={() => setAsk("act")}>{t("Slet")}</button></div>)}
    </section>); }

  const q = (find || "").trim().toLowerCase(); const has = (...s) => s.some((x) => String(x || "").toLowerCase().includes(q));
  const top = SPORTS.filter((s) => s.top); const mine = [...(planned ? [planned] : []), ...tpls];
  const sportsShown = q ? [...custom, ...SPORTS].filter((s) => has(s.custom === undefined && s.k.startsWith("x-") ? s.n : t(s.n))) : top;
  const tplShown = q ? mine.filter((w) => has(w.name, ...w.ex.map(exName))) : mine;
  const recentShown = q ? recent.filter((a) => has(a.title, actName(a, custom), ...(a.sets || []).map(exName))).slice(0, 12) : recent.slice(0, 5);
  return (
    <section className="train">
      <div className="row-between"><h1 className="screen-title">{t("Træning")}</h1><button type="button" className="icon-btn" aria-expanded={find != null} onClick={() => setFind(find == null ? "" : null)} aria-label={find == null ? t("Søg i træning") : t("Luk søgning")}><Icon name={find == null ? "search" : "close"} size={22} /></button></div>
      {find != null && <input type="search" className="train-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("Sport, pas eller øvelse")} aria-label={t("Søg i træning")} autoFocus />}
      {saved && <div className={`advice ${saved.warn ? "amber" : "good"}`} role="status">{saved.text}</div>}
      {ses ? (
        <section className="panel running">
          <div className="tpl-row"><span className="sport-box"><SportIcon sport={ses.sport} /></span><span className="tpl-text"><b>{ses.name || sportName(findSport(ses.sport, custom))}</b><small>{ses.edit ? t("Skabelon, ikke gemt endnu") : ses.of ? t("Rettelse, ikke gemt endnu") : t("I gang · {a} af {b} klaret", { a: progressOf(ses).done, b: count(findSport(ses.sport, custom) || SPORTS[1], progressOf(ses).total) })}</small></span></div>
          <button type="button" className="btn big" onClick={() => go("session")}>{t("Fortsæt")}</button>
        </section>
      ) : !q && !fr.doneToday && <SuggestCard f={fr} form={form} planned={planned} gear={gear} week={week} lifts={p.lifts} today={today} onOpen={() => go("lift")} />}
      {!ses && !q && <button type="button" className={`btn start ${fr.doneToday ? "big" : "soft"}`} onClick={() => go("pick")}><Icon name="add" />{t("Start et pas")}</button>}
      {sportsShown.length > 0 && <>
        <h2 className="eyebrow">{t("Vælg sport")}</h2>
        <div className="sport-grid">
          {sportsShown.map((s) => <button type="button" key={s.k} className="sport" onClick={guard(() => startSport(s.k))}><SportIcon sport={s.k} size={32} />{s.k.startsWith("x-") ? s.n : t(s.n)}</button>)}
          {!q && <button type="button" className="sport more" onClick={guard(() => go("pick"))}><Icon name="add" size={26} />{t("Flere sport")}</button>}
        </div>
      </>}
      <div className="row-between"><h2 className="eyebrow">{t("Mine pas")}</h2><button type="button" className="linkbtn" onClick={guard(() => go("pickTpl"))}>{t("Lav et nyt")}</button></div>
      {tplShown.length ? <ul className="tpl-list">{tplShown.map((w) => { const last = lastOf(w); const n = w.ex.reduce((x, e) => x + (e.s?.length || 1), 0); const sp = findSport(w.sport, custom) || SPORTS[1]; return (
        <li key={w.id}><button type="button" className="tpl-row" onClick={() => { setOpen(w); go("tpl"); }}><span className="sport-box"><SportIcon sport={w.sport} /></span><span className="tpl-text"><b>{w.name}</b><small>{[w.plan ? t("fra planen i dag") : null, w.ex.length > 1 ? exCount(w.ex.length) : count(sp, n), last ? t("sidst {d}", { d: dayWord(last.day, today).toLowerCase() }) : null].filter(Boolean).join(" · ")}</small></span><Icon name="next" size={22} /></button></li>); })}</ul>
        : <p className="muted empty">{q ? t("Ingen pas passer på søgningen.") : t("Byg dit eget pas med øvelser og sæt, eller gem et, når du har taget det.")}</p>}
      <h2 className="eyebrow">{t("Seneste")}</h2>
      {recentShown.length ? <ul className="recent">{recentShown.map((a) => { const n = (a.sets || []).reduce((x, e) => x + e.s.length, 0); const sp = findSport(a.sport, custom); return (
        <li key={a.id}><button type="button" onClick={() => { setOpen(a); go("act"); }}><i className="dot" style={{ background: `var(--sp-${groupOf(a, custom)})` }} aria-hidden="true" /><span>{dayWord(a.day, today)} · {a.title || actName(a, custom)}</span><span className="muted">{[a.km > 0 ? `${dk(a.km)} km` : null, a.min ? `${a.min} min` : null, a.floors ? floorsText(a.floors) : null, n > 0 && !a.floors && !(a.km > 0) && sp ? count(sp, n) : null].filter(Boolean).join(" · ")}</span></button></li>); })}</ul>
        : <p className="muted empty">{q ? t("Ingen træning passer på søgningen.") : t("Dit første pas dukker op her.")}</p>}
    </section>
  );
}

function SetList({ ex, schema }) {
  return <div className="panel set-list">{ex.map((e, i) => { const same = e.s?.length > 1 && e.s.every((x) => x[0] === e.s[0][0] && x[1] === e.s[0][1]); const blank = (x) => !x[0] && !x[1]; return (
    <div key={i}><b>{exName(e)}</b><span className="muted">{!e.s?.length || e.s.every(blank) ? tn(e.s?.length || 1, SCHEMAS[schema].one, SCHEMAS[schema].many) : same ? `${e.s.length} × ${setText(e.s[0].map(dk), schema)}` : e.s.map((x) => setText(x.map(dk), schema)).join(", ")}</span></div>); })}</div>;
}
