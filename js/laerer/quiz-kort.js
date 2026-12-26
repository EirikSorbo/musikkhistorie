// ============================================================================
//  QUIZ — vinduet for én quiz: se, sjekke, rette og kontrollere (v7.65)
// ----------------------------------------------------------------------------
//  Vinduet har fem visninger: hele quizen, sjekken (ett spørsmål om gangen),
//  skjemaet for ett spørsmål, opplysningene om quizen, og kontrollen der en KI
//  svarer uten å se fasiten. Når alle spørsmålene er godkjent, er quizen klar.
//
//  En klar quiz kan åpnes for studentene (v7.68). Da kan de ta den alene
//  (js/quiz/solo.js). «Prøv selv» viser den slik de får den.
//
//  Endringene vises med en gang og lagres i rekkefølge i bakgrunnen. Går det
//  galt, sier vinduet fra, og quizen hentes på nytt.
// ============================================================================

import {
  antallSjekket, riktigeSvar, erLokalMedie, mediaFra, feilI, stedNavn, kanSolo, soloSporsmal, SPM_MAKS, SVAR_MAKS, STANDARD_TID, STANDARD_PAUSE, TITTEL_MAKS,
} from "../quiz/quiz-modell.js";
import { lagKontroll, lesKontroll, kontrollTekst, NIVAER } from "../quiz/quiz-oppdrag.js";
import { quizTre, finnQuizPost, onQuizerEndret } from "../quiz/quiz-liste.js";
import { hent, lagre, slett, feiltekst } from "../quiz/quiz-lager.js";
import { medieAdresse, filNavn, leggTilFiler } from "../quiz/quiz-medier.js";
import { kortNavn, kortvalg, kortbilde, stedValg, kortDato, tilRazziaFiler } from "./quiz-hjelp.js";
import { byggVindu, erApen } from "../egne/vindu.js";
import { apnePost } from "../egne/oppslag.js";
import { modalOpen, modalClose, bekreft, melding, kopierTilUtklipp, visLenke } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";
import { ICONS } from "../ui/ui-helpers.js";
import { escapeHtml, safeUrl } from "../felles/util.js";
import { SKJUL_I_STUDENTVISNING } from "../felles/feature-flags.js";

const ID = "modal-quiz";
let quiz = null;
let visning = "hele";      // "hele" | "sjekk" | "skjema" | "info" | "kontroll"
let plass = 0;
let fraSjekk = false;      // skjemaet ble åpnet fra sjekken
let koe = Promise.resolve();
let venter = 0;
let aapning = 0;

const entall = (n, en, flere) => `${n} ${n === 1 ? en : flere}`;

// ----------------------------------------------------------------------------
//  Lagringen
// ----------------------------------------------------------------------------

function lagreNaa() {
  const q = quiz, utgave = JSON.parse(JSON.stringify({ ...q, sporsmal: q.sporsmal.filter((s) => !s.nytt) }));
  venter++;
  koe = koe.then(() => lagre(utgave)).then(([ut]) => { q.oppdatert = ut.oppdatert; }).catch(async (err) => {
    melding(`Endringen ble ikke lagret. ${feiltekst(err)}`);
    const fersk = await hent(q.id).catch(() => null);
    if (quiz === q && fersk) { quiz = fersk; tegn(); }
  }).finally(() => { venter--; });
  return koe;
}

// ----------------------------------------------------------------------------
//  Ett spørsmål
// ----------------------------------------------------------------------------

const MERKE = ICONS.check;

function svarHtml(q) {
  if (q.type === "estimation") {
    const o = q.options, e = q.enhet ? ` ${q.enhet}` : "";
    return `<p class="qz-tallsvar"><b>${escapeHtml(riktigeSvar(q)[0])}</b> <span class="muted">mellom ${o.min} og ${o.max}${escapeHtml(e)}${o.margin ? `, godtar ${o.margin} fra eller til` : ""}</span></p>`;
  }
  return `<ul class="qz-svar">${q.answers.map((a, i) => {
    const r = q.solutions.includes(i);
    return `<li${r ? ' class="riktig"' : ""}>${r ? MERKE : ""}<span>${escapeHtml(a)}</span>${r ? '<span class="sr-only"> (riktig svar)</span>' : ""}</li>`;
  }).join("")}</ul>`;
}

const MEDIENAVN = { image: "Bilde", audio: "Lyd", video: "Video" };
function mediaHtml(q) {
  if (!q.media) return "";
  const navn = MEDIENAVN[q.media.type] || "Fil";
  if (erLokalMedie(q.media)) return `<span>${navn}: ${escapeHtml(q.media.url.split("/").pop())} (ligger på maskinen din)</span>`;
  const url = safeUrl(q.media.url);
  return url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${navn}</a>` : "";
}

function sporsmalHtml(q) {
  const kort = kortNavn(q.kort), funn = q.sjekket ? "" : kontrollTekst(q.kontroll, q);
  const mer = [
    kort ? `<button type="button" class="dv-lenke" data-qk-kort="${escapeHtml(q.kort)}">${escapeHtml(kort)}</button>` : q.kort ? "<span>Kortet finnes ikke lenger</span>" : "",
    q.godta ? `<span>Godtar også: ${escapeHtml(q.godta)}</span>` : "",
    mediaHtml(q),
    q.time !== STANDARD_TID ? `<span>${q.time === -1 ? "Uten tidsgrense" : `${q.time} sekunder`}</span>` : "",
    q.treff?.svar ? `<span>${Math.round(100 * q.treff.riktig / q.treff.svar)} % svarte riktig</span>` : "",
  ].filter(Boolean).join("");
  const bilde = q.media?.type === "image" ? medieAdresse(q.media, 330) : "";
  return `<p class="qz-spm">${escapeHtml(q.question)}</p>
    ${bilde ? `<img class="qz-bilde" src="${escapeHtml(bilde)}" alt="" loading="lazy">` : ""}
    ${svarHtml(q)}
    ${q.note ? `<p class="qz-note">${escapeHtml(q.note)}</p>` : ""}
    ${mer ? `<p class="qz-mer">${mer}</p>` : ""}
    ${funn ? `<p class="qz-funn">${escapeHtml(funn)}</p>` : ""}`;
}

// ----------------------------------------------------------------------------
//  Visningene
// ----------------------------------------------------------------------------

const nivaaNavn = (n) => NIVAER.find(([id]) => id === n)?.[1] || n;

function heleHtml() {
  const n = quiz.sporsmal.length, sjekket = antallSjekket(quiz), klar = sjekket === n;
  const avvik = quiz.sporsmal.filter((q) => !q.sjekket && q.kontroll && q.kontroll.dom !== "ok").length;
  const solo = quiz.sporsmal.filter(kanSolo).length;
  const info = [stedNavn(quiz.sted, quizTre(), quiz.sjangernavn ? `${quiz.sjangernavn} (ikke i treet)` : "Uten sjanger"), nivaaNavn(quiz.niva), entall(n, "spørsmål", "spørsmål"), quiz.brukt ? `brukt ${kortDato(quiz.brukt)}` : ""].filter(Boolean);
  return `<p class="qz-info muted">${info.map(escapeHtml).join(" · ")}</p>
    <p class="qz-status">${klar ? `<span class="qz-merke klar">Klar</span> Alle spørsmålene er sjekket.` : `<span class="qz-merke">${sjekket} av ${n} sjekket</span>`}
      ${avvik ? ` Kontrollen fant noe på ${avvik} av dem.` : ""}
      ${quiz.apen ? `<span class="qz-merke klar">Åpen for studentene</span>${SKJUL_I_STUDENTVISNING.quiz ? " Studentene ser den når Quiz er slått på i «Synlig for studentene»." : ""}` : ""}
      ${solo < n ? ` Solo og duell hopper over ${entall(n - solo, "spørsmål", "spørsmål")} med egne filer eller videofiler.` : ""}</p>
    <div class="ml-knapperad qz-knapper">
      ${klar ? `<button type="button" class="btn small primary" data-qk="spill">Spill i timen</button>` : ""}
      ${klar ? "" : `<button type="button" class="btn small primary" data-qk="sjekk">${sjekket ? "Fortsett sjekken" : "Sjekk spørsmålene"}</button>
      <button type="button" class="btn small" data-qk="kontroll">Kontroller med KI</button>`}
      ${klar ? "" : `<button type="button" class="btn small" data-qk="spill">Spill i timen</button>`}
      ${klar || quiz.apen ? `<button type="button" class="btn small" data-qk="apen">${quiz.apen ? "Steng for studentene" : "Åpne for studentene"}</button>` : ""}
      <button type="button" class="btn small" data-qk="razzia">Last ned til Razzia</button>
      <button type="button" class="btn small ghost" data-qk="prov">Prøv selv</button>
      <button type="button" class="btn small ghost" data-qk="info">Navn og sjanger</button>
      <button type="button" class="btn small ghost" data-qk="ny">Nytt spørsmål</button>
      ${klar ? `<button type="button" class="btn small ghost" data-qk="kontroll">Kontroller med KI</button>` : `<button type="button" class="btn small ghost" data-qk="alle">Godkjenn alle</button>`}
      <button type="button" class="btn small ghost danger" data-qk="slett">Slett quizen</button>
    </div>
    <ol class="qz-liste">${quiz.sporsmal.map((q, i) => `<li data-nr="${i}">
      ${sporsmalHtml(q)}
      <div class="qz-radknapper">
        <button type="button" class="btn small ghost${q.sjekket ? " godkjent" : ""}" data-qk-veksle="${i}" aria-pressed="${!!q.sjekket}">${q.sjekket ? "Sjekket" : "Godkjenn"}</button>
        <button type="button" class="btn small ghost" data-qk-rett="${i}">Rett</button>
        <button type="button" class="btn small ghost" data-qk-ut="${i}">Ta ut</button>
      </div></li>`).join("")}</ol>`;
}

function sjekkHtml() {
  const q = quiz.sporsmal[plass], n = quiz.sporsmal.length, sjekket = antallSjekket(quiz);
  return `<div class="ov-topp"><span>Spørsmål ${plass + 1} av ${n}</span><span class="sh-bar" aria-hidden="true"><i style="width:${100 * sjekket / n}%"></i></span><span>${sjekket} sjekket</span></div>
    <article class="qz-ett">${sporsmalHtml(q)}${feilI(q).map((t) => `<p class="qz-funn">Spørsmålet ${escapeHtml(t)}.</p>`).join("")}</article>
    <div class="ml-knapperad qz-sjekkrad">
      <button type="button" class="btn small primary" data-qk="godkjenn">${q.sjekket ? "Sjekket, neste" : "Godkjenn"}</button>
      <button type="button" class="btn small" data-qk-rett="${plass}">Rett</button>
      <button type="button" class="btn small" data-qk-ut="${plass}">Ta ut</button>
      <span class="qz-luft"></span>
      <button type="button" class="btn small ghost" data-qk="forrige"${plass ? "" : " disabled"}>Forrige</button>
      <button type="button" class="btn small ghost" data-qk="neste"${plass < n - 1 ? "" : " disabled"}>Neste</button>
      <button type="button" class="btn small ghost" data-qk="hele">Hele quizen</button>
    </div>`;
}

function skjemaHtml() {
  const q = quiz.sporsmal[plass], tall = q.type === "estimation", o = q.options || {};
  const felt = (id, navn, v, mer = "") => `<label>${navn}<input id="${id}" value="${escapeHtml(v ?? "")}" autocomplete="off"${mer}></label>`;
  const svar = Array.from({ length: SVAR_MAKS }, (_, i) => `<li>
      <input type="checkbox" id="qs-r${i}"${q.solutions.includes(i) ? " checked" : ""} aria-label="Svar ${i + 1} er riktig">
      <input type="text" id="qs-a${i}" value="${escapeHtml(q.answers[i] || "")}" aria-label="Svar ${i + 1}" autocomplete="off"></li>`).join("");
  return `<form id="qs" novalidate>
    <label class="qz-felt">Spørsmål<textarea id="qs-spm" rows="2">${escapeHtml(q.question)}</textarea></label>
    ${tall ? `<div class="form-grid">
      ${felt("qs-fasit", "Riktig svar", q.solutions[0], ' inputmode="decimal"')}
      ${felt("qs-enhet", "Enhet (tom for årstall)", q.enhet)}
      ${felt("qs-min", "Minste tall", o.min, ' inputmode="decimal"')}
      ${felt("qs-max", "Største tall", o.max, ' inputmode="decimal"')}
      ${felt("qs-margin", "Slingringsmonn", o.margin, ' inputmode="decimal"')}
      ${felt("qs-steg", "Steg", o.step, ' inputmode="decimal"')}
    </div>` : `<fieldset class="qz-svarfelt"><legend>Svar. Kryss av det riktige, eller flere.</legend><ul>${svar}</ul></fieldset>`}
    <label class="qz-felt">Forklaring<textarea id="qs-note" rows="3">${escapeHtml(q.note || "")}</textarea></label>
    <div class="form-grid">
      <label>Kortet spørsmålet bygger på<input id="qs-kort" list="qs-kortliste" value="${escapeHtml(kortNavn(q.kort))}" autocomplete="off"></label>
      ${felt("qs-tid", "Sekunder (tomt felt: uten tidsgrense)", q.time === -1 ? "" : q.time, ' inputmode="numeric"')}
      ${tall ? "" : `<label class="full">Andre skrivemåter som er riktige, skilt med semikolon<input id="qs-godta" value="${escapeHtml(q.godta || "")}" autocomplete="off"></label>`}
    </div>
    <div class="qz-medie"><label class="qz-felt">Bilde, lyd eller YouTube: en nettadresse, eller navnet på en fil på maskinen din<input id="qs-medie" value="${escapeHtml(q.media ? (erLokalMedie(q.media) ? filNavn(q.media) : q.media.url) : "")}" autocomplete="off"></label>
      <div class="ml-knapperad"><button type="button" class="btn small" data-qk="kortbilde">Bruk bildet fra kortet</button><button type="button" class="btn small" data-qk="velgfil">Velg en fil</button><input type="file" id="qs-fil" accept="image/*,audio/*" hidden></div></div>
    <datalist id="qs-kortliste">${kortvalg().map((k) => `<option value="${escapeHtml(k.navn)}">`).join("")}</datalist>
    <p id="qs-msg" class="form-msg error" role="alert"></p>
    <div class="ml-knapperad"><button type="submit" class="btn small primary">Lagre og godkjenn</button><button type="button" class="btn small ghost" data-qk="avbryt">Avbryt</button></div>
  </form>`;
}

function infoHtml() {
  return `<form id="qn" novalidate>
    <label class="qz-felt">Navn<input id="qn-tittel" maxlength="${TITTEL_MAKS}" value="${escapeHtml(quiz.tittel)}" autocomplete="off"></label>
    <div class="form-grid">
      <label>Sjanger<select id="qn-sted">${stedValg(quiz.sted, { tom: "Uten sjanger" })}</select></label>
      <label>Nivå<select id="qn-niva">${[["", "Ikke satt"], ...NIVAER].map(([id, navn]) => `<option value="${id}"${id === quiz.niva ? " selected" : ""}>${navn}</option>`).join("")}</select></label>
    </div>
    <p id="qn-msg" class="form-msg error" role="alert"></p>
    <div class="ml-knapperad"><button type="submit" class="btn small primary">Lagre</button><button type="button" class="btn small ghost" data-qk="hele">Avbryt</button></div>
  </form>`;
}

function kontrollHtml() {
  return `<p>En KI får spørsmålene uten fasit og svarer selv. Appen merker spørsmålene der svaret ikke stemmer med fasiten. Bruk gjerne en annen KI enn den som laget quizen.</p>
    <div class="ml-knapperad"><button type="button" class="btn small primary" data-qk="kopier-kontroll">Kopier spørsmålene</button></div>
    <label class="qz-felt">Lim inn svaret<textarea id="qk-svar" rows="6" spellcheck="false"></textarea></label>
    <p id="qk-msg" class="form-msg error" role="alert"></p>
    <div class="ml-knapperad"><button type="button" class="btn small" data-qk="les-kontroll">Sammenlign med fasiten</button><button type="button" class="btn small ghost" data-qk="hele">Tilbake til quizen</button></div>`;
}

// Feltene i skjemaet slik de sto da det ble åpnet.
let skjemaStart = null;
const skjemaNaa = () => { const f = document.querySelector(`#${ID} form`); return f ? JSON.stringify([...f.elements].map((x) => [x.value, x.checked])) : null; };
const skjemaEndret = () => skjemaStart !== null && skjemaNaa() !== skjemaStart;

const VISNINGER = { hele: heleHtml, sjekk: sjekkHtml, skjema: skjemaHtml, info: infoHtml, kontroll: kontrollHtml };

function tegn({ fokus = null } = {}) {
  if (!quiz) return;
  document.getElementById(`${ID}-tittel`).textContent = quiz.tittel;
  const el = document.getElementById("qk-kropp");
  el.innerHTML = VISNINGER[visning]();
  skjemaStart = skjemaNaa();
  if (fokus) el.querySelector(fokus)?.focus({ preventScroll: true });
}
function vis(v, fokus) {
  visning = v;
  tegn({ fokus });
  document.querySelector(`#${ID} .modal`)?.scrollTo?.(0, 0);
}

// ----------------------------------------------------------------------------
//  Handlingene
// ----------------------------------------------------------------------------

const msg = (id, t) => { document.getElementById(id).textContent = t; };

// Det neste usjekkede spørsmålet etter plassen, ellers fra starten. -1 når alle
// er sjekket. Det kontrollen fant noe på, kommer først når sjekken starter.
function nesteUsjekket(etter = -1) {
  const s = quiz.sporsmal;
  const i = s.findIndex((q, j) => j > etter && !q.sjekket);
  return i !== -1 ? i : s.findIndex((q) => !q.sjekket);
}
function startSjekk() {
  const funn = quiz.sporsmal.findIndex((q) => !q.sjekket && q.kontroll && q.kontroll.dom !== "ok");
  plass = Math.max(0, funn !== -1 ? funn : nesteUsjekket());
  vis("sjekk", '[data-qk="godkjenn"]');
}
function sett(q, sjekket) {
  if (sjekket) { q.sjekket = true; delete q.kontroll; } else delete q.sjekket;
}
function videre() {
  const n = nesteUsjekket(plass);
  if (n === -1) { vis("hele"); kvitter("Alle spørsmålene er sjekket. Quizen er klar."); return; }
  plass = n;
  vis("sjekk", '[data-qk="godkjenn"]');
}

async function taUt(i) {
  if (quiz.sporsmal.length === 1) return void slettQuiz();
  if (!(await bekreft(quiz.sporsmal[i].question, { tittel: "Ta ut spørsmålet?", ja: "Ta ut", farlig: true }))) return;
  quiz.sporsmal.splice(i, 1);
  void lagreNaa();
  if (visning !== "sjekk") return tegn();
  plass = Math.min(i, quiz.sporsmal.length - 1) - 1;
  videre();
}

async function slettQuiz() {
  if (!(await bekreft("Den kan ikke hentes tilbake, med mindre du har en sikkerhetskopi.", { tittel: `Slette «${quiz.tittel}»?`, ja: "Slett", farlig: true }))) return;
  try {
    await koe;
    await slett(quiz.id);
    modalClose(document.getElementById(ID));
    kvitter("Quizen er slettet");
  } catch (err) { melding(`Quizen ble ikke slettet. ${feiltekst(err)}`); }
}

function nyttSporsmal() {
  if (quiz.sporsmal.length >= SPM_MAKS) return melding(`En quiz kan ha høyst ${SPM_MAKS} spørsmål.`);
  let nr = quiz.sporsmal.length + 1;
  while (quiz.sporsmal.some((q) => q.id === `s${nr}`)) nr++;
  quiz.sporsmal.push({ id: `s${nr}`, type: "single", question: "", answers: [], solutions: [], cooldown: STANDARD_PAUSE, time: STANDARD_TID, note: "", nytt: true });
  plass = quiz.sporsmal.length - 1;
  fraSjekk = false;
  vis("skjema", "#qs-spm");
}
// Et nytt spørsmål som ikke ble lagret, tas bort igjen.
const fjernUlagret = () => { quiz.sporsmal = quiz.sporsmal.filter((q) => !q.nytt); };

const finnKort = (navn) => (navn ? kortvalg().find((k) => k.navn.toLowerCase() === navn.toLowerCase()) : null);

function lagreSkjema() {
  const v = (id) => document.getElementById(id)?.value.trim() ?? "";
  const tall = (id) => { const t = v(id).replace(/\s/g, "").replace(",", "."); return t === "" || !Number.isFinite(Number(t)) ? null : Number(t); };
  const gammel = quiz.sporsmal[plass], q = JSON.parse(JSON.stringify(gammel));
  delete q.nytt;
  q.question = v("qs-spm");
  q.note = v("qs-note");
  if (q.type === "estimation") {
    q.solutions = tall("qs-fasit") === null ? [] : [tall("qs-fasit")];
    q.options = { ...q.options, min: tall("qs-min"), max: tall("qs-max"), margin: Math.max(0, tall("qs-margin") ?? 0), step: tall("qs-steg") > 0 ? tall("qs-steg") : 1 };
    if (v("qs-enhet")) q.enhet = v("qs-enhet"); else delete q.enhet;
  } else {
    const svar = Array.from({ length: SVAR_MAKS }, (_, i) => ({ t: v(`qs-a${i}`), r: document.getElementById(`qs-r${i}`).checked })).filter((x) => x.t);
    q.answers = svar.map((x) => x.t);
    q.solutions = svar.flatMap((x, i) => (x.r ? [i] : []));
    q.type = q.solutions.length > 1 ? "multi" : "single";
    if (q.type === "multi") q.options = q.options || { scoringMode: "balanced" }; else delete q.options;
    if (v("qs-godta")) q.godta = v("qs-godta"); else delete q.godta;
  }
  const kort = v("qs-kort"), funnet = finnKort(kort);
  if (kort && !funnet) return msg("qs-msg", "Fant ikke kortet. Velg et fra lista, eller la feltet stå tomt.");
  if (funnet) q.kort = funnet.vis; else delete q.kort;
  const media = mediaFra(v("qs-medie"));
  if (!media) delete q.media;
  else if (media.url !== q.media?.url) q.media = media;
  const tid = tall("qs-tid");
  if (v("qs-tid") && !(tid >= 1)) return msg("qs-msg", "Tiden må være et helt tall.");
  q.time = tid === null ? -1 : Math.round(tid);
  const feil = feilI(q);
  if (feil.length) return msg("qs-msg", `Spørsmålet ${feil.join(", og ")}.`);
  sett(q, true);
  quiz.sporsmal[plass] = q;
  void lagreNaa();
  if (fraSjekk) videre(); else vis("hele", `[data-qk-rett="${plass}"]`);
}

function lagreInfo() {
  const tittel = document.getElementById("qn-tittel").value.replace(/\s+/g, " ").trim();
  if (!tittel) return msg("qn-msg", "Quizen må ha et navn.");
  const sted = document.getElementById("qn-sted").value;
  Object.assign(quiz, { tittel, niva: document.getElementById("qn-niva").value });
  if (sted !== quiz.sted) Object.assign(quiz, { sted, sjangernavn: sted ? stedNavn(sted, quizTre()) : "" });
  void lagreNaa();
  vis("hele", '[data-qk="info"]');
}

async function kopierKontroll() {
  const t = lagKontroll(quiz);
  try { await kopierTilUtklipp(t); kvitter("Spørsmålene er kopiert. Lim dem inn i en ny samtale."); } catch { visLenke("Kopier teksten:", t); }
}

function lesKontrollen() {
  const k = lesKontroll(document.getElementById("qk-svar").value, quiz);
  if (!k) return msg("qk-msg", "Jeg fant ingen svar i teksten. Kopier hele svaret fra KI-en.");
  quiz.sporsmal.forEach((q, i) => {
    if (!k[i]) return;
    q.kontroll = k[i];
    // En fasit som ikke stemmer, må sjekkes på nytt.
    if (k[i].dom === "avvik") delete q.sjekket;
  });
  void lagreNaa();
  const funn = k.filter((x) => x && x.dom !== "ok").length, mangler = k.filter((x) => !x).length;
  vis("hele", '[data-qk="sjekk"]');
  melding(`${funn ? `${entall(funn, "spørsmål bør", "spørsmål bør")} ses på en gang til. De kommer først når du sjekker.` : "Alle svarene stemte med fasiten."}${mangler ? ` ${entall(mangler, "spørsmål", "spørsmål")} manglet i svaret.` : ""}`);
}

const HANDLINGER = {
  sjekk: startSjekk,
  godkjenn() { sett(quiz.sporsmal[plass], true); void lagreNaa(); videre(); },
  forrige() { plass--; vis("sjekk", '[data-qk="forrige"]:not(:disabled), [data-qk="neste"]'); },
  neste() { plass++; vis("sjekk", '[data-qk="neste"]:not(:disabled), [data-qk="forrige"]'); },
  hele() { vis("hele"); },
  avbryt() { fjernUlagret(); plass = Math.min(plass, quiz.sporsmal.length - 1); vis(fraSjekk ? "sjekk" : "hele"); },
  info() { vis("info", "#qn-tittel"); },
  kontroll() { vis("kontroll", '[data-qk="kopier-kontroll"]'); },
  "kopier-kontroll": kopierKontroll,
  "les-kontroll": lesKontrollen,
  ny: nyttSporsmal,
  kortbilde() {
    const k = finnKort(document.getElementById("qs-kort").value.trim());
    if (!k) return msg("qs-msg", "Velg kortet spørsmålet bygger på først.");
    const url = kortbilde(k.vis);
    if (!url) return msg("qs-msg", "Kortet har ikke noe bilde.");
    document.getElementById("qs-medie").value = url;
    msg("qs-msg", "");
  },
  velgfil() { document.getElementById("qs-fil").click(); },
  slett: slettQuiz,
  // Spillvinduet hentes først her (js/quiz/quiz-spill.js): det laster Realtime Database.
  async spill() {
    try { (await import("../quiz/quiz-spill.js")).apneSpill(JSON.parse(JSON.stringify(quiz))); } catch (err) { melding(`Spillet lot seg ikke starte (${err?.message || err}).`); }
  },
  apen() {
    if (!quiz.apen && !soloSporsmal(quiz).length) return void melding("Ingen av spørsmålene kan brukes i solo. De bruker filer som bare ligger på maskinen din.");
    quiz.apen = !quiz.apen;
    void lagreNaa();
    tegn({ fokus: '[data-qk="apen"]' });
    kvitter(quiz.apen ? "Quizen er åpen for studentene" : "Quizen er stengt for studentene");
  },
  async prov() {
    if (!soloSporsmal(quiz, { alle: true }).length) return void melding("Ingen av spørsmålene kan brukes i solo.");
    try { (await import("../quiz/solo.js")).provQuiz(JSON.parse(JSON.stringify(quiz))); } catch (err) { melding(`Quizen lot seg ikke åpne (${err?.message || err}).`); }
  },
  async razzia() { await tilRazziaFiler([quiz]); kvitter("Fila ligger i Nedlastinger"); },
  async alle() {
    if (!(await bekreft("Quizen blir klar uten at spørsmålene er sett på ett for ett.", { tittel: "Godkjenne alle spørsmålene?", ja: "Godkjenn alle" }))) return;
    quiz.sporsmal.forEach((q) => sett(q, true));
    void lagreNaa();
    tegn();
  },
};

function vindu() {
  const fra = document.getElementById(ID);
  if (fra) return fra;
  const m = byggVindu(ID, "", `<div id="qk-kropp"></div>`, "modal-innhold modal-quiz");
  m.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !quiz) return;
    const d = b.dataset;
    if (d.qk) return void HANDLINGER[d.qk]?.();
    if (d.qkKort) return apnePost({ vis: d.qkKort });
    if (d.qkVeksle) { const i = Number(d.qkVeksle), q = quiz.sporsmal[i]; sett(q, !q.sjekket); void lagreNaa(); return tegn({ fokus: `[data-qk-veksle="${i}"]` }); }
    if (d.qkRett) { plass = Number(d.qkRett); fraSjekk = visning === "sjekk"; return vis("skjema", "#qs-spm"); }
    if (d.qkUt) void taUt(Number(d.qkUt));
  });
  m.addEventListener("submit", (e) => { e.preventDefault(); if (e.target.id === "qs") lagreSkjema(); else lagreInfo(); });
  // Bare navnet lagres. Fila blir på maskinen og velges igjen når quizen spilles.
  m.addEventListener("change", (e) => {
    if (e.target.id !== "qs-fil" || !e.target.files.length) return;
    leggTilFiler(e.target.files);
    document.getElementById("qs-medie").value = e.target.files[0].name;
  });
  m._beforeClose = () => {
    if (skjemaEndret()) {
      void bekreft("Endringene du har gjort, blir ikke lagret.", { tittel: "Lukke uten å lagre?", ja: "Lukk", farlig: true })
        .then((ja) => { if (ja) { skjemaStart = null; modalClose(m); } });
      return false;
    }
    quiz = null;
    return true;
  };
  // Quizen kan endres et annet sted (en annen fane, eller etter en runde).
  onQuizerEndret(async () => {
    if (!quiz || venter || visning !== "hele" || !erApen(ID)) return;
    const p = finnQuizPost(quiz.id), q = quiz;
    if (!p || p.oppdatert === q.oppdatert) return;
    const fersk = await hent(q.id).catch(() => null);
    if (fersk && quiz === q && !venter && visning === "hele") { quiz = fersk; tegn(); }
  });
  return m;
}

export async function apneQuiz(id, { sjekk = false } = {}) {
  const m = vindu(), nr = ++aapning;
  quiz = null;
  visning = "hele";
  document.getElementById(`${ID}-tittel`).textContent = finnQuizPost(id)?.tittel || "Quiz";
  document.getElementById("qk-kropp").innerHTML = `<p class="muted">Henter quizen …</p>`;
  modalOpen(m);
  try {
    const q = await hent(id);
    if (!erApen(ID) || nr !== aapning) return;
    if (!q) { document.getElementById("qk-kropp").innerHTML = `<p class="muted">Quizen finnes ikke lenger.</p>`; return; }
    quiz = q;
    if (sjekk && antallSjekket(q) < q.sporsmal.length) startSjekk(); else tegn();
  } catch (err) {
    document.getElementById("qk-kropp").innerHTML = `<p class="gx-missing">${escapeHtml(feiltekst(err))}</p>`;
  }
}
