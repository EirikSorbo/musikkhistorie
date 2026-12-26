// ============================================================================
//  DUELL — to mobiler mot hverandre på quiz.html (v7.69)
// ----------------------------------------------------------------------------
//  Den som starter, kommer hit fra solovinduet med quizen i sessionStorage
//  (nøkkelen NY), velger tid og får en kode og en QR-kode. Den andre skanner
//  eller skriver koden. Begge har hele quizen i rommet og regner ut det samme
//  av det som står der (duell-modell.js). Ingen av dem er vert, så duellen går
//  videre selv om den ene lukker siden en stund.
//
//  Spørsmålene startes av den som laget rommet. Kommer ikke starten, gjør den
//  andre det etter halvannet sekund. Reglene i database.rules.json godtar bare
//  den første.
//
//  Koden og hvem du er, ligger i nettleseren til duellen er over, så du er med
//  igjen etter en omlasting. Siden laster ikke pensum. Modulen hentes av
//  quiz-spiller.js bare når den trengs.
// ============================================================================

import { nyDuell, lesDuell, tilstand, skalStarte, lesetid, erRiktig, HVEM, TIDER, STANDARD_TID, ANTALL } from "./duell-modell.js";
import { erKode, rensKode, visKode, nyKode, rensNavn, NAVN_MAKS, pakkSvar, nokkelFor } from "./spill-modell.js";
import { riktigeSvar } from "./quiz-modell.js";
import { svarmerke } from "./svarmerke.js";
import { qrSvg } from "./qr.js";
import { lesLokalt, lesObjekt, husk, NAVN, holdSkjermen, slippSkjermen, midtpaa, tallfeltHtml, tallISkjema, tallHendelse } from "./mobil.js";
import { ventPaaKontakt, onKontakt, serverNaa, lytt, les, skriv, slett, kobleFra, TID } from "./spill-lager.js";
import { escapeHtml, safeUrl } from "../felles/util.js";

const LAGRET = "pensum-duell";
const NY = "pensum-duell-ny";
const TILBAKE = "index.html?quiz=1";
const VENT = 8000;         // så lenge du venter før du kan gå videre alene
const RYDD = 5 * 60 * 1000;

const el = document.getElementById("quiz");
const HAKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const KRYSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

let meg = null;            // { kode, hvem: "a" | "b", navn }
let duell = null;          // quizen, lest fra rommet
let rom = null;
let sendt = null;          // { nr, svar, status: "sender" | "sent" }
let tall = null;           // { nr, verdi } i et tallsvar
let klarSiden = 0;
let startet = { nr: -1, sett: 0 };
let borte = false;         // rommet er slettet, eller den andre har gått
let avslutter = false;
let qr = "";
let sist = "";
let feil = "";
let opptatt = false;
let avmeld = [];
let ryddes = null;

const mi = () => HVEM.indexOf(meg.hvem);
const sti = (del = "") => `duell/${meg.kode}${del ? `/${del}` : ""}`;
const spmTall = (n) => `${n} spørsmål`;
const FEIL_NETT = "Får ikke kontakt med duellen. Nettet her kan sperre for den. Prøv mobilnettet.";

// ----------------------------------------------------------------------------
//  Skjemaene: lag duellen, eller bli med på den
// ----------------------------------------------------------------------------

function skjemaHtml(o) {
  const navn = document.getElementById("du-navn")?.value || lesLokalt(NAVN) || "";
  return `<form id="${o.id}" class="qm-bli" novalidate>
    <h1>${escapeHtml(o.tittel)}</h1>
    <p>${escapeHtml(o.tekst)}</p>
    ${o.felt || ""}
    <label>Navnet ditt<input id="du-navn" autocomplete="nickname" maxlength="${NAVN_MAKS}" placeholder="Fornavn eller kallenavn" value="${escapeHtml(navn)}"></label>
    <p class="qm-feil" role="alert">${escapeHtml(feil)}</p>
    <button type="submit" class="btn primary">${o.knapp}</button>
    <p class="muted">Navnet vises bare for den du møter.</p>
  </form>`;
}

const nyQuiz = () => { try { return JSON.parse(sessionStorage.getItem(NY)); } catch { return null; } };

function visLag() {
  const q = nyQuiz(), n = q.sporsmal.length;
  const antall = [5, ANTALL, 20].filter((x) => x < n);
  const valg = (id, navn, liste, valgt) => `<label>${navn}<select id="${id}">${liste.map(([v, t]) => `<option value="${v}"${v === valgt ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
  el.innerHTML = skjemaHtml({
    id: "du-lag", tittel: "Duell", tekst: `${q.tittel}. Dere får de samme spørsmålene samtidig, og den som svarer riktig raskest, får flest poeng.`, knapp: "Lag duellen",
    felt: `<div class="du-valg">${valg("du-tid", "Tid til å svare", TIDER, STANDARD_TID)}${antall.length ? valg("du-antall", "Lengde", [...antall.map((x) => [x, spmTall(x)]), [n, `Alle ${n}`]], n > ANTALL ? ANTALL : n) : ""}</div>`,
  });
}

function visBli(kode, info) {
  el.innerHTML = skjemaHtml({
    id: "du-bli", tittel: `Duell mot ${info.navn}`, knapp: "Start duellen",
    tekst: `${info.duell.tittel}, ${spmTall(info.duell.sporsmal.length)}. Dere får de samme spørsmålene samtidig, og den som svarer riktig raskest, får flest poeng.`,
  });
  el.querySelector("form").dataset.kode = kode;
}

const visBeskjed = (tittel, tekst) => {
  el.innerHTML = `<div class="qm-midt"><p class="qm-stor" role="alert">${escapeHtml(tittel)}</p><p>${escapeHtml(tekst)}</p><p><a class="btn" href="quiz.html">Skriv en kode</a></p></div>`;
};

function settFeil(t) {
  feil = t;
  const p = el.querySelector(".qm-feil");
  if (p) p.textContent = t;
}

async function medKnappen(f) {
  if (opptatt) return;
  opptatt = true;
  settFeil("");
  const b = el.querySelector('[type="submit"]'), tekst = b?.textContent;
  if (b) b.textContent = "Kobler til …";
  try { await f(); } catch (e) { console.warn("Duellen:", e?.message || e); settFeil("Det gikk ikke. Prøv en gang til."); } finally {
    opptatt = false;
    if (b?.isConnected) b.textContent = tekst;
  }
}

// Lager et rom med en ledig kode. Reglene sier nei når koden er i bruk.
async function lagRom(innhold, tid, navn) {
  for (let i = 0; i < 6; i++) {
    const kode = nyKode();
    if (await les(`spill/${kode}/visning/fase`)) continue;
    try {
      await skriv(`duell/${kode}`, { oppsett: { quiz: JSON.stringify(innhold), tid, laget: TID }, spillere: { a: { n: navn, t: TID } } });
      return kode;
    } catch (e) { if (i === 5) throw e; }
  }
  throw new Error("ingen ledig kode");
}

async function lag() {
  const navn = rensNavn(document.getElementById("du-navn").value), q = nyQuiz();
  if (!navn) return settFeil("Skriv et navn.");
  const tid = Number(document.getElementById("du-tid").value), antall = Number(document.getElementById("du-antall")?.value) || q.sporsmal.length;
  if (!(await ventPaaKontakt(10000))) return settFeil(FEIL_NETT);
  const kode = await lagRom(nyDuell(q, { antall }), tid, navn);
  husk(NAVN, navn);
  try { sessionStorage.removeItem(NY); } catch { /* lagringen er sperret */ }
  await inn({ kode, hvem: "a", navn });
}

// Leser rommet før noen blir med. Returnerer { duell, navn } eller { feil }.
async function seRommet(kode) {
  const r = await les(`duell/${kode}`), d = r ? lesDuell(r.oppsett?.quiz) : null;
  if (!d) return { feil: ["Fant ikke duellen", "Den kan være over, eller så er koden feil."] };
  if (r.slutt) return { feil: ["Duellen er over", "Be om en ny kode."] };
  if (r.spillere?.b) return { feil: ["Duellen er full", "To andre er alt i gang."] };
  return { duell: d, navn: rensNavn(r.spillere?.a?.n) || "motspilleren" };
}

export async function bliMedPaa(kode, navn) {
  const info = await seRommet(kode);
  if (info.feil) return visBeskjed(...info.feil);
  try { await skriv(`duell/${kode}/spillere/b`, { n: navn, t: TID }); } catch { return visBeskjed("Duellen er full", "To andre er alt i gang."); }
  husk(NAVN, navn);
  await inn({ kode, hvem: "b", navn });
}

async function bli(kode) {
  const navn = rensNavn(document.getElementById("du-navn").value);
  if (!navn) return settFeil("Skriv et navn.");
  if (!(await ventPaaKontakt(10000))) return settFeil(FEIL_NETT);
  await bliMedPaa(kode, navn);
}

// ----------------------------------------------------------------------------
//  Rommet
// ----------------------------------------------------------------------------

function koble() { avmeld.forEach((f) => f()); avmeld = []; clearTimeout(ryddes); }

async function inn(ny) {
  koble();
  meg = ny; duell = rom = sendt = tall = null; klarSiden = 0; startet = { nr: -1, sett: 0 }; borte = avslutter = false; sist = ""; feil = ""; qr = "";
  husk(LAGRET, JSON.stringify(meg));
  history.replaceState(null, "", `quiz.html?duell=${meg.kode}`);
  holdSkjermen();
  if (meg.hvem === "a") void qrSvg(`quiz.html?duell=${meg.kode}`).then((x) => { qr = x; sist = ""; tegn(); }).catch(() => {});
  avmeld = [
    lytt(sti(), (x) => {
      // Etter duellen kan den andre ha ryddet rommet. Resultatet står her. Et
      // eget trykk som er på vei, kan da stå alene igjen, så det ses etter oppsettet.
      if (borte) return;
      if (!x?.oppsett) { if (rom) { borte = true; if (!erSlutt()) rom = { ...rom, slutt: rom.slutt || HVEM[1 - mi()] }; tegn(); } return; }
      duell ||= lesDuell(x.oppsett?.quiz);
      if (!duell) return visBeskjed("Duellen kan ikke åpnes", "Prøv å lage en ny.");
      rom = x;
      tegn();
    }, () => settFeil(FEIL_NETT)),
    onKontakt((k) => { document.getElementById("quiz-nett").hidden = k || !rom || erSlutt(); }),
  ];
}

const naa = () => tilstand(duell, rom, serverNaa());
// Over for meg: noen har avsluttet, eller jeg har gått videre fra det siste.
function erSlutt(t = duell && rom ? naa() : null) {
  if (!t) return false;
  return t.slutt === "a" || t.slutt === "b" || (t.fase === "fasit" && t.nr + 1 === t.antall && t.klar[mi()]);
}

async function startNeste(t) {
  const nr = t.nr + 1;
  startet = { nr, sett: Date.now() };
  await skriv(sti(`start/${nokkelFor(nr)}`), Math.round(serverNaa() + lesetid(duell.sporsmal[nr], nr))).catch(() => { /* den andre var først */ });
}

function hold(t) {
  if (!skalStarte(t) || borte) return;
  const nr = t.nr + 1;
  if (startet.nr !== nr) startet = { nr, sett: Date.now(), venter: meg.hvem === "b" };
  else if (!startet.venter && Date.now() - startet.sett < 4000) return;
  if (startet.venter && Date.now() - startet.sett < 1500) return;
  void startNeste(t);
}

async function send(svar) {
  const t = naa();
  if (!["svar", "ute"].includes(t.fase) || t.runde.svar[mi()] || sendt?.nr === t.nr) return;
  const mitt = { nr: t.nr, svar, status: "sender" };
  sendt = mitt;
  tegn();
  try { await skriv(sti(`svar/${nokkelFor(t.nr)}/${meg.hvem}`), { v: pakkSvar(svar), t: TID }); } catch { mitt.status = "sent"; tegn(); }
}

async function klar() {
  const t = naa();
  if (t.fase !== "fasit" || t.klar[mi()]) return;
  klarSiden = Date.now();
  const n = nokkelFor(t.nr);
  if (borte) { rom = { ...rom, klar: { ...rom.klar, [n]: { ...rom.klar?.[n], [meg.hvem]: true } } }; return tegn(); }
  await skriv(sti(`klar/${n}/${meg.hvem}`), true).catch(() => {});
  if (t.nr + 1 === t.antall && !rom.slutt) await skriv(sti("slutt"), "ferdig").catch(() => {});
}

// Uten nett kommer det aldri noe svar. Da går det videre likevel.
const innen = (p, ms = 2500) => Promise.race([p.catch(() => {}), new Promise((f) => setTimeout(f, ms))]);

// Ferdig med duellen: rommet slettes, og nettleseren glemmer det.
async function forlat() {
  koble();
  husk(LAGRET, null);
  slippSkjermen();
  if (borte) return;
  if (!rom?.slutt) await innen(skriv(sti("slutt"), meg.hvem));
  // Den andre må få se beskjeden. Var duellen over, eller var jeg alene, kan
  // rommet slettes med en gang.
  if (!rom?.spillere?.b || rom.slutt) await innen(slett(sti()));
}

async function omkamp() {
  if (opptatt) return;
  opptatt = true;
  const { navn, hvem } = meg, gammel = sti(), kode = naa().neste;
  try {
    if (kode) {
      koble();
      await bliMedPaa(kode, navn);
      if (meg.kode === kode) await slett(gammel).catch(() => {});
      return;
    }
    if (!(await ventPaaKontakt(10000))) return settFeil(FEIL_NETT);
    const ny = await lagRom(nyDuell(duell, { antall: duell.sporsmal.length }), Number(rom.oppsett.tid) || STANDARD_TID, navn);
    try { await skriv(`${gammel}/neste`, ny); } catch {
      // Den andre trykket samtidig og var først. Da brukes den omkampen.
      await skriv(`duell/${ny}/slutt`, "ferdig").then(() => slett(`duell/${ny}`)).catch(() => {});
      const deres = await les(`${gammel}/neste`);
      if (!erKode(deres)) throw new Error(`omkamp uten kode (${hvem})`);
      koble();
      await bliMedPaa(deres, navn);
      if (meg.kode === deres) await slett(gammel).catch(() => {});
      return;
    }
    await inn({ kode: ny, hvem: "a", navn });
    omkampen = true;
    tegn();
  } catch (e) { console.warn("Omkampen:", e?.message || e); settFeil("Omkampen lot seg ikke starte. Prøv en gang til."); } finally { opptatt = false; }
}
let omkampen = false;      // rommet jeg venter i, er en omkamp

// ----------------------------------------------------------------------------
//  Skjermbildene
// ----------------------------------------------------------------------------

const hin = (t) => t.navn[1 - mi()] || "Motspilleren";
const poengtekst = (p) => (p > 0 ? `+${p}` : String(p));
const enhet = (q) => (q.enhet ? ` ${q.enhet}` : "");
const visSvar = (q, s) => (!s ? "ikke svart" : q.type === "estimation" ? `${s.svar[0]}${enhet(q)}` : q.answers[s.svar[0]]);
const felt = (q) => ({ min: q.options.min, max: q.options.max, steg: q.options.step, enhet: q.enhet });

const tavle = (t) => `<dl class="du-tavle"><div class="meg"><dt>Du</dt><dd>${t.poeng[mi()]}</dd></div><div><dt>${escapeHtml(hin(t))}</dt><dd>${t.poeng[1 - mi()]}</dd></div></dl>`;
const topp = (t) => `<p class="qm-topp"><span>Spørsmål ${t.nr + 1} av ${t.antall}</span>${avslutter ? `<span class="du-sikker">Avslutte duellen? <button type="button" data-du="avslutt">Ja</button> <button type="button" data-du="bli">Nei</button></span>` : `<button type="button" data-du="spor">Avslutt</button>`}</p>`;
const bilde = (q) => { const u = safeUrl(q.bilde); return u ? `<img class="qm-bilde" src="${escapeHtml(u)}" alt="">` : ""; };
const klokke = `<div class="qp-klokke" id="du-klokke" aria-hidden="true"><span class="qp-spor"><i></i></span><b></b></div>`;
const hode = (t) => { const q = duell.sporsmal[t.nr]; return `${tavle(t)}${topp(t)}<h1 class="qm-spm" id="du-spm" tabindex="-1">${escapeHtml(q.question)}</h1>${bilde(q)}`; };

function valgHtml(q, mitt = null) {
  return `<div class="qm-svar">${q.answers.map((a, i) => `<button type="button" data-du-svar="${i}"${mitt ? ` disabled${mitt.svar[0] === i ? ' aria-pressed="true"' : ""}` : ""}>${svarmerke(i)}<span>${escapeHtml(a)}</span></button>`).join("")}</div>`;
}

const SKJERMER = {
  venter: () => `<div class="qm-midt du-venter"><h1 class="qm-stor">${omkampen ? "Venter på omkampen" : "Vis koden til den du skal møte"}</h1>
    <div class="qp-qr" role="img" aria-label="QR-kode til duellen">${qr}</div>
    <p class="du-kode">${visKode(meg.kode)}</p>
    <p>Skann den, eller skriv koden på <b>${escapeHtml(location.host.replace(/^www\./, ""))}/quiz</b></p>
    <p class="muted" role="status">Duellen starter når dere er to.</p>
    <p class="du-knapper"><button type="button" class="btn" data-du="del">Del lenken</button><button type="button" class="btn ghost" data-du="avslutt">Avbryt</button></p></div>`,
  start: (t) => `<div class="qm-midt"><p class="qm-stor" role="status">Du møter ${escapeHtml(hin(t))}</p><p>Gjør deg klar.</p></div>`,
  les: (t) => `${hode(t)}${klokke}<p class="qm-klar">Gjør deg klar</p>`,
  svar(t) {
    const q = duell.sporsmal[t.nr];
    return `${hode(t)}${klokke}${q.type === "estimation" ? tallfeltHtml(felt(q), tall?.nr === t.nr ? tall.verdi : midtpaa(felt(q)))
      : `${q.type === "multi" ? `<p class="qm-hint">Flere svar er riktige. Det holder å velge ett.</p>` : ""}${valgHtml(q)}`}`;
  },
  sendt(t, mitt) {
    const q = duell.sporsmal[t.nr], tekst = mitt.status === "sent" ? "Svaret kom for sent" : `Venter på ${hin(t)}`;
    return `${hode(t)}${klokke}${q.type === "estimation" ? `<p class="so-fasit">Du svarte ${escapeHtml(visSvar(q, mitt))}</p>` : valgHtml(q, mitt)}<p class="qm-hint" role="status">${escapeHtml(tekst)}</p>`;
  },
  ute: (t) => `${hode(t)}<p class="qm-klar" role="status">Tiden er ute</p>`,
  fasit(t) {
    const q = duell.sporsmal[t.nr], r = t.runde, m = mi(), mitt = r.svar[m], p = r.poeng[m], rett = erRiktig(q, mitt, p), er = t.klar[m];
    const dom = q.type === "estimation" ? (!mitt ? "Du svarte ikke" : p >= q.maxPoints ? "Blink" : p ? (r.svar[1 - m] ? "Nærmest" : "Bare du svarte") : "Ikke nærmest") : !mitt ? "Du svarte ikke" : rett ? "Riktig" : "Feil";
    const hvem = (i) => HVEM.map((_, k) => k).filter((k) => r.svar[k]?.svar[0] === i).map((k) => `<b class="du-merke">${k === m ? "Du" : escapeHtml(t.navn[k])}</b>`).join("");
    const liste = q.type === "estimation"
      ? `<p class="so-fasit">${escapeHtml(riktigeSvar(q).join(", "))}</p><p>Du: ${escapeHtml(visSvar(q, mitt))}. ${escapeHtml(hin(t))}: ${escapeHtml(visSvar(q, r.svar[1 - m]))}.</p>`
      : `<ul class="qp-svar fasit">${q.answers.map((a, i) => { const ok = q.solutions.includes(i); return `<li class="${ok ? "rett" : "feil"}${mitt?.svar[0] === i ? " mitt" : ""}">${svarmerke(i)}<span>${escapeHtml(a)}${ok ? `<span class="sr-only"> (riktig)</span>` : ""}</span>${hvem(i)}${ok ? HAKE : ""}</li>`; }).join("")}</ul>`;
    const siste = t.nr + 1 === t.antall, alene = er && Date.now() - klarSiden > VENT;
    return `${hode(t)}${liste}
      <div id="du-etter"><p class="so-dom ${rett ? "rett" : "feil"}" role="status">${rett ? HAKE : KRYSS}<span>${dom}, ${poengtekst(p)} poeng</span></p>
      <p class="muted">${escapeHtml(hin(t))} fikk ${poengtekst(r.poeng[1 - m])}</p>${q.note ? `<p class="so-note">${escapeHtml(q.note)}</p>` : ""}</div>
      <div class="ov-knapper">${er ? `<p role="status">Venter på ${escapeHtml(hin(t))}</p>${alene ? `<button type="button" class="btn" data-du="alene">Gå videre uten å vente</button>` : ""}` : `<button type="button" class="btn primary" data-du="klar" aria-describedby="du-etter">${siste ? "Se resultatet" : t.klar[1 - m] ? `Neste (${escapeHtml(hin(t))} er klar)` : "Neste"}</button>`}</div>`;
  },
  slutt(t) {
    const m = mi(), d = t.poeng[m] - t.poeng[1 - m], brutt = t.slutt === "a" || t.slutt === "b", n = hin(t);
    const tittel = brutt ? (t.slutt === meg.hvem ? "Du avsluttet duellen" : `${n} avsluttet duellen`) : d > 0 ? "Du vant!" : d < 0 ? `${n} vant` : "Uavgjort";
    const runder = t.runder.filter((r) => r.over);
    return `<div class="du-slutt"><h1 class="qm-stor" id="du-resultat" tabindex="-1">${escapeHtml(tittel)}</h1>${tavle(t)}
      ${brutt || borte ? "" : `<p role="status">${t.neste ? `${escapeHtml(n)} vil ha omkamp.` : ""}</p><button type="button" class="btn primary" data-du="omkamp">${t.neste ? "Bli med på omkampen" : "Omkamp"}</button>`}
      <p class="qm-feil" role="alert">${escapeHtml(feil)}</p>
      <p><button type="button" class="btn ghost" data-du="ut">Velg en annen quiz</button></p>
      ${runder.length ? `<h2>Spørsmålene</h2><ol class="so-gjennom">${runder.map((r, i) => {
        const q = duell.sporsmal[i], rett = erRiktig(q, r.svar[m], r.poeng[m]);
        return `<li class="${rett ? "rett" : "feil"}">${rett ? HAKE : KRYSS}<div><p><span class="sr-only">${rett ? "Riktig: " : "Feil: "}</span>${escapeHtml(q.question)}</p><p><b>${escapeHtml(riktigeSvar(q).join(", "))}</b></p>
          <p class="muted">Du: ${escapeHtml(visSvar(q, r.svar[m]))} (${poengtekst(r.poeng[m])}). ${escapeHtml(n)}: ${escapeHtml(visSvar(q, r.svar[1 - m]))} (${poengtekst(r.poeng[1 - m])}).</p>${q.note ? `<p>${escapeHtml(q.note)}</p>` : ""}
          ${/^[a-zæøå]+:./i.test(q.kort) ? `<p><a href="index.html?vis=${encodeURIComponent(q.kort)}">Åpne kortet</a></p>` : ""}</div></li>`;
      }).join("")}</ol>` : ""}</div>`;
  },
};

function tegn() {
  if (!meg || !duell || !rom) return;
  const t = naa(), over = erSlutt(t), m = mi();
  const mitt = t.runde?.svar[m] || (sendt?.nr === t.nr ? sendt : null);
  const s = over ? "slutt" : mitt && ["svar", "ute"].includes(t.fase) ? "sendt" : t.fase;
  if (t.navn[1]) omkampen = false;
  const nokkel = JSON.stringify([s, t.nr, mitt?.status, avslutter, s === "fasit" ? [t.klar, t.poeng, t.klar[m] && Date.now() - klarSiden > VENT] : 0, s === "slutt" ? [t.neste, t.poeng, borte, feil] : 0, s === "venter" ? qr.length : 0]);
  if (nokkel !== sist) {
    const for_ = sist ? JSON.parse(sist) : [], nytt = for_[0] !== s || for_[1] !== t.nr;
    if (s === "ute" && tall?.nr === t.nr && duell.sporsmal[t.nr].type === "estimation") return void send([tall.verdi]);
    const fokus = document.activeElement?.dataset?.du;
    sist = nokkel;
    el.innerHTML = SKJERMER[s](t, mitt);
    if (!nytt && fokus) el.querySelector(`[data-du="${fokus}"]`)?.focus({ preventScroll: true });
    if (nytt && ["les", "slutt"].includes(s)) window.scrollTo(0, 0);
    if (nytt && ["les", "slutt", "fasit"].includes(s)) el.querySelector(s === "fasit" ? '[data-du="klar"]' : "#du-spm, #du-resultat")?.focus({ preventScroll: s !== "fasit" });
    if (nytt && s === "slutt") etterDuellen();
  }
  if (!over) hold(t);
  tikk(t);
}

function etterDuellen() {
  husk(LAGRET, null);
  slippSkjermen();
  clearTimeout(ryddes);
  ryddes = setTimeout(() => { void slett(sti()).catch(() => {}).then(kobleFra); }, RYDD);
}

function tikk(t) {
  const k = document.getElementById("du-klokke");
  if (!k || !t.runde) return;
  const leser = t.fase === "les", hele = leser ? lesetid(duell.sporsmal[t.nr], t.nr) : t.tid * 1000;
  const igjen = Math.max(0, (leser ? t.runde.start : t.runde.slutt) - serverNaa());
  k.querySelector("i").style.width = `${Math.min(100, (100 * igjen) / hele)}%`;
  const tekst = String(Math.ceil(igjen / 1000));
  if (k.querySelector("b").textContent !== tekst) k.querySelector("b").textContent = tekst;
}

// ----------------------------------------------------------------------------
//  Knappene
// ----------------------------------------------------------------------------

async function del(b) {
  const url = new URL(`quiz.html?duell=${meg.kode}`, location.href).href;
  if (navigator.share) return void navigator.share({ title: `Duell: ${duell.tittel}`, url }).catch(() => {});
  try { await navigator.clipboard.writeText(url); b.textContent = "Lenken er kopiert"; } catch { b.textContent = url; }
}

const HANDLINGER = {
  klar, omkamp, del,
  spor() { avslutter = true; tegn(); el.querySelector('[data-du="bli"]')?.focus(); },
  bli() { avslutter = false; tegn(); },
  async avslutt() {
    const alene = !rom?.spillere?.b;
    await forlat();
    if (alene) return location.assign(TILBAKE);
    rom = { ...rom, slutt: meg.hvem }; borte = true; avslutter = false;
    tegn();
  },
  async ut() { if (rom?.slutt) await forlat(); location.assign(TILBAKE); },
  alene: () => startNeste(naa()),
};

el.addEventListener("submit", (e) => {
  if (e.target.id === "du-lag") void medKnappen(lag);
  else if (e.target.id === "du-bli") void medKnappen(() => bli(e.target.dataset.kode));
});
el.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || !meg || !rom) return;
  if (b.dataset.du) return void HANDLINGER[b.dataset.du](b);
  if (b.dataset.duSvar) return void send([Number(b.dataset.duSvar)]);
  if (b.dataset.qm === "send") { const n = tallISkjema(felt(duell.sporsmal[naa().nr])); if (n !== null) void send([n]); return; }
  settTall(e);
});
el.addEventListener("input", (e) => { if (meg && rom) settTall(e); });
function settTall(e) {
  const nr = naa().nr, q = duell.sporsmal[nr];
  if (q?.type !== "estimation" || !document.getElementById("qm-tall")) return;
  const n = tallHendelse(e, felt(q));
  if (n !== null) tall = { nr, verdi: n };
}
setInterval(tegn, 200);

// ----------------------------------------------------------------------------
//  Inn på siden: ny duell, en kode, eller tilbake etter en omlasting
// ----------------------------------------------------------------------------

export async function start() {
  const verdi = new URLSearchParams(location.search).get("duell"), kode = rensKode(verdi), gammel = lesObjekt(LAGRET);
  if (verdi === "ny") {
    if (nyQuiz()?.sporsmal?.length) return visLag();
    if (!gammel) return visBeskjed("Velg en quiz først", "Duellen startes fra en quiz i appen.");
  }
  el.innerHTML = `<div class="qm-midt"><p>Kobler til …</p></div>`;
  if (!(await ventPaaKontakt(10000))) return visBeskjed("Får ikke kontakt", FEIL_NETT);
  if (erKode(gammel?.kode) && HVEM.includes(gammel.hvem) && (!kode || kode === gammel.kode)) {
    const r = await les(`duell/${gammel.kode}`).catch(() => null);
    if (r?.spillere?.[gammel.hvem]?.n === gammel.navn) return inn(gammel);
    husk(LAGRET, null);
  }
  if (!erKode(kode)) return location.replace("quiz.html");
  const info = await seRommet(kode);
  if (info.feil) return visBeskjed(...info.feil);
  visBli(kode, info);
}
