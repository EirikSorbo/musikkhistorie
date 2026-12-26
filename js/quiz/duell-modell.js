// ============================================================================
//  DUELL — reglene: rommet, fasene og poengene (v7.69)
// ----------------------------------------------------------------------------
//  Ren modul. To mobiler leser det samme rommet i Realtime Database, og begge
//  regner ut det samme av det som står der. Ingen av dem styrer den andre.
//
//    rom = { oppsett: { quiz: <tekst>, tid, laget }, spillere: { a: { n }, b },
//            start: { q0: <når svarene åpnes> }, svar: { q0: { a: { v, t }, b } },
//            klar: { q0: { a: true } }, slutt: "ferdig" | "a" | "b", neste: <kode> }
//
//  Poengene er de samme som i Quiz Duell: et riktig svar gir 1000 med en gang og
//  500 i siste liten. Ved tallsvar gir blink full pott, og ellers får den som er
//  nærmest, 80 prosent. Er flere svar riktige, holder det å velge ett.
// ============================================================================

import { stokk, stokkSvar, soloSporsmal, kanDuell } from "./quiz-modell.js";
import { lesSvar, rensNavn, SLINGRING, nokkelFor, erKode } from "./spill-modell.js";
import { wikimediaThumb } from "../felles/util.js";

export const TIDER = [[10, "10 sekunder"], [15, "15 sekunder"], [20, "20 sekunder"], [30, "30 sekunder"]];
export const STANDARD_TID = 20;
export const ANTALL = 10;
const MAKS_TEGN = 60000;   // grensen i database.rules.json
const MAKS = 1000;

export const duellSporsmal = (quiz) => soloSporsmal(quiz).filter(kanDuell);

// ----------------------------------------------------------------------------
//  Quizen i rommet
// ----------------------------------------------------------------------------

const pakk = (q) => JSON.parse(JSON.stringify({
  type: q.type, question: q.question, answers: q.answers, solutions: q.solutions, note: q.note || undefined, kort: q.kort || undefined, enhet: q.enhet || undefined,
  options: q.type === "estimation" ? { min: q.options.min, max: q.options.max, step: q.options.step || 1 } : undefined,
  bilde: q.bilde || (q.media?.type === "image" ? wikimediaThumb(q.media.url, 640) || q.media.url : undefined),
  maxPoints: q.maxPoints ?? undefined, penalty: q.penalty || undefined,
}));

// Nye tilfeldige spørsmål i ny rekkefølge. Brukes også til omkampen.
export function nyDuell({ id, tittel, sporsmal }, { antall = ANTALL, tilfeldig = Math.random } = {}) {
  const valgt = stokk(sporsmal, tilfeldig).slice(0, antall).map((q) => pakk(stokkSvar(q, tilfeldig)));
  while (valgt.length > 1 && JSON.stringify({ id, tittel, sporsmal: valgt }).length > MAKS_TEGN) valgt.pop();
  return { id, tittel, sporsmal: valgt };
}

const tekst = (v, n) => String(v ?? "").trim().slice(0, n);

// Det som står i rommet, kommer fra en annen mobil, så det kontrolleres.
export function lesDuell(raa) {
  let d;
  try { d = JSON.parse(raa); } catch { return null; }
  if (!Array.isArray(d?.sporsmal) || !d.sporsmal.length || d.sporsmal.length > 100) return null;
  const sporsmal = d.sporsmal.map((q) => {
    const o = q?.options || {}, tall = q?.type === "estimation";
    const ut = { type: tall ? "estimation" : q?.type === "multi" ? "multi" : "single", question: tekst(q?.question, 600), answers: tall ? [] : (Array.isArray(q?.answers) ? q.answers : []).slice(0, 4).map((a) => tekst(a, 300)), note: tekst(q?.note, 1000), enhet: tekst(q?.enhet, 30), kort: tekst(q?.kort, 80), bilde: tekst(q?.bilde, 1000) };
    ut.solutions = (Array.isArray(q?.solutions) ? q.solutions : []).map(Number).filter((x) => (tall ? Number.isFinite(x) : Number.isInteger(x) && x >= 0 && x < ut.answers.length));
    ut.maxPoints = Number(q?.maxPoints ?? MAKS) || 0;
    ut.penalty = Math.max(0, Number(q?.penalty) || 0);
    if (tall) ut.options = { min: Number(o.min), max: Number(o.max), step: Number(o.step) > 0 ? Number(o.step) : 1 };
    const ok = ut.question && ut.solutions.length && (tall ? ut.options.max > ut.options.min : ut.answers.length >= 2);
    return ok ? ut : null;
  });
  return sporsmal.every(Boolean) ? { id: tekst(d.id, 40), tittel: tekst(d.tittel, 120) || "Quiz", sporsmal } : null;
}

// ----------------------------------------------------------------------------
//  Tiden
// ----------------------------------------------------------------------------

const klem = (x, a, b) => Math.min(b, Math.max(a, x));

// Så lenge spørsmålet står alene før svarene åpnes. Det første får litt til.
export const lesetid = (q, nr) => klem(1200 + q.question.length * 45, 2200, 6000) + (nr ? 0 : 2500);

// ----------------------------------------------------------------------------
//  Poengene
// ----------------------------------------------------------------------------

const rute = (q, x) => { const { min, max, step } = q.options; return klem(Number((min + Math.round((x - min) / step) * step).toFixed(6)), min, max); };

// svar: [{ svar: [..], ms } | null, …] for a og b → [poeng, poeng]
export function poengFor(q, svar, tid) {
  if (q.type === "estimation") {
    const av = svar.map((s) => (s ? Math.abs(s.svar[0] - q.solutions[0]) : Infinity)), best = Math.min(...av), blink = rute(q, q.solutions[0]);
    return svar.map((s, i) => (!s ? 0 : s.svar[0] === blink || !av[i] ? q.maxPoints : av[i] === best ? Math.round(q.maxPoints * 0.8) : 0));
  }
  return svar.map((s) => (!s ? 0 : q.solutions.includes(s.svar[0]) ? Math.round(q.maxPoints * (1 - klem(s.ms / (tid * 1000), 0, 1) / 2)) : 0 - q.penalty));
}
export const erRiktig = (q, svar, poeng) => (q.type === "estimation" ? poeng > 0 : q.solutions.includes(svar?.svar[0]));

// ----------------------------------------------------------------------------
//  Fasen
// ----------------------------------------------------------------------------

export const HVEM = ["a", "b"];

// Det begge mobilene ser på et tidspunkt. fase: venter (på motspilleren) →
// start (begge er med) → (les → svar → ute → fasit) × n.
export function tilstand(duell, rom, naa) {
  const tid = Number(rom.oppsett?.tid) || STANDARD_TID, n = duell.sporsmal.length;
  const navn = HVEM.map((h) => rensNavn(rom.spillere?.[h]?.n));
  const start = (nr) => Number(rom.start?.[nokkelFor(nr)]) || 0;
  let nr = -1;
  while (nr + 1 < n && start(nr + 1)) nr++;
  const ut = { nr, antall: n, tid, navn, poeng: [0, 0], runder: [], slutt: rom.slutt || "", neste: erKode(rom.neste) ? rom.neste : "" };
  for (let i = 0; i <= nr; i++) {
    const q = duell.sporsmal[i], fra = start(i);
    const svar = HVEM.map((h) => {
      const s = rom.svar?.[nokkelFor(i)]?.[h], v = s ? lesSvar(q, s.v) : [];
      return v.length ? { svar: v.slice(0, 1), ms: Math.max(0, Number(s.t) - fra) } : null;
    });
    const over = svar.every(Boolean) || naa >= fra + tid * 1000 + SLINGRING;
    const poeng = over ? poengFor(q, svar, tid) : [0, 0];
    ut.poeng = ut.poeng.map((p, k) => Math.max(0, p + poeng[k]));
    ut.runder.push({ svar, over, poeng, start: fra, slutt: fra + tid * 1000 });
  }
  const r = ut.runder[nr];
  ut.runde = r || null;
  ut.klar = HVEM.map((h) => !!rom.klar?.[nokkelFor(nr)]?.[h]);
  ut.fase = !navn[1] ? "venter" : !r ? "start" : r.over ? "fasit" : naa < r.start ? "les" : naa < r.slutt ? "svar" : "ute";
  return ut;
}

// Skal neste spørsmål starte nå? Når begge er med, og så når begge er klare.
export const skalStarte = (t) => t.fase === "start" || (t.fase === "fasit" && t.nr + 1 < t.antall && t.klar.every(Boolean));
