// ============================================================================
//  QUIZ — inngangene for studentene (v7.68)
// ----------------------------------------------------------------------------
//  Quiz-ikonet i toppmenyen, ?quiz=1, knappen på sjangerkortet og quizene i en
//  delt time. Vinduet (solo.js) hentes først når det trengs.
//
//  Ikonet er skjult for alle til læreren slår på «Quiz» i «Synlig for
//  studentene» (html.skjul-quiz, js/felles/feature-flags.js).
// ============================================================================

import { apneQuizerPaa } from "./apne-quizer.js";
import { SKJUL_I_STUDENTVISNING } from "../felles/feature-flags.js";
import { melding } from "../ui/ui-modal.js";

const medVinduet = (f) => import("./solo.js").then(f)
  .catch((e) => { console.warn(e); void melding("Quizen lot seg ikke åpne. Sjekk nettet og prøv igjen."); });

export const apneQuizliste = (sted = null) => medVinduet((m) => m.apneListe(sted));
export const apneSoloQuiz = (id) => medVinduet((m) => m.apneSolo(id));

// Fra sjangerkortet: rett til quizen når det bare er én.
export function apneQuizPaaSjanger(sted) {
  const q = apneQuizerPaa(sted);
  if (q.length === 1) void apneSoloQuiz(q[0].id); else void apneQuizliste(sted);
}

export function initQuizInngang() {
  document.querySelectorAll("[data-quiz]").forEach((a) => a.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    void apneQuizliste();
  }));
  const u = new URL(window.location.href);
  if (!u.searchParams.has("quiz")) return;
  u.searchParams.delete("quiz");
  window.history.replaceState(null, "", u);
  // Bryteren kommer med innholdet. Er den av i speilet fra sist, ventes det på den.
  if (!SKJUL_I_STUDENTVISNING.quiz) return void apneQuizliste();
  const naar = () => { if (SKJUL_I_STUDENTVISNING.quiz) return; document.removeEventListener("pensum:synlighet", naar); void apneQuizliste(); };
  document.addEventListener("pensum:synlighet", naar);
}
