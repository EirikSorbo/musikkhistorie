// ============================================================================
//  SOLO — vinduet der studenten tar en quiz alene (v7.68)
// ----------------------------------------------------------------------------
//  Fire visninger: lista over åpne quizer, oppsettet (måten å svare på og
//  klokka), spørsmålene ett for ett, og resultatet med alle svarene.
//
//  Quizen leses når studenten starter (én lesing) og ligger så i nettleseren.
//  Derfor kan runden fortsette der den var, også etter en omlasting. Bare
//  spørsmål som er sjekket og ikke bruker egne filer, er med.
//
//  Læreren kan prøve en quiz før den åpnes («Prøv selv»). Da er alle
//  spørsmålene med, og ingenting lagres. Rettingen: solo-modell.js.
//
//  «Duell» (v7.69, egen bryter) legger quizen i sessionStorage og går til
//  quiz.html, der duell.js tar over.
// ============================================================================

import {
  MAATER, KLOKKER, nyRunde, nr, ferdig, poeng, sporsmalNaa, maateFor, harKlokke, svarPaa, settDom, videre,
} from "./solo-modell.js";
import { soloFor, sisteResultat, settSolo, medResultat } from "./solo-resultat.js";
import { fraDok, soloSporsmal, kanDuell, riktigeSvar, grupper, stedNavn, NIVAANAVN } from "./quiz-modell.js";
import { apneQuizer, finnApen, apneLastet, APNE_HENDELSE } from "./apne-quizer.js";
import { quizTre } from "./quiz-liste.js";
import { medieAdresse } from "./quiz-medier.js";
import { svarmerke } from "./svarmerke.js";
import { hentQuiz } from "../data/store.js";
import { lesSolo, endreSolo } from "../egne/egne-lager.js";
import { byggVindu, erApen } from "../egne/vindu.js";
import { apnePost, slaaOpp } from "../egne/oppslag.js";
import { modalOpen, modalClose, topOpenModal, bekreft } from "../ui/ui-modal.js";
import { ICONS } from "../ui/ui-helpers.js";
import { ytMaal } from "../visning/presentasjon-modell.js";
import { apneYtSpiller } from "../ui/yt-spiller.js";
import { SKJUL_I_STUDENTVISNING } from "../felles/feature-flags.js";
import { escapeHtml, safeUrl } from "../felles/util.js";

const ID = "modal-solo";

let visning = "liste";     // "liste" | "klar" | "spill" | "slutt"
let sted = null;           // lista viser bare quizene på denne sjangeren
let post = null;           // quizen som er valgt: { id, tittel, sted, antall }
let runde = null;
let prove = null;          // quizen læreren prøver: ingenting lagres
let merket = [];           // svarene som er krysset av når flere er riktige
let igjen = null;          // { nr, sek } på klokka
let klokke = null;
let feil = "";
let henter = false;

const el = (id) => document.getElementById(id);
const tallSporsmal = (n) => `${n} spørsmål`;
const riktige = (n) => `${n} ${n === 1 ? "riktig" : "riktige"}`;

function lagre() {
  if (!prove && runde) endreSolo((d) => settSolo(d, runde.id, { runde }));
}

// ----------------------------------------------------------------------------
//  Lista
// ----------------------------------------------------------------------------

function statusFor(id) {
  const { runde: r } = soloFor(lesSolo(), id), sist = sisteResultat(lesSolo(), id);
  if (r && !ferdig(r) && (nr(r) || r.naa)) return `På nr. ${nr(r) + 1} av ${r.sporsmal.length}`;
  return sist ? `Sist ${sist.p} av ${sist.av}` : "";
}

function radHtml(p, stedsnavn) {
  const om = [stedsnavn, tallSporsmal(p.antall), NIVAANAVN[p.niva] || p.niva].filter(Boolean).join(" · "), status = statusFor(p.id);
  return `<li><button type="button" class="so-quiz" data-so-quiz="${p.id}"><span class="so-navn">${escapeHtml(p.tittel)}<small>${escapeHtml(om)}</small></span>${status ? `<span class="so-status">${status}</span>` : ""}<span class="ml-pil" aria-hidden="true">›</span></button></li>`;
}

function listeHtml() {
  const alle = apneQuizer(), viste = sted ? alle.filter((p) => p.sted === sted) : alle;
  const g = grupper(viste, quizTre(), { treff: new Set(viste.map((p) => p.id)) });
  return `${viste.length ? g.map((x) => `<section class="so-gruppe"><h3>${escapeHtml(x.navn)}</h3><ul>${x.rader.map((r) => r.quizer.map((p) => radHtml(p, r.navn === x.navn ? "" : r.navn)).join("")).join("")}</ul></section>`).join("")
    : `<p class="muted">${apneLastet() ? "Ingen quizer er åpne ennå. Læreren åpner dem etter hvert." : "Henter quizene …"}</p>`}
    ${sted && viste.length < alle.length ? `<p><button type="button" class="btn small ghost" data-so="alle">Vis alle quizene</button></p>` : ""}
    <p class="so-kode muted">Har du fått en kode til en quiz eller en duell? <a href="quiz.html">Skriv den inn her</a></p>`;
}

// ----------------------------------------------------------------------------
//  Oppsettet
// ----------------------------------------------------------------------------

const lagretRunde = () => (prove ? null : soloFor(lesSolo(), post.id).runde || null);

function klarHtml() {
  const d = lesSolo(), r = lagretRunde(), paagaar = r && !ferdig(r), sist = prove ? null : sisteResultat(d, post.id);
  const maate = paagaar ? r.maate : d.maate, sek = paagaar ? r.klokke : d.klokke;
  const om = [stedNavn(post.sted, quizTre(), post.sjangernavn), tallSporsmal(paagaar ? r.sporsmal.length : post.antall), NIVAANAVN[post.niva] || post.niva].filter(Boolean).join(" · ");
  return `<form class="qp-oppsett" id="so-oppsett">
    <p class="qp-om">${escapeHtml(om)}</p>
    ${prove ? `<p class="muted">Du prøver quizen slik studentene ser den. Ingenting lagres.</p>` : sist ? `<p>Sist hadde du ${sist.p} av ${sist.av} riktige.</p>` : ""}
    <fieldset><legend>Slik svarer du</legend>
      ${MAATER.map(([id, navn, tekst]) => `<label><input type="radio" name="maate" value="${id}"${id === maate ? " checked" : ""}> <span><b>${navn}</b><br>${tekst}</span></label>`).join("")}
    </fieldset>
    <label class="so-klokkevalg">Klokke på hvert spørsmål <select name="klokke">${KLOKKER.map(([v, t]) => `<option value="${v}"${v === sek ? " selected" : ""}>${t}</option>`).join("")}</select></label>
    <p class="qm-feil" role="alert">${escapeHtml(feil)}</p>
    <div class="ov-knapper"><button type="submit" class="btn primary"${henter ? " disabled" : ""}>${henter ? "Henter quizen …" : paagaar ? `Fortsett på nr. ${nr(r) + 1}` : "Start"}</button>
      ${paagaar ? `<button type="button" class="btn ghost" data-so="om">Begynn på nytt</button>` : ""}
      ${duellKnapp()}
      ${prove ? "" : `<button type="button" class="btn ghost" data-so="alle">Alle quizer</button>`}</div>
  </form>`;
}

const duellKnapp = () => (prove || SKJUL_I_STUDENTVISNING.duell || document.body.classList.contains("pres-gjennomgang") ? "" : `<button type="button" class="btn" data-so="duell"${henter ? " disabled" : ""}>Duell</button>`);

async function tilDuell() {
  const id = post.id;
  henter = true; feil = "";
  vis("klar");
  try {
    const q = await hentSporsmal(), s = q ? soloSporsmal(q).filter(kanDuell) : [];
    if (post?.id !== id || !erApen(ID)) return;
    if (s.length) {
      sessionStorage.setItem("pensum-duell-ny", JSON.stringify({ id, tittel: q.tittel, sporsmal: s }));
      return window.location.assign("quiz.html?duell=ny");
    }
    feil = q ? "Ingen av spørsmålene i denne quizen kan brukes i duell." : "Quizen er ikke åpen lenger.";
  } catch (e) {
    console.warn("Duellen startet ikke:", e?.message || e);
    feil = "Quizen lot seg ikke hente. Sjekk nettet og prøv igjen.";
  } finally { henter = false; }
  tegn({ fokus: '[data-so="duell"]' });
}

async function hentSporsmal() {
  if (prove) return prove;
  let q = null;
  try { q = fraDok(post.id, await hentQuiz(post.id)); } catch (e) {
    if (e?.code !== "permission-denied") throw e;   // stengt av læreren
  }
  return q;
}

async function start() {
  const f = new FormData(el("so-oppsett")), maate = String(f.get("maate")), sek = Number(f.get("klokke"));
  if (!prove) endreSolo((d) => ({ ...d, maate, klokke: sek }));
  const gammel = lagretRunde();
  if (gammel && !ferdig(gammel)) { runde = { ...gammel, maate, klokke: sek }; return spill(); }
  const id = post.id;
  henter = true; feil = "";
  tegn();
  try {
    const q = await hentSporsmal(), s = q ? soloSporsmal(q, { alle: !!prove }) : [];
    if (post?.id !== id || !erApen(ID)) return;
    if (s.length) runde = nyRunde(q, s, { maate, klokke: sek });
    else feil = "Quizen er ikke åpen lenger.";
  } catch (e) {
    console.warn("Quizen ble ikke hentet:", e?.message || e);
    feil = "Quizen lot seg ikke hente. Sjekk nettet og prøv igjen.";
  } finally { henter = false; }
  if (feil) return tegn({ fokus: '[type="submit"]' });
  lagre();
  spill();
}

// ----------------------------------------------------------------------------
//  Spørsmålet
// ----------------------------------------------------------------------------

function medieHtml(q) {
  if (!q.media) return "";
  const url = medieAdresse(q.media, 960);
  if (q.media.type === "image") return url ? `<img class="so-bilde" src="${escapeHtml(url)}" alt="">` : "";
  if (q.media.type === "audio") return `<audio class="so-lyd" controls preload="metadata" src="${escapeHtml(safeUrl(q.media.url) || "")}"></audio>`;
  return `<p><button type="button" class="btn" data-so="video">Spill videoen</button></p>`;
}

const domHtml = (naa, medValg) => {
  if (naa.ok === null) return "";
  const tekst = naa.ok ? "Riktig" : !naa.gitt ? "Du rakk ikke å svare" : medValg ? "Ikke riktig" : `Ikke riktig. Du skrev «${naa.gitt}»`;
  return `<p class="so-dom ${naa.ok ? "rett" : "feil"}">${naa.ok ? ICONS.check : ICONS.reject}<span>${escapeHtml(tekst)}</span></p>`;
};

function kortHtml(q) {
  const k = q.kort ? slaaOpp(q.kort) : null;
  return k?.navn && !k.borte ? `<p class="so-kort"><button type="button" class="dv-lenke" data-so-kort="${escapeHtml(q.kort)}">Åpne kortet: ${escapeHtml(k.navn)}</button></p>` : "";
}

function svarfeltHtml(q, m) {
  if (m === "skjult") return "";
  if (m === "tall" || m === "skriv") {
    const o = q.options || {};
    return `<div class="so-skriv"><label for="so-tekst">Svaret ditt${m === "tall" && q.enhet ? ` (${escapeHtml(q.enhet)})` : ""}</label>
      <input id="so-tekst" name="tekst" aria-describedby="so-spm" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="200"${m === "tall" ? ' inputmode="decimal"' : ""}>
      ${m === "tall" ? `<p class="muted">Et tall mellom ${o.min} og ${o.max}</p>` : ""}</div>`;
  }
  return `${m === "flere" ? `<p class="qm-hint">Flere svar er riktige</p>` : ""}<div class="qm-svar">${q.answers.map((a, i) => `<button type="button" data-so-svar="${i}"${m === "flere" ? ` aria-pressed="${merket.includes(i)}"` : ""}>${svarmerke(i)}<span>${escapeHtml(a)}</span></button>`).join("")}</div>`;
}

function fasitHtml(q, naa, medValg) {
  const margin = q.type === "estimation" && q.options?.margin ? `<span class="muted"> (godtatt: ${q.options.margin} fra eller til)</span>` : "";
  return `${medValg ? `<ul class="qp-svar fasit">${q.answers.map((a, i) => {
    const rett = q.solutions.includes(i), mitt = naa.valg.includes(i);
    return `<li class="${rett ? "rett" : "feil"}${mitt ? " mitt" : ""}">${svarmerke(i)}<span>${escapeHtml(a)}<span class="sr-only">${rett ? " (riktig)" : ""}${mitt ? " (ditt svar)" : ""}</span></span>${rett ? ICONS.check : mitt ? ICONS.reject : ""}</li>`;
  }).join("")}</ul>` : `<p class="so-fasit">${escapeHtml(riktigeSvar(q).join(", "))}${margin}</p>`}
    <div id="so-etter">${domHtml(naa, medValg)}${q.note ? `<p class="so-note">${escapeHtml(q.note)}</p>` : ""}</div>${kortHtml(q)}`;
}

function spillHtml() {
  const q = sporsmalNaa(runde), m = maateFor(runde, q), naa = runde.naa, medValg = m === "valg" || m === "flere";
  const n = nr(runde), av = runde.sporsmal.length, siste = n + 1 === av;
  const k = (handling, tekst, klasse = "primary", mer = "") => `<button type="button" class="btn ${klasse}" data-so="${handling}"${mer}>${tekst}</button>`;
  const beskrevet = ' aria-describedby="so-etter"';
  const knapper = naa
    ? naa.ok === null ? k("hadde", "Hadde rett", "primary", beskrevet) + k("bommet", "Bommet", "")
      : k("neste", siste ? "Se resultatet" : "Neste", "primary", beskrevet) + (m === "skriv" || m === "tall" ? k("endre", naa.ok ? "Tell som feil" : "Tell som riktig", "ghost") : "")
    : m === "skjult" ? k("vis", "Vis fasiten") : m === "flere" ? k("lever", "Svar", "primary", merket.length ? "" : " disabled") : m === "valg" ? "" : `<button type="submit" class="btn primary">Svar</button>`;
  return `<form id="so-spill" class="so-spill">
    <div class="ov-topp"><span>Spørsmål ${n + 1} av ${av}</span><span class="sh-bar" aria-hidden="true"><i style="width:${100 * n / av}%"></i></span><span>${riktige(poeng(runde) + (naa?.ok ? 1 : 0))}</span></div>
    <h3 class="so-spm" id="so-spm" tabindex="-1">${escapeHtml(q.question)}</h3>
    ${medieHtml(q)}
    ${harKlokke(runde, q) && !naa ? `<div class="qp-klokke" id="so-klokke" aria-hidden="true"><span class="qp-spor"><i></i></span><b></b></div>` : ""}
    ${naa ? fasitHtml(q, naa, medValg) : svarfeltHtml(q, m)}
    <div class="ov-knapper">${knapper}<span class="qz-luft"></span>${k("pause", "Pause", "ghost")}</div>
  </form>`;
}

// ----------------------------------------------------------------------------
//  Resultatet
// ----------------------------------------------------------------------------

function sluttHtml() {
  const p = poeng(runde), av = runde.sporsmal.length;
  const for_ = prove ? [] : soloFor(lesSolo(), runde.id).runder.filter((r) => r.tid !== runde.tid).slice(-5);
  return `<div class="so-slutt">
    <h3 id="so-resultat" tabindex="-1">${p} av ${av} riktige</h3>
    ${for_.length ? `<p class="muted">Tidligere: ${for_.map((r) => `${r.p} av ${r.av}`).join(", ")}</p>` : ""}
    <div class="ov-knapper"><button type="button" class="btn primary" data-so="om">Ta den på nytt</button>${duellKnapp()}${prove ? `<button type="button" class="btn ghost" data-so="lukk">Ferdig</button>` : `<button type="button" class="btn ghost" data-so="alle">Alle quizer</button>`}</div>
    <ol class="so-gjennom">${runde.svar.map((s, i) => {
      const q = runde.sporsmal[i];
      return `<li class="${s.ok ? "rett" : "feil"}">${s.ok ? ICONS.check : ICONS.reject}<div><p class="so-gspm"><span class="sr-only">${s.ok ? "Riktig: " : "Feil: "}</span>${escapeHtml(q.question)}</p><p><b>${escapeHtml(riktigeSvar(q).join(", "))}</b></p>
        ${!s.ok && s.gitt ? `<p class="muted">Du svarte ${escapeHtml(s.gitt)}</p>` : ""}${q.note ? `<p>${escapeHtml(q.note)}</p>` : ""}${kortHtml(q)}</div></li>`;
    }).join("")}</ol></div>`;
}

// ----------------------------------------------------------------------------
//  Vinduet
// ----------------------------------------------------------------------------

const VISNINGER = { liste: listeHtml, klar: klarHtml, spill: spillHtml, slutt: sluttHtml };

function tegn({ fokus = null, topp = false } = {}) {
  const kropp = el("so-kropp");
  if (!kropp) return;
  el(`${ID}-tittel`).textContent = visning === "liste" ? "Quiz" : post.tittel;
  kropp.innerHTML = VISNINGER[visning]();
  tikk(0);
  if (topp) document.querySelector(`#${ID} .modal`).scrollTop = 0;
  if (fokus) kropp.querySelector(fokus)?.focus({ preventScroll: true });
}
function vis(v, fokus) { visning = v; tegn({ fokus, topp: true }); }
// Lista kan være åpnet før den er lest, og læreren kan åpne en quiz mens den står.
function lista() {
  if (visning !== "liste" || !erApen(ID)) return;
  const id = document.activeElement?.closest?.("[data-so-quiz]")?.dataset.soQuiz;
  tegn({ fokus: id ? `[data-so-quiz="${id}"]` : null });
}

function spill() {
  merket = [];
  if (ferdig(runde)) return vis("slutt", "#so-resultat");
  vis("spill", runde.naa ? ".ov-knapper .btn" : ["tall", "skriv"].includes(maateFor(runde, sporsmalNaa(runde))) ? "#so-tekst" : "#so-spm");
}
// Uten rulling: fasiten står der svarene sto.
function etterSvar() {
  merket = []; lagre();
  tegn({ fokus: ".ov-knapper .btn" });
  document.querySelector(`#${ID} .ov-knapper`)?.scrollIntoView({ block: "nearest" });
}
function gi(svar) {
  if (visning !== "spill" || runde.naa) return;
  runde = svarPaa(runde, svar);
  etterSvar();
}
function gaVidere() {
  runde = videre(runde);
  if (!ferdig(runde)) { lagre(); return spill(); }
  const res = { tid: runde.tid, p: poeng(runde), av: runde.sporsmal.length };
  if (!prove) endreSolo((d) => medResultat(d, runde.id, res, runde));
  spill();
}

const HANDLINGER = {
  alle() { sted = null; post = runde = null; feil = ""; delete el(ID).dataset.vis; vis("liste", ".so-quiz"); },
  async om() {
    if (runde ? !ferdig(runde) : lagretRunde() && !ferdig(lagretRunde())) {
      if (!(await bekreft("Svarene du har gitt så langt, blir borte.", { tittel: "Begynne på nytt?", ja: "Begynn på nytt" }))) return;
    }
    runde = null;
    if (!prove) endreSolo((d) => settSolo(d, post.id, { runde: undefined }));
    vis("klar", '[type="submit"]');
  },
  pause() { runde = null; vis("klar", '[type="submit"]'); },
  lukk() { modalClose(el(ID)); },
  duell: tilDuell,
  vis() { gi({}); },
  lever() { gi({ valg: merket }); },
  hadde() { runde = settDom(runde, true); gaVidere(); },
  bommet() { runde = settDom(runde, false); gaVidere(); },
  neste: gaVidere,
  endre() { runde = settDom(runde, !runde.naa.ok); lagre(); tegn({ fokus: '[data-so="endre"]' }); },
  video() {
    const m = ytMaal(sporsmalNaa(runde).media.url);
    if (m?.video) apneYtSpiller(`https://www.youtube.com/watch?v=${m.video}`, "Videoen til spørsmålet", { start: m.start });
  },
};

function velgSvar(i) {
  if (maateFor(runde, sporsmalNaa(runde)) === "valg") return gi({ valg: [i] });
  merket = merket.includes(i) ? merket.filter((x) => x !== i) : [...merket, i];
  document.querySelector(`#${ID} [data-so-svar="${i}"]`)?.setAttribute("aria-pressed", String(merket.includes(i)));
  document.querySelector(`#${ID} [data-so="lever"]`).disabled = !merket.length;
}

// Klokka går bare mens spørsmålet er framme: ikke når noe ligger oppå, eller
// når fanen er skjult.
function tikk(sek = 0.25) {
  if (visning !== "spill" || !runde || runde.naa) return;
  const boks = el("so-klokke");
  if (!boks) return;
  const n = nr(runde);
  if (igjen?.nr !== n || igjen.tid !== runde.tid) igjen = { nr: n, tid: runde.tid, sek: runde.klokke };
  if (sek && !document.hidden && topOpenModal()?.id === ID) igjen.sek -= sek;
  boks.querySelector("i").style.width = `${Math.max(0, 100 * igjen.sek / runde.klokke)}%`;
  const tekst = String(Math.max(0, Math.ceil(igjen.sek)));
  if (boks.querySelector("b").textContent !== tekst) boks.querySelector("b").textContent = tekst;
  if (igjen.sek <= 0) gi({ tekst: el("so-tekst")?.value || "", valg: merket });
}

// A til D og 1 til 4 velger svar. Enter går videre. I en gjennomgang av en time
// har tallene og Enter en annen betydning, så de stoppes her.
function paTast(e) {
  if (visning !== "spill" || topOpenModal()?.id !== ID || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const fokus = document.activeElement;
  if (fokus?.closest?.("input, select, audio")) return;
  if (e.key === "Enter" || e.key === " ") {
    if (fokus?.closest?.(`#${ID} :is(button, a)`)) { e.stopImmediatePropagation(); return; }
    const b = document.querySelector(`#${ID} .so-spill .ov-knapper .btn.primary:not(:disabled)`);
    if (!b) return;
    e.preventDefault(); e.stopImmediatePropagation();
    return b.click();
  }
  const i = /^[a-d]$/i.test(e.key) ? "abcd".indexOf(e.key.toLowerCase()) : /^[1-4]$/.test(e.key) ? Number(e.key) - 1 : -1;
  if (i < 0) return;
  const b = document.querySelector(`#${ID} [data-so-svar="${i}"]`);
  if (!b) return;
  e.preventDefault(); e.stopImmediatePropagation();
  b.click();
}

function vindu() {
  const fra = el(ID);
  if (fra) return fra;
  const m = byggVindu(ID, "Quiz", `<div id="so-kropp"></div>`, "modal-innhold modal-solo");
  m.addEventListener("click", (e) => {
    const d = e.target.closest("button")?.dataset;
    // Det andre klikket i et dobbeltklikk treffer neste skjermbilde.
    if (!d || e.detail > 1) return;
    if (d.so) void HANDLINGER[d.so]?.();
    else if (d.soQuiz) velgQuiz(finnApen(d.soQuiz));
    else if (d.soSvar) velgSvar(Number(d.soSvar));
    else if (d.soKort) apnePost({ vis: d.soKort });
  });
  m.addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.target.id === "so-oppsett") return void start();
    const v = el("so-tekst")?.value.trim();
    if (v) gi({ tekst: v });
  });
  m._beforeClose = () => { clearInterval(klokke); klokke = null; return true; };
  window.addEventListener("keydown", paTast, true);
  for (const h of [APNE_HENDELSE, "pensum:synlighet"]) document.addEventListener(h, lista);
  return m;
}

function apne() {
  const m = vindu();
  modalOpen(m);
  clearInterval(klokke);
  klokke = setInterval(tikk, 250);
}

function velgQuiz(p) {
  if (!p) return HANDLINGER.alle();
  post = p; feil = ""; igjen = null;
  // I en gjennomgang av en time er quizen stoppet som vises.
  el(ID).dataset.vis = `quiz:${p.id}`;
  const r = lagretRunde();
  runde = r && ferdig(r) ? r : null;
  if (runde) vis("slutt", "#so-resultat"); else vis("klar", '[type="submit"]');
}

export function apneListe(paa = null) {
  prove = post = runde = null; sted = paa; visning = "liste"; feil = "";
  delete vindu().dataset.vis;
  apne();
  tegn({ topp: true });
}

// Fra et kort, et stopp i en delt time eller et treff i søket.
export function apneSolo(id) {
  const p = finnApen(id);
  if (!p) return apneListe();
  prove = null; sted = null; post = p;
  apne();
  velgQuiz(p);
}

// Læreren prøver quizen, også før den er åpnet og sjekket.
export function provQuiz(q) {
  prove = q; sted = null; runde = null; feil = "";
  delete vindu().dataset.vis;
  post = { id: q.id, tittel: q.tittel, sted: q.sted, sjangernavn: q.sjangernavn, niva: q.niva, antall: soloSporsmal(q, { alle: true }).length };
  apne();
  vis("klar", '[type="submit"]');
}
