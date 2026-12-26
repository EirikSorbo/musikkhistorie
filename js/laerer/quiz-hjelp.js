// ============================================================================
//  QUIZ — det vinduene på lærersiden deler (v7.65)
// ----------------------------------------------------------------------------
//  Kortene et spørsmål kan peke på, stoffet til oppdraget, datoene og
//  nedlastingen. Stoffet er det studentene kan lese: beskrivelsene, punktene
//  og artistene. De private notatene er aldri med.
// ============================================================================

import { GENEALOGY, META_GENRE_ORDER } from "../sjangre/genre-model.js";
import { resolveDesc, resolveDescAny } from "../sjangre/genre-descriptions.js";
import { artistsInGenre, isVisible, byInfluenceThenName } from "../felles/limits.js";
import { escapeHtml } from "../felles/util.js";
import { slaaOpp } from "../egne/oppslag.js";
import { ytMaal } from "../visning/presentasjon-modell.js";
import { parseVisVerdi } from "../felles/vis-lenke.js";
import { finnQuizer, lesQuiz, tilRazzia, filnavn, erMetaSted, META_PREFIKS, BLANDET, stedNavn } from "../quiz/quiz-modell.js";
import { quizTre } from "../quiz/quiz-liste.js";
import { state } from "./teacher-state.js";

export const kortFinnes = (vis) => !slaaOpp(vis).borte;

// Kortet slik det står i lista: «Count Basie (artist)».
export function kortNavn(vis) {
  const o = vis ? slaaOpp(vis) : { borte: true };
  return o.borte || !o.navn ? "" : `${o.navn} (${o.type.toLowerCase()})`;
}

// Bildet på kortet, eller "".
export function kortbilde(vis) {
  const m = parseVisVerdi(vis);
  const liste = m?.hva === "artist" ? state.artists : m?.hva === "tech" ? state.techItems : [];
  return liste.find((x) => x.id === m?.id)?.imageUrl || "";
}

// Alt et spørsmål kan peke på, til velgeren: [{ vis, navn }]. Et lytteeksempel
// spilles fra fasiten.
export function kortvalg() {
  return [
    ...state.artists.filter(isVisible).map((a) => `artist:${a.id}`),
    ...GENEALOGY.filter((n) => n.g).map((n) => `sjanger:${n.l}`),
    ...state.techItems.map((t) => `tech:${t.id}`),
    ...new Set(state.artists.filter(isVisible).flatMap((a) => (a.musicExamples || []).map((e) => ytMaal(e?.url)?.video).filter(Boolean).map((v) => `yt:${v}`))),
  ].map((vis) => ({ vis, navn: kortNavn(vis) })).filter((k) => k.navn).sort((a, b) => a.navn.localeCompare(b.navn, "no"));
}

const tekstAv = (k) => [...(Array.isArray(k?.punkter) ? k.punkter : []), k?.description || ""].filter(Boolean).join(" ");
const artistkort = (a) => ({ vis: `artist:${a.id}`, navn: a.name, tekst: tekstAv(a) });
const sjangerkort = (n) => ({ vis: `sjanger:${n.l}`, navn: n.f || n.l, tekst: tekstAv(resolveDescAny(state.genreDescs, [n.l, n.f], "main")) });

// Det pensumet sier om stedet: { navn, tekst, punkter, kort }.
export function stoffTil(sted) {
  const navn = stedNavn(sted, quizTre());
  if (sted === BLANDET) return { navn: "hele pensumet", kort: GENEALOGY.filter((n) => n.g).map(sjangerkort) };
  if (erMetaSted(sted)) {
    const meta = sted.slice(META_PREFIKS.length);
    const artister = state.artists.filter((a) => isVisible(a) && a.metaGenre === meta).sort(byInfluenceThenName);
    return { navn: meta, tekst: resolveDesc(state.genreDescs, meta, "meta").description,
      kort: [...GENEALOGY.filter((n) => n.g === meta).map(sjangerkort), ...artister.map(artistkort)] };
  }
  const n = GENEALOGY.find((x) => x.id === sted);
  if (!n) return { navn, kort: [] };
  const d = resolveDescAny(state.genreDescs, [n.l, n.f], "main");
  return { navn, tekst: d.description, punkter: d.punkter, kort: [{ vis: `sjanger:${n.l}`, navn, tekst: "" }, ...artistsInGenre(state.artists, n.l).map(artistkort)] };
}

// Valgene i nedtrekket for sjanger, gruppert som lista.
export function stedValg(valgt, { tom = "" } = {}) {
  const tre = quizTre(), o = (v, t) => ({ v, t });
  const grupper = [
    { navn: "", valg: [...(tom ? [o("", tom)] : []), o(BLANDET, "Blandet")] },
    ...META_GENRE_ORDER.map((m) => ({ navn: m, valg: [...tre.noder.filter((n) => n.g === m).map((n) => o(n.id, n.f || n.l)), o(META_PREFIKS + m, `Hele ${m}`)] })),
    { navn: "Røtter", valg: tre.noder.filter((n) => !n.g).map((n) => o(n.id, n.f || n.l)) },
  ];
  return grupper.filter((g) => g.valg.length).map((g) => {
    const v = g.valg.map((x) => `<option value="${escapeHtml(x.v)}"${x.v === valgt ? " selected" : ""}>${escapeHtml(x.t)}</option>`).join("");
    return g.navn ? `<optgroup label="${escapeHtml(g.navn)}">${v}</optgroup>` : v;
  }).join("");
}

export function kortDato(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) || !iso ? "" : d.toLocaleDateString("no", { day: "numeric", month: "short", year: "numeric" });
}

export function lastNed(data, navn) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = navn;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Quizene som filer til Razzia. Flere skrives rett i mappa læreren velger
// (Razzias config/quizz), der nettleseren kan det. Ellers lastes de ned én og
// én. Returnerer antallet, eller null når læreren angrer.
export async function tilRazziaFiler(quizer) {
  const tre = quizTre();
  const brukt = new Set();
  const filer = quizer.map((q) => {
    const sjanger = stedNavn(q.sted, tre, q.sjangernavn), grunn = filnavn(q, sjanger);
    let navn = grunn;
    for (let i = 2; brukt.has(navn); i++) navn = grunn.replace(/\.json$/, `-${i}.json`);
    brukt.add(navn);
    return { navn, data: tilRazzia(q, { sjanger }) };
  });
  if (filer.length > 1 && window.showDirectoryPicker) {
    let mappe;
    try { mappe = await window.showDirectoryPicker({ mode: "readwrite" }); } catch { return null; }
    for (const f of filer) {
      const ut = await (await mappe.getFileHandle(f.navn, { create: true })).createWritable();
      await ut.write(JSON.stringify(f.data, null, 2));
      await ut.close();
    }
    return filer.length;
  }
  for (const f of filer) {
    lastNed(f.data, f.navn);
    if (filer.length > 1) await new Promise((r) => setTimeout(r, 350));
  }
  return filer.length;
}

// Quizene i en sikkerhetskopi (nøkkelen quizer i eksporten).
export const quizerFraKopi = (liste) => finnQuizer(liste).map((q) => lesQuiz(q, { kopi: true })).filter((q) => q.tittel && q.sporsmal.length);
