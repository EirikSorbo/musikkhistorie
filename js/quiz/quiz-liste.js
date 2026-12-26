// ============================================================================
//  QUIZ-LISTA — oversikten som er lest, uten Firebase (v7.65)
// ----------------------------------------------------------------------------
//  Ett kort innslag per quiz (tittel, sjanger, antall, status), lastestatus og
//  lyttere. Ren modul uten nettverk, som slides-liste.js, så sjangerkortet,
//  søket og kjøreplanene kan lese den uten å dra med seg Firebase.
//  quiz-lager.js fyller den når en lærer er innlogget. For alle andre står den
//  tom og «ikke lastet».
// ============================================================================

import { GENEALOGY, META_GENRE_ORDER } from "../sjangre/genre-model.js";

let poster = [];
let lastet = false;
let feil = "";
const lyttere = new Set();

export const quizPoster = () => poster;
export const quizerLastet = () => lastet;
export const quizerFeil = () => feil;
export const finnQuizPost = (id) => poster.find((p) => p.id === id) || null;
export const quizerPaa = (sted) => poster.filter((p) => p.sted === sted);

// Varsles når lista, lastingen eller feilen endrer seg. Returnerer avmelding.
export function onQuizerEndret(fn) {
  lyttere.add(fn);
  return () => lyttere.delete(fn);
}

// Spillet som pågår i denne fanen (js/quiz/quiz-spill.js). Nøkkelen bor her, så
// siden kan se etter det uten å laste spillvinduet.
export const PAGAR = "pensum-quiz-spill";
export const quizPagar = () => { try { return !!sessionStorage.getItem(PAGAR); } catch { return false; } };

export function settQuizer({ liste = [], lastet: l = false, feil: f = "" } = {}) {
  poster = Array.isArray(liste) ? liste : [];
  lastet = !!l;
  feil = String(f || "");
  lyttere.forEach((fn) => { try { fn(); } catch (e) { console.warn(e); } });
}

// Sjangertreet slik quiz-modell.js vil ha det, sjangrene i tidsrekkefølge.
export const quizTre = () => ({
  noder: GENEALOGY.map(({ id, l, f, g, r }) => ({ id, l, f, g, r: r || 0 })).sort((a, b) => a.r - b.r),
  metaer: META_GENRE_ORDER,
});
