// ============================================================================
//  QUIZER — lista på lærersiden (v7.65)
// ----------------------------------------------------------------------------
//  Flisen «Quizer» åpner alle quizene, samlet under sjangrene. Lista tegnes av
//  oversikten (ett dokument, quiz-liste.js), så den koster én lesing, uansett
//  hvor mange quizer det er. Søket leser også spørsmålene, første gang det
//  brukes.
//
//  Herfra lages oppdrag til en KI (quiz-bestilling.js), importeres svarene
//  (quiz-import.js), og hver quiz åpnes for sjekking (quiz-kort.js).
//
//  Gjester får ikke se quizene: databasereglene slipper bare læreren inn.
// ============================================================================

import { grupper, FILTRE, erKlar, utenQuiz, nokkel, finnesSted, stedNavn, sistBruktStengt } from "../quiz/quiz-modell.js";
import { quizPoster, quizerLastet, quizerFeil, onQuizerEndret, quizTre, quizerPaa } from "../quiz/quiz-liste.js";
import { hent, hentAlle, lagre, feiltekst } from "../quiz/quiz-lager.js";
import { apneQuiz } from "./quiz-kort.js";
import { apneQuizImport } from "./quiz-import.js";
import { apneQuizOppdrag } from "./quiz-bestilling.js";
import { tilRazziaFiler, kortDato } from "./quiz-hjelp.js";
import { openAdminModal } from "./teacher-state.js";
import { onGenreModelChanged, META_GENRE_COLOR } from "../sjangre/genre-model.js";
import { erGjestemodus } from "../data/gjest.js";
import { melding } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";
import { escapeHtml, debounce } from "../felles/util.js";

let el = null;
let filter = "alle";
let sok = "";
let sokbar = null;      // id → teksten det søkes i, når spørsmålene er lest
let sokFeil = "";
let vistSted = null;    // sjangeren lista ble åpnet på, fra sjangerkortet

const tall = (n) => `${n} ${n === 1 ? "quiz" : "quizer"}`;

function treff() {
  const ord = nokkel(sok).split(" ").filter(Boolean);
  if (!ord.length) return null;
  const tre = quizTre();
  return new Set(quizPoster().filter((p) => {
    const t = `${nokkel(p.tittel)} ${nokkel(stedNavn(p.sted, tre, p.sjangernavn))} ${sokbar?.get(p.id) || ""}`;
    return ord.every((o) => t.includes(o));
  }).map((p) => p.id));
}

function quizHtml(p) {
  const status = erKlar(p) ? `<span class="qz-merke klar">${p.apen ? "Åpen" : "Klar"}</span>` : `<span class="qz-merke">${p.sjekket ? `${p.sjekket} av ${p.antall} sjekket` : "Ikke sjekket"}</span>`;
  return `<li><button type="button" class="qz-quiz" data-qz-apne="${p.id}"><span class="qz-navn">${escapeHtml(p.tittel)}</span><span class="qz-antall">${p.antall} spørsmål${p.brukt ? ", brukt" : ""}</span>${status}<span class="ml-pil" aria-hidden="true">›</span></button></li>`;
}

function radHtml(r) {
  const navn = escapeHtml(r.navn);
  const knapp = r.sted && finnesSted(r.sted, quizTre()) ? `<button type="button" class="dv-lenke" data-qz-oppdrag="${escapeHtml(r.sted)}" aria-label="Lag oppdrag for ${navn}">Lag oppdrag</button>` : "";
  return `<li class="qz-sted${r.quizer.length ? "" : " tom"}" data-sted="${escapeHtml(r.sted)}">
    <div class="qz-sted-hode"><span class="qz-sted-navn">${navn}</span>${knapp}</div>
    ${r.quizer.length ? `<ul>${r.quizer.map(quizHtml).join("")}</ul>` : ""}</li>`;
}

function gruppeHtml(g, i) {
  const n = g.rader.reduce((s, r) => s + r.quizer.length, 0);
  return `<section class="qz-gruppe" style="--fam:${escapeHtml(META_GENRE_COLOR[g.meta] || "var(--muted)")}">
    <div class="qz-gruppe-hode"><span class="sj-fam-prikk" aria-hidden="true"></span><h3>${escapeHtml(g.navn)}</h3><span class="muted">${n ? tall(n) : ""}</span>
      ${n ? `<button type="button" class="dv-lenke" data-qz-last="${i}" aria-label="Last ned ${escapeHtml(g.navn)} til Razzia">Til Razzia</button>` : ""}</div>
    <ul class="qz-steder">${g.rader.map(radHtml).join("")}</ul>
  </section>`;
}

let vist = [];
function tegn() {
  if (!el) return;
  const liste = el.querySelector(".qz-grupper"), tekst = el.querySelector(".qz-tall");
  el.querySelectorAll("[data-qz-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.qzFilter === filter)));
  const sperret = erGjestemodus() ? "Quizene vises ikke i gjestevisningen, siden fasiten står i dem." : quizerFeil() || (quizerLastet() ? "" : "Henter quizene …");
  el.querySelector(".qz-styring").hidden = el.querySelector(".qz-topp .ml-knapperad").hidden = el.querySelector(".qz-sist").hidden = !!sperret;
  if (sperret) { tekst.textContent = ""; liste.innerHTML = `<p class="muted">${escapeHtml(sperret)}</p>`; return; }
  const poster = quizPoster(), klare = poster.filter(erKlar).length, uten = utenQuiz(poster, quizTre()).length;
  tekst.textContent = poster.length ? `${tall(poster.length)}, ${klare} ${klare === 1 ? "er klar" : "er klare"}. ${uten ? `${uten} ${uten === 1 ? "sjanger" : "sjangre"} har ingen quiz.` : "Alle sjangrene har en quiz."}` : "Ingen quizer ennå.";
  const sist = sistBruktStengt(poster), n = sist.poster.length, boks = el.querySelector(".qz-sist");
  boks.hidden = !n;
  boks.innerHTML = n ? `<span>${n === 1 ? `«${escapeHtml(sist.poster[0].tittel)}» ble brukt` : `${tall(n)} ble brukt`} ${escapeHtml(kortDato(sist.dato))}, men studentene kan ikke ta ${n === 1 ? "den" : "dem"} selv ennå.</span> <button type="button" class="btn small" data-qz="apne-sist">Åpne ${n === 1 ? "den" : "dem"} for studentene</button>` : "";
  vist = grupper(poster, quizTre(), { filter, treff: treff() });
  liste.innerHTML = (sokFeil ? `<p class="gx-missing">${escapeHtml(sokFeil)}</p>` : "") + (vist.length ? vist.map(gruppeHtml).join("") : `<p class="muted">Ingen quizer passer.</p>`);
  if (vistSted) {
    const rad = [...liste.querySelectorAll("[data-sted]")].find((x) => x.dataset.sted === vistSted);
    vistSted = null;
    rad?.classList.add("vist");
    rad?.scrollIntoView({ block: "center" });
  }
}

const sokNaa = debounce(async () => {
  if (sok.trim() && !sokbar) {
    try {
      sokbar = new Map((await hentAlle()).map((q) => [q.id, nokkel(q.sporsmal.flatMap((s) => [s.question, ...s.answers]).join(" "))]));
      sokFeil = "";
    } catch (err) { sokFeil = feiltekst(err); }
  }
  tegn();
}, 200);

const importer = () => apneQuizImport({ ferdig: (q) => { if (q.length === 1) void apneQuiz(q[0].id); } });

async function lastNedGruppe(i) {
  const poster = vist[i]?.rader.flatMap((r) => r.quizer) || [];
  try {
    const quizer = (await Promise.all(poster.map((p) => hent(p.id)))).filter(Boolean);
    const n = await tilRazziaFiler(quizer);
    if (n) kvitter(`${n} ${n === 1 ? "fil er lagret" : "filer er lagret"}`);
  } catch (err) { melding(feiltekst(err)); }
}

// Quizene fra den siste timen, åpnet i ett trykk (v7.68).
async function apneSiste() {
  const { poster } = sistBruktStengt(quizPoster());
  try {
    const quizer = (await Promise.all(poster.map((p) => hent(p.id)))).filter(Boolean);
    await lagre(quizer.map((q) => ({ ...q, apen: true })));
    kvitter(`${tall(quizer.length)} åpnet for studentene`);
  } catch (err) { melding(feiltekst(err)); }
}

function sikreEl() {
  if (el) return el;
  el = document.createElement("div");
  el.className = "qz";
  el.innerHTML = `
    <div class="qz-topp"><p class="qz-tall muted" role="status"></p>
      <div class="ml-knapperad"><button type="button" class="btn small primary" data-qz="importer">Importer</button><button type="button" class="btn small" data-qz="oppdrag">Lag oppdrag</button></div></div>
    <p class="qz-sist" hidden></p>
    <div class="qz-styring">
      <input type="search" class="qz-sok" placeholder="Søk i titler og spørsmål …" aria-label="Søk i quizene" autocomplete="off">
      <div class="vis-velger" role="group" aria-label="Vis">${FILTRE.map(([id, navn]) => `<button type="button" data-qz-filter="${id}">${navn}</button>`).join("")}</div>
    </div>
    <div class="qz-grupper"></div>`;
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.qz === "importer") void importer();
    else if (d.qz === "apne-sist") void apneSiste();
    else if (d.qz === "oppdrag") apneQuizOppdrag(null, { importer });
    else if (d.qzOppdrag) apneQuizOppdrag(d.qzOppdrag, { importer });
    else if (d.qzApne) void apneQuiz(d.qzApne);
    else if (d.qzFilter) { filter = d.qzFilter; tegn(); }
    else if (d.qzLast) void lastNedGruppe(Number(d.qzLast));
  });
  el.querySelector(".qz-sok").addEventListener("input", (e) => { sok = e.target.value; sokNaa(); });
  onQuizerEndret(() => { sokbar = null; if (sok.trim()) sokNaa(); else tegn(); });
  onGenreModelChanged(tegn);
  return el;
}

// Åpner lista. `sted`: vis raden til denne sjangeren (fra sjangerkortet).
export function openQuizer(sted = null) {
  const e = sikreEl(), body = document.getElementById("quizer-body");
  if (!body) return;
  if (e.parentNode !== body) body.appendChild(e);
  if (sted) { filter = "alle"; sok = ""; e.querySelector(".qz-sok").value = ""; vistSted = sted; }
  openAdminModal("modal-quizer");
  tegn();
}

// Teksten på knappen på sjangerkortet, eller "" før oversikten er lest.
export const quizKnapp = (sted) => (quizerLastet() ? (quizerPaa(sted).length ? tall(quizerPaa(sted).length) : "Lag quiz") : "");
