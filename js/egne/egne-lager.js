// ============================================================================
//  MINE LISTER — lagringen (v7.60)
// ----------------------------------------------------------------------------
//  Det eneste stedet som vet at dataene ligger i nettleseren (localStorage).
//  Kommer det en konto, byttes denne fila ut, mens vinduet og knappene er de
//  samme (planen: git ignore/egne-lister-plan.md).
//
//  Listene («pensum-lister»), det studenten har sett og hørt
//  («pensum-historikk», v7.62), notatene («pensum-notater», v7.63) og svarene
//  fra øvingen («pensum-oving», v7.64) lagres hver for seg, så en feil i det
//  ene aldri kan ødelegge det andre.
//
//  Hver endring leser det nyeste først og skriver hele objektet, så to faner
//  ikke skriver over hverandre. Er lagringen sperret eller full, lever
//  dataene i minnet så lenge siden er åpen, og vinduet sier fra.
// ============================================================================

import { normaliserLister, tomt } from "./egne-modell.js";
import { normaliserHistorikk, tomHistorikk } from "./historikk-modell.js";
import { normaliserNotater, tommeNotater } from "./notat-modell.js";
import { normaliserOving, tomOving } from "./oving-modell.js";
import { normaliserSolo, tomSolo } from "../quiz/solo-resultat.js";

export const LISTER_HENDELSE = "pensum:lister-endret";
export const HISTORIKK_HENDELSE = "pensum:historikk-endret";
export const NOTAT_HENDELSE = "pensum:notater-endret";
export const OVING_HENDELSE = "pensum:oving-endret";
export const SOLO_HENDELSE = "pensum:solo-endret";

function lagLager({ nokkel, hendelse, normaliser, tomt: nytt }) {
  const skadetNokkel = `${nokkel}-skadet`;
  let minne = null;                            // satt når den siste skrivingen feilet
  let husk = { raa: undefined, data: null };   // parset utgave av det lagrede

  const lesRaa = () => { try { return localStorage.getItem(nokkel); } catch (e) { return null; } };
  const meld = () => document.dispatchEvent(new CustomEvent(hendelse));

  function tolk(raa) {
    if (raa === null) return { data: nytt(), skadet: false };
    try {
      return { data: normaliser(JSON.parse(raa)), skadet: false };
    } catch (e) {
      return { data: nytt(), skadet: true };
    }
  }

  function les() {
    if (minne) return minne;
    const raa = lesRaa();
    if (husk.data && husk.raa === raa) return husk.data;
    const { data } = tolk(raa);
    husk = { raa, data };
    return data;
  }

  // Skriver og melder fra. false = dataene ligger bare i minnet.
  function lagre(data) {
    const forrige = lesRaa();
    try {
      // Kan ikke det gamle leses, legges det til side i stedet for å forsvinne.
      if (forrige !== null && tolk(forrige).skadet) localStorage.setItem(skadetNokkel, forrige);
      localStorage.setItem(nokkel, JSON.stringify(data));
      minne = null;
    } catch (e) {
      minne = data;
    }
    meld();
    return !minne;
  }

  function slett() {
    try { localStorage.removeItem(nokkel); localStorage.removeItem(skadetNokkel); } catch (e) { /* sperret: bare minnet */ }
    minne = null;
    meld();
  }

  // Les, endre og skriv i ett: `f` får det nyeste og gir det nye. Er det det
  // samme, skrives ingenting (uten når det bare ligger i minnet: prøv igjen).
  function endre(f) {
    const naa = les(), ny = f(naa);
    return ny === naa && !minne ? true : lagre(ny);
  }

  return { nokkel, les, endre, slett, meld, iMinnet: () => !!minne };
}

const lister = lagLager({ nokkel: "pensum-lister", hendelse: LISTER_HENDELSE, normaliser: normaliserLister, tomt });
const historikk = lagLager({ nokkel: "pensum-historikk", hendelse: HISTORIKK_HENDELSE, normaliser: normaliserHistorikk, tomt: tomHistorikk });
const notater = lagLager({ nokkel: "pensum-notater", hendelse: NOTAT_HENDELSE, normaliser: normaliserNotater, tomt: tommeNotater });
const oving = lagLager({ nokkel: "pensum-oving", hendelse: OVING_HENDELSE, normaliser: normaliserOving, tomt: tomOving });
const solo = lagLager({ nokkel: "pensum-quiz-solo", hendelse: SOLO_HENDELSE, normaliser: normaliserSolo, tomt: tomSolo });
const alle = [lister, historikk, notater, oving, solo];

export const lesLister = lister.les;
export const endreLister = lister.endre;
export const lesHistorikk = historikk.les;
export const endreHistorikk = historikk.endre;
export const lesNotater = notater.les;
export const endreNotater = notater.endre;
export const lesOving = oving.les;
export const endreOving = oving.endre;
export const lesSolo = solo.les;
export const endreSolo = solo.endre;

export const slettAlt = () => alle.forEach((l) => l.slett());

// Kan nettleseren lagre i det hele tatt?
export function kanLagre() {
  if (alle.some((l) => l.iMinnet())) return false;
  try {
    localStorage.setItem("pensum-lister-prove", "1");
    localStorage.removeItem("pensum-lister-prove");
    return true;
  } catch (e) {
    return false;
  }
}

// Endret i en annen fane: denne siden skal vise det samme.
export function lyttPaaAndreFaner() {
  window.addEventListener("storage", (e) => {
    alle.forEach((l) => { if (e.key === l.nokkel || e.key === null) l.meld(); });
  });
}
