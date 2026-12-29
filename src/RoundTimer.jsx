import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "./i18n.js";
import { mmss } from "./workouts.js";
import { cues, gone, pause, resume, skip, tickDone, where, WARN } from "./roundtimer.js";
import Icon from "./icons.jsx";
import SportIcon from "./sporticons.jsx";

/* ---- the sounds: made here with Web Audio, so there is nothing to download and it works in a gym without a net ---- */
let ctx = null;
// Must run inside a tap: phones only let a page make sound after one.
export function openSound() {
  try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== "running") ctx.resume(); } catch { ctx = null; }
}
const tone = (out, at, freq, len, vol, type = "sine") => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o.connect(g); g.connect(out); o.start(at); o.stop(at + len + 0.05); };
const bell = (out, at) => { for (const [f, v, l] of [[660, 0.5, 1.5], [1320, 0.28, 1.1], [1780, 0.2, 0.8], [2640, 0.12, 0.5]]) tone(out, at, f, l, v); };
const SOUND = {
  start: (o, at) => bell(o, at), end: (o, at) => [0, 0.32].forEach((d) => bell(o, at + d)), over: (o, at) => [0, 0.32, 0.64].forEach((d) => bell(o, at + d)),
  warn: (o, at) => [0, 0.16, 0.32].forEach((d) => { tone(o, at + d, 1150, 0.07, 0.6, "square"); tone(o, at + d, 520, 0.09, 0.5, "triangle"); }),
  beep: (o, at) => tone(o, at, 880, 0.13, 0.45),
};
const BUZZ = { start: [400], end: [200, 100, 200], over: [200, 100, 200, 100, 400], warn: [80, 60, 80], beep: [] };

export const playCue = (k) => { try { if (ctx?.state === "running") SOUND[k](ctx.destination, ctx.currentTime); } catch { /* silent */ } };

/* What a full-screen view needs: the screen kept on, the page behind out of reach, focus inside and Escape to leave. */
export function useStage(box, onClose) {
  // The screen stays on while it is up; a phone that has been away gets the lock (and the sound) again.
  useEffect(() => {
    let lock = null, off = false; const take = async () => { try { if (document.visibilityState === "visible") { const l = await navigator.wakeLock?.request("screen"); if (off) l?.release(); else lock = l; } } catch { /* not supported */ } };
    const back = () => { if (document.visibilityState === "visible") { take(); ctx?.resume?.().catch?.(() => {}); } };
    take(); document.addEventListener("visibilitychange", back); return () => { off = true; document.removeEventListener("visibilitychange", back); lock?.release?.().catch?.(() => {}); };
  }, []);
  useEffect(() => { const was = document.activeElement, root = document.getElementById("root"); if (root) root.inert = true; box.current?.focus(); const key = (e) => { if (e.key === "Escape") onClose(); }; document.addEventListener("keydown", key); return () => { document.removeEventListener("keydown", key); if (root) root.inert = false; was?.focus?.(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/* The timer over the whole screen: readable from the other side of the gym, the ground says what is going on (volt: go,
   orange: the last 10 seconds, dark: rest). The rounds behind it get their tick as they end. */
export default function RoundTimer({ ses, setSes, sound, setSound, names, onClose }) {
  const [, tick] = useState(0); const tm = ses.timer; const now = Date.now(); const w = where(tm, now); const paused = tm.paused != null;
  const live = useRef({}); live.current = { ses, sound }; const master = useRef(null); const played = useRef(new Set());
  const box = useRef(null);
  const hush = () => { try { master.current?.disconnect(); } catch { /* already gone */ } master.current = null; };
  useEffect(() => { played.current = new Set(); }, [tm.t0]);
  useEffect(() => {
    const beat = () => {
      const { ses: s, sound: on } = live.current; const at = Date.now(); const next = tickDone(s, at); if (next !== s) setSes(next);
      const g = gone(s.timer, at);
      if (s.timer.paused == null) for (const c of cues(s.timer)) {
        // sounds are set a moment ahead on the audio clock, so a busy or throttled page does not make them late
        const inS = c.at - g; const id = `${c.at}${c.k}`; if (inS < -0.4 || inS > 1.2 || played.current.has(id)) continue; played.current.add(id);
        if (on && ctx?.state === "running") { if (!master.current) { master.current = ctx.createGain(); master.current.gain.value = 0.9; master.current.connect(ctx.destination); } SOUND[c.k](master.current, ctx.currentTime + Math.max(0, inS)); }
        if (BUZZ[c.k].length) setTimeout(() => { try { navigator.vibrate?.(BUZZ[c.k]); } catch { /* not supported */ } }, Math.max(0, inS * 1000));
      }
      tick((n) => n + 1);
    };
    beat(); const id = setInterval(beat, 200); return () => { clearInterval(id); hush(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useStage(box, onClose);

  const set = (timer) => { hush(); const at = Date.now(); setSes(tickDone({ ...live.current.ses, timer }, at)); };
  const kind = w.over ? "over" : w.seg.k; const warn = kind === "work" && w.left <= WARN && w.seg.secs >= 3 * WARN;
  const say = w.over ? t("Færdig") : kind === "work" ? t("Runde {a} af {b}", { a: w.round, b: w.rounds }) : kind === "rest" ? t("Pause") : t("Gør dig klar");
  const nextWork = w.over ? null : tm.segs.slice(w.idx + (kind === "work" ? 1 : 0)).find((s) => s.k === "work"); const here = kind === "work" ? w.seg : nextWork;
  const after = tm.segs[w.idx + 1];
  const sub = w.over ? "" : kind === "work" ? (after ? (after.k === "rest" ? t("Så {time} pause", { time: mmss(after.secs) }) : t("Så runde {n}", { n: w.round + 1 })) : t("Sidste runde")) : t("Så runde {a} af {b}", { a: w.round, b: w.rounds });
  const muted = !sound || ctx?.state !== "running";
  const flip = () => { if (muted) { openSound(); setSound(true); } else { hush(); setSound(false); } setTimeout(() => tick((n) => n + 1), 250); };
  return createPortal(
    <div className={`rt rt-${kind} ${warn ? "warn" : ""} ${paused ? "paused" : ""}`} role="dialog" aria-modal="true" aria-label={t("Rundetimer")} ref={box} tabIndex={-1}>
      <header><button type="button" className="rt-btn" onClick={onClose} aria-label={t("Luk rundetimeren")}><Icon name="close" /></button><span className="rt-say" aria-live="assertive">{paused ? t("Sat på pause") : say}</span><button type="button" className="rt-btn" onClick={flip} aria-pressed={!muted} aria-label={muted ? t("Slå lyd til") : t("Slå lyd fra")}><SportIcon sport={muted ? "soundOff" : "soundOn"} size={24} /></button></header>
      <div className="rt-main">
        {w.over ? <><b className="rt-time done">{t("Færdig")}</b><span className="rt-name">{t("{n} runder klaret", { n: w.rounds })}</span></>
          : <><b className="rt-time" role="timer">{mmss(w.left)}</b>{here && names(here.i) && <span className="rt-name">{names(here.i)}</span>}<span className="rt-next">{sub}</span></>}
      </div>
      <div className="rt-dots" aria-hidden="true">{tm.segs.filter((s) => s.k === "work").slice(0, 24).map((s, n) => <i key={n} className={n < w.round - (kind === "work" || w.over ? 0 : 1) ? (n === w.round - 1 && kind === "work" ? "now" : "done") : ""} />)}</div>
      <footer>{w.over ? <button type="button" className="rt-go" onClick={onClose}>{t("Til passet")}</button>
        : <><button type="button" className="rt-go" onClick={() => { openSound(); set(paused ? resume(tm, Date.now()) : pause(tm, Date.now())); }}><SportIcon sport={paused ? "play" : "pause"} size={28} />{paused ? t("Fortsæt") : t("Sæt på pause")}</button>
          <button type="button" className="rt-skip" onClick={() => { openSound(); set(skip(tm, Date.now())); }} aria-label={kind === "work" ? t("Afslut runden nu") : t("Start runden nu")}><SportIcon sport="skip" size={28} /></button></>}</footer>
    </div>, document.body);
}
