// ============================================================================
//  MINE LISTER — kopien som fil (v7.62, lå i egne-modell.js)
// ----------------------------------------------------------------------------
//  «Ta kopi» lagrer listene, det studenten har sett og hørt, og notatene som
//  én fil. «Hent fra kopi» leser den. En kopi av én liste (når en delt liste er
//  for lang for en lenke) har samme form, men aldri historikk eller notater.
//  Filer fra før v7.62 har bare lister. Ren modul (Node-testbar).
// ============================================================================

import { FORMAT, normaliserLister } from "./egne-modell.js";
import { normaliserHistorikk, harHistorikk } from "./historikk-modell.js";
import { normaliserNotater, harNotater } from "./notat-modell.js";

export const KOPI_TYPE = "historieappen-lister";

export const kopiTekst = (data, { historikk = null, notater = null } = {}, naa = Date.now()) => JSON.stringify({
  type: KOPI_TYPE, v: FORMAT, laget: new Date(naa).toISOString(), lister: data.lister,
  ...(historikk && harHistorikk(historikk) ? { historikk: { sett: historikk.sett, hort: historikk.hort } } : {}),
  ...(notater && harNotater(notater) ? { notater: notater.notater } : {}),
}, null, 1);

// `navn` gir en kopi av én liste filnavn etter lista.
export const kopiFilnavn = (naa = Date.now(), navn = "mine-lister") => {
  const d = new Date(naa);
  const to = (n) => String(n).padStart(2, "0");
  const trygt = navn.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "liste";
  return `${trygt}-${d.getFullYear()}-${to(d.getMonth() + 1)}-${to(d.getDate())}.json`;
};

// { data, historikk, notater } eller { feil } med teksten studenten får.
export function lesKopi(tekst) {
  let raa = null;
  try { raa = JSON.parse(tekst); } catch (e) { /* ikke JSON: samme melding som en fremmed fil */ }
  if (raa?.type !== KOPI_TYPE) return { feil: "Dette er ikke en kopi av listene dine. Velg fila du lastet ned med «Ta kopi»." };
  if (Number(raa.v) > FORMAT) return { feil: "Kopien er laget med en nyere utgave av appen. Last siden på nytt og prøv igjen." };
  const data = normaliserLister(raa);
  const historikk = normaliserHistorikk(raa.historikk);
  const notater = normaliserNotater(raa);
  return data.lister.length || harHistorikk(historikk) || harNotater(notater)
    ? { data, historikk, notater } : { feil: "Det er ingenting i denne kopien." };
}
