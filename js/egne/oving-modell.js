// ============================================================================
//  ØV PÅ LISTA — modellen (v7.64, trinn 5 i git ignore/egne-lister-plan.md)
// ----------------------------------------------------------------------------
//  Hva studenten har svart på øvingskortene, og gangen i en runde. Ren modul
//  uten DOM og lagring (Node-testbar). Alle funksjonene gir et nytt objekt og
//  rører ikke det de får inn.
//
//    { v: 1, svar: { "<vis>": { kan, tid } } }
//
//  Svaret hører til kortet, ikke til lista: ligger samme artist i to lister,
//  er det samme svar. Bare det FØRSTE svaret i en runde lagres. Kortet
//  studenten er usikker på, kommer igjen på slutten av runden, men da er
//  punktene nettopp lest, så det svaret sier lite om hva som sitter.
//
//  Runden lever bare så lenge vinduet er åpent. Hvor svarene ligger, vet bare
//  js/egne/egne-lager.js.
// ============================================================================

import { parseVisVerdi } from "../felles/vis-lenke.js";
import { listeVis } from "./egne-modell.js";

export const OVING_FORMAT = 1;
// Flere enn alle kortene som kan ha punkter. De eldste svarene går ut først.
export const OVING_MAKS = 3000;

// Bare disse har oppsummeringspunkter (js/felles/punkter.js).
const TYPER = new Set(["artist", "sjanger", "tech"]);
export const ovVis = (vis) => { const k = listeVis(vis); return k && TYPER.has(parseVisVerdi(k).hva) ? k : null; };

export const tomOving = () => ({ v: OVING_FORMAT, svar: {} });
export const harOving = (data) => Object.keys(data.svar).length > 0;

// Det som ligger lagret, eller en kopi, i gyldig form. Kaster aldri.
export function normaliserOving(raa) {
  const kilde = raa?.svar;
  if (!kilde || typeof kilde !== "object" || Array.isArray(kilde)) return tomOving();
  const ut = {};
  for (const [k, s] of Object.entries(kilde)) {
    const vis = ovVis(k);
    if (!vis || typeof s?.kan !== "boolean" || !Number.isFinite(s.tid) || s.tid <= 0) continue;
    if (!ut[vis] || s.tid > ut[vis].tid) ut[vis] = { kan: s.kan, tid: Math.trunc(s.tid) };
  }
  const rader = Object.entries(ut).sort((a, b) => b[1].tid - a[1].tid || a[0].localeCompare(b[0]));
  return { v: OVING_FORMAT, svar: Object.fromEntries(rader.slice(0, OVING_MAKS)) };
}

export function settSvar(data, vis, kan, naa = Date.now()) {
  const k = ovVis(vis);
  return k ? { ...data, svar: { ...data.svar, [k]: { kan: !!kan, tid: naa } } } : data;
}

// Rekkefølgen i en ny runde: de usikre, så dem som ikke er svart på, så dem
// studenten kan, den som er eldst først. Ellers som i lista.
export function iRekkefolge(data, viser) {
  const gruppe = (v) => { const s = data.svar[ovVis(v)]; return !s ? 1 : s.kan ? 2 : 0; };
  return [...viser].sort((a, b) => gruppe(a) - gruppe(b) || (gruppe(a) === 2 ? data.svar[ovVis(a)].tid - data.svar[ovVis(b)].tid : 0));
}

// En kopi inn i det som ligger her: det nyeste svaret gjelder.
export function flettOving(data, kopi) {
  const svar = { ...data.svar };
  let nye = 0;
  for (const [k, s] of Object.entries(kopi.svar)) {
    if (svar[k] && svar[k].tid >= s.tid) continue;
    svar[k] = s;
    nye++;
  }
  return { data: { ...data, svar }, nye };
}

// ----------------------------------------------------------------------------
//  Runden: { ko, plass, antall, svar }
//  `ko` er alle kortene i den rekkefølgen de kommer, med gjentakelsene bakerst.
//  `antall` er hvor mange av dem som kommer første gang.
// ----------------------------------------------------------------------------

export const nyRunde = (viser) => ({ ko: [...viser], plass: 0, antall: viser.length, svar: {} });

export const kortNaa = (r) => r.ko[r.plass] || null;

// { nr, av, igjen }: igjen = kortene som kommer for andre gang.
export function framdrift(r) {
  const igjen = r.plass >= r.antall;
  return igjen ? { nr: r.plass - r.antall + 1, av: r.ko.length - r.antall, igjen } : { nr: r.plass + 1, av: r.antall, igjen };
}

// Svaret på kortet som står nå. Et usikkert kort settes bakerst, uten når det
// ville kommet igjen med en gang.
export function svarPaa(r, kan) {
  const vis = kortNaa(r);
  if (!vis) return r;
  const plass = r.plass + 1;
  if (r.plass >= r.antall) return { ...r, plass };
  return { ...r, plass, svar: { ...r.svar, [vis]: !!kan }, ko: !kan && r.ko.length > plass ? [...r.ko, vis] : r.ko };
}

// Kortet kan ikke vises lenger (læreren skjulte det midt i runden).
export function hoppOver(r) {
  const ko = [...r.ko];
  ko.splice(r.plass, 1);
  return { ...r, ko, antall: r.plass < r.antall ? r.antall - 1 : r.antall };
}

// { kunne, usikre: [vis], av }, etter det første svaret på hvert kort.
export function resultat(r) {
  const viser = Object.keys(r.svar);
  const usikre = viser.filter((v) => !r.svar[v]);
  return { kunne: viser.length - usikre.length, usikre, av: viser.length };
}
