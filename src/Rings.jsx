import { t, getLang } from "./i18n.js";

/* Dagsform as three rings, outermost first: resting HR, sleep, load. A ring is full when that number costs nothing:
   HR at or under the normal, 7 hours of sleep (the rule's own limit), load (ACWR) at 1.3 or under. Missing: empty track. */
const dec = (n) => String(n).replace(".", getLang() === "da" ? "," : ".");
export function ringsOf(form) {
  const of = (k) => form?.parts.find((x) => x.k === k); const hr = of("hr"), sl = of("sleep"), ld = of("load");
  return [
    { k: "hr", label: t("Hvilepuls"), v: hr ? 1 + hr.pts / 55 : null, text: hr ? String(hr.hr) : "–", sub: hr ? t("normal {n}", { n: hr.normal }) : "" },
    { k: "sleep", label: t("Søvn"), v: sl ? Math.min(1, sl.sleep / 7) : null, text: sl ? t("{h} t", { h: dec(sl.sleep) }) : "–", sub: sl ? (sl.sleep >= 7 ? t("nok") : t("under 7 t")) : "" },
    { k: "load", label: t("Belastning"), v: ld ? 1 + ld.pts / 20 : null, text: ld ? dec(Math.round(ld.acwr * 100) / 100) : "–", sub: ld ? "ACWR" : "" },
  ];
}
export default function Rings({ form, size = 76 }) {
  return (
    <span className="rd-dial" style={{ width: size, height: size }}>
      <svg className="rd-ring" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
        {ringsOf(form).map((r, i) => { const R = 45 - i * 11, c = 2 * Math.PI * R; const v = r.v == null ? 0 : Math.max(0.04, Math.min(1, r.v)); return (
          <g key={r.k} transform="rotate(-90 50 50)"><circle cx="50" cy="50" r={R} fill="none" className="rt-track" strokeWidth="8" />{r.v != null && <circle cx="50" cy="50" r={R} fill="none" className={`rg-${r.k}`} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${v * c} ${c + 1}`} />}</g>); })}
      </svg>
      <span className="rd-score">{form ? form.score : "–"}</span>
    </span>
  );
}
