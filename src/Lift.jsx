import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t, tn, getLang } from "./i18n.js";
import { mmss, num, progressOf, setSet } from "./workouts.js";
import { liftInfo } from "./lifts.js";
import { patternOf } from "./strength.js";
import { build, canSwap, fitWorkout, FOCUS, GROUP3, kiloFor, LENGTHS, library, minutesOf, swap, unitOf } from "./suggest.js";
import { playCue, useStage } from "./RoundTimer.jsx";
import Icon from "./icons.jsx";
import SportIcon from "./sporticons.jsx";
import Rings, { ringsOf } from "./Rings.jsx";
import { focusName, headOf, whyText } from "./suggesttext.js";

/* Styrke: today's suggestion (SuggestCard on Træning), the screen where it is shaped (Builder), and the session in full
   screen (LiftMode). The rules are in suggest.js; the AI only ever fills the same list. */
const dk = (v) => (getLang() === "da" ? String(v).replace(".", ",") : String(v).replace(",", "."));
const NO_KG = new Set(["core", "hop", "hip", "back"]);
const dose = (e) => { const u = unitOf(e.pattern); return `${e.sets} × ${e.reps}${u ? ` ${u}` : ""}${e.kg ? ` · ${dk(e.kg)} kg` : ""}`; };

/* The plan's session for today inside the frame: a set less and no step up when the day says hold back. */
export function planList(planned, f, lifts, today) {
  return planned.ex.map((e) => { const id = e.id || e.n, pattern = patternOf(id) || "core"; const n = e.s.length; return { id, n: e.n, how: e.how || "", pattern, sets: f.level === "hold" ? Math.max(Math.min(2, n), n - 1) : n, reps: e.s[0][1] || "8", kg: kiloFor(lifts, id, e.n, today, f.allowStep) }; });
}
const listFor = ({ f, focus, length, gear, week, lifts, today, planned }) => (focus === "plan" ? planList(planned, f, lifts, today) : build({ frame: f, focus, length, gear, week, lifts, today }));

export function SuggestCard({ f, form, planned, gear, week, lifts, today, onOpen }) {
  const list = f.level === "rest" ? [] : listFor({ f, focus: f.focus, length: "normal", gear, week, lifts, today, planned });
  return (
    <section className={`hero hero-${f.level}`} aria-label={t("Forslag til i dag")}>
      <div className="hero-top"><Rings form={form} size={92} /><div><span className="eyebrow">{t("Forslag til i dag")}</span><h2>{headOf(f)}</h2></div></div>
      {form && <div className="hero-facts">{ringsOf(form).map((r) => <div key={r.k}><span><i className={`rg-dot rg-${r.k}`} aria-hidden="true" />{r.label}</span><b>{r.text}</b><small>{r.sub}</small></div>)}</div>}
      {f.level === "rest" ? <p>{f.why.map(whyText)[0]}</p> : (
        <>
          <button type="button" className="hero-ses" onClick={onOpen}><span><b>{f.focus === "plan" ? planned.name : focusName(f.focus)}</b><small>{tn(list.length, "1 øvelse", "{n} øvelser")} · {t("ca. {n} min", { n: minutesOf(list, f.rest) })}{f.focus === "plan" ? ` · ${t("fra planen")}` : ""}</small></span><Icon name="next" size={26} /></button>
          <p>{f.why.slice(f.focus === "plan" ? 0 : -2).map(whyText).join(" ")}</p>
          <button type="button" className="btn big" onClick={onOpen}>{t("Se passet")}</button>
        </>
      )}
    </section>
  );
}

const aiStore = (today) => { try { const v = JSON.parse(localStorage.getItem("ultraplan-suggest") || "null"); return v?.day === today ? v.answer : null; } catch { return null; } };

export function Builder({ f, form, planned, gear, week, lifts, today, askAI, onStart, onKeep, onBack, onLogin }) {
  const [focus, setFocus] = useState(f.focus); const [length, setLength] = useState("normal");
  const args = { f, gear, week, lifts, today, planned }; const env = { frame: f, gear, lifts, today };
  const [list, setList] = useState(() => listFor({ ...args, focus: f.focus, length: "normal" }));
  const [ai, setAi] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null); const [wish, setWish] = useState(""); const [kept, setKept] = useState(false);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const pick = (fo, le) => { setFocus(fo); setLength(le); setAi(null); setErr(null); setKept(false); setList(listFor({ ...args, focus: fo, length: le })); };
  const edit = (l) => { setList(l); setKept(false); };
  const use = (answer) => { const r = fitWorkout(answer, env); if (!r) return false; setAi(r); setKept(false); if (!r.rest) { setList(r.list); setFocus(r.focus); } return true; };
  const saved = useMemo(() => aiStore(today), [today]); const light = focus === "light" || f.level === "light";
  const ask = async () => {
    setBusy(true); setErr(null);
    try {
      const lib = library(env);
      const answer = await askAI({ wish: wish.trim(), pas: { dagsform: form ? { tal: form.score, niveau: form.level, dele: form.parts } : null, ramme: { niveau: f.level, højst_sæt_pr_øvelse: f.sets, reps: f.reps, pause_sek: f.rest, ben_må_trænes: !f.blockLegs, må_lægge_vægt_på: f.allowStep }, dage_siden_styrke: { ben: f.since.legs, ryg_og_core: f.since.back, overkrop: f.since.upper }, styrkedage_i_ugen: f.week, appens_forslag: { fokus: focus === "plan" ? planned.name : focus, længde: length, øvelser: list.map((e) => ({ name: e.id, sets: e.sets, reps: e.reps, kg: e.kg })) }, øvelser_du_må_vælge: lib.map((e) => ({ name: e.id, type: e.pattern, ...(e.kg ? { højst_kg: e.kg } : {}) })) } });
      if (!alive.current) return;
      if (use(answer)) { try { localStorage.setItem("ultraplan-suggest", JSON.stringify({ day: today, answer })); } catch { /* only for now */ } }
      else setErr({ text: t("AI'en gav ikke et pas, der kan bruges i dag. Appens forslag står stadig.") });
    } catch (e) { if (alive.current) setErr({ text: e.message, login: !!e.login }); }
    if (alive.current) setBusy(false);
  };
  const asEx = () => list.map((e) => ({ id: e.id, n: e.n, s: Array.from({ length: e.sets }, () => [e.kg ? dk(e.kg) : "", e.reps]) }));
  const name = focus === "plan" ? planned.name : focusName(focus); const opts = [...(planned && f.level !== "light" ? [["plan", planned.name]] : []), ...FOCUS.map(([k, l]) => [k, t(l)])].filter(([k]) => f.level !== "light" || k === "light");
  const hours = (d) => (d == null ? t("4+ uger") : d === 0 ? t("i dag") : tn(d, "1 dag", "{n} dage"));
  return (
    <section className="pick builder">
      <header className="ses-head"><button type="button" className="icon-btn" onClick={onBack} aria-label={t("Tilbage til Træning")}><Icon name="back" size={22} /></button><div className="ses-title"><h1 className="screen-title">{t("Styrke i dag")}</h1><span className="muted">{headOf(f)}</span></div></header>
      <ul className="why">{f.why.map((w, i) => <li key={i}>{whyText(w)}</li>)}</ul>
      {f.level !== "rest" && <>
        <div className="since" role="group" aria-label={t("Dage siden sidste styrke")}>{GROUP3.map(([g, l]) => { const d = f.since[g]; return <div key={g} className={d != null && d < 2 ? "sore" : ""}><span>{t(l)}</span><b>{hours(d)}</b><i aria-hidden="true"><u style={{ width: `${d == null ? 100 : Math.min(100, (d / 7) * 100)}%` }} /></i></div>; })}</div>
        <p className="muted since-note">{t("Dage siden sidste styrke. Fuld bjælke: en uge eller mere.")}</p>
        <div className="chips" role="group" aria-label={t("Fokus")}>{opts.map(([k, l]) => <button type="button" key={k} className={focus === k ? "on" : ""} aria-pressed={focus === k} onClick={() => pick(k, length)}>{l}</button>)}</div>
        {focus !== "plan" && <div className="seg" role="group" aria-label={t("Længde")}>{LENGTHS.map(([k, l]) => <button type="button" key={k} className={length === k && !ai ? "on" : ""} aria-pressed={length === k && !ai} onClick={() => pick(focus, k)}>{t(l)}</button>)}</div>}
        {["legs", "full"].includes(focus) && f.blockLegs && <div className="advice amber">{whyText({ k: "legs", ...f.blockLegs })} {t("Vælg hellere ryg og core eller overkrop.")}</div>}

        <section className="panel ai-card">
          <div className="ai-head"><SportIcon sport="spark" size={24} /><div><b>{t("AI-træneren")}</b><small>{t("Ser på din træning, søvn og puls og sætter dagens pas.")}</small></div></div>
          {ai ? <p className="ai-why" role="status">{ai.why || (ai.rest ? t("AI'en anbefaler hvile i dag.") : "")}{ai.changed ? ` ${t("Appen har rettet forslaget til, så det holder sig inden for dagens grænser.")}` : ""}</p>
            : <input type="text" maxLength={120} value={wish} onChange={(e) => setWish(e.target.value)} placeholder={t("Et ønske? Fx 20 min eller kun håndvægte")} aria-label={t("Dit ønske til passet")} />}
          {err && <div className="advice amber" role="alert"><span>{err.text}</span>{err.login && <> <button type="button" className="linkbtn" onClick={onLogin}>{t("Log ind")}</button></>}</div>}
          <div className="ai-actions">{ai ? <button type="button" className="btn ghost" onClick={() => pick(f.focus, "normal")}>{t("Tilbage til appens forslag")}</button>
            : <><button type="button" className="btn soft" disabled={busy} onClick={ask}>{busy ? t("Tænker…") : t("Få AI's forslag")}</button>{saved && !busy && <button type="button" className="linkbtn" onClick={() => use(saved)}>{t("Vis det fra tidligere i dag")}</button>}</>}</div>
        </section>

        {ai?.rest ? null : <>
          <div className="row-between"><h2 className="build-name">{name}</h2><span className="muted">{t("ca. {n} min", { n: minutesOf(list, f.rest) })}</span></div>
          <ol className="build-list">{list.map((e, i) => (
            <li key={e.id}>
              <span className="build-n" aria-hidden="true">{i + 1}</span>
              <div>{e.how ? <details className="ex-how"><summary><b>{e.n}</b></summary><p>{e.how}</p></details> : <b>{e.n}</b>}<small>{dose(e)}</small></div>
              {canSwap(list, i, gear, light) && <button type="button" className="icon-btn" onClick={() => edit(swap(list, i, { ...env, light }))} aria-label={t("Byt {name} ud", { name: e.n })}><Icon name="swap" size={22} /></button>}
              {list.length > 1 && <button type="button" className="icon-btn" onClick={() => edit(list.filter((_, j) => j !== i))} aria-label={t("Fjern {name}", { name: e.n })}><Icon name="close" size={20} /></button>}
            </li>))}</ol>
          <button type="button" className="btn big" onClick={() => onStart({ name, ex: asEx(), rest: f.rest })}><SportIcon sport="play" size={26} />{t("Start passet")}</button>
          <button type="button" className="btn ghost" disabled={kept} onClick={() => { onKeep({ name, ex: asEx(), rest: f.rest }); setKept(true); }}>{kept ? t("Gemt i Mine pas") : t("Gem i Mine pas")}</button>
        </>}
      </>}
    </section>
  );
}

/* The session over the whole screen: one set at a time in numbers that can be read from the floor, one button, and the
   rest filling the screen. A record turns it volt. The same session as in the list, so closing loses nothing. */
export function LiftMode({ ses, setSes, rest, lifts, today, sound, exName, onClose, onFinish }) {
  const [, tick] = useState(0); const [pause, setPause] = useState(null); const box = useRef(null); const cued = useRef("");
  useStage(box, onClose);
  const flat = ses.ex.flatMap((e, i) => e.sets.map((s, j) => ({ e, i, s, j }))); const at = flat.find((x) => !x.s.done); const { done, total } = progressOf(ses);
  const left = pause ? Math.ceil((pause.until - Date.now()) / 1000) : 0; const resting = pause && left > 0 && at;
  useEffect(() => { if (!pause) return; const id = setInterval(() => tick((n) => n + 1), 200); return () => clearInterval(id); }, [pause]);
  useEffect(() => { if (!pause || !at) return; const key = `${pause.until}-${left}`; if (cued.current === key) return; cued.current = key;
    if (left <= 0) { if (sound) playCue("start"); try { navigator.vibrate?.([300]); } catch { /* not supported */ } setPause(null); } else if (left <= 3 && sound) playCue("beep"); });
  const info = at && { id: at.e.id || at.e.n, pattern: patternOf(at.e.id || at.e.n) }; const hasKg = info && !(NO_KG.has(info.pattern) && !at.s.a); const unit = info ? unitOf(info.pattern) || t("reps") : "";
  // A change of weight follows on to the sets of the exercise that are still open.
  const put = (patch) => setSes({ ...ses, ex: ses.ex.map((e, i) => (i !== at.i ? e : { ...e, sets: e.sets.map((s, j) => (j >= at.j && !s.done ? { ...s, ...patch } : s)) })) });
  const kg = at ? num(at.s.a) || 0 : 0, reps = at ? Math.round(num(at.s.b) || 0) : 0; const kgStep = kg < 20 ? 1 : 2.5, repStep = unit === "m" || unit === "s" ? 5 : 1;
  const clear = () => {
    const key = at.e.id || at.e.n; const best = Math.max(liftInfo(lifts, key, today).best || 0, ...at.e.sets.filter((s) => s.done).map((s) => num(s.a) || 0)); const had = liftInfo(lifts, key, today).best;
    setSes(setSet(ses, at.i, at.j, { done: true })); setPause({ until: Date.now() + rest * 1000, secs: rest, pr: had && kg > best ? { kg, name: exName(at.e) } : null });
  };
  const lifted = Math.round(ses.ex.reduce((x, e) => (unitOf(patternOf(e.id || e.n)) ? x : x + e.sets.filter((s) => s.done).reduce((y, s) => y + (num(s.a) || 0) * (num(s.b) || 0), 0)), 0));
  const setNo = at ? t("Sæt {a} af {b}", { a: at.j + 1, b: at.e.sets.length }) : "";
  const big = (value, label, onSet, st, mode) => (
    <div className="lm-num"><button type="button" className="rt-btn" onClick={() => onSet(Math.max(0, value - st))} aria-label={t("{what}: mindre", { what: label })}><SportIcon sport="minus" size={30} /></button>
      <label><input type="text" inputMode={mode} value={dk(value || "")} placeholder="–" maxLength={6} onChange={(e) => onSet(e.target.value, true)} aria-label={label} style={{ "--n": Math.max(2, String(value || "").length) + 0.3 }} /><span>{label}</span></label>
      <button type="button" className="rt-btn" onClick={() => onSet(value + st)} aria-label={t("{what}: mere", { what: label })}><Icon name="add" size={30} /></button></div>);
  return createPortal(
    <div className={`rt lm ${resting ? (pause.pr ? "lm-pr" : "lm-rest") : at ? "lm-set" : "lm-over"}`} role="dialog" aria-modal="true" aria-label={t("Styrke i fuld skærm")} ref={box} tabIndex={-1}>
      {resting && <i className="lm-fill" style={{ height: `${Math.min(100, Math.max(0, (left / pause.secs) * 100))}%` }} aria-hidden="true" />}
      <header><button type="button" className="rt-btn" onClick={onClose} aria-label={t("Tilbage til listen")}><Icon name="close" /></button><span className="rt-say" aria-live="polite">{resting ? (pause.pr ? t("Ny rekord") : t("Pause")) : at ? setNo : t("Færdig")}</span><span className="lm-count">{done}/{total}</span></header>
      <div className="rt-main">
        {resting ? <>
          {pause.pr && <span className="lm-prtext">{pause.pr.name} · {dk(pause.pr.kg)} kg</span>}
          <b className="rt-time" role="timer">{mmss(left)}</b>
          <span className="rt-name">{t("Næste: {name}", { name: exName(at.e) })}</span><span className="rt-next">{setNo}{hasKg && kg ? ` · ${dk(kg)} kg` : ""}{reps ? ` × ${reps}` : ""}</span>
        </> : at ? <>
          <h2 className="lm-name">{exName(at.e)}</h2>
          {hasKg && big(at.s.a === "" ? 0 : kg, "kg", (v, typed) => put({ a: typed ? v : String(dk(Math.round(v * 2) / 2)) }), kgStep, "decimal")}
          {big(reps, unit, (v) => put({ b: String(v) }), repStep, "numeric")}
        </> : <>
          <b className="rt-time done">{lifted > 0 ? `${lifted.toLocaleString(getLang() === "da" ? "da-DK" : "en-GB")} kg` : t("Færdig")}</b><span className="rt-name">{lifted > 0 ? t("løftet i alt på {n} sæt", { n: done }) : tn(done, "1 sæt klaret", "{n} sæt klaret")}</span>
        </>}
      </div>
      <footer>{resting ? <><button type="button" className="rt-go" onClick={() => setPause(null)}>{t("Videre nu")}</button><button type="button" className="rt-skip" onClick={() => setPause({ ...pause, until: pause.until + 30000, secs: pause.secs + 30 })} aria-label={t("30 sekunder mere pause")}>+30</button></>
        : at ? <button type="button" className="rt-go" onClick={clear}><Icon name="check" size={28} />{t("Sæt klaret")}</button> : <button type="button" className="rt-go" onClick={onFinish}>{t("Gem passet")}</button>}</footer>
    </div>, document.body);
}
