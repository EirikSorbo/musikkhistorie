// ============================================================================
//  QUIZ — vinduet «Lag oppdrag» (v7.65)
// ----------------------------------------------------------------------------
//  Læreren velger sjanger, antall, nivå og spørsmålstyper, og kopierer en
//  ferdig tekst til ChatGPT eller Claude. Teksten har reglene, formatet, det
//  pensumet sier om sjangeren, og spørsmålene som er brukt før
//  (js/quiz/quiz-oppdrag.js). Svaret limes inn i importen.
//
//  Valgene huskes i nettleseren til neste gang.
// ============================================================================

import { lagOppdrag, NIVAER, TYPER } from "../quiz/quiz-oppdrag.js";
import { quizerPaa } from "../quiz/quiz-liste.js";
import { hent } from "../quiz/quiz-lager.js";
import { stoffTil, stedValg } from "./quiz-hjelp.js";
import { byggVindu } from "../egne/vindu.js";
import { modalOpen, kopierTilUtklipp } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";

const ID = "modal-quiz-oppdrag";
const LAGRET = "pensum-quiz-oppdrag";
const valg = (liste, valgt) => liste.map(([v, navn]) => `<option value="${v}"${String(v) === String(valgt) ? " selected" : ""}>${navn}</option>`).join("");

let sted = "";
let vedImport = null;

const husket = () => { try { return JSON.parse(localStorage.getItem(LAGRET)) || {}; } catch { return {}; } };

function vindu() {
  const fra = document.getElementById(ID);
  if (fra) return fra;
  const h = husket(), typer = Array.isArray(h.typer) && h.typer.length ? h.typer : ["single"];
  const m = byggVindu(ID, "Lag oppdrag til en KI", `
    <p class="muted">Du får en ferdig tekst med reglene, formatet og det pensumet sier. Lim den inn i ChatGPT eller Claude, og lim svaret inn i importen. De private notatene dine er ikke med.</p>
    <form id="qo" novalidate>
      <div class="form-grid">
        <label class="full">Sjanger<select id="qo-sted"></select></label>
        <label>Spørsmål i hver quiz<select id="qo-antall">${valg([5, 10, 15, 20, 30].map((n) => [n, n]), h.antall || 10)}</select></label>
        <label>Antall quizer<select id="qo-quizer">${valg([1, 2, 3].map((n) => [n, n]), h.quizer || 1)}</select></label>
        <label>Nivå<select id="qo-niva">${valg(NIVAER, h.niva || "grunnleggende")}</select></label>
      </div>
      <fieldset class="qz-typer"><legend>Spørsmålstyper</legend>${TYPER.map(([t, navn]) => `<label><input type="checkbox" value="${t}"${typer.includes(t) ? " checked" : ""}> ${navn}</label>`).join("")}</fieldset>
      <label class="qz-felt">Egne ønsker (valgfritt)<textarea id="qo-onsker" rows="2" placeholder="F.eks. ta med noe om danseorkestrene"></textarea></label>
      <p id="qo-brukte" class="hint" role="status"></p>
      <div class="ml-knapperad"><button type="submit" class="btn small primary">Kopier oppdrag</button><button type="button" class="btn small" id="qo-importer">Lim inn svaret</button></div>
      <details class="qo-tekst"><summary>Se teksten</summary><textarea id="qo-tekst" rows="14" readonly aria-label="Oppdraget"></textarea></details>
    </form>`, "modal-innhold");
  m.addEventListener("change", (e) => {
    if (e.target.id === "qo-sted") sted = e.target.value;
    if (!["qo-tekst", "qo-onsker"].includes(e.target.id)) void tegnTekst();
  });
  m.querySelector("#qo-onsker").addEventListener("input", () => void tegnTekst());
  m.querySelector("#qo-importer").addEventListener("click", () => vedImport?.());
  m.addEventListener("submit", (e) => { e.preventDefault(); void kopier(); });
  return m;
}

// Spørsmålene som alt er brukt på sjangeren.
async function brukte() {
  const poster = quizerPaa(sted);
  const quizer = await Promise.all(poster.map((p) => hent(p.id).catch(() => null)));
  return { quizer: poster.length, sporsmal: quizer.filter(Boolean).flatMap((q) => q.sporsmal.map((s) => s.question)) };
}

async function byggTekst() {
  const v = (id) => document.getElementById(id).value;
  const typer = [...document.querySelectorAll("#qo .qz-typer input:checked")].map((x) => x.value);
  const b = await brukte(), stoff = stoffTil(sted);
  const n = { antall: Number(v("qo-antall")), quizer: Number(v("qo-quizer")), niva: v("qo-niva"), typer };
  try { localStorage.setItem(LAGRET, JSON.stringify(n)); } catch { /* lagringen er sperret */ }
  document.getElementById("qo-brukte").textContent = b.sporsmal.length
    ? `Du har ${b.quizer === 1 ? "én quiz" : `${b.quizer} quizer`} her fra før. Spørsmålene følger med, så KI-en ikke gjentar dem.` : "";
  return lagOppdrag({ sted, sjanger: stoff.navn, stoff, antall: n.antall, antallQuizer: n.quizer, niva: n.niva, typer, onsker: v("qo-onsker"), brukte: b.sporsmal });
}

let tegning = 0;
async function tegnTekst() {
  const nr = ++tegning, t = await byggTekst();
  if (nr === tegning) document.getElementById("qo-tekst").value = t;
  return t;
}

async function kopier() {
  const t = await tegnTekst();
  try {
    await kopierTilUtklipp(t);
    kvitter("Oppdraget er kopiert");
  } catch {
    document.querySelector("#qo .qo-tekst").open = true;
    document.getElementById("qo-tekst").select();
    kvitter("Marker teksten og kopier den");
  }
}

export function apneQuizOppdrag(paa, { importer = null } = {}) {
  const m = vindu();
  sted = paa || "blandet";
  vedImport = importer;
  m.querySelector("#qo-sted").innerHTML = stedValg(sted);
  modalOpen(m);
  void tegnTekst();
}
