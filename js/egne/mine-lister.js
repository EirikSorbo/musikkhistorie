// ============================================================================
//  MINE LISTER — vinduene (v7.60)
// ----------------------------------------------------------------------------
//  Bokmerket i toppmenyen åpner oversikten over listene, og en liste åpnes i
//  sitt eget vindu oppå. Kortene åpnes oppå lista igjen, så ← fører tilbake.
//  Nederst i oversikten står sikkerhetskopien og «Slett alt», siden listene
//  bare ligger i nettleseren (js/egne/egne-lager.js).
//
//  En post vises med navnet kortet har nå. Er kortet skjult, slettet eller
//  omdøpt, står navnet som ble lagret, og «ikke tilgjengelig nå».
//
//  En liste kan spilles av, skrives ut og deles (v7.61). Lenka inneholder hele
//  lista (js/egne/egne-lenke.js). Den som åpner den, får se innholdet i et eget
//  vindu og velger selv om lista skal lagres. Timene i «Fra timene» lagres som
//  liste herfra, siden vinduet der ikke kjenner listene.
//
//  student.html og utskrift.html har ingen kort å åpne. Ikonet der fører til
//  index.html?lister=1, som åpner vinduet på forsiden (som ?visning=1).
// ============================================================================

import {
  finnListe, finnFra, sortert, tallTekst, giNavn, slettListe, leggTil, leggInnListe, fjern, flytt, listeVis,
  kopiTekst, kopiFilnavn, lesKopi, flett, LISTE_MAKS,
} from "./egne-modell.js";
import { listeLenke, erListeLenke, lesListeLenke } from "./egne-lenke.js";
import { lesLister, endreLister, slettAlt, kanLagre, lyttPaaAndreFaner, LISTER_HENDELSE } from "./egne-lager.js";
import { initListeKnapp, nyListe, ulagret } from "./liste-knapp.js";
import { modalOpen, modalClose, setupModal, initModalHeaders, sporTekst, bekreft, melding, delLenke } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";
import { apneYtSpiller, apneYtKoe } from "../ui/yt-spiller.js";
import { apneVisNaarKlart } from "../utforsk/explore-apne.js";
import { stoppEtikett, TYPE_NAVN } from "../visning/stopp-etikett.js";
import { finnLytteeksempel, ytMaal, ytWatchUrl } from "../visning/presentasjon-modell.js";
import { erStudentRolle, fraTimeneTikk } from "../visning/fra-timene.js";
import { delteTimerNaa } from "../utforsk/explore-timer.js";
import { settFraListe, antall as antallIUtskrift } from "../utskrift/utskrift-utvalg.js";
import { kanoniskVis, SIDER_I_HEFTET } from "../utskrift/utskrift-modell.js";
import { SKJUL_I_STUDENTVISNING, SKJUL_I_HUBEN } from "../felles/feature-flags.js";
import { isVisible } from "../felles/limits.js";
import { parseVisVerdi } from "../felles/vis-lenke.js";
import { escapeHtml } from "../felles/util.js";
import { getState } from "../data/app-state.js";

const OVERSIKT_ID = "modal-mine-lister";
const LISTE_ID = "modal-min-liste";
const DELT_ID = "modal-delt-liste";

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

// { video, start, tittel } for et lytteeksempel, eller null for andre poster.
// Starttidspunktet bor i lytteeksempelet, så en retting der gjelder her også.
function lytt(post) {
  const m = parseVisVerdi(post.vis);
  if (m?.hva !== "yt") return null;
  const e = finnLytteeksempel(m.id, getState().artists);
  return { video: m.id, start: (e && ytMaal(e.url)?.start) || null, tittel: slaaOpp(post.vis).navn || post.navn };
}

function apnePost(post) {
  const l = lytt(post);
  if (l) apneYtSpiller(ytWatchUrl(l.video, null, l.start), l.tittel, { start: l.start });
  else apneVisNaarKlart(parseVisVerdi(post.vis));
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

function lastNed(data, filnavn) {
  const url = URL.createObjectURL(new Blob([kopiTekst(data)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filnavn;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const taKopi = () => lastNed(lesLister(), kopiFilnavn());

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
        <button type="button" class="btn small primary" data-ml="spill">Spill av</button>
        <button type="button" class="btn small ghost" data-ml="skriv">Skriv ut</button>
        <button type="button" class="btn small ghost" data-ml="del">Del</button>
      </div>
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
    if (valg === "spill") apneYtKoe((liste()?.poster || []).map(lytt).filter(Boolean));
    else if (valg === "skriv") skrivUt();
    else if (valg === "del") del();
    else if (valg === "navn") sporNavn();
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

// Navnet på en rad: det kortet har nå, ellers det som ble lagret.
const postNavn = (p, o = slaaOpp(p.vis)) => o.navn || p.navn || parseVisVerdi(p.vis)?.id || "";

// Selve raden, som åpner kortet. Den samme i egne og delte lister.
function radHtml(p) {
  const o = slaaOpp(p.vis);
  const innhold = `<span class="ml-type">${escapeHtml(o.type)}</span><span class="ml-navn">${escapeHtml(postNavn(p, o))}</span>`;
  return o.borte
    ? `<span class="ml-apne ml-borte">${innhold}<span class="ml-info">ikke tilgjengelig nå</span></span>`
    : `<button type="button" class="ml-apne" data-ml="apne">${innhold}</button>`;
}

function postHtml(p, i, antall) {
  const navn = escapeHtml(postNavn(p));
  const knapp = (valg, tekst, svg, av = false) =>
    `<button type="button" class="ml-knapp" data-ml="${valg}" title="${tekst}" aria-label="${tekst}: ${navn}"${av ? " disabled" : ""}>${svg}</button>`;
  return `<li class="ml-post" data-post="${escapeHtml(p.vis)}">
    ${radHtml(p)}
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
  const vis = (valg, paa) => { m.querySelector(`[data-ml="${valg}"]`).hidden = !paa; };
  vis("spill", l.poster.some(lytt));
  vis("skriv", l.poster.length && (!erStudentRolle() || !SKJUL_I_STUDENTVISNING.utskrift));
  vis("del", l.poster.length);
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

// --- Utskriften -------------------------------------------------------------

async function skrivUt() {
  const l = liste();
  if (!l) return;
  const fraFor = antallIUtskrift();
  if (fraFor && !(await bekreft(`Du har ${fraFor} kort i utskriften fra før. De byttes ut med lista.`,
    { tittel: `Skrive ut «${l.navn}»?`, ja: "Erstatt" }))) return;
  settFraListe(l.navn, l.poster.map((p) => p.vis));
  window.location.href = "utskrift.html";
}

// ----------------------------------------------------------------------------
//  Deling
// ----------------------------------------------------------------------------

async function del() {
  const l = liste();
  if (!l) return;
  // Navnene slik de er nå, så mottakeren kjenner igjen kort som siden er skjult.
  const naa = { ...l, poster: l.poster.map((p) => ({ ...p, navn: postNavn(p) })) };
  const tittel = `Del «${l.navn}»`;
  let url = null;
  // Nettlesere uten komprimering (før 2023) får fil, som lister som er for lange.
  try { url = await listeLenke(naa, new URL("index.html", window.location.href).href); } catch (e) {}
  if (!url) {
    if (await bekreft("Denne lista kan ikke deles som lenke. Last den ned og send fila i stedet. Den som får den, henter den inn med «Hent fra kopi» i Mine lister.",
      { tittel, ja: "Last ned" })) lastNed({ lister: [naa] }, kopiFilnavn(undefined, l.navn));
    return;
  }
  const skjult = !erStudentRolle() && SKJUL_I_STUDENTVISNING.egneLister
    ? "\n\nMine lister er skjult for studentene nå. De kan ikke åpne lenka før du slår det på under «Synlig for studentene» på Skrivebordet." : "";
  if (await delLenke(`Den som åpner lenka, ser hva som ligger i lista, og kan lagre sin egen kopi. Endringer du gjør senere, blir ikke med.${skjult}`, url, { tittel })) kvitter("Lenka er kopiert");
}

// Lista fra lenka, til vinduet lukkes: { navn, poster, fra }. Ligger bare her.
let delt = null;

function deltVindu() {
  const fra = document.getElementById(DELT_ID);
  if (fra) return fra;
  const m = bygg(DELT_ID, "", `
    <div class="ml-topp">
      <p class="ml-ingress" id="ml-delt-tekst"></p>
      <div class="ml-knapperad">
        <button type="button" class="btn small primary" data-ml="apne-min">Åpne lista di</button>
        <button type="button" class="btn small" data-ml="lagre-delt"></button>
      </div>
    </div>
    <ol class="ml-rader" id="ml-delt-poster"></ol>`);
  m.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ml]");
    const valg = b?.dataset.ml;
    if (valg === "apne") { const p = delt.poster[b.closest("[data-nr]").dataset.nr]; if (p) apnePost(p); }
    else if (valg === "apne-min") { const min = finnFra(lesLister(), delt.fra); if (min) { modalClose(m); apneListe(min.id); } }
    else if (valg === "lagre-delt") {
      const id = leggInn(delt, `«${delt.navn}» er lagt til i Mine lister`);
      if (id) { modalClose(m); apneListe(id); }
    }
  });
  return m;
}

function tegnDelt() {
  const m = deltVindu();
  const min = finnFra(lesLister(), delt.fra);
  m.querySelector("h2").textContent = delt.navn;
  m.querySelector("#ml-delt-tekst").textContent = `Delt liste med ${tallTekst(delt)}. `
    + (min ? `Du har en utgave av den fra før, som «${min.navn}».` : "Den lagres først når du legger den til.");
  m.querySelector('[data-ml="apne-min"]').hidden = !min;
  const lagre = m.querySelector('[data-ml="lagre-delt"]');
  lagre.textContent = min ? "Legg til en gang til" : "Legg til i mine lister";
  lagre.classList.toggle("primary", !min);
  lagre.classList.toggle("ghost", !!min);
  const html = delt.poster.map((p, i) => `<li class="ml-post" data-nr="${i}">${radHtml(p)}</li>`).join("");
  const el = m.querySelector("#ml-delt-poster");
  if (el.innerHTML !== html) el.innerHTML = html;
}

// En hel liste på én gang. Gir id-en, eller null når det ikke er plass.
function leggInn(ny, tekst, ms) {
  let id = null;
  const lagret = endreLister((d) => { const r = leggInnListe(d, ny); id = r.id; return r.data; });
  if (id) kvitter(ulagret(tekst, lagret), ms);
  else melding(`Du har ${LISTE_MAKS} lister, og det er grensen. Slett en du ikke trenger, og prøv igjen.`);
  return id;
}

// Lenka leses én gang og tas ut av adressen, så den ikke følger med når
// studenten kopierer adressen til et kort eller laster siden på nytt.
async function lesDelt() {
  const { hash, pathname, search } = window.location;
  if (!erListeLenke(hash)) return;
  window.history.replaceState(window.history.state, "", pathname + search);
  const r = await lesListeLenke(hash);
  naarSynlig(() => {
    if (r.feil) { melding(r.feil, { tittel: "Lista kunne ikke åpnes" }); return; }
    delt = r.liste;
    tegnDelt();
    modalOpen(deltVindu());
  }, "Læreren har ikke slått på egne lister for studentene ennå, så lista kan ikke åpnes.");
}

// ----------------------------------------------------------------------------
//  «Lagre som liste» på timene i «Fra timene»
// ----------------------------------------------------------------------------

async function lagreTime(id) {
  const time = delteTimerNaa().find((t) => t.id === id);
  if (!time) return;
  const fra = `time:${id}`;
  const har = finnFra(lesLister(), fra);
  if (har && !(await bekreft(`Den ligger i Mine lister som «${har.navn}».`, { tittel: "Timen er lagret fra før", ja: "Lagre en gang til" }))) return;
  const poster = [];
  let utenfor = 0;
  for (const s of time.stopp) {
    const vis = listeVis(s.vis);
    const o = vis && slaaOpp(vis);
    if (!vis || o.borte) utenfor++;
    else poster.push({ vis, navn: postNavn({ vis }, o) });
  }
  if (!poster.length) { melding("Timen har ingen kort eller lytteeksempler som kan ligge i en liste."); return; }
  const rest = utenfor ? `. ${utenfor} ting fra timen ble hoppet over: lysbilder, visninger og skjulte kort tas ikke med` : "";
  leggInn({ navn: time.tittel, poster, fra }, `«${time.tittel}» er lagret i Mine lister${rest}`, utenfor ? 8000 : undefined);
  fraTimeneTikk();
  document.querySelector(`#modal-fra-timene [data-lagre-time="${CSS.escape(id)}"]`)?.focus();
}

// ----------------------------------------------------------------------------
//  Oppstart
// ----------------------------------------------------------------------------

// Innholdet, bryterne eller listene er endret: tegn det som står åpent.
export function mineListerTikk() {
  sjekkVentende();
  if (erApen(OVERSIKT_ID)) tegnOversikt();
  if (erApen(DELT_ID)) tegnDelt();
  if (erApen(LISTE_ID)) {
    const fokus = document.activeElement?.closest?.("#ml-poster [data-ml]");
    const vis = fokus?.closest("[data-post]")?.dataset.post;
    tegnListe();
    if (fokus && !document.contains(fokus)) fokuser(`${vis ? `[data-post="${CSS.escape(vis)}"] ` : ""}[data-ml="${fokus.dataset.ml}"]`);
  }
}

const synlig = () => !erStudentRolle() || !SKJUL_I_STUDENTVISNING.egneLister;

// Ved første besøk er ikke bryteren lest ennå. Da venter det som skulle åpnes,
// til innholdet har landet. Er bryteren av, får studenten vite det (`avTekst`).
let venter = null;

function naarSynlig(apne, avTekst = "") {
  venter = { apne, avTekst };
  sjekkVentende();
}

function sjekkVentende() {
  if (!venter) return;
  if (synlig()) {
    const { apne } = venter;
    venter = null;
    apne();
  } else if (venter.avTekst && getState().contentLoaded) {
    melding(venter.avTekst);
    venter.avTekst = "";
  }
}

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
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-lagre-time]");
    if (b) lagreTime(b.dataset.lagreTime);
  });
  // Limes lenka inn i en fane der appen alt er åpen, lastes ikke siden på nytt.
  window.addEventListener("hashchange", lesDelt);
  lesDelt();
  let bedt = null;
  try { bedt = new URLSearchParams(window.location.search).get("lister"); } catch (e) {}
  if (bedt === null) return;
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete("lister");
    window.history.replaceState(null, "", u);
  } catch (e) {}
  naarSynlig(apneMineLister);
}
