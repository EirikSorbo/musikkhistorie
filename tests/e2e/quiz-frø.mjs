// ============================================================================
//  QUIZER TIL TESTENE (v7.65)
// ----------------------------------------------------------------------------
//  leggQuiz() skriver en quiz og posten i oversikten rett i emulatoren, slik
//  js/quiz/quiz-lager.js ville gjort.
// ============================================================================
import { lesDok, skrivDok } from "./frø.mjs";
import { lesQuiz, tilDok, oversiktPost } from "../../js/quiz/quiz-modell.js";
import { GENEALOGY } from "../../js/sjangre/genealogy-data.js";

export const idFor = (l) => GENEALOGY.find((n) => n.l === l).id;
export const EB = idFor("Electric blues");
export const spm = (question, riktig, mer = {}) => ({ type: "single", question, answers: [riktig, "Galt en", "Galt to", "Galt tre"], solutions: [0], cooldown: 5, time: 20, note: "Forklaringen.", ...mer });
export const FIL = {
  gameMode: "quiz", subject: "Chicago", historieapp: { format: 1, sted: EB, sjanger: "Electric blues", niva: "grunnleggende" },
  questions: [
    spm("Hvem gjorde deltabluesen elektrisk?", "Muddy Waters", { historieapp: { kort: "artist:muddy", godta: "Waters" } }),
    spm("Hvilket selskap ga ut Muddy Waters?", "Chess"),
    { type: "estimation", question: "Når kom «Hoochie Coochie Man»?", answers: [], solutions: [1954], cooldown: 5, time: 20, note: "Willie Dixon skrev den.", options: { inputMode: "slider", min: 1930, max: 1970, step: 1, margin: 2 } },
  ],
};

export async function leggQuiz(id, fil = FIL, mer = {}) {
  const q = { ...lesQuiz(fil), id, laget: "2026-12-01T10:00:00.000Z", oppdatert: "2026-12-01T10:00:00.000Z", ...mer };
  if (mer.sjekket) q.sporsmal.forEach((s) => { s.sjekket = true; });
  delete q.sjekket;
  await skrivDok("quizer", id, tilDok(q));
  const o = (await lesDok("quizer", "oversikt")) || { quizer: {} };
  o.quizer[id] = oversiktPost(q);
  await skrivDok("quizer", "oversikt", o);
  return q;
}
