import React, { useState } from "react";
import { t, tn, locale } from "./i18n.js";
import { cleanFloors, climbOf, MAX_FLOORS } from "./floors.js";

export const floorsText = (n) => tn(n, "1 etage", "{n} etager");
const nf = (x, d = 0) => x.toLocaleString(locale(), { maximumFractionDigits: d });

/* What the typed number means: metres up, floors a minute, and the share of the race's climb. */
export function FloorsNote({ floors, min, raceVert }) {
  const n = cleanFloors(floors); if (!n) return <span className="muted">{t("Se tallet på maskinen eller uret. Strava sender det ikke med.")}</span>;
  const m = climbOf(n), share = +raceVert > 0 ? Math.round((m / raceVert) * 100) : 0;
  return <><b>{t("Ca. {m} m op", { m: nf(m) })}{min > 0 ? ` · ${t("{n} etager i minuttet", { n: nf(n / min, 1) })}` : ""}</b><span className="muted">{share >= 1 ? `${t("Det er {p} % af løbets {v} m+.", { p: nf(share), v: nf(+raceVert) })} ` : ""}{t("Tæller med i dine højdemeter, ikke i løbe-km.")}</span></>;
}

/* A button on a stair session; a tap opens one number to fill in. No <form>: it also sits inside the day form. */
export default function FloorsEdit({ a, raceVert, onSave }) {
  const [v, setV] = useState(null); const bad = v != null && v !== "" && !cleanFloors(v);
  const save = () => { if (bad) return; onSave(a.id, v); setV(null); };
  if (v == null) return <button type="button" className={`btn ghost floors-btn ${a.floors ? "" : "hint"}`} onClick={() => setV(a.floors ? String(a.floors) : "")}>{a.floors ? t("Ret {what}", { what: floorsText(a.floors) }) : t("+ Skriv etager")}</button>;
  return (
    <div className="incline inline floors">
      <div className="dayform-row">
        <label>{t("Etager")}<input type="number" min="0" max={MAX_FLOORS} step="1" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} placeholder={t("fx 80")} aria-invalid={bad} autoFocus /></label>
        <button type="button" className="btn" onClick={save} disabled={bad}>{t("Gem")}</button>
      </div>
      <div className="incline-note">{bad ? <span className="muted">{t("Skriv et tal mellem 1 og {n}.", { n: nf(MAX_FLOORS) })}</span> : <FloorsNote floors={v} min={a.min} raceVert={raceVert} />}</div>
    </div>
  );
}
