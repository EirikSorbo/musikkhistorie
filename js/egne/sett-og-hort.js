// ============================================================================
//  SETT OG HØRT — fanen i Mine lister, og «Hva mangler jeg?» (v7.62)
// ----------------------------------------------------------------------------
//  Øverst står kortene studenten sist hadde åpne, så lytteeksemplene som er
//  krysset av som hørt. «Hva mangler jeg?» teller det samme per metasjanger og
//  per tiår, og en rad åpner vinduet med det som mangler. Der blir en rad
//  stående med hake når studenten har sett eller hørt den, til vinduet åpnes
//  på nytt, så et feiltrykk kan angres og ingenting hopper.
//
//  Bare innhold studenten kan se, telles: synlige artister (isVisible, som også
//  tar «Bare sjekket innhold»), på viktighetsnivået som er valgt.
//
//  Beregningene: historikk-modell.js. Registreringen: historikk.js.
// ============================================================================

import { tomt, harHistorikk, sistSett, sistHort, erHort, erSett, settAv, lagGrupper, dekning } from "./historikk-modell.js";
import { lesHistorikk, endreHistorikk } from "./egne-lager.js";
import { settMerkeHtml, hortKnappHtml } from "./historikk.js";
import { slaaOpp, lytt, apnePost } from "./oppslag.js";
import { byggVindu, erApen, settRader, typeOgNavn } from "./vindu.js";
import { modalOpen, bekreft } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";
import { etterNivaa, aktivtNivaa, NIVAA_TEKST } from "../ui/viktighet.js";
import { apneYtKoe } from "../ui/yt-spiller.js";
import { GENEALOGY, META_GENRE_ORDER, META_GENRE_COLOR } from "../sjangre/genre-model.js";
import { DECADES, isVisible } from "../felles/limits.js";
import { erStudent } from "../felles/rolle.js";
import { escapeHtml } from "../felles/util.js";
import { getState } from "../data/app-state.js";

const MANGLER_ID = "modal-mangler";
// Så mange rader står i «Sist sett» og «Hørt» før «Vis alle».
const FAA = 5;

let rot = null;                          // panelet i fanen
let deling = "meta";                     // «Hva mangler jeg?»: per metasjanger eller tiår
const alle = { sett: false, hort: false };

const grupper = () => {
  const s = getState();
  return lagGrupper({
    artister: etterNivaa((s.artists || []).filter(isVisible)),
    noder: GENEALOGY, metasjangre: META_GENRE_ORDER, tiar: DECADES,
  });
};

// «i dag», «i går», ellers datoen.
function naar(tid) {
  const dag = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const d = new Date(tid), dager = Math.round((dag(new Date()) - dag(d)) / 86400000);
  if (dager <= 0) return "i dag";
  if (dager === 1) return "i går";
  return d.toLocaleDateString("nb-NO", { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
}

// ----------------------------------------------------------------------------
//  Fanen
// ----------------------------------------------------------------------------

const LAERER = `<p class="ml-ingress sh-laerer">Her ser studentene kortene de har hatt åpne, lytteeksemplene de har hørt, og hva de mangler. Det du åpner som lærer, registreres ikke. Du kan prøve det selv ved å velge Student på forsiden i et privat vindu.</p>`;

const SKJELETT = `
  <p class="ml-ingress">Kortene du har hatt åpne, og lytteeksemplene du har merket som hørt. Bare du ser dette.</p>
  <section class="sh-del" aria-labelledby="sh-sett-tittel">
    <h3 id="sh-sett-tittel"></h3>
    <p class="muted ml-tom" id="sh-sett-tom">Ingen kort ennå. Et kort kommer hit når det har stått åpent i et par sekunder.</p>
    <ul class="ml-rader" id="sh-sett"></ul>
    <button type="button" class="dv-lenke" data-sh="alle-sett"></button>
  </section>
  <section class="sh-del" aria-labelledby="sh-hort-tittel">
    <h3 id="sh-hort-tittel"></h3>
    <p class="muted ml-tom" id="sh-hort-tom">Ingen ennå. Trykk «Merk som hørt» i spilleren, eller på haken ved en låt i spillelistene.</p>
    <ul class="ml-rader" id="sh-hort"></ul>
    <button type="button" class="dv-lenke" data-sh="alle-hort"></button>
  </section>
  <section class="sh-del" aria-labelledby="sh-mangler-tittel">
    <div class="sh-hode">
      <h3 id="sh-mangler-tittel">Hva mangler jeg?</h3>
      <div class="ml-knapperad" role="group" aria-label="Del opp etter">
        <button type="button" class="btn small ghost" data-sh="meta">Metasjanger</button>
        <button type="button" class="btn small ghost" data-sh="tiår">Tiår</button>
      </div>
    </div>
    <p class="muted sh-nivaa" id="sh-nivaa"></p>
    <p class="muted ml-tom" id="sh-mangler-tom">Henter innholdet …</p>
    <ul class="ml-rader" id="sh-mangler"></ul>
  </section>
  <section class="sh-del sh-valg" aria-label="Innstillinger for sett og hørt">
    <label><input type="checkbox" id="sh-husk"> Husk kortene jeg åpner</label>
    <button type="button" class="btn small ghost" data-sh="tom">Tøm sett og hørt</button>
  </section>`;

function koble(el) {
  el.querySelector("#sh-husk").addEventListener("change", (e) => {
    const paa = e.target.checked;
    endreHistorikk((d) => settAv(d, !paa));
    kvitter(paa ? "Kortene du åpner, blir husket" : "Nye kort blir ikke husket. Det som står her, blir liggende");
  });
  // Lytteren på panelet står selv om innholdet er byttet ut (innlogging).
  if (el.dataset.koblet) return;
  el.dataset.koblet = "1";
  el.addEventListener("click", (e) => {
    const rad = e.target.closest("button")?.closest("[data-rad]");
    if (rad && e.target.closest("button") === rad.firstElementChild) {
      const nokkel = rad.dataset.rad;
      if (rad.parentElement.id === "sh-mangler") apneMangler(nokkel);
      else apnePost({ vis: nokkel, navn: "" });
      return;
    }
    const valg = e.target.closest("[data-sh]")?.dataset.sh;
    if (valg === "alle-sett" || valg === "alle-hort") {
      const felt = valg.slice(5);
      alle[felt] = !alle[felt];
      tegnSettOgHort();
    } else if (valg === "meta" || valg === "tiår") {
      deling = valg;
      tegnSettOgHort();
    } else if (valg === "tom") sporTom();
  });
}

async function sporTom() {
  if (!(await bekreft("Alt du har sett og hørt, blir tatt bort. Det kan ikke angres. Listene dine blir ikke rørt.",
    { tittel: "Tømme sett og hørt?", ja: "Tøm", farlig: true }))) return;
  endreHistorikk(tomt);
  kvitter("Sett og hørt er tømt");
}

// «Sist sett» og «Hørt». Kort som er skjult eller slettet, står ikke her, men
// ligger i historikken og kommer tilbake hvis kortet gjør det.
function tegnDel(felt, tittel, poster) {
  const rader = [];
  for (const p of poster) {
    const o = slaaOpp(p.vis);
    if (!o.borte && o.navn) rader.push({ ...p, ...o });
  }
  const vist = alle[felt] ? rader : rader.slice(0, FAA);
  rot.querySelector(`#sh-${felt}-tittel`).textContent = rader.length ? `${tittel} (${rader.length})` : tittel;
  // Lagret, men innholdet er ikke lastet ennå: ikke si at det er tomt.
  rot.querySelector(`#sh-${felt}-tom`).hidden = rader.length > 0 || (poster.length > 0 && !getState().artistsLoaded);
  const ul = rot.querySelector(`#sh-${felt}`);
  ul.hidden = !rader.length;
  settRader(ul, vist.map((r) => ({
    nokkel: r.vis, klasse: "ml-apne",
    inni: `${felt === "sett" ? typeOgNavn(r.type, r.navn) : `<span class="ml-navn">${escapeHtml(r.navn)}</span>`}<span class="ml-info">${naar(r.tid)}</span>`,
    etter: felt === "hort" ? hortKnappHtml({ vis: r.vis, navn: r.navn }) : "",
  })));
  const mer = rot.querySelector(`[data-sh="alle-${felt}"]`);
  mer.hidden = rader.length <= FAA;
  mer.textContent = alle[felt] ? "Vis færre" : `Vis alle ${rader.length}`;
}

const maal = (n, av, ord) => `<span class="sh-maal"><span>${n} av ${av} ${ord}</span><span class="sh-bar" aria-hidden="true"><i style="width:${av ? Math.round((100 * n) / av) : 0}%"></i></span></span>`;

function tegnMangler(data) {
  const g = grupper().filter((x) => x.type === deling);
  const klar = getState().artistsLoaded && g.length > 0;
  rot.querySelectorAll('[data-sh="meta"], [data-sh="tiår"]').forEach((b) => {
    const paa = b.dataset.sh === deling;
    b.classList.toggle("active", paa);
    b.setAttribute("aria-pressed", String(paa));
  });
  const n = aktivtNivaa();
  const nivaa = rot.querySelector("#sh-nivaa");
  nivaa.hidden = !n;
  nivaa.textContent = n ? `Viktighetsnivå: ${NIVAA_TEKST[n].toLowerCase()}. Bare disse artistene telles.` : "";
  rot.querySelector("#sh-mangler-tom").hidden = klar;
  const ul = rot.querySelector("#sh-mangler");
  ul.hidden = !klar;
  settRader(ul, klar ? g.map((x) => {
    const d = dekning(x, data);
    const farge = x.type === "meta" && META_GENRE_COLOR[x.navn];
    return {
      nokkel: x.id, radklasse: "sh-gruppe", klasse: "ml-rad sh-rad",
      navn: `${x.navn}: ${d.sett} av ${d.kort} kort sett${d.lytt ? `, ${d.hort} av ${d.lytt} lytteeksempler hørt` : ""}`,
      inni: `<span class="ml-navn">${farge ? `<i class="sh-prikk" style="background:${escapeHtml(farge)}"></i>` : ""}${escapeHtml(x.navn)}</span>${maal(d.sett, d.kort, "sett")}${d.lytt ? maal(d.hort, d.lytt, "hørt") : '<span class="sh-maal"></span>'}<span class="ml-pil" aria-hidden="true">›</span>`,
    };
  }) : []);
}

// Tegner fanen inn i `el` første gang, og på nytt når noe er endret.
export function tegnSettOgHort(el = rot) {
  if (!el) return;
  rot = el;
  if (!erStudent()) { el.innerHTML = LAERER; return; }
  if (!el.querySelector("#sh-sett")) { el.innerHTML = SKJELETT; koble(el); }
  const data = lesHistorikk();
  tegnDel("sett", "Sist sett", sistSett(data));
  tegnDel("hort", "Hørt", sistHort(data));
  tegnMangler(data);
  rot.querySelector("#sh-husk").checked = !data.av;
  rot.querySelector('[data-sh="tom"]').disabled = !harHistorikk(data);
}

// ----------------------------------------------------------------------------
//  Vinduet med det som mangler i én gruppe
// ----------------------------------------------------------------------------

let mangler = null;   // { id, usette, uhorte } slik det var da vinduet ble åpnet

function manglerVindu() {
  const fra = document.getElementById(MANGLER_ID);
  if (fra) return fra;
  const m = byggVindu(MANGLER_ID, "", `
    <div class="ml-topp">
      <p class="ml-ingress" id="mg-tall"></p>
      <button type="button" class="btn small primary" id="mg-spill">Spill det du ikke har hørt</button>
    </div>
    <p class="muted ml-tom" id="mg-ferdig">Du har sett og hørt alt her.</p>
    <section class="sh-del" id="mg-hort-del" aria-labelledby="mg-hort-tittel"><h3 id="mg-hort-tittel"></h3><ul class="ml-rader" id="mg-hort"></ul></section>
    <section class="sh-del" id="mg-sett-del" aria-labelledby="mg-sett-tittel"><h3 id="mg-sett-tittel"></h3><ul class="ml-rader" id="mg-sett"></ul></section>`);
  m.querySelector("#mg-spill").addEventListener("click", () => {
    const d = lesHistorikk();
    apneYtKoe(mangler.uhorte.filter((k) => !erHort(d, k.vis)).map(lytt).filter(Boolean));
  });
  m.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    const rad = b?.closest("[data-rad]");
    if (rad && b === rad.firstElementChild) apnePost({ vis: rad.dataset.rad, navn: "" });
  });
  return m;
}

function apneMangler(id) {
  const g = grupper().find((x) => x.id === id);
  if (!g) return;
  const { usette, uhorte } = dekning(g, lesHistorikk());
  mangler = { id, usette, uhorte };
  const m = manglerVindu();
  tegnManglerVindu();
  modalOpen(m);
}

function tegnManglerVindu() {
  const m = document.getElementById(MANGLER_ID);
  const g = m && grupper().find((x) => x.id === mangler.id);
  if (!g) return;
  const data = lesHistorikk();
  const d = dekning(g, data);
  m.querySelector("h2").textContent = g.navn;
  m.querySelector("#mg-tall").textContent = `Du har sett ${d.sett} av ${d.kort} kort${d.lytt ? ` og hørt ${d.hort} av ${d.lytt} lytteeksempler` : ""}.`;
  m.querySelector("#mg-spill").hidden = !d.uhorte.length;
  const del = (felt, tittel, poster, igjen, rad) => {
    m.querySelector(`#mg-${felt}-del`).hidden = !poster.length;
    m.querySelector(`#mg-${felt}-tittel`).textContent = `${tittel} (${igjen})`;
    settRader(m.querySelector(`#mg-${felt}`), poster.map(rad));
  };
  del("hort", "Ikke hørt", mangler.uhorte, mangler.uhorte.filter((k) => !erHort(data, k.vis)).length, (k) => ({
    nokkel: k.vis, klasse: "ml-apne", inni: `<span class="ml-navn">${escapeHtml(k.navn)}</span>`, etter: hortKnappHtml(k),
  }));
  del("sett", "Ikke sett", mangler.usette, mangler.usette.filter((k) => !erSett(data, k.vis)).length, (k) => ({
    nokkel: k.vis, klasse: "ml-apne", inni: typeOgNavn(slaaOpp(k.vis).type, k.navn), etter: settMerkeHtml(k.vis),
  }));
  m.querySelector("#mg-ferdig").hidden = mangler.uhorte.length + mangler.usette.length > 0;
}

// Innholdet, bryterne eller historikken er endret: tegn det som står åpent.
export function settOgHortTikk() {
  if (erApen(MANGLER_ID)) tegnManglerVindu();
}
