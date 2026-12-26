// ============================================================================
//  ÅPNE QUIZER — lista over quizene studentene kan ta selv (v7.68)
// ----------------------------------------------------------------------------
//  content/apneQuizer: { quizer: { "<id>": { tittel, sted, sjangernavn, niva,
//  antall } } }. Dokumentet følger samlepakken, så lista koster ingen ekstra
//  lesinger. Spørsmålene ligger i samlingen quizer og leses først når studenten
//  starter en quiz: én lesing.
//
//  quiz-lager.js skriver innslaget når læreren åpner, stenger eller retter en
//  quiz. shared-data.js fyller lista her. Er «Quiz» ikke slått på i «Synlig for
//  studentene», er den tom for alle. Ren modul uten nettverk.
// ============================================================================

import { SKJUL_I_STUDENTVISNING } from "../felles/feature-flags.js";

// Sendes på document når lista er lest, og når den endres.
export const APNE_HENDELSE = "pensum:apne-quizer";

let poster = [];
let lastet = false;

const tekst = (v) => String(v ?? "").trim();

export function settApneQuizer(dok) {
  const foer = JSON.stringify([lastet, poster]);
  lastet = true;
  poster = Object.entries(dok?.quizer && typeof dok.quizer === "object" ? dok.quizer : {})
    .filter(([id, p]) => /^q[a-z0-9]{5,24}$/.test(id) && p && Number(p.antall) > 0)
    .map(([id, p]) => ({ id, tittel: tekst(p.tittel) || "Quiz", sted: tekst(p.sted), sjangernavn: tekst(p.sjangernavn), niva: tekst(p.niva), antall: Number(p.antall) }))
    .sort((a, b) => a.tittel.localeCompare(b.tittel, "no", { numeric: true }) || a.id.localeCompare(b.id));
  if (JSON.stringify([lastet, poster]) !== foer && typeof document !== "undefined") document.dispatchEvent(new CustomEvent(APNE_HENDELSE));
}

export const apneQuizer = () => (SKJUL_I_STUDENTVISNING.quiz ? [] : poster);
export const finnApen = (id) => apneQuizer().find((p) => p.id === id) || null;
export const apneQuizerPaa = (sted) => apneQuizer().filter((p) => p.sted === sted);

// Det som ligger i databasen, uansett bryteren. Bare for quiz-lager.js.
export const apneLastet = () => lastet;
export const lagredeApne = () => poster;
