// ============================================================================
//  SETT OG HØRT — registreringen, «Hørt»-knappen og haken (v7.62)
// ----------------------------------------------------------------------------
//  Et kort er sett når det har stått øverst i to sekunder mens siden er
//  synlig. Et lytteeksempel er hørt når studenten sier det, med knappen i
//  spilleren eller på raden i spillelistene. Alt ligger i nettleseren
//  (js/egne/egne-lager.js), og ingenting sendes noe sted.
//
//  Bare for studentrollen, og bare når læreren har slått på «Mine lister»
//  (aktiv() her, og html.skjul-egne-lister i CSS). Det læreren åpner,
//  registreres aldri, og læreren ser verken knappene eller hakene.
//
//  Modulen importeres av js/ui/ui.js og må derfor ikke importere noe derfra.
// ============================================================================

import { settVis, hortVis, registrerSett, settHort, erSett, erHort } from "./historikk-modell.js";
import { lesHistorikk, endreHistorikk, HISTORIKK_HENDELSE } from "./egne-lager.js";
import { folgKortene } from "../ui/hodeknapper.js";
import { topOpenModal } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";
import { erStudentRolle } from "../felles/rolle.js";
import { SKJUL_I_STUDENTVISNING } from "../felles/feature-flags.js";
import { escapeHtml } from "../felles/util.js";

const SETT_ETTER_MS = 2000;

// En innlogget lærer kan ha valgt Student på forsiden før. Det er fortsatt
// læreren som åpner kortene.
const erLaerer = () => ["is-teacher", "laerer-okt"].some((k) => document.body.classList.contains(k));
export const erStudent = () => erStudentRolle() && !erLaerer();
const aktiv = () => erStudent() && !SKJUL_I_STUDENTVISNING.egneLister;

const HAKE_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';

// ----------------------------------------------------------------------------
//  Haken på kort studenten har sett (Finn artister)
// ----------------------------------------------------------------------------

// Står alltid i markupen for studentene, og skjules til kortet er sett. Da kan
// den slås på uten at galleriet tegnes på nytt.
export function settMerkeHtml(vis) {
  const k = erStudentRolle() && settVis(vis);
  if (!k) return "";
  return `<span class="sett-merke" data-sett-vis="${escapeHtml(k)}" role="img" aria-label="Sett" title="Du har hatt dette kortet åpent"${erSett(lesHistorikk(), k) ? "" : " hidden"}>${HAKE_SVG}</span>`;
}

// ----------------------------------------------------------------------------
//  «Hørt»
// ----------------------------------------------------------------------------

const TITTEL_HORT = "Hørt. Trykk for å ta bort merket";
const TITTEL_UHORT = "Merk som hørt";

function settKnapp(b, hort) {
  b.classList.toggle("er-hort", hort);
  b.title = hort ? TITTEL_HORT : TITTEL_UHORT;
  // På radene er knappen bare et ikon med fast navn og av/på. I spilleren sier
  // teksten selv hva som gjelder.
  const tekst = b.querySelector(".hort-tekst");
  if (tekst) tekst.textContent = hort ? "Hørt" : "Merk som hørt";
  else b.setAttribute("aria-pressed", String(hort));
}

// Knappen på en rad. `navn` er for skjermleseren. Klikket fanges delegert.
export function hortKnappHtml({ vis, navn = "" }) {
  const k = erStudentRolle() && hortVis(vis);
  if (!k) return "";
  const hort = erHort(lesHistorikk(), k);
  return `<button type="button" class="hort-knapp hort-rad${hort ? " er-hort" : ""}" data-hort-vis="${escapeHtml(k)}" aria-pressed="${hort}" aria-label="${escapeHtml(`${navn}: hørt`)}" title="${hort ? TITTEL_HORT : TITTEL_UHORT}">${HAKE_SVG}</button>`;
}

function veksle(vis) {
  let hort = false;
  const lagret = endreHistorikk((d) => { hort = !erHort(d, vis); return settHort(d, vis, hort); });
  if (!lagret) kvitter("Nettleseren lagrer ikke dette. Det forsvinner når du lukker siden.");
}

// Raden under videoen. Køen bytter video uten at spilleren åpnes på nytt, så
// knappen følger målet på modalen (data-vis).
function monterISpilleren() {
  const m = document.getElementById("modal-yt");
  if (!m || m.querySelector(".hort-boks")) return;
  const boks = document.createElement("div");
  boks.className = "hort-boks";
  boks.innerHTML = `<button type="button" class="hort-knapp btn small">${HAKE_SVG}<span class="hort-tekst"></span></button>`;
  boks.firstElementChild.addEventListener("click", () => veksle(m.dataset.vis));
  m.querySelector("#yt-ko").after(boks);
}

function oppdaterSpilleren() {
  const m = document.getElementById("modal-yt");
  const b = m?.querySelector(".hort-boks .hort-knapp");
  if (!b) return;
  const k = hortVis(m.dataset.vis || "");
  b.parentElement.hidden = !k;
  if (k) settKnapp(b, erHort(lesHistorikk(), k));
}

// ----------------------------------------------------------------------------
//  «Sett»
// ----------------------------------------------------------------------------

let venter = "";       // kortet det telles ned for, eller som alt er registrert
let tidtaker = null;

const oversteKort = () =>
  (aktiv() && document.visibilityState !== "hidden" && settVis(topOpenModal()?.dataset.vis || "")) || "";

// Kalles når et kort åpnes, lukkes eller bytter mål, og når siden blir synlig.
function vurder() {
  const vis = oversteKort();
  if (vis === venter) return;
  clearTimeout(tidtaker);
  venter = vis;
  if (vis) tidtaker = setTimeout(() => { if (oversteKort() === vis) endreHistorikk((d) => registrerSett(d, vis)); }, SETT_ETTER_MS);
}

function oppdaterAlt() {
  const d = lesHistorikk();
  oppdaterSpilleren();
  document.querySelectorAll("[data-hort-vis]").forEach((b) => settKnapp(b, erHort(d, b.dataset.hortVis)));
  document.querySelectorAll("[data-sett-vis]").forEach((el) => { el.hidden = !erSett(d, el.dataset.settVis); });
}

let koblet = false;

// Kalles av initMineLister på sidene med kort.
export function initHistorikk() {
  if (koblet) return;
  koblet = true;
  folgKortene({
    monter: monterISpilleren,
    oppdater: (m) => { if (m.id === "modal-yt") oppdaterSpilleren(); vurder(); },
    lukket: vurder,
  });
  document.addEventListener("visibilitychange", vurder);
  // Bryteren kan lande etter at det første kortet er åpnet.
  document.addEventListener("pensum:synlighet", vurder);
  document.addEventListener(HISTORIKK_HENDELSE, oppdaterAlt);
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-hort-vis]");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    veksle(b.dataset.hortVis);
  });
}
