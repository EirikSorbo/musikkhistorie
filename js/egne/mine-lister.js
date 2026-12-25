// ============================================================================
//  MINE LISTER — vinduet (v7.60)
// ----------------------------------------------------------------------------
//  Bokmerket i toppmenyen åpner oversikten over listene, og en liste åpnes i
//  sitt eget vindu oppå. Kortene åpnes oppå lista igjen, så ← fører tilbake.
//  Nederst i oversikten står sikkerhetskopien og «Slett alt», siden listene
//  bare ligger i nettleseren (js/egne/egne-lager.js).
//
//  En post vises med navnet kortet har nå. Er kortet skjult, slettet eller
//  omdøpt, står navnet som ble lagret, og «ikke tilgjengelig nå».
//
//  student.html og utskrift.html har ingen kort å åpne. Ikonet der fører til
//  index.html?lister=1, som åpner vinduet på forsiden (som ?visning=1).
// ============================================================================

import { finnListe, sortert, tallTekst, giNavn, slettListe, leggTil, fjern, flytt, kopiTekst, kopiFilnavn, lesKopi, flett } from "./egne-modell.js";
import { lesLister, endreLister, slettAlt, kanLagre, lyttPaaAndreFaner, LISTER_HENDELSE } from "./egne-lager.js";
import { initListeKnapp, nyListe } from "./liste-knapp.js";
import { modalOpen, modalClose, setupModal, initModalHeaders, sporTekst, bekreft, melding } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";
import { apneYtSpiller } from "../ui/yt-spiller.js";
import { apneVisNaarKlart } from "../utforsk/explore-apne.js";
import { stoppEtikett, TYPE_NAVN } from "../visning/stopp-etikett.js";
import { finnLytteeksempel, ytMaal, ytWatchUrl } from "../visning/presentasjon-modell.js";
import { erStudentRolle } from "../visning/fra-timene.js";
import { kanoniskVis, SIDER_I_HEFTET } from "../utskrift/utskrift-modell.js";
import { SKJUL_I_STUDENTVISNING, SKJUL_I_HUBEN } from "../felles/feature-flags.js";
import { isVisible } from "../felles/limits.js";
import { parseVisVerdi } from "../felles/vis-lenke.js";
import { escapeHtml } from "../felles/util.js";
import { getState } from "../data/app-state.js";

const OVERSIKT_ID = "modal-mine-lister";
const LISTE_ID = "modal-min-liste";

// ----------------------------------------------------------------------------
//  Oppslaget: navn og tilgjengelighet for én adresse
// ----------------------------------------------------------------------------

// { type, navn, borte }. `navn` er tomt når målet ikke finnes eller ikke er
// lastet ennå; da brukes navnet i posten. `borte` = kan ikke åpnes nå.
function slaaOpp(vis) {
  const m = parseVisVerdi(vis);
  const ut = { type: TYPE_NAVN[m?.hva] || "", navn: "", borte: false };
  if (!m || !kanoniskVis(vis)) return { ...ut, borte: true };
  if (m.hva === "tiår") return { ...ut, navn: `${m.id}-tallet` };
  if (m.hva === "side") {
    const skjult = erStudentRolle() && SKJUL_I_HUBEN[m.id === "rotter" ? "sb-rotter" : "sb-om-historie"];
    return { ...ut, navn: SIDER_I_HEFTET[m.id], borte: skjult };
  }
  // En låt spilles selv om den er tatt ut av artistkortet: videoen er ikke vår.
  if (m.hva === "yt") {
    const e = finnLytteeksempel(m.id, getState().artists);
    return { ...ut, navn: e ? `${e.label} (${e.artist})` : "" };
  }
  const e = stoppEtikett({ vis });
  if (e.laster) return ut;
  if (e.feil) return { ...ut, borte: true };
  let borte = false;
  // Kort læreren har skjult, og usjekkede kort når studentene bare ser det sjekkede.
  if (m.hva === "artist") borte = !isVisible((getState().artists || []).find((a) => a.id === m.id));
  if (m.hva === "historie") borte = erStudentRolle() && SKJUL_I_STUDENTVISNING.metasjangerhistorier;
  return { ...ut, navn: borte ? "" : e.navn, borte };
}

const navnFor = (vis) => slaaOpp(vis).navn || parseVisVerdi(vis)?.id || "";

function apnePost(post) {
  const m = parseVisVerdi(post.vis);
  if (m?.hva !== "yt") { apneVisNaarKlart(m); return; }
  // Starttidspunktet bor i lytteeksempelet, så en retting der gjelder her også.
  const e = finnLytteeksempel(m.id, getState().artists);
  const start = (e && ytMaal(e.url)?.start) || null;
  apneYtSpiller(ytWatchUrl(m.id, null, start), slaaOpp(post.vis).navn || post.navn, { start });
}

// ----------------------------------------------------------------------------
//  Vinduene
// ----------------------------------------------------------------------------

function bygg(id, tittel, kropp) {
  const wrap = document.createElement("div");
  wrap.innerHTML = `<div class="modal-backdrop" id="${id}">
  <div class="modal modal-mine-lister">
    <div class="modal-head">
      <h2 id="${id}-tittel">${tittel}</h2>
      <button class="modal-close btn ghost small">✕</button>
    </div>
    ${kropp}
  </div>
</div>`;
  const m = wrap.firstElementChild;
  document.body.appendChild(m);
  setupModal(m);
  initModalHeaders();
  return m;
}

const erApen = (id) => !!document.getElementById(id)?.classList.contains("open");

// --- Oversikten -------------------------------------------------------------

function oversikt() {
  const fra = document.getElementById(OVERSIKT_ID);
  if (fra) return fra;
  const m = bygg(OVERSIKT_ID, "Mine lister", `
    <div class="ml-topp">
      <p class="ml-ingress">Samle kort og lytteeksempler i egne lister. Bokmerket på kortene legger dem til.</p>
      <button type="button" class="btn small primary" data-ml="ny">Ny liste</button>
    </div>
    <div id="ml-lister"></div>
    <section class="ml-lagring" aria-label="Lagring og kopi">
      <p id="ml-lagring-tekst"></p>
      <div class="ml-knapperad">
        <button type="button" class="btn small ghost" data-ml="kopi">Ta kopi</button>
        <button type="button" class="btn small ghost" data-ml="hent">Hent fra kopi</button>
        <button type="button" class="btn small ghost" data-ml="slett-alt">Slett alt i denne nettleseren</button>
      </div>
      <input type="file" id="ml-fil" accept=".json,application/json" aria-label="Velg kopien" hidden>
    </section>`);
  m.addEventListener("click", (e) => {
    const rad = e.target.closest("[data-ml-liste]");
    if (rad) { apneListe(rad.dataset.mlListe); return; }
    const valg = e.target.closest("[data-ml]")?.dataset.ml;
    if (valg === "ny") nyListe();
    else if (valg === "kopi") taKopi();
    else if (valg === "hent") m.querySelector("#ml-fil").click();
    else if (valg === "slett-alt") sporSlettAlt();
  });
  m.querySelector("#ml-fil").addEventListener("change", (e) => {
    const fil = e.target.files?.[0];
    e.target.value = "";   // samme fil skal kunne velges igjen
    if (fil) hentKopi(fil);
  });
  return m;
}

function tegnOversikt() {
  const el = document.getElementById("ml-lister");
  if (!el) return;
  const lister = sortert(lesLister());
  el.innerHTML = lister.length
    ? `<ul class="ml-rader">${lister.map((l) => `<li><button type="button" class="ml-rad" data-ml-liste="${l.id}"><span class="ml-navn">${escapeHtml(l.navn)}</span><span class="ml-info">${tallTekst(l)}</span><span class="ml-pil" aria-hidden="true">›</span></button></li>`).join("")}</ul>`
    : `<p class="muted ml-tom">Du har ingen lister ennå.</p>`;
  const kan = kanLagre();
  const tekst = document.getElementById("ml-lagring-tekst");
  tekst.classList.toggle("ml-advarsel", !kan);
  tekst.textContent = kan
    ? "Listene er bare lagret i denne nettleseren. De kan forsvinne hvis du sletter nettleserdata, eller hvis du bruker Safari og det går mer enn sju dager mellom besøkene. Ta en kopi av det du vil beholde."
    : "Nettleseren lagrer ikke listene. De forsvinner når du lukker siden. Ta en kopi hvis du vil beholde dem.";
  for (const v of ["kopi", "slett-alt"]) document.querySelector(`#${OVERSIKT_ID} [data-ml="${v}"]`).disabled = !lister.length;
}

export function apneMineLister() {
  const m = oversikt();
  tegnOversikt();
  modalOpen(m);
}

// --- Kopien -----------------------------------------------------------------

function taKopi() {
  const url = URL.createObjectURL(new Blob([kopiTekst(lesLister())], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = kopiFilnavn();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function hentKopi(fil) {
  let tekst = "";
  try { tekst = await fil.text(); } catch (e) { melding("Fila kunne ikke leses. Prøv igjen."); return; }
  const kopi = lesKopi(tekst);
  if (kopi.feil) { melding(kopi.feil, { tittel: "Kopien ble ikke hentet" }); return; }
  let r = null;
  endreLister((d) => { r = flett(d, kopi.data); return r.data; });
  if (r.utenPlass) { melding(`${r.utenPlass} av listene fikk ikke plass. Slett noen lister og hent kopien igjen.`); return; }
  const deler = [];
  if (r.nye) deler.push(`${r.nye} ${r.nye === 1 ? "liste" : "lister"} hentet`);
  if (r.oppdatert) deler.push(`${r.oppdatert} oppdatert`);
  kvitter(deler.join(", ") || "Alt i kopien fantes fra før");
}

async function sporSlettAlt() {
  const ok = await bekreft("Alle listene dine i denne nettleseren blir slettet. Det kan ikke angres. Har du en kopi, kan du hente dem tilbake fra den.",
    { tittel: "Slette alle listene?", ja: "Slett alt", farlig: true });
  if (!ok) return;
  slettAlt();
  kvitter("Alle listene er slettet");
}

// --- Én liste ---------------------------------------------------------------

let aapenId = null;
// Posten som sist ble tatt ut, med plassen den hadde. Raden blir stående med
// «Angre» til noe annet gjøres i lista, eller til den lukkes.
let angre = null;

const OPP_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
const NED_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>';
const UT_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function listevindu() {
  const fra = document.getElementById(LISTE_ID);
  if (fra) return fra;
  const m = bygg(LISTE_ID, "", `
    <div class="ml-topp">
      <p class="ml-ingress" id="ml-tall"></p>
      <div class="ml-knapperad">
        <button type="button" class="btn small ghost" data-ml="navn">Gi nytt navn</button>
        <button type="button" class="btn small ghost" data-ml="slett">Slett lista</button>
      </div>
    </div>
    <div id="ml-poster"></div>`);
  m.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ml]");
    if (!b) return;
    const vis = b.closest("[data-post]")?.dataset.post;
    const valg = b.dataset.ml;
    if (valg === "navn") sporNavn();
    else if (valg === "slett") sporSlett();
    else if (valg === "apne") { const p = post(vis); if (p) apnePost(p); }
    else if (valg === "ut") taUt(vis);
    else if (valg === "angre") angreUttak();
    else if (valg === "opp" || valg === "ned") flyttPost(vis, valg);
  });
  return m;
}

const liste = () => finnListe(lesLister(), aapenId);
const post = (vis) => liste()?.poster.find((p) => p.vis === vis);

function postHtml(p, i, antall) {
  const o = slaaOpp(p.vis);
  const navn = escapeHtml(o.navn || p.navn || parseVisVerdi(p.vis)?.id || "");
  const innhold = `<span class="ml-type">${escapeHtml(o.type)}</span><span class="ml-navn">${navn}</span>`;
  const knapp = (valg, tekst, svg, av = false) =>
    `<button type="button" class="ml-knapp" data-ml="${valg}" title="${tekst}" aria-label="${tekst}: ${navn}"${av ? " disabled" : ""}>${svg}</button>`;
  return `<li class="ml-post" data-post="${escapeHtml(p.vis)}">
    ${o.borte ? `<span class="ml-apne ml-borte">${innhold}<span class="ml-info">ikke tilgjengelig nå</span></span>` : `<button type="button" class="ml-apne" data-ml="apne">${innhold}</button>`}
    <span class="ml-knapper">${knapp("opp", "Flytt opp", OPP_SVG, i === 0)}${knapp("ned", "Flytt ned", NED_SVG, i === antall - 1)}${knapp("ut", "Ta ut", UT_SVG)}</span>
  </li>`;
}

function tegnListe() {
  const m = document.getElementById(LISTE_ID);
  const l = liste();
  if (!m) return;
  // Slettet her eller i en annen fane: tilbake til oversikten.
  if (!l) { if (erApen(LISTE_ID)) modalClose(m); return; }
  m.querySelector("h2").textContent = l.navn;
  m.querySelector("#ml-tall").textContent = tallTekst(l);
  const rader = l.poster.map((p, i) => postHtml(p, i, l.poster.length));
  if (angre?.id === l.id) {
    rader.splice(angre.plass, 0, `<li class="ml-post ml-uttatt"><span>«${escapeHtml(angre.navn)}» er tatt ut.</span><button type="button" class="btn small ghost" data-ml="angre">Angre</button></li>`);
  }
  m.querySelector("#ml-poster").innerHTML = rader.length
    ? `<ol class="ml-rader">${rader.join("")}</ol>`
    : `<p class="muted ml-tom">Lista er tom. Trykk på bokmerket på et kort eller i spilleren for å legge til noe.</p>`;
}

// Etter en endring tegnes hele lista på nytt. Fokuset settes tilbake på raden,
// så den som bruker tastaturet, kan flytte samme kort flere hakk.
function fokuser(...velgere) {
  const poster = document.getElementById("ml-poster");
  for (const v of velgere) {
    const el = poster?.querySelector(v);
    if (el && !el.disabled) { el.focus(); return; }
  }
}

function apneListe(id) {
  aapenId = id;
  angre = null;
  const m = listevindu();
  tegnListe();
  if (liste()) modalOpen(m);
}

function flyttPost(vis, retning) {
  const fra = liste()?.poster.findIndex((p) => p.vis === vis) ?? -1;
  if (fra === -1) return;
  angre = null;
  endreLister((d) => flytt(d, aapenId, vis, fra + (retning === "opp" ? -1 : 1)));
  const rad = `[data-post="${CSS.escape(vis)}"]`;
  fokuser(`${rad} [data-ml="${retning}"]`, `${rad} [data-ml="${retning === "opp" ? "ned" : "opp"}"]`);
}

function taUt(vis) {
  const plass = liste()?.poster.findIndex((p) => p.vis === vis) ?? -1;
  if (plass === -1) return;
  const p = post(vis);
  angre = { id: aapenId, plass, post: p, navn: slaaOpp(vis).navn || p.navn };
  endreLister((d) => fjern(d, aapenId, vis));
  fokuser('[data-ml="angre"]');
}

function angreUttak() {
  const a = angre;
  if (!a) return;
  angre = null;
  endreLister((d) => leggTil(d, a.id, a.post, { plass: a.plass }).data);
  fokuser(`[data-post="${CSS.escape(a.post.vis)}"] [data-ml="ut"]`);
}

async function sporNavn() {
  const id = aapenId;
  const navn = await sporTekst("Navn på lista:", liste()?.navn || "", { tittel: "Gi nytt navn", ok: "Lagre" });
  if (navn?.trim()) endreLister((d) => giNavn(d, id, navn));
}

async function sporSlett() {
  const l = liste();
  if (!l) return;
  const ok = await bekreft(l.poster.length ? `Lista har ${tallTekst(l)}. Det kan ikke angres.` : "Lista er tom.",
    { tittel: `Slette «${l.navn}»?`, ja: "Slett lista", farlig: true });
  if (!ok) return;
  endreLister((d) => slettListe(d, l.id));
  kvitter(`«${l.navn}» er slettet`);
}

// ----------------------------------------------------------------------------
//  Oppstart
// ----------------------------------------------------------------------------

// Innholdet, bryterne eller listene er endret: tegn det som står åpent.
export function mineListerTikk() {
  if (erApen(OVERSIKT_ID)) tegnOversikt();
  if (erApen(LISTE_ID)) {
    const fokus = document.activeElement?.closest?.("#ml-poster [data-ml]");
    const vis = fokus?.closest("[data-post]")?.dataset.post;
    tegnListe();
    if (fokus && !document.contains(fokus)) fokuser(`${vis ? `[data-post="${CSS.escape(vis)}"] ` : ""}[data-ml="${fokus.dataset.ml}"]`);
  }
}

const synlig = () => !erStudentRolle() || !SKJUL_I_STUDENTVISNING.egneLister;

// Kalles av sidene som har kort: index.html, tre.html og teacher.html.
export function initMineLister() {
  initListeKnapp({ navn: navnFor });
  document.querySelectorAll("[data-lister]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    apneMineLister();
  }));
  lyttPaaAndreFaner();
  document.addEventListener(LISTER_HENDELSE, mineListerTikk);
  document.addEventListener("pensum:synlighet", mineListerTikk);
  let bedt = null;
  try { bedt = new URLSearchParams(window.location.search).get("lister"); } catch (e) {}
  if (bedt === null) return;
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete("lister");
    window.history.replaceState(null, "", u);
  } catch (e) {}
  if (synlig()) { apneMineLister(); return; }
  // Ved første besøk er ikke bryteren lest ennå. Er den på, åpnes vinduet da.
  const vent = () => {
    if (!synlig()) return;
    document.removeEventListener("pensum:synlighet", vent);
    apneMineLister();
  };
  document.addEventListener("pensum:synlighet", vent);
}
