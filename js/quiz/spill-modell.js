// ============================================================================
//  QUIZ — spillet i timen: fasene, det mobilene får se, og stillingen (v7.66)
// ----------------------------------------------------------------------------
//  Ren modul. Et spill går gjennom fasene lobby → (spm → fasit) × n → slutt. Har
//  spørsmålet en YouTube-video, kommer fasen «medie» først: spørsmålet vises, og
//  tiden går først når læreren viser svarene.
//  Læreren har hele spillet i sitt eget vindu. Mobilene får bare det synlig()
//  gir, og der kommer fasiten først i fasen «fasit».
//
//  Poengene regnes ut fra svarene hver gang (regnUt), aldri lagt til underveis.
//  Lastes lærerens side på nytt, blir stillingen derfor den samme.
//
//    svar      = { q0: { <spiller>: { v: "2", t: <serverens klokke> } } }
//    spillere  = { <spiller>: { n: "Kari", t } }
// ============================================================================

import { stokk, stokkSvar, erLokalMedie } from "./quiz-modell.js";
import { wikimediaThumb } from "../felles/util.js";
import { treffgrad, tidspoeng, rekkefolgepoeng, MAKS_POENG } from "./razzia-poeng.js";

export const NAVN_MAKS = 20;
export const TOPP = 5;
// Så lenge etter fristen tas svar imot. Det dekker tregt nett; de gir uansett
// ingen poeng for fart.
export const SLINGRING = 1500;

export const BOKSTAVER = ["A", "B", "C", "D"];
export const nokkelFor = (nr) => `q${nr}`;
export const erKode = (k) => /^[1-9][0-9]{5}$/.test(String(k || ""));
export const rensKode = (k) => String(k || "").replace(/\D/g, "").slice(0, 6);
export const visKode = (k) => `${String(k).slice(0, 3)} ${String(k).slice(3)}`;
export const nyKode = (tilfeldig = Math.random) => String(100000 + Math.floor(tilfeldig() * 900000));
export const rensNavn = (n) => [...String(n ?? "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, "").replace(/\s+/g, " ").trim()].slice(0, NAVN_MAKS).join("").trim();

// Lager spillet av quizen. Svarene stokkes, så fasiten ikke alltid ligger der
// KI-en la den. Sant og usant beholder rekkefølgen (stokkSvar).
export function nyttSpill(quiz, { kode = null, fart = true, stokkSporsmal = false, tilfeldig = Math.random } = {}) {
  const alle = quiz.sporsmal.map((q) => stokkSvar(q, tilfeldig));
  return {
    kode, fart, quiz: quiz.id || null, tittel: quiz.tittel, startet: new Date().toISOString(),
    sporsmal: stokkSporsmal ? stokk(alle, tilfeldig) : alle, nr: -1, fase: "lobby", start: [], slutt: 0,
  };
}

// Mediet er på lerretet eller i høyttaleren, ikke på mobilen.
const medieIRommet = (m) => (!m || (m.type === "image" && !erLokalMedie(m)) ? "" : { image: "bilde", audio: "lyd", video: "video" }[m.type] || "");

// Det mobilene får se. Fasiten er med bare når fasen er «fasit».
export function synlig(spill) {
  const felles = { fase: spill.fase, tittel: spill.tittel, antall: spill.sporsmal.length, stengt: !!spill.stengt };
  const q = spill.sporsmal[spill.nr];
  if (!q || !["medie", "spm", "fasit"].includes(spill.fase)) return felles;
  const medie = medieIRommet(q.media);
  if (spill.fase === "medie") return { ...felles, n: nokkelFor(spill.nr), nr: spill.nr, type: q.type, q: q.question, medie };
  const ut = {
    ...felles, n: nokkelFor(spill.nr), nr: spill.nr, type: q.type, q: q.question, svar: q.answers,
    start: spill.start[spill.nr], slutt: spill.slutt,
  };
  if (q.type === "estimation") {
    Object.assign(ut, { min: q.options.min, max: q.options.max, steg: q.options.step || 1, enhet: q.enhet || "" });
  }
  if (q.media?.type === "image" && !erLokalMedie(q.media)) ut.bilde = wikimediaThumb(q.media.url, 640) || q.media.url;
  if (medie) ut.medie = medie;
  if (spill.fase === "fasit") Object.assign(ut, { fasit: q.solutions, note: q.note || "" });
  return ut;
}

// Svaret slik det sendes og leses: «2», «0,3» eller «1954».
export const pakkSvar = (svar) => svar.join(",");
export function lesSvar(q, v) {
  const tall = String(v ?? "").split(",").filter((x) => x.trim() !== "").map(Number);
  if (tall.some((x) => !Number.isFinite(x))) return [];
  if (q.type === "estimation") return tall.slice(0, 1);
  return tall.filter((x) => Number.isInteger(x) && x >= 0 && x < q.answers.length);
}

// Poengene for ett spørsmål: { <spiller>: { treff, poeng, svar } }.
export function poengFor(spill, nr, svar, antallSpillere) {
  const q = spill.sporsmal[nr], start = spill.start[nr];
  const inn = Object.entries(svar?.[nokkelFor(nr)] || {}).filter(([, s]) => s && s.v !== undefined).sort((a, b) => a[1].t - b[1].t);
  return Object.fromEntries(inn.map(([id, s], plass) => {
    const valgt = lesSvar(q, s.v), treff = treffgrad(q, valgt);
    const maks = q.maxPoints ?? MAKS_POENG;
    let pott = maks;
    if (spill.fart) pott = q.time > 0 ? tidspoeng((s.t - start) / 1000, q.time, maks) : rekkefolgepoeng(plass, antallSpillere, maks);
    return [id, { treff, poeng: treff > 0 ? Math.round(pott * treff) : -(q.penalty || 0), svar: valgt }];
  }));
}

// Stillingen etter spørsmålene til og med `til`:
// [{ id, navn, poeng, plass, rekke, sist: { svart, riktig, poeng } }]
export function regnUt(spill, spillere, svar, til = spill.nr) {
  const ider = Object.keys(spillere || {});
  const ut = new Map(ider.map((id) => [id, { id, navn: spillere[id].n, poeng: 0, rekke: 0, sist: { svart: false, riktig: false, poeng: 0 } }]));
  for (let nr = 0; nr <= til; nr++) {
    const p = poengFor(spill, nr, svar, ider.length);
    for (const s of ut.values()) {
      const r = p[s.id];
      s.poeng = Math.max(0, s.poeng + (r?.poeng || 0));
      s.rekke = r?.treff > 0 ? s.rekke + 1 : 0;
      s.sist = { svart: !!r, riktig: r?.treff > 0, poeng: r?.poeng || 0 };
    }
  }
  const liste = [...ut.values()].sort((a, b) => b.poeng - a.poeng || a.navn.localeCompare(b.navn, "no"));
  liste.forEach((s, i) => { s.plass = i && liste[i - 1].poeng === s.poeng ? liste[i - 1].plass : i + 1; });
  return liste;
}

// Det hver mobil får om seg selv etter fasiten.
export const tilMobilene = (stilling) => Object.fromEntries(stilling.map((s) => [s.id, {
  p: s.poeng, pl: s.plass, av: stilling.length, r: s.sist.svart ? (s.sist.riktig ? 1 : 0) : -1, d: s.sist.poeng, rk: s.rekke,
}]));

// Hvor mange som valgte hvert svar, eller tallene som ble gjettet.
export function fordeling(spill, nr, svar) {
  const q = spill.sporsmal[nr], alle = Object.values(svar?.[nokkelFor(nr)] || {}).map((s) => lesSvar(q, s.v)).filter((s) => s.length);
  if (q.type === "estimation") return { svart: alle.length, tall: alle.map(([x]) => x).sort((a, b) => a - b) };
  return { svart: alle.length, antall: q.answers.map((_, i) => alle.filter((s) => s.includes(i)).length) };
}

export const antallSvart = (spill, spillere, svar) =>
  Object.keys(svar?.[nokkelFor(spill.nr)] || {}).filter((id) => spillere?.[id]).length;

// Hvor mange som svarte og hvor mange som hadde rett, per spørsmål. Bare
// spørsmålene som ble stilt.
export function treffPerSporsmal(spill, svar) {
  return spill.sporsmal.slice(0, spill.nr + 1).map((q, nr) => {
    const p = Object.values(poengFor(spill, nr, svar, 0));
    return { id: q.id, question: q.question, riktig: p.filter((x) => x.treff > 0).length, svar: p.length };
  });
}

// Legger rundens tall til det quizen har fra før, og setter datoen den ble brukt.
export function medTreff(quiz, treff, dato = new Date().toISOString().slice(0, 10)) {
  const ny = new Map(treff.map((t) => [t.id, t]));
  return {
    ...quiz, brukt: dato,
    sporsmal: quiz.sporsmal.map((q) => {
      const t = ny.get(q.id);
      return t?.svar ? { ...q, treff: { riktig: (q.treff?.riktig || 0) + t.riktig, svar: (q.treff?.svar || 0) + t.svar } } : q;
    }),
  };
}
