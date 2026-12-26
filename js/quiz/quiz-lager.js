// ============================================================================
//  QUIZ-LAGERET — lesing og lagring av quizene (v7.65)
// ----------------------------------------------------------------------------
//  Oversikten (ett dokument) lyttes det på når en lærer er innlogget. Selve
//  quizene leses først når de trengs: én når den åpnes, alle når læreren søker,
//  importerer eller tar sikkerhetskopi. En quiz som er lest, brukes på nytt så
//  lenge oversikten viser den samme utgaven av den (oppdatert).
//
//  Hver lagring skriver quizen og innslaget i oversikten sammen (store.js), og
//  for åpne quizer også innslaget i lista studentene ser (apne-quizer.js).
//  Spriker de likevel, retter hentAlle() listene.
// ============================================================================

import { onAuthChange, lyttQuizoversikt, hentQuiz, hentQuizer, skrivQuizer } from "../data/store.js";
import { TEACHER_EMAILS } from "../firebase-config.js";
import { fraDok, tilDok, oversiktPost, apenPost, lesOversikt, nyQuizId } from "./quiz-modell.js";
import { apneLastet, lagredeApne } from "./apne-quizer.js";
import { settQuizer, quizPoster, quizerLastet, finnQuizPost } from "./quiz-liste.js";

const lest = new Map();   // id → quizen
let avmeld = null;
let startet = false;

const erLaerer = (user) => !!user && !user.isAnonymous && TEACHER_EMAILS.includes(user.email);
export const REGELFEIL = "Reglene for quizene er ikke publisert ennå. Publiser firestore.rules i Firebase-konsollen, og last siden på nytt.";
export const feiltekst = (err) => (err?.code === "permission-denied" ? REGELFEIL : `Noe gikk galt (${err?.message || err}).`);

// Kalles én gang per side (trygt å kalle flere ganger). Følger innloggingen.
export function startQuizer() {
  if (startet) return;
  startet = true;
  onAuthChange((user) => {
    if (erLaerer(user)) {
      if (avmeld) return;
      avmeld = lyttQuizoversikt((d) => settQuizer({ liste: lesOversikt(d), lastet: true }), (err) => {
        avmeld = null;
        settQuizer({ feil: feiltekst(err) });
      });
    } else if (avmeld || quizerLastet()) {
      avmeld?.();
      avmeld = null;
      lest.clear();
      settQuizer({});
    }
  });
}

// Det som skal skrives i studentenes liste for én quiz: { apen: innslaget eller
// null }, eller ingenting når lista alt stemmer.
function apenEndring(id, q) {
  const ny = q?.apen ? apenPost(q) : null, naa = lagredeApne().find((p) => p.id === id);
  if (!apneLastet()) return ny || finnQuizPost(id)?.apen ? { apen: ny } : {};
  return ny ? (naa && Object.keys(ny).every((k) => ny[k] === naa[k]) ? {} : { apen: ny }) : naa ? { apen: null } : {};
}

const kopi = (q) => JSON.parse(JSON.stringify(q));
const fersk = (id) => { const q = lest.get(id), p = finnQuizPost(id); return q && (!p || p.oppdatert === q.oppdatert) ? q : null; };

// Én quiz, som en kopi kalleren kan endre fritt. null når den er slettet.
export async function hent(id) {
  if (!fersk(id)) {
    const q = fraDok(id, await hentQuiz(id));
    if (!q) { lest.delete(id); return null; }
    lest.set(id, q);
  }
  return kopi(lest.get(id));
}

export async function hentAlle() {
  const poster = quizPoster();
  if (!quizerLastet() || !poster.every((p) => fersk(p.id))) {
    const alle = (await hentQuizer()).map(({ id, data }) => fraDok(id, data)).filter(Boolean);
    lest.clear();
    for (const q of alle) lest.set(q.id, q);
    if (quizerLastet()) await rettOversikten(alle);
  }
  return [...lest.values()].map(kopi);
}

// Innslag som mangler, er gamle eller hører til en quiz som er borte.
async function rettOversikten(alle) {
  const feil = [], naa = new Map(quizPoster().map((p) => [p.id, p]));
  for (const q of alle) {
    const post = oversiktPost(q), p = naa.get(q.id);
    const apen = apneLastet() ? apenEndring(q.id, q) : {};
    if (!p || "apen" in apen || Object.keys(post).some((k) => post[k] !== p[k])) feil.push({ id: q.id, post, ...apen });
    naa.delete(q.id);
  }
  for (const id of naa.keys()) feil.push({ id, post: null, ...apenEndring(id, null) });
  if (feil.length) await skrivQuizer(feil).catch((e) => console.warn("Quizoversikten ble ikke rettet:", e?.message || e));
}

// Lagrer én eller flere quizer. De som ikke har id, er nye. Returnerer dem slik
// de ble lagret.
export async function lagre(quizer) {
  const naa = new Date().toISOString();
  const klare = [quizer].flat().map((q) => ({ ...q, id: q.id || nyQuizId(), laget: q.laget || naa, oppdatert: naa }));
  await skrivQuizer(klare.map((q) => ({ id: q.id, data: tilDok(q), post: oversiktPost(q), ...apenEndring(q.id, q) })));
  for (const q of klare) lest.set(q.id, kopi(q));
  return klare.map(kopi);
}

export async function slett(id) {
  await skrivQuizer([{ id, post: null, ...apenEndring(id, null) }]);
  lest.delete(id);
}
