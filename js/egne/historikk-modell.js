// ============================================================================
//  SETT OG HØRT — modellen (v7.62, trinn 3 i git ignore/egne-lister-plan.md)
// ----------------------------------------------------------------------------
//  Hvilke kort studenten har hatt åpne, og hvilke lytteeksempler studenten har
//  krysset av som hørt. Ren modul uten DOM og lagring (Node-testbar).
//  Alle funksjonene gir et nytt objekt og rører ikke det de får inn.
//
//    { v: 1, av: false, sett: { "<vis>": tid }, hort: { "yt:<video>": tid } }
//
//  «Sett» settes av appen når et kort har stått åpent (js/egne/historikk.js),
//  og tiden er sist gang. «Hørt» settes bare av studenten. De to holdes fra
//  hverandre: at spilleren har stått åpen, betyr ikke at låta er hørt.
//  `av` er studentens egen bryter for registreringen av «sett».
//
//  Adressene er de samme som i listene (listeVis), så det som kan ligge i en
//  liste, kan også være sett eller hørt. Hvor dataene ligger, vet bare
//  js/egne/egne-lager.js.
// ============================================================================

import { listeVis } from "./egne-modell.js";
import { ytMaal } from "../visning/presentasjon-modell.js";

export const HISTORIKK_FORMAT = 1;
// Flere enn alt innholdet i appen. De eldste går ut først.
export const HISTORIKK_MAKS = 5000;

export const tomHistorikk = () => ({ v: HISTORIKK_FORMAT, av: false, sett: {}, hort: {} });

const erLytt = (vis) => vis.startsWith("yt:");
export const settVis = (vis) => { const k = listeVis(vis); return k && !erLytt(k) ? k : null; };
export const hortVis = (vis) => { const k = listeVis(vis); return k && erLytt(k) ? k : null; };

// Nyeste først, som [vis, tid].
const nyeste = (kart) => Object.entries(kart).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

function normaliserKart(raa, gyldig) {
  const ut = {};
  if (!raa || typeof raa !== "object" || Array.isArray(raa)) return ut;
  for (const [k, t] of Object.entries(raa)) {
    const vis = gyldig(k);
    if (vis && Number.isFinite(t) && t > 0) ut[vis] = Math.max(ut[vis] || 0, Math.trunc(t));
  }
  const rader = nyeste(ut);
  return rader.length > HISTORIKK_MAKS ? Object.fromEntries(rader.slice(0, HISTORIKK_MAKS)) : ut;
}

// Det som ligger lagret, eller en kopi, i gyldig form. Kaster aldri.
export const normaliserHistorikk = (raa) => ({
  v: HISTORIKK_FORMAT,
  av: raa?.av === true,
  sett: normaliserKart(raa?.sett, settVis),
  hort: normaliserKart(raa?.hort, hortVis),
});

const medKart = (data, felt, gyldig, vis, naa) =>
  ({ ...data, [felt]: normaliserKart({ ...data[felt], [vis]: naa }, gyldig) });

export function registrerSett(data, vis, naa = Date.now()) {
  const k = settVis(vis);
  return k && !data.av ? medKart(data, "sett", settVis, k, naa) : data;
}

export function settHort(data, vis, paa, naa = Date.now()) {
  const k = hortVis(vis);
  if (!k || !!data.hort[k] === !!paa) return data;
  if (paa) return medKart(data, "hort", hortVis, k, naa);
  const { [k]: ut, ...hort } = data.hort;
  return { ...data, hort };
}

export const erSett = (data, vis) => !!data.sett[settVis(vis)];
export const erHort = (data, vis) => !!data.hort[hortVis(vis)];
export const settAv = (data, av) => ({ ...data, av: !!av });
// Tømmer det som er sett og hørt. Bryteren står som den sto.
export const tomt = (data) => ({ ...tomHistorikk(), av: data.av });
export const harHistorikk = (data) => Object.keys(data.sett).length + Object.keys(data.hort).length > 0;

export const sistSett = (data) => nyeste(data.sett).map(([vis, tid]) => ({ vis, tid }));
export const sistHort = (data) => nyeste(data.hort).map(([vis, tid]) => ({ vis, tid }));

// En kopi inn i det som ligger her: alt fra begge, med det siste tidspunktet.
// `nye` er antallet som ikke var her fra før. Bryteren her beholdes.
export function flettHistorikk(data, kopi) {
  let nye = 0;
  const slaa = (a, b) => {
    const ut = { ...a };
    for (const [k, t] of Object.entries(b)) {
      if (!ut[k]) nye++;
      ut[k] = Math.max(ut[k] || 0, t);
    }
    return ut;
  };
  const sett = slaa(data.sett, kopi.sett), hort = slaa(data.hort, kopi.hort);
  return { data: normaliserHistorikk({ av: data.av, sett, hort }), nye };
}

// ----------------------------------------------------------------------------
//  «Hva mangler jeg?»
// ----------------------------------------------------------------------------

// Lytteeksemplene til artistene, hver video én gang. `med` velger eksemplene.
function lyttFra(artister, med = () => true) {
  const ut = new Map();
  for (const a of artister) {
    for (const m of a.musicExamples || []) {
      const video = ytMaal(m?.url || "")?.video;
      if (video && med(m) && !ut.has(video)) ut.set(video, { vis: `yt:${video}`, navn: `${m.label || "Lytteeksempel"} (${a.name})` });
    }
  }
  return [...ut.values()];
}

const artistKort = (artister) => artister.map((a) => ({ vis: `artist:${a.id}`, navn: a.name }));

// Innholdet delt i grupper: én per metasjanger (sjangrene og artistene) og én
// per tiår (tiåret, og artistene som kom til da, som i tiårsvinduet). En artist
// står i ett tiår, et lytteeksempel i året det er fra. Kalleren gir bare det
// studenten kan se. Grupper uten artister og lytteeksempler er utelatt.
export function lagGrupper({ artister = [], noder = [], metasjangre = [], tiar = [] }) {
  const grupper = [];
  for (const meta of metasjangre) {
    const egne = artister.filter((a) => a.metaGenre === meta);
    grupper.push({
      id: `meta:${meta}`, type: "meta", navn: meta, artister: egne.length,
      kort: [...noder.filter((n) => n.g === meta).map((n) => ({ vis: `sjanger:${n.l}`, navn: n.f || n.l })), ...artistKort(egne)],
      lytt: lyttFra(egne),
    });
  }
  for (const d of tiar) {
    const iTiaret = (y) => Number(y) >= d && Number(y) <= d + 9;
    const egne = artister.filter((a) => iTiaret(a.influenceStart));
    grupper.push({
      id: `tiår:${d}`, type: "tiår", navn: `${d}-tallet`, artister: egne.length,
      kort: [{ vis: `tiår:${d}`, navn: `${d}-tallet` }, ...artistKort(egne)],
      lytt: lyttFra(artister, (m) => iTiaret(m.year || m.performanceYear)),
    });
  }
  return grupper.filter((g) => g.artister || g.lytt.length);
}

// Tallene for én gruppe, og det som mangler.
export function dekning(gruppe, data) {
  const usette = gruppe.kort.filter((k) => !erSett(data, k.vis));
  const uhorte = gruppe.lytt.filter((k) => !erHort(data, k.vis));
  return {
    kort: gruppe.kort.length, sett: gruppe.kort.length - usette.length,
    lytt: gruppe.lytt.length, hort: gruppe.lytt.length - uhorte.length,
    usette, uhorte,
  };
}
