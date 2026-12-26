// ============================================================================
//  NOTATER — modellen (v7.63, trinn 4 i git ignore/egne-lister-plan.md)
// ----------------------------------------------------------------------------
//  Studentens egne notater på kort og lytteeksempler, ett per kort. Ren modul
//  uten DOM og lagring (Node-testbar). Alle funksjonene gir et nytt objekt og
//  rører ikke det de får inn.
//
//    { v: 1, notater: { "<vis>": { tekst, spor, navn, endret } } }
//
//  `spor` er «Spør om dette i timen». Et kort kan være merket uten tekst: da
//  er spørsmålet kortet selv. Uten tekst og uten merke finnes ikke notatet.
//  `navn` er navnet kortet hadde, så notatet kan kjennes igjen også når kortet
//  er skjult eller omdøpt.
//
//  Adressene er de samme som i listene (listeVis). Hvor notatene ligger, vet
//  bare js/egne/egne-lager.js.
// ============================================================================

import { listeVis } from "./egne-modell.js";

export const NOTAT_FORMAT = 1;
export const NOTAT_TEGN = 2000;
export const NOTAT_MAKS = 1000;
const NAVN_TEGN = 200;

export const tommeNotater = () => ({ v: NOTAT_FORMAT, notater: {} });

const renTekst = (t) => (typeof t === "string" ? t.replace(/\r\n?/g, "\n").slice(0, NOTAT_TEGN).trimEnd() : "");
const renNavn = (t) => (typeof t === "string" ? t.replace(/\s+/g, " ").trim().slice(0, NAVN_TEGN) : "");

// Nyeste først, som [vis, notat].
const nyeste = (notater) => Object.entries(notater).sort((a, b) => b[1].endret - a[1].endret || a[0].localeCompare(b[0]));

// Det som ligger lagret, eller en kopi, i gyldig form. Kaster aldri.
export function normaliserNotater(raa) {
  const ut = {};
  const kilde = raa?.notater;
  if (!kilde || typeof kilde !== "object" || Array.isArray(kilde)) return tommeNotater();
  for (const [k, n] of Object.entries(kilde)) {
    const vis = listeVis(k);
    const tekst = renTekst(n?.tekst), spor = n?.spor === true;
    if (!vis || (!tekst.trim() && !spor)) continue;
    const endret = Number.isFinite(n.endret) && n.endret > 0 ? Math.trunc(n.endret) : 0;
    if (!ut[vis] || endret > ut[vis].endret) ut[vis] = { tekst, spor, navn: renNavn(n.navn), endret };
  }
  return { v: NOTAT_FORMAT, notater: Object.fromEntries(nyeste(ut).slice(0, NOTAT_MAKS)) };
}

export const finnNotat = (data, vis) => data.notater[listeVis(vis)] || null;
export const harNotater = (data) => Object.keys(data.notater).length > 0;

export function slettNotat(data, vis) {
  const k = listeVis(vis);
  if (!data.notater[k]) return data;
  const { [k]: ut, ...notater } = data.notater;
  return { ...data, notater };
}

// Lagrer notatet slik feltet står. Tomt felt uten merke sletter det. status:
// «lagret», «likt» (ingenting å skrive), «slettet», «full» eller «ugyldig».
export function settNotat(data, vis, { tekst = "", spor = false, navn = "" }, naa = Date.now()) {
  const k = listeVis(vis);
  if (!k) return { data, status: "ugyldig" };
  const fra = data.notater[k];
  const ny = { tekst: renTekst(tekst), spor: !!spor, navn: renNavn(navn) || fra?.navn || "", endret: naa };
  if (!ny.tekst.trim() && !ny.spor) return fra ? { data: slettNotat(data, k), status: "slettet" } : { data, status: "likt" };
  if (fra && fra.tekst === ny.tekst && fra.spor === ny.spor) return { data, status: "likt" };
  if (!fra && Object.keys(data.notater).length >= NOTAT_MAKS) return { data, status: "full" };
  return { data: { ...data, notater: { ...data.notater, [k]: ny } }, status: "lagret" };
}

// «Spør om dette i timen» av eller på, uten å røre teksten.
export function settSpor(data, vis, spor, naa = Date.now()) {
  const n = finnNotat(data, vis);
  return n ? settNotat(data, vis, { ...n, spor }, naa).data : data;
}

// { sporsmal, notater }, sist endret først. Et notat står bare ett av stedene.
export function delt(data) {
  const alle = nyeste(data.notater).map(([vis, n]) => ({ vis, ...n }));
  return { sporsmal: alle.filter((n) => n.spor), notater: alle.filter((n) => !n.spor) };
}

// Spørsmålene som ren tekst: ett kort per avsnitt. `navnPaa` gir navnet nå.
export const sporsmalTekst = (sporsmal, navnPaa = (n) => n.navn) =>
  sporsmal.map((n) => (n.tekst.trim() ? `${navnPaa(n)}: ${n.tekst.trim()}` : navnPaa(n))).join("\n\n");

// En kopi inn i det som ligger her. Ingen notater slettes. Finnes notatet fra
// før, beholdes det som er endret sist.
export function flettNotater(data, kopi) {
  const notater = { ...data.notater };
  let nye = 0, oppdatert = 0, utenPlass = 0;
  for (const [k, n] of nyeste(kopi.notater)) {
    if (!notater[k]) {
      if (Object.keys(notater).length >= NOTAT_MAKS) { utenPlass++; continue; }
      notater[k] = n;
      nye++;
    } else if (n.endret > notater[k].endret) {
      notater[k] = n;
      oppdatert++;
    }
  }
  return { data: { ...data, notater }, nye, oppdatert, utenPlass };
}
