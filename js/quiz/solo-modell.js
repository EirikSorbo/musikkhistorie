// ============================================================================
//  SOLO — rundene og rettingen (v7.68, etter Quiz Solo)
// ----------------------------------------------------------------------------
//  Studenten tar en quiz alene og velger selv hvordan: med alternativene, med
//  skjult fasit («hadde rett» eller «bommet»), eller ved å skrive svaret.
//  Spørsmål som ikke kan stilles på den valgte måten, stilles med alternativene.
//
//    runde: { id, tittel, maate, klokke, tid, sporsmal, svar: [{ gitt, ok }], naa }
//
//  naa er svaret på spørsmålet som står åpent: { gitt, valg, ok }. ok er null til
//  studenten selv har sagt om det var riktig. Funksjonene gir en ny runde og
//  rører ikke den de får. Ren modul (Node-testbar).
// ============================================================================

import { stokkSvar, riktigeSvar, kanSkjules, kanSkrives, erSantUsant, nokkel } from "./quiz-modell.js";

export const MAATER = [
  ["valg", "Alternativer", "Trykk på svaret du tror er riktig"],
  ["skjult", "Skjult fasit", "Tenk selv, vis fasiten, og si om du hadde rett"],
  ["skriv", "Skriv svaret", "Små skrivefeil godtas"],
];
export const KLOKKER = [[0, "Ingen"], [15, "15 sekunder"], [30, "30 sekunder"], [60, "60 sekunder"]];

const FELT = ["id", "type", "question", "answers", "solutions", "note", "media", "options", "kort", "godta", "enhet"];
const slank = (q) => Object.fromEntries(FELT.filter((k) => q[k] !== undefined).map((k) => [k, q[k]]));

export const nyRunde = (quiz, sporsmal, { maate = "valg", klokke = 0, naa = Date.now(), tilfeldig = Math.random } = {}) => ({
  id: quiz.id, tittel: quiz.tittel, maate, klokke, tid: naa,
  sporsmal: sporsmal.map((q) => slank(stokkSvar(q, tilfeldig))), svar: [], naa: null,
});

export const nr = (r) => r.svar.length;
export const ferdig = (r) => nr(r) >= r.sporsmal.length;
export const poeng = (r) => r.svar.filter((s) => s.ok).length;
export const sporsmalNaa = (r) => r.sporsmal[nr(r)] || null;

// "valg" | "flere" | "tall" | "skriv" | "skjult"
export function maateFor(r, q) {
  if (r.maate === "skjult" && kanSkjules(q) && !erSantUsant(q)) return "skjult";
  if (q.type === "estimation") return "tall";
  if (r.maate === "skriv" && kanSkrives(q)) return "skriv";
  return q.type === "multi" ? "flere" : "valg";
}

// Lyd og video må få spilles ferdig, så klokka gjelder ikke dem.
export const harKlokke = (r, q) => r.klokke > 0 && !["audio", "video"].includes(q.media?.type);

// ----------------------------------------------------------------------------
//  Rettingen av det studenten skriver
// ----------------------------------------------------------------------------

const uten = (s) => nokkel(s).replace(/^(en|ei|et|den|det|de|the|a|an) (?=.)/, "");

function avstand(a, b) {
  let forrige = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const rad = [i];
    for (let j = 1; j <= b.length; j++) rad[j] = Math.min(forrige[j] + 1, rad[j - 1] + 1, forrige[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    forrige = rad;
  }
  return forrige[b.length];
}

export const lesTall = (v) => { const t = String(v ?? "").replace(/\s/g, "").replace(",", "."); return t !== "" && Number.isFinite(Number(t)) ? Number(t) : null; };

// Små skrivefeil godtas i ord, ikke i tall. Et av de gale alternativene er
// aldri riktig, selv om det ligner.
export function erRett(q, gitt) {
  if (q.type === "estimation") {
    const n = lesTall(gitt);
    return n !== null && Math.abs(n - q.solutions[0]) <= (q.options?.margin || 0);
  }
  const g = uten(gitt);
  if (!g || q.answers.some((a, i) => !q.solutions.includes(i) && uten(a) === g)) return false;
  return [...riktigeSvar(q), ...String(q.godta || "").split(/[;/]/)].map(uten).filter(Boolean)
    .some((k) => k === g || (!/\d/.test(k + g) && k.length > 3 && avstand(k, g) <= Math.min(2, Math.floor(k.length / 4))));
}

// ----------------------------------------------------------------------------
//  Gangen i runden
// ----------------------------------------------------------------------------

export function svarPaa(r, { tekst = "", valg = [] } = {}) {
  const q = sporsmalNaa(r);
  if (!q || r.naa) return r;
  const m = maateFor(r, q), valgt = [...valg].sort((a, b) => a - b);
  const ok = m === "skjult" ? null : m === "valg" || m === "flere" ? valgt.join() === [...q.solutions].sort((a, b) => a - b).join() : erRett(q, tekst);
  const gitt = m === "valg" || m === "flere" ? valgt.map((i) => q.answers[i]).join(", ") : String(tekst).trim();
  return { ...r, naa: { gitt: gitt.slice(0, 200), valg: valgt, ok } };
}

// Studentens egen dom: «hadde rett», eller «tell som riktig likevel».
export const settDom = (r, ok) => (r.naa ? { ...r, naa: { ...r.naa, ok: !!ok } } : r);

export const videre = (r) => (r.naa && r.naa.ok !== null ? { ...r, svar: [...r.svar, { gitt: r.naa.gitt, ok: r.naa.ok }], naa: null } : r);
