// ============================================================================
//  QUIZ — mobilen: quiz.html (v7.66)
// ----------------------------------------------------------------------------
//  Studenten skriver koden (eller skanner QR-koden) og et kallenavn, og er med.
//  Siden laster ikke pensum og har ingen klassekode: spillkoden er nok, og
//  siden viser ikke noe annet enn spillet.
//
//  Mobilen får spørsmålet og svarene, og fasiten først når tiden er ute. Det
//  studenten svarer, sendes med serverens klokke. Mister mobilen nettet eller
//  lastes siden på nytt, er studenten med igjen: koden og den tilfeldige id-en
//  ligger i nettleseren til spillet er over.
// ============================================================================

import { rensKode, erKode, visKode, rensNavn, NAVN_MAKS, pakkSvar } from "./spill-modell.js";
import { svarmerke } from "./svarmerke.js";
import { ventPaaKontakt, onKontakt, serverNaa, lytt, les, skriv, kobleFra, TID } from "./spill-lager.js";
import { escapeHtml, safeUrl } from "../felles/util.js";

const LAGRET = "pensum-quiz-spiller";
const NAVN = "pensum-quiz-navn";
const el = document.getElementById("quiz");

let meg = null;          // { kode, id, navn }
let v = null;            // det spillet viser (visning)
let res = null;          // mitt resultat etter siste fasit
let valgt = [];          // valgte svar, eller tallet i et tallsvar
let sendt = null;        // { n, svar, status: "sender" | "sendt" | "sent" }
let sist = "";           // skjermbildet som står nå
let avmeld = [];
let kontakt = true;
let venter = false;

const lesLokalt = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const husk = (k, x) => { try { if (x === null) localStorage.removeItem(k); else localStorage.setItem(k, x); } catch { /* lagringen er sperret */ } };
const nyId = () => [...crypto.getRandomValues(new Uint8Array(15))].map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 28);
const sti = (del) => `spill/${meg.kode}/${del}`;

// ----------------------------------------------------------------------------
//  Bli med
// ----------------------------------------------------------------------------

function visStart(feil = "", kode = rensKode(new URLSearchParams(location.search).get("kode"))) {
  sist = "start";
  // Det som alt er skrevet, blir stående når skjemaet vises med en beskjed.
  const navn = document.getElementById("qm-navn")?.value || lesLokalt(NAVN) || "";
  el.innerHTML = `<form id="qm-bli" class="qm-bli" novalidate>
    <h1>Bli med på quizen</h1>
    <label>Kode<input id="qm-kode" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="123 456" value="${kode ? visKode(kode).trim() : ""}"></label>
    <label>Navnet ditt<input id="qm-navn" autocomplete="nickname" maxlength="${NAVN_MAKS}" placeholder="Fornavn eller kallenavn" value="${escapeHtml(navn)}"></label>
    <p class="qm-feil" role="alert">${escapeHtml(feil)}</p>
    <button type="submit" class="btn primary">Bli med</button>
    <p class="muted">Navnet vises på skjermen i timen. Det slettes når quizen er over.</p>
  </form>`;
  if (feil) return;
  document.getElementById(kode ? "qm-navn" : "qm-kode").focus();
}

async function bliMed() {
  if (venter) return;
  const kode = rensKode(document.getElementById("qm-kode").value), navn = rensNavn(document.getElementById("qm-navn").value);
  const feil = (t) => { document.querySelector(".qm-feil").textContent = t; };
  if (!erKode(kode)) return feil("Koden har seks siffer.");
  if (!navn) return feil("Skriv et navn.");
  venter = true;
  feil("");
  document.querySelector("#qm-bli .btn").textContent = "Kobler til …";
  try {
    if (!(await ventPaaKontakt(10000))) return visStart("Får ikke kontakt med quizen. Nettet her kan sperre for den, eller så er det for mange som spiller samtidig. Prøv mobilnettet.", kode);
    const rom = await les(`spill/${kode}/visning`);
    if (!rom) return visStart("Fant ingen quiz med den koden.", kode);
    if (rom.fase === "slutt") return visStart("Den quizen er over.", kode);
    if (rom.stengt) return visStart("Quizen er stengt for flere.", kode);
    const ny = { kode, id: nyId(), navn };
    await skriv(`spill/${kode}/spillere/${ny.id}`, { n: navn, t: TID });
    meg = ny;
    husk(NAVN, navn);
    husk(LAGRET, JSON.stringify(ny));
    folg();
  } catch { visStart("Det gikk ikke. Prøv en gang til.", kode); } finally { venter = false; }
}

function forlat(feil = "") {
  avmeld.forEach((f) => f());
  avmeld = [];
  const kode = meg?.kode;
  meg = v = res = sendt = null; valgt = [];
  husk(LAGRET, null);
  slippSkjermen();
  visStart(feil, kode);
}

function folg() {
  holdSkjermen();
  let sett = false;
  avmeld = [
    lytt(sti("visning"), (x) => {
      if (!x) { if (v?.fase !== "slutt") forlat("Quizen er over."); return; }
      if (v?.n !== x.n) { valgt = []; if (sendt?.n !== x.n) sendt = null; }
      v = x;
      if (x.fase === "slutt") { husk(LAGRET, null); slippSkjermen(); setTimeout(() => { if (v?.fase === "slutt") kobleFra(); }, 3000); }
      if (x.n && !sendt) void hentMittSvar(x.n);
      tegn();
    }),
    lytt(sti(`stilling/${meg.id}`), (x) => { if (x || v?.fase !== "slutt") { res = x; tegn(); } }),
    // Borte igjen: læreren har tatt bort navnet. Slettes hele spillet, kommer
    // også denne beskjeden, så den venter til visningen har fått sagt sitt.
    lytt(sti(`spillere/${meg.id}`), (x) => {
      if (x) sett = true;
      else if (sett) { const id = meg.id; setTimeout(() => { if (meg?.id === id && v?.fase !== "slutt") forlat("Navnet ditt er tatt bort. Velg et annet."); }, 400); }
    }),
    onKontakt((k) => { kontakt = k; tegnNett(); }),
  ];
}

// Etter en omlasting: har jeg alt svart på dette spørsmålet?
async function hentMittSvar(n) {
  const s = await les(sti(`svar/${n}/${meg.id}`)).catch(() => null);
  if (s && meg && v?.n === n && !sendt) { sendt = { n, svar: String(s.v).split(",").map(Number), status: "sendt" }; tegn(); }
}

// ----------------------------------------------------------------------------
//  Skjermbildene
// ----------------------------------------------------------------------------

const svarene = () => v.svar || [];
const visSvar = (svar) => (v.type === "estimation" ? `${svar[0]}${v.enhet ? ` ${v.enhet}` : ""}` : svar.map((i) => svarene()[i]).join(", "));
const bilde = () => { const u = v.bilde ? safeUrl(v.bilde) : ""; return u ? `<img class="qm-bilde" src="${escapeHtml(u)}" alt="">` : ""; };
const IROMMET = { bilde: "Bildet er på skjermen i rommet", lyd: "Hør etter i rommet", video: "Følg med på skjermen i rommet" };
const irommet = () => (IROMMET[v.medie] ? `<p class="qm-hint">${IROMMET[v.medie]}</p>` : "");
const topp = () => `<p class="qm-topp"><span>Spørsmål ${v.nr + 1} av ${v.antall}</span><span>${res ? `${res.p} poeng` : ""}</span></p>`;
const klokke = () => `<div class="qp-klokke" id="qm-klokke"${v.slutt ? "" : " hidden"}><span class="qp-spor"><i></i></span><b></b></div>`;

const SKJERMER = {
  lobby: () => `<div class="qm-midt"><p class="qm-stor">Du er med, ${escapeHtml(meg.navn)}</p><p>Følg med på skjermen i rommet. Quizen starter snart.</p></div>`,
  medie: () => `${topp()}<h1 class="qm-spm">${escapeHtml(v.q)}</h1>${irommet()}`,
  klar: () => `${topp()}<h1 class="qm-spm">${escapeHtml(v.q)}</h1>${bilde()}${irommet()}<div class="qp-klokke" id="qm-klokke"><span class="qp-spor"><i></i></span><b></b></div><p class="qm-klar">Gjør deg klar</p>`,
  svar() {
    const hode = `${topp()}<h1 class="qm-spm">${escapeHtml(v.q)}</h1>${bilde()}${irommet()}${klokke()}`;
    if (v.type === "estimation") {
      const start = valgt[0] ?? Number((v.min + Math.round((v.max - v.min) / 2 / v.steg) * v.steg).toFixed(6));
      return `${hode}<div class="qm-tall"><label for="qm-tall">${v.enhet ? `Svaret i ${escapeHtml(v.enhet)}` : "Svaret ditt"}</label>
        <div class="qm-tallrad"><button type="button" class="btn" data-qm-steg="-1" aria-label="Mindre">−</button><input id="qm-tall" type="number" inputmode="decimal" min="${v.min}" max="${v.max}" step="${v.steg}" value="${start}"><button type="button" class="btn" data-qm-steg="1" aria-label="Mer">+</button></div>
        <input id="qm-glid" type="range" min="${v.min}" max="${v.max}" step="${v.steg}" value="${start}" aria-label="Dra for å velge">
        <p class="qm-ender"><span>${v.min}</span><span>${v.max}</span></p>
        <button type="button" class="btn primary" data-qm="send">Send svaret</button></div>`;
    }
    const flere = v.type === "multi";
    return `${hode}<div class="qm-svar">${svarene().map((a, i) => `<button type="button" data-qm-svar="${i}"${flere ? ` aria-pressed="${valgt.includes(i)}"` : ""}>${svarmerke(i)}<span>${escapeHtml(a)}</span></button>`).join("")}</div>
      ${flere ? `<p class="qm-hint">Flere svar er riktige. Velg alle.</p><button type="button" class="btn primary" data-qm="send"${valgt.length ? "" : " disabled"}>Send svaret</button>` : ""}`;
  },
  sendt() {
    const t = { sender: "Sender svaret …", sendt: "Svaret er sendt", sent: "Svaret kom for sent" }[sendt.status];
    return `${topp()}<div class="qm-midt"><p class="qm-stor" role="status">${t}</p><p class="qm-mitt">${sendt.svar.length && v.type !== "estimation" ? sendt.svar.map((i) => svarmerke(i)).join("") : ""}<span>${escapeHtml(visSvar(sendt.svar))}</span></p>${klokke()}</div>`;
  },
  ute: () => `${topp()}<div class="qm-midt"><p class="qm-stor">Tiden er ute</p></div>`,
  fasit() {
    const riktig = v.type === "estimation" ? visSvar(v.fasit) : (v.fasit || []).map((i) => svarene()[i]).join(", ");
    const r = res?.r ?? -1, dom = r === 1 ? "Riktig" : r === 0 ? "Feil" : "Du svarte ikke";
    return `${topp()}<div class="qm-midt"><p class="qm-dom ${r === 1 ? "rett" : r === 0 ? "feil" : ""}" role="status">${dom}</p>
      ${r === 1 ? `<p class="qm-pluss">+${res.d} poeng${res.rk > 1 ? `, ${res.rk} på rad` : ""}</p>` : `<p>Riktig svar: <b>${escapeHtml(riktig)}</b></p>`}
      ${v.note ? `<p class="qm-note">${escapeHtml(v.note)}</p>` : ""}
      ${res ? `<p class="qm-plass">Du er nummer ${res.pl} av ${res.av}</p>` : ""}</div>`;
  },
  slutt: () => `<div class="qm-midt"><p class="qm-stor">${res ? (res.pl === 1 ? "Du vant!" : `Du ble nummer ${res.pl} av ${res.av}`) : "Quizen er over"}</p>${res ? `<p class="qm-pluss">${res.p} poeng</p>` : ""}<p>Takk for spillet, ${escapeHtml(meg.navn)}.</p></div>`,
};

function skjerm() {
  if (v.fase !== "spm") return v.fase;
  if (sendt?.n === v.n) return "sendt";
  const t = serverNaa();
  if (t < v.start) return "klar";
  return v.slutt && t >= v.slutt ? "ute" : "svar";
}

// Tegner bare når skjermbildet er nytt, så et halvferdig svar ikke forsvinner.
function tegn() {
  if (!meg || !v) return;
  const s = skjerm(), nokkel = JSON.stringify([s, v.n, sendt?.status, s === "fasit" || s === "slutt" ? res : 0]);
  if (nokkel !== sist) {
    sist = nokkel;
    el.innerHTML = SKJERMER[s]();
    if (s === "svar") window.scrollTo(0, 0);
  }
  tikk();
}
function tegnNett() { document.getElementById("quiz-nett").hidden = kontakt || !meg || v?.fase === "slutt"; }

function tikk() {
  if (v?.fase !== "spm") return;
  const k = document.getElementById("qm-klokke"), t = serverNaa(), leser = t < v.start;
  if (!k || !(leser || v.slutt)) return;
  const slutt = leser ? v.start : v.slutt, start = leser ? v.start - 5000 : v.start, igjen = Math.max(0, slutt - t);
  k.querySelector("i").style.width = `${Math.round(100 * Math.min(1, igjen / (slutt - start)))}%`;
  k.querySelector("b").textContent = Math.ceil(igjen / 1000);
}

// ----------------------------------------------------------------------------
//  Svaret
// ----------------------------------------------------------------------------

async function send(svar) {
  if (sendt || !svar.length) return;
  const n = v.n, mitt = { n, svar, status: "sender" };
  sendt = mitt;
  tegn();
  try {
    await skriv(sti(`svar/${n}/${meg.id}`), { v: pakkSvar(svar), t: TID });
    mitt.status = "sendt";
  } catch { mitt.status = "sent"; }
  if (sendt === mitt) tegn();
}

const tallet = (x) => { const n = Math.min(v.max, Math.max(v.min, Number(String(x).replace(",", ".")))); return Number.isFinite(n) ? n : null; };
function settTall(x, fra = null) {
  const n = tallet(x);
  if (n === null) return;
  valgt = [n];
  for (const id of ["qm-tall", "qm-glid"]) if (id !== fra) document.getElementById(id).value = n;
}

el.addEventListener("submit", (e) => { e.preventDefault(); void bliMed(); });
el.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || !v) return;
  if (b.dataset.qmSteg) return settTall(Number((Number(document.getElementById("qm-tall").value) + Number(b.dataset.qmSteg) * v.steg).toFixed(6)));
  if (b.dataset.qm === "send") return void send(v.type === "estimation" ? [tallet(document.getElementById("qm-tall").value)].filter((x) => x !== null) : [...valgt].sort());
  if (b.dataset.qmSvar === undefined) return;
  const i = Number(b.dataset.qmSvar);
  if (v.type !== "multi") return void send([i]);
  valgt = valgt.includes(i) ? valgt.filter((x) => x !== i) : [...valgt, i];
  b.setAttribute("aria-pressed", String(valgt.includes(i)));
  el.querySelector('[data-qm="send"]').disabled = !valgt.length;
});
el.addEventListener("input", (e) => {
  if (e.target.id === "qm-glid") settTall(e.target.value, "qm-glid");
  if (e.target.id === "qm-tall" && e.target.value !== "") { const n = Number(e.target.value); if (n >= v.min && n <= v.max) settTall(n, "qm-tall"); }
  if (e.target.id === "qm-kode") { const k = rensKode(e.target.value); if (k.length === 6) e.target.value = visKode(k); }
});

// Skjermen skal ikke slukke mens spillet går.
let laas = null;
async function holdSkjermen() { try { laas = await navigator.wakeLock?.request("screen"); } catch { /* støttes ikke */ } }
function slippSkjermen() { laas?.release?.().catch(() => {}); laas = null; }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && meg && v?.fase !== "slutt") void holdSkjermen(); });

setInterval(() => { if (v?.fase === "spm") tegn(); }, 200);
window.__pensumReady = true;   // js/load-guard.js

// Lastet på nytt midt i spillet: rett inn igjen. En ny kode i adressen går foran.
async function start() {
  let gammel = null;
  try { gammel = JSON.parse(lesLokalt(LAGRET)); } catch { /* ugyldig */ }
  const kode = rensKode(new URLSearchParams(location.search).get("kode"));
  if (!gammel?.id || (kode && kode !== gammel.kode)) return visStart();
  el.innerHTML = `<div class="qm-midt"><p>Kobler til igjen …</p></div>`;
  if (!(await ventPaaKontakt(10000))) return visStart("Får ikke kontakt med quizen. Prøv igjen, eller bytt til mobilnettet.", gammel.kode);
  const finnes = await les(`spill/${gammel.kode}/spillere/${gammel.id}`).catch(() => null);
  if (!finnes) { husk(LAGRET, null); return visStart("", kode || undefined); }
  meg = gammel;
  folg();
}
void start();
