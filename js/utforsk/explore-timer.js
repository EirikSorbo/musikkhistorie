// ============================================================================
//  FRA TIMENE (v6.10, strukturgjennomgangen U1)
// ----------------------------------------------------------------------------
//  Timene læreren har delt: det som ble vist i en time («Lagre som time» når
//  visningen avsluttes, js/visning/presentasjon.js), eller en kjøreplan med «Del med
//  studentene» på (Visning-vinduet). En time er en plan i
//  content/presentasjoner med dato og delt: true.
//
//  Studentene ser timene bak Visning-ikonet øverst til høyre
//  (js/visning/fra-timene.js) og som en bolk i Lytt, men først når bryteren
//  «Fra timene» er slått på (feature-flags.js, Skrivebordet). Lista på
//  forsiden er tatt bort (v7.52, brukerbestilling 2026-11-19): timene skal
//  bare stå bak ikonet. Ingen grense på antall kort (brukerkrav 2026-10-03).
//
//  Timen åpnes som en oversikt: kortene gruppert som på kjøreplanens
//  oversiktskort (planOversikt, testet), hvert kort åpnes oppå, og alle
//  lytteeksemplene fra timen kan spilles som én spilleliste. Timevinduet nås
//  med en ?vis=time:-lenke. Gjennomgangen i visningen (v7.48) startes fra
//  Visning-ikonet (v7.49), ikke herfra.
// ============================================================================
import { openEksemplerSpilleliste } from "../ui/ui.js";
import { escapeHtml } from "../felles/util.js";
import { modalOpen } from "../ui/ui-modal.js";
import { SKJUL_I_STUDENTVISNING } from "../felles/feature-flags.js";
import { GENEALOGY } from "../sjangre/genre-model.js";
import { normaliserPlaner, planOversikt, delteTimer, ytMaal } from "../visning/presentasjon-modell.js";
import { parseVisVerdi } from "../felles/vis-lenke.js";
import { erPrivatStopp } from "../visning/private-stopp.js";
import { finnApen } from "../quiz/apne-quizer.js";
import { opts, getState } from "../data/app-state.js";
// Ruteren (explore-apne.js) nås gjennom nav: den importerer denne fila
// (openTime, timeTilgjengelig), så en import tilbake ville gitt en importring.
import { nav } from "./explore-context.js";
import { leggTilLyttBolk } from "./explore-lytt.js";

// Læreren (lærersiden) ser alltid timene; studentene når bryteren er på.
export function fraTimeneSynlig() {
  return !SKJUL_I_STUDENTVISNING.fraTimene || !!opts?.onStoryEdit;
}

// En time åpnes for studentene bare når den er delt og bryteren er på
// (v6.23, Fable F6). Før åpnet en ?vis=time:-lenke hvilken som helst
// kjøreplan, også med «Fra timene» av. Læreren (lærersiden, eller innlogget
// på forsiden, body.laerer-okt fra plan-meny.js) åpner alle.
export function timeTilgjengelig(plan) {
  if (!plan) return false;
  const laerer = !!opts?.onStoryEdit
    || (typeof document !== "undefined" && document.body.classList.contains("laerer-okt"));
  return laerer || (plan.delt === true && fraTimeneSynlig());
}

export function delteTimerNaa() {
  return delteTimer(normaliserPlaner(getState().content?.presentasjoner?.planer));
}

function datoTekst(dato) {
  if (!dato) return "";
  return new Date(`${dato}T12:00:00`).toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" });
}

// Lytteeksemplene fra timen: eksemplene som ble spilt (yt-stopp), og alle
// eksemplene til artistene som ble vist. Hvert eksempel én gang.
export function timeEksempler(plan, artists) {
  const sett = new Set();
  const par = [];
  const legg = (a, m) => {
    const id = ytMaal(m.url)?.video || m.url;
    if (!m.url || sett.has(id)) return;
    sett.add(id);
    par.push({ a, m });
  };
  for (const s of plan.stopp || []) {
    const v = parseVisVerdi(s.vis);
    if (!v) continue;
    if (v.hva === "artist") {
      const a = (artists || []).find((x) => x.id === v.id);
      (a?.musicExamples || []).forEach((m) => legg(a, m));
    } else if (v.hva === "yt") {
      for (const a of artists || []) {
        const m = (a.musicExamples || []).find((x) => ytMaal(x.url)?.video === v.id);
        if (m) { legg(a, m); break; }
      }
    }
  }
  return par;
}

export function openTime(planId) {
  const modal = document.getElementById("modal-time");
  if (!modal) return;
  const s = getState();
  const plan = normaliserPlaner(s.content?.presentasjoner?.planer)[planId];
  if (!timeTilgjengelig(plan)) return;
  modal.dataset.vis = `time:${planId}`;
  document.getElementById("tm-tittel").textContent = plan.tittel;
  const grupper = planOversikt(plan.stopp, {
    artister: s.artists,
    tech: s.techItems,
    nodeNavn: (id) => GENEALOGY.find((n) => n.id === id)?.l,
    quizNavn: (id) => finnApen(id)?.tittel,
  });
  const par = timeEksempler(plan, s.artists);
  const antall = antallKort(plan);
  const knapper = [
    par.length ? `<button type="button" class="btn ghost small" data-tm-spill>Spill lytteeksemplene fra timen (${par.length})</button>` : "",
  ].filter(Boolean);
  const body = document.getElementById("tm-body");
  body.innerHTML = `<p class="mo-tall">${escapeHtml([datoTekst(plan.dato), `${antall} kort`].filter(Boolean).join(" · "))}</p>`
    + (knapper.length ? `<p class="tm-knapper">${knapper.join("")}</p>` : "")
    + `<div class="sj-familier">${grupper.map((g) => `<section class="sj-familie"><div class="sj-fam-hode"><h3 class="sj-fam-navn">${escapeHtml(g.navn)}</h3><span class="sj-fam-tall">${g.punkter.length}</span></div>
        ${g.punkter.map((p) => `<button type="button" class="sj-rad" data-tm-vis="${escapeHtml(plan.stopp[p.stopp]?.vis || "")}"><span class="sj-rad-navn">${escapeHtml(p.tekst)}${p.detalj ? `<span class="sj-rad-aar">${escapeHtml(p.detalj)}</span>` : ""}</span></button>`).join("")}
      </section>`).join("")}</div>`;
  body.querySelector("[data-tm-spill]")?.addEventListener("click", () => openEksemplerSpilleliste(`Spilleliste: ${plan.tittel}`, par));
  body.querySelectorAll("[data-tm-vis]").forEach((b) => b.addEventListener("click", () => nav.apneMaal(parseVisVerdi(b.dataset.tmVis))));
  modalOpen(modal);
}

// Kortene studentene ser i en time. Slidene og quizene er lærerens private:
// oversikten hopper over dem (planOversikt), og tallet skal stemme med den.
export const antallKort = (plan) => (plan.stopp || []).filter((st) => !erPrivatStopp(st.vis)).length;

// Radene i kortet bak Visning-ikonet (v7.49), nyeste time først. Hver rad
// er en lenke til `lenke(time)`, gjennomgangen av timen. `knapp(time)` (v7.61)
// er en knapp ved siden av lenka.
export function fraTimeneRaderHtml(timer, lenke, knapp) {
  return timer.map((t) => `<div class="ft-rad"><a class="sj-rad" href="${escapeHtml(lenke(t))}" data-time-id="${escapeHtml(t.id)}">
    <span class="sj-rad-navn">${escapeHtml(t.tittel)}${t.dato ? `<span class="sj-rad-aar">${escapeHtml(datoTekst(t.dato))}</span>` : ""}</span>
    <span class="sj-rad-aar">${antallKort(t)} kort</span>
  </a>${knapp(t)}</div>`).join("");
}

// Lytt får en bolk «Fra timene» (spillelista fra hver time) når de er synlige.
leggTilLyttBolk((s) => {
  if (!fraTimeneSynlig()) return null;
  const timer = delteTimerNaa();
  if (!timer.length) return null;
  return {
    tittel: "Fra timene",
    rader: timer.map((t) => {
      const par = timeEksempler(t, s.artists);
      return { navn: t.tittel, antall: par.length, aapne: () => openEksemplerSpilleliste(`Spilleliste: ${t.tittel}`, par) };
    }).filter((r) => r.antall),
  };
});
