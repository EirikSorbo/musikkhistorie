// ============================================================================
//  MINE LISTER — lagringen (v7.60)
// ----------------------------------------------------------------------------
//  Det eneste stedet som vet at listene ligger i nettleseren (localStorage,
//  «pensum-lister»). Kommer det en konto, byttes denne fila ut, mens vinduet
//  og knappene er de samme (planen: git ignore/egne-lister-plan.md).
//
//  Hver endring leser det nyeste først og skriver hele objektet, så to faner
//  ikke skriver over hverandre. Er lagringen sperret eller full, lever
//  listene i minnet så lenge siden er åpen, og vinduet sier fra.
// ============================================================================

import { normaliserLister, tomt } from "./egne-modell.js";

const NOKKEL = "pensum-lister";
const SKADET = "pensum-lister-skadet";
export const LISTER_HENDELSE = "pensum:lister-endret";

let minne = null;                    // satt når den siste skrivingen feilet
let husk = { raa: undefined, data: null };   // parset utgave av det lagrede

function lesRaa() {
  try { return localStorage.getItem(NOKKEL); } catch (e) { return null; }
}

function tolk(raa) {
  if (raa === null) return { data: tomt(), skadet: false };
  try {
    return { data: normaliserLister(JSON.parse(raa)), skadet: false };
  } catch (e) {
    return { data: tomt(), skadet: true };
  }
}

export function lesLister() {
  if (minne) return minne;
  const raa = lesRaa();
  if (husk.data && husk.raa === raa) return husk.data;
  const { data } = tolk(raa);
  husk = { raa, data };
  return data;
}

// Skriver og melder fra. false = listene ligger bare i minnet.
export function lagreLister(data) {
  const forrige = lesRaa();
  try {
    // Kan ikke det gamle leses, legges det til side i stedet for å forsvinne.
    if (forrige !== null && tolk(forrige).skadet) localStorage.setItem(SKADET, forrige);
    localStorage.setItem(NOKKEL, JSON.stringify(data));
    minne = null;
  } catch (e) {
    minne = data;
  }
  meld();
  return !minne;
}

// Les, endre og skriv i ett: `endre` får det nyeste og gir det nye.
export const endreLister = (endre) => lagreLister(endre(lesLister()));

export function slettAlt() {
  try { localStorage.removeItem(NOKKEL); localStorage.removeItem(SKADET); } catch (e) { /* sperret: bare minnet */ }
  minne = null;
  meld();
}

// Kan nettleseren lagre i det hele tatt?
export function kanLagre() {
  if (minne) return false;
  try {
    localStorage.setItem(`${NOKKEL}-prove`, "1");
    localStorage.removeItem(`${NOKKEL}-prove`);
    return true;
  } catch (e) {
    return false;
  }
}

function meld() {
  document.dispatchEvent(new CustomEvent(LISTER_HENDELSE));
}

// Endret i en annen fane: denne siden skal vise det samme.
export function lyttPaaAndreFaner() {
  window.addEventListener("storage", (e) => {
    if (e.key === NOKKEL || e.key === null) meld();
  });
}
