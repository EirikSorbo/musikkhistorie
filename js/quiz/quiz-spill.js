// ============================================================================
//  QUIZ — Razzia i timen: lærerens vindu og det som vises på lerretet (v7.66)
// ----------------------------------------------------------------------------
//  Vinduet fyller skjermen. Først velges formen, så vises koden og QR-koden,
//  og deretter spørsmålene ett for ett: spørsmålet, nedtellingen, fasiten med
//  søyler, stillingen og til slutt de tre beste. Knappene nederst (.qp-styring)
//  og kryssene ved navnene vises bare hos læreren, ikke i lerretvinduet.
//
//  Med mobiler går alt gjennom js/quiz/spill-lager.js. Uten mobiler vises de
//  samme spørsmålene, og klassen rekker opp hånda. Det er også reserven når
//  nettet svikter.
//
//  Spillet lagres i fanen (sessionStorage), så det fortsetter der det var hvis
//  siden lastes på nytt (gjenopptaSpill). Når runden er over, slettes navnene og
//  svarene. Igjen står bare hvor mange som svarte riktig på hvert spørsmål.
//
//  I visningen er quizen et stopp (quiz:<id>). Vinduet har da adressen sin, men
//  lerretet viser en kopi av det (data-kopi) og kjører ikke spillet selv.
//
//  Modulen hentes først når en quiz startes, så resten av appen ikke laster
//  Realtime Database.
// ============================================================================

import {
  nyttSpill, synlig, regnUt, tilMobilene, fordeling, antallSvart, treffPerSporsmal, medTreff,
  nyKode, visKode, TOPP, SLINGRING,
} from "./spill-modell.js";
import { antallSjekket, riktigeSvar } from "./quiz-modell.js";
import {
  medieAdresse, erYoutube, lokaleFiler, manglendeFiler, kanIkkeVises, leggTilFiler, forhaandslast, startLyd, stoppLyd, veksleLyd, lydTilstand,
} from "./quiz-medier.js";
import { ventPaaKontakt, onKontakt, serverNaa, lytt, les, skriv, skrivFlere, slett, kobleFra, TID } from "./spill-lager.js";
import { hent, lagre, feiltekst } from "./quiz-lager.js";
import { PAGAR, quizPagar } from "./quiz-liste.js";
import { svarmerke } from "./svarmerke.js";
import { qrSvg } from "./qr.js";
import { byggVindu, erApen } from "../egne/vindu.js";
import { apnePost, slaaOpp } from "../egne/oppslag.js";
import { modalOpen, modalClose, topOpenModal, askChoice, melding } from "../ui/ui-modal.js";
import { ICONS } from "../ui/ui-helpers.js";
import { ytMaal } from "../visning/presentasjon-modell.js";
import { apneYtSpiller } from "../ui/yt-spiller.js";
import { escapeHtml } from "../felles/util.js";

const ID = "modal-quiz-spill";
const GAMMELT = 12 * 60 * 60 * 1000;

let quiz = null;          // quizen som skal spilles, i oppsettet
let spill = null;         // spillet som pågår (spill-modell.js)
let spillere = {};
let svar = {};
let avmeld = [];
let klokke = null;
let kontakt = true;
let venter = "";          // teksten mens noe hentes eller startes
let svarVist = false;

const med = (n) => `${n} er med`;
const sti = (del = "") => `spill/${spill.kode}${del ? `/${del}` : ""}`;
const naa = () => (spill?.kode ? serverNaa() : Date.now());

function husk() {
  try { if (spill) sessionStorage.setItem(PAGAR, JSON.stringify(spill)); else sessionStorage.removeItem(PAGAR); } catch { /* lagringen er sperret */ }
}

// ----------------------------------------------------------------------------
//  Skjermbildene
// ----------------------------------------------------------------------------

function oppsettHtml() {
  const n = quiz.sporsmal.length, usjekket = n - antallSjekket(quiz), video = kanIkkeVises(quiz.sporsmal).length;
  return `<form class="qp-oppsett" id="qp-oppsett">
    <p class="qp-om">${n} spørsmål${quiz.brukt ? ", brukt før" : ""}</p>
    ${usjekket ? `<p class="qz-funn">${usjekket === n ? "Ingen av spørsmålene er sjekket." : `${usjekket} av ${n} spørsmål er ikke sjekket.`}</p>` : ""}
    ${video ? `<p class="qz-funn">${video === 1 ? "Ett spørsmål har" : `${video} spørsmål har`} en videofil som ikke kan vises her. Bare YouTube-videoer virker.</p>` : ""}
    ${lokaleFiler(quiz.sporsmal).length ? `<div class="qp-filer" id="qp-filer">${filerHtml()}</div>` : ""}
    <fieldset><legend>Slik svarer klassen</legend>
      <label><input type="radio" name="form" value="mobil" checked> <span><b>På mobilen</b><br>Studentene skanner en kode og får poeng</span></label>
      <label><input type="radio" name="form" value="hand"> <span><b>Med håndsopprekning</b><br>Bare spørsmålene og svarene på skjermen</span></label>
    </fieldset>
    <fieldset class="qp-valg"><legend>Valg</legend>
      <label data-bare-mobil><input type="checkbox" name="fart" checked> <span>Raske svar gir flere poeng</span></label>
      <label><input type="checkbox" name="stokk"> <span>Spørsmålene i tilfeldig rekkefølge</span></label>
    </fieldset>
  </form>`;
}

// Filene som ligger på lærerens maskin: hva som mangler, og knappen.
function filerHtml() {
  const s = (spill || quiz).sporsmal, n = lokaleFiler(s).length, mangler = manglendeFiler(s);
  const tekst = !mangler.length ? "Filene er klare."
    : `${n === 1 ? "Ett spørsmål bruker" : `${n} spørsmål bruker`} en fil på maskinen din. ${mangler.length > 4 ? `${mangler.length} filer mangler.` : `Mangler: ${mangler.join(", ")}`}`;
  return `<p>${escapeHtml(tekst)}</p>${mangler.length ? `<button type="button" class="btn small" data-qp="filer">Velg filene</button>` : ""}`;
}

function lobbyHtml() {
  const ider = Object.entries(spillere).sort((a, b) => a[1].t - b[1].t);
  return `<div class="qp-lobby">
    <div class="qp-bli"><p>Gå til <b>${escapeHtml(location.host.replace(/^www\./, ""))}/quiz</b> og skriv koden</p><p class="qp-kode">${visKode(spill.kode)}</p></div>
    <div class="qp-qr" role="img" aria-label="QR-kode til quizen">${qrHtml}</div>
    <div class="qp-med"><h3 role="status">${ider.length ? med(ider.length) : "Venter på den første"}</h3>
      <ul>${ider.map(([id, s]) => `<li><span>${escapeHtml(s.n)}</span><button type="button" class="qp-fjern" data-qp-fjern="${escapeHtml(id)}" aria-label="Ta bort ${escapeHtml(s.n)}">${ICONS.reject}</button></li>`).join("")}</ul></div>
  </div>`;
}

function toppHtml(hoyre = "") {
  return `<div class="qp-topp"><span>Spørsmål ${spill.nr + 1} av ${spill.sporsmal.length}</span><span class="qp-hoyre">${hoyre}</span>${spill.kode ? `<span class="qp-kodeliten">Kode ${visKode(spill.kode)}</span>` : ""}</div>`;
}

const LYDIKON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
function medieHtml(q) {
  if (q.media?.type === "audio") return `<p class="qp-lyd">${LYDIKON}Hør etter</p>`;
  const url = q.media?.type === "image" ? medieAdresse(q.media) : "";
  return url ? `<img class="qp-bilde" src="${escapeHtml(url)}" alt="">` : "";
}

const mediefaseHtml = () => `${toppHtml()}<h3 class="qp-spm">${escapeHtml(spill.sporsmal[spill.nr].question)}</h3><p class="qp-lyd">${LYDIKON}Se og hør først</p>`;

const tallHtml = (q, tekst) => `<p class="qp-tallfelt">${tekst} <b>${q.options.min}</b> og <b>${q.options.max}</b>${q.enhet ? ` ${escapeHtml(q.enhet)}` : ""}</p>`;

function spmHtml() {
  const q = spill.sporsmal[spill.nr], vist = naa() >= spill.start[spill.nr];
  svarVist = vist;
  const hoyre = spill.kode ? `<span id="qp-svart" role="status">${svartTekst()}</span>` : "";
  const medie = medieHtml(q);
  return `${toppHtml(hoyre)}
    <h3 class="qp-spm">${escapeHtml(q.question)}</h3>
    <div class="qp-felt${medie.startsWith("<img") ? " med-bilde" : ""}">${medie}<div>
    <div class="qp-klokke" id="qp-klokke"${vist && !spill.slutt ? " hidden" : ""}><span class="qp-spor"><i></i></span><b></b></div>
    ${!vist ? `<p class="qp-klar">Gjør deg klar</p>`
    : q.type === "estimation" ? tallHtml(q, "Gjett et tall mellom")
    : `<ul class="qp-svar">${q.answers.map((a, i) => `<li>${svarmerke(i)}<span>${escapeHtml(a)}</span></li>`).join("")}</ul>${q.type === "multi" ? `<p class="qp-hint">Flere svar er riktige</p>` : ""}`}</div></div>`;
}

function fasitHtml() {
  const q = spill.sporsmal[spill.nr], f = fordeling(spill, spill.nr, svar), kort = q.kort ? slaaOpp(q.kort) : null;
  const stilling = spill.kode ? regnUt(spill, spillere, svar).slice(0, TOPP) : [];
  const bilde = q.media?.type === "image" ? medieHtml(q) : "";
  const andel = (x) => (f.svart ? x / f.svart : 0);
  const svarene = q.type === "estimation"
    ? `<p class="qp-riktigtall">${escapeHtml(riktigeSvar(q)[0])}</p>${f.tall.length ? tallinje(q, f.tall) : ""}`
    : `<ul class="qp-svar fasit">${q.answers.map((a, i) => {
      const rett = q.solutions.includes(i);
      return `<li class="${rett ? "rett" : "feil"}">${spill.kode ? `<i class="qp-soyle" style="width:${Math.round(100 * andel(f.antall[i]))}%"></i>` : ""}${svarmerke(i)}<span>${escapeHtml(a)}${rett ? '<span class="sr-only"> (riktig)</span>' : ""}</span>${rett ? ICONS.check : ""}${spill.kode ? `<b>${f.antall[i]}</b>` : ""}</li>`;
    }).join("")}</ul>`;
  return `${toppHtml(spill.kode ? `<span>${f.svart} svarte</span>` : "")}
    <div class="qp-fasit${stilling.length || bilde ? " med-stilling" : ""}"><div>
      <h3 class="qp-spm">${escapeHtml(q.question)}</h3>${svarene}
      ${q.note ? `<p class="qp-note">${escapeHtml(q.note)}</p>` : ""}
      ${kort?.navn && !kort.borte ? `<p class="qp-kort"><button type="button" class="dv-lenke" data-qp="kort">${escapeHtml(kort.navn)}</button></p>` : ""}
    </div>${stilling.length || bilde ? `<aside>${bilde}${stilling.length ? `<h4>Stillingen</h4>${stillingHtml(stilling)}` : ""}</aside>` : ""}</div>`;
}

// Svarene som prikker på en linje, med fasiten som strek.
function tallinje(q, tall) {
  const { min, max } = q.options, plass = (x) => `${Math.max(0, Math.min(100, 100 * (x - min) / (max - min || 1))).toFixed(1)}%`;
  return `<div class="qp-linje" aria-hidden="true"><i class="fasit" style="left:${plass(q.solutions[0])}"></i>${tall.map((x) => `<i style="left:${plass(x)}"></i>`).join("")}<span>${min}</span><span>${max}</span></div>`;
}

const stillingHtml = (liste) => `<ol class="qp-stilling">${liste.map((s) => `<li><span>${s.plass}</span><b>${escapeHtml(s.navn)}</b><span>${s.poeng}</span></li>`).join("")}</ol>`;

function sluttHtml() {
  const res = spill.resultat || [], treff = (spill.treff || []).filter((t) => t.svar).map((t) => ({ ...t, andel: t.riktig / t.svar })).sort((a, b) => a.andel - b.andel);
  const pall = [res[1], res[0], res[2]];
  return `${spill.kode && res.length ? `<h3 class="qp-spm">Resultatet</h3>
      <ol class="qp-pall">${pall.map((s, i) => (s ? `<li class="p${[2, 1, 3][i]}"><b>${escapeHtml(s.navn)}</b><span>${s.poeng} poeng</span><i>${s.plass}</i></li>` : "<li></li>")).join("")}</ol>`
    : `<h3 class="qp-spm">Det var alle spørsmålene</h3>`}
    ${treff.length ? `<div class="qp-vanskelig"><h4>Vanskeligst i dag</h4><ul>${treff.slice(0, 3).map((t) => `<li><span>${escapeHtml(t.question)}</span><b>${Math.round(100 * t.andel)} % riktig</b></li>`).join("")}</ul></div>` : ""}`;
}

function styringHtml() {
  const k = (handling, tekst, klasse = "") => `<button type="button" class="btn ${klasse}" data-qp="${handling}">${tekst}</button>`;
  if (venter) return `<span class="qp-status">${escapeHtml(venter)}</span>`;
  if (!spill) return k("start", "Start", "primary");
  const q = spill.sporsmal[spill.nr], lyd = lydTilstand();
  const lydknapp = lyd === "feil" ? `<span class="qp-status">Lydfila lot seg ikke spille</span>` : lyd ? k("lyd", lyd === "spiller" ? "Pause lyden" : "Spill lyden", "ghost") : "";
  const filer = spill.fase !== "slutt" && manglendeFiler(spill.sporsmal.slice(Math.max(0, spill.nr))).length ? k("filer", "Velg filene", "ghost") : "";
  const ut = `${k("avslutt", "Avslutt", "ghost")}${lydknapp}${filer}`, nett = spill.kode && !kontakt ? `<span class="qp-status">Mistet nettet, prøver igjen</span>` : "";
  if (spill.fase === "lobby") {
    const n = Object.keys(spillere).length;
    return `${n ? k("neste", "Start quizen", "primary") : `<button type="button" class="btn primary" disabled>Start quizen</button>`}${ut}${nett}`;
  }
  if (spill.fase === "medie") return `${k("video", "Spill videoen", "primary")}${k("vis", "Vis svarene")}${ut}${nett}`;
  if (spill.fase === "spm") return `${k("fasit", spill.kode ? "Stopp tiden" : "Vis svaret", "primary")}${ut}${nett}`;
  if (spill.fase === "fasit") return `${k("neste", spill.nr + 1 < spill.sporsmal.length ? "Neste spørsmål" : "Vis resultatet", "primary")}${erYoutube(q.media) ? k("video", "Spill videoen") : ""}${ut}${spill.kode ? k("steng", spill.stengt ? "Slipp inn flere" : "Steng for flere", "ghost") : ""}${nett}`;
  return k("ferdig", "Ferdig", "primary");
}

const SKJERMER = { lobby: lobbyHtml, medie: mediefaseHtml, spm: spmHtml, fasit: fasitHtml, slutt: sluttHtml };

function tegn() {
  const kropp = document.getElementById("qp-kropp");
  if (!kropp || !(spill || quiz)) return;
  document.getElementById(`${ID}-tittel`).textContent = (spill || quiz).tittel;
  const fase = spill?.fase || "oppsett";
  // Oppsettet har skjemafelt: det tegnes bare når det åpnes.
  if (fase !== "oppsett" || kropp.dataset.fase !== "oppsett") kropp.innerHTML = spill ? SKJERMER[fase]() : oppsettHtml();
  kropp.dataset.fase = fase;
  tegnStyring();
  tikk();
}
function tegnStyring() {
  const el = document.querySelector(`#${ID} .qp-styring`), fokus = el?.contains(document.activeElement);
  if (!el) return;   // vinduet er ikke laget ennå (gjenopptaSpill)
  const html = styringHtml();
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
  if (fokus) el.querySelector(".btn:not(:disabled)")?.focus({ preventScroll: true });
}

const svartTekst = () => `${antallSvart(spill, spillere, svar)} av ${Object.keys(spillere).length} har svart`;

// Klokka går fire ganger i sekundet. Den bytter skjermbilde når svarene skal
// vises og når tiden er ute.
function tikk() {
  if (spill?.fase !== "spm") return;
  const el = document.getElementById("qp-klokke"), q = spill.sporsmal[spill.nr], t = naa(), start = spill.start[spill.nr];
  if (t >= start && !svarVist) return tegn();
  if (!el) return;
  if (t < start) settKlokke(el, (start - t) / (q.cooldown * 1000), Math.ceil((start - t) / 1000));
  else if (spill.slutt) {
    const igjen = Math.max(0, spill.slutt - t);
    settKlokke(el, igjen / (q.time * 1000), Math.ceil(igjen / 1000));
    if (spill.kode && t > spill.slutt + SLINGRING) void visFasit();
  }
}
function settKlokke(el, andel, sek) {
  el.firstElementChild.firstElementChild.style.width = `${Math.round(100 * Math.min(1, andel))}%`;
  const tekst = sek ? String(sek) : "Tiden er ute";
  if (el.lastElementChild.textContent !== tekst) el.lastElementChild.textContent = tekst;
}

// ----------------------------------------------------------------------------
//  Gangen i spillet
// ----------------------------------------------------------------------------

async function send(ekstra = {}) {
  husk();
  if (!spill.kode) return;
  try {
    await skrivFlere(sti(), { visning: { ...synlig(spill), laget: spill.laget }, ...ekstra });
  } catch (err) { melding(`Mobilene fikk ikke beskjed (${err?.message || err}).`); }
}

let faller = null;
function paSvar() {
  if (!spill) return;
  if (spill.fase === "spm") {
    const el = document.getElementById("qp-svart");
    if (el) el.textContent = svartTekst();
    const n = Object.keys(spillere).length;
    clearTimeout(faller);
    if (n && antallSvart(spill, spillere, svar) === n) { const nr = spill.nr; faller = setTimeout(() => { if (spill?.fase === "spm" && spill.nr === nr) void visFasit(); }, 700); }
  } else if (spill.fase === "fasit") {
    // Et svar som var på vei da tiden ble stoppet, teller.
    clearTimeout(faller);
    faller = setTimeout(() => { if (spill?.fase === "fasit") { tegn(); void send({ stilling: tilMobilene(regnUt(spill, spillere, svar)) }); } }, 250);
  }
}

function folg() {
  avmeld.forEach((f) => f());
  avmeld = [
    lytt(sti("spillere"), (v) => { spillere = v || {}; if (["lobby", "spm"].includes(spill?.fase)) { if (spill.fase === "lobby") tegn(); else paSvar(); } }),
    lytt(sti("svar"), (v) => { svar = v || {}; paSvar(); }),
    onKontakt((k) => { kontakt = k; tegnStyring(); }),
  ];
}

// Rom som ble stående etter et avbrutt spill, ryddes når et nytt starter.
// Returnerer kodene som er i bruk, også i duellene: de skrives inn på samme side.
async function rydd() {
  const iBruk = new Set();
  for (const gren of ["spill", "duell"]) {
    const alle = Object.entries((await les(gren)) || {});
    const erGammelt = ([, r]) => !(Number(r?.visning?.laget ?? r?.oppsett?.laget) > serverNaa() - GAMMELT);
    const gamle = alle.filter(erGammelt);
    if (gamle.length) await skrivFlere(gren, Object.fromEntries(gamle.map(([k]) => [k, null])));
    alle.filter((r) => !erGammelt(r)).forEach(([k]) => iBruk.add(k));
  }
  return iBruk;
}
function ledigKode(iBruk) { let k; do k = nyKode(); while (iBruk.has(k)); return k; }

let qrHtml = "";
const lagQr = async (kode) => { qrHtml = await qrSvg(`quiz.html?kode=${kode}`); };

async function start() {
  if (venter || spill) return;
  const f = new FormData(document.getElementById("qp-oppsett")), mobil = f.get("form") === "mobil";
  const denne = quiz, nytt = nyttSpill(quiz, { fart: f.has("fart"), stokkSporsmal: f.has("stokk") });
  if (!mobil) { spill = nytt; return neste(); }
  venter = "Lager rommet …";
  tegnStyring();
  try {
    if (!(await ventPaaKontakt())) throw new Error("ingen kontakt");
    nytt.kode = ledigKode(await rydd());
    await lagQr(nytt.kode);
    nytt.laget = serverNaa();
    await skriv(`spill/${nytt.kode}`, { visning: { ...synlig(nytt), laget: TID } });
    venter = "";
    // Vinduet ble lukket mens rommet ble laget: da skal det ikke bli noe spill.
    if (quiz !== denne) { tegnStyring(); await slett(`spill/${nytt.kode}`).catch(() => {}); if (!venter && !spill) kobleFra(); return; }
    spill = nytt;
    spillere = {}; svar = {};
    husk();
    folg();
    tegn();
  } catch (err) {
    venter = "";
    kobleFra(); tegnStyring();
    if (quiz !== denne) return;
    const sperret = /permission/i.test(`${err?.code} ${err?.message}`);
    melding(sperret
      ? "Reglene for spilldatabasen er ikke publisert ennå. Lim inn database.rules.json i Firebase-konsollen, under Realtime Database og Rules."
      : "Fikk ikke kontakt med spilldatabasen. Enten er den ikke opprettet i Firebase ennå, eller så stopper nettet her den. Du kan spille med håndsopprekning.");
  }
}

function neste() {
  if (spill.nr + 1 >= spill.sporsmal.length) return void slutt();
  spill.nr++;
  const q = spill.sporsmal[spill.nr];
  stoppLyd();
  if (erYoutube(q.media)) { spill.fase = "medie"; tegn(); void send(); return; }
  if (q.media?.type === "audio") startLyd(medieAdresse(q.media), tegnStyring);
  still();
}

// Spørsmålet stilles, og lesetiden begynner.
function still() {
  const q = spill.sporsmal[spill.nr];
  spill.fase = "spm";
  spill.start[spill.nr] = naa() + q.cooldown * 1000;
  spill.slutt = q.time > 0 ? spill.start[spill.nr] + q.time * 1000 : 0;
  svarVist = false;
  tegn();
  void send();
}

async function visFasit() {
  if (spill?.fase !== "spm") return;
  clearTimeout(faller);
  // Stoppes tiden før svarene er vist, teller spørsmålet uten svar.
  spill.fase = "fasit";
  tegn();
  forhaandslast(spill.sporsmal[spill.nr + 1]);
  await send(spill.kode ? { stilling: tilMobilene(regnUt(spill, spillere, svar)) } : {});
}

async function slutt() {
  if (["spm", "medie"].includes(spill.fase)) spill.nr--;
  stoppLyd();
  spill.fase = "slutt";
  if (spill.kode) {
    spill.resultat = regnUt(spill, spillere, svar);
    spill.treff = treffPerSporsmal(spill, svar);
  }
  avmeld.splice(0, 2).forEach((f) => f());
  tegn();
  await send(spill.kode ? { svar: null } : {});
  await lagreBruken();
}

async function lagreBruken() {
  if (!spill.quiz || spill.lagret || spill.nr < 0) return;
  spill.lagret = true;
  husk();
  try {
    const q = await hent(spill.quiz);
    if (q) await lagre(medTreff(q, spill.treff || []));
  } catch (err) { console.warn("Tallene fra quizen ble ikke lagret:", err?.message || err); }
}

async function rydderOpp() {
  stoppLyd();
  clearInterval(klokke); clearTimeout(faller);
  klokke = null;
  avmeld.forEach((f) => f());
  avmeld = [];
  const kode = spill?.kode;
  spill = quiz = null; spillere = {}; svar = {}; qrHtml = "";
  husk();
  if (kode) { await slett(`spill/${kode}`).catch(() => {}); kobleFra(); }
}

function lukk() {
  const m = document.getElementById(ID);
  m._skipBeforeClose = true;
  modalClose(m);
  void rydderOpp();
}

async function avslutt() {
  if (!spill || spill.fase === "slutt") return lukk();
  const stilt = spill.nr > 0 || spill.fase === "fasit";
  const svaret = await askChoice({
    title: "Avslutte quizen?",
    text: spill.kode ? "Mobilene får beskjed om at den er over." : "",
    buttons: [
      ...(stilt && spill.kode ? [{ label: "Vis resultatet", value: "slutt", className: "primary" }] : []),
      { label: "Avslutt", value: "lukk", className: stilt && spill.kode ? "" : "danger" },
      { label: "Fortsett", value: null, className: "ghost" },
    ],
  });
  if (svaret === "slutt" && spill) await slutt();
  if (svaret === "lukk") lukk();
}

// Filene leses fra disken og blir i nettleseren.
function velgFiler() {
  const inn = document.createElement("input");
  inn.type = "file"; inn.multiple = true; inn.accept = "image/*,audio/*"; inn.id = "qp-filvalg"; inn.hidden = true;
  inn.onchange = () => {
    leggTilFiler(inn.files);
    inn.remove();
    const el = document.getElementById("qp-filer");
    if (el) el.innerHTML = filerHtml();
    if (spill) {
      const q = spill.sporsmal[spill.nr];
      if (spill.fase === "spm" && q?.media?.type === "audio" && !lydTilstand()) startLyd(medieAdresse(q.media), tegnStyring);
      tegn();
    }
  };
  document.querySelectorAll("#qp-filvalg").forEach((x) => x.remove());
  document.body.appendChild(inn);
  inn.click();
}

const HANDLINGER = {
  start, neste, avslutt, ferdig: lukk,
  fasit: visFasit,
  kort() { apnePost({ vis: spill.sporsmal[spill.nr].kort }); },
  vis: still,
  lyd: veksleLyd,
  filer: velgFiler,
  video() {
    const m = ytMaal(spill.sporsmal[spill.nr].media.url);
    apneYtSpiller(`https://www.youtube.com/watch?v=${m.video}`, "Videoen til spørsmålet", { start: m.start });
  },
  steng() { spill.stengt = !spill.stengt; tegnStyring(); void send(); },
};

// Mellomrom, Enter, pil høyre, pil opp og klikkeren går videre, som i visningen.
const FRAM = new Set([" ", "Enter", "ArrowRight", "ArrowUp", "PageDown"]);
const SPERRET = new Set(["ArrowLeft", "ArrowDown", "PageUp", "Home", "End"]);
function paTast(e) {
  if (!erApen(ID) || topOpenModal()?.id !== ID || !spill || e.ctrlKey || e.metaKey || e.altKey) return;
  const fram = FRAM.has(e.key), stopp = e.key === "s" || e.key === "S";
  if (!fram && !stopp && !SPERRET.has(e.key)) return;
  // Etter resultatet går tasten til neste stopp i kjøreplanen, som ellers.
  if (spill.fase === "slutt" && document.body.classList.contains("presentasjon")) return;
  // En knapp med fokus skal virke som vanlig med Enter og mellomrom.
  if ((e.key === " " || e.key === "Enter") && document.activeElement?.closest?.(`#${ID} button`)) { e.stopImmediatePropagation(); return; }
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.repeat || venter) return;
  if (spill.fase === "spm") { if (stopp || (fram && (!spill.kode || !spill.slutt))) void visFasit(); return; }
  if (spill.fase === "medie") { if (fram) still(); return; }
  if (!fram || spill.fase === "slutt" || (spill.fase === "lobby" && !Object.keys(spillere).length)) return;
  neste();
}

function vindu() {
  const fra = document.getElementById(ID);
  if (fra) return fra;
  const m = byggVindu(ID, "", `<div id="qp-kropp"></div><div class="qp-styring"></div>`, "modal-quiz-spill");
  m.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    // Det andre klikket i et dobbeltklikk treffer knappen som kom etterpå.
    if (e.detail > 1) return;
    if (b?.dataset.qp) return void HANDLINGER[b.dataset.qp]?.();
    if (b?.dataset.qpFjern) void slett(sti(`spillere/${b.dataset.qpFjern}`));
  });
  m.addEventListener("change", (e) => {
    if (e.target.name === "form") m.querySelector("[data-bare-mobil]").hidden = e.target.value !== "mobil";
  });
  m.addEventListener("submit", (e) => { e.preventDefault(); void start(); });
  m._beforeClose = () => {
    if (!spill || spill.fase === "slutt") { void rydderOpp(); return true; }
    void avslutt();
    return false;
  };
  window.addEventListener("keydown", paTast, true);
  return m;
}

function apneVindu() {
  const m = vindu(), id = spill?.quiz || quiz?.id;
  // I visningen er quizen en side i historikken og kan bli et stopp.
  if (id && document.body.classList.contains("presentasjon")) { m.dataset.vis = `quiz:${id}`; m.dataset.kopi = ""; }
  modalOpen(m);
  clearInterval(klokke);
  klokke = setInterval(tikk, 250);
  document.getElementById("qp-kropp").dataset.fase = "";
  tegn();
}

export function apneSpill(q) {
  if (spill) return apneVindu();
  quiz = q;
  apneVindu();
  document.querySelector(`#${ID} [data-qp="start"]`)?.focus({ preventScroll: true });
}

// Fra et stopp i kjøreplanen eller et treff i søket.
export async function apneSpillFor(id) {
  if (!spill && quizPagar()) await gjenopptaSpill();
  if (spill) return apneVindu();
  try {
    const q = await hent(id);
    if (q) apneSpill(q); else melding("Quizen finnes ikke lenger.");
  } catch (err) { melding(`Quizen lot seg ikke hente. ${feiltekst(err)}`); }
}

// Siden ble lastet på nytt midt i et spill.
let gjenopptar = null;
export function gjenopptaSpill() {
  if (spill) return Promise.resolve();
  return gjenopptar ||= gjenoppta().finally(() => { gjenopptar = null; });
}
async function gjenoppta() {
  try { spill = JSON.parse(sessionStorage.getItem(PAGAR)); } catch { spill = null; }
  if (!Array.isArray(spill?.sporsmal)) { spill = null; husk(); return; }
  if (spill.kode && spill.fase !== "slutt") {
    const med = await ventPaaKontakt().catch(() => false);
    if (med && !(await les(sti("visning")).catch(() => null))) { spill = null; husk(); return; }
    await lagQr(spill.kode).catch(() => {});
    folg();
  }
  apneVindu();
}
