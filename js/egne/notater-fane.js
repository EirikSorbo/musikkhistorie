// ============================================================================
//  NOTATER — fanen i Mine lister (v7.63)
// ----------------------------------------------------------------------------
//  Øverst står det studenten vil spørre om i timen, som kan kopieres samlet.
//  Under står resten av notatene. En rad åpner kortet, der notatet kan endres.
//  Er kortet skjult eller slettet, kan notatet fortsatt leses og slettes her.
//
//  Selve feltet på kortene: notat.js. Beregningene: notat-modell.js.
// ============================================================================

import { delt, settSpor, sporsmalTekst } from "./notat-modell.js";
import { lesNotater, endreNotater } from "./egne-lager.js";
import { sporSlett } from "./notat.js";
import { slaaOpp, postNavn, apnePost } from "./oppslag.js";
import { settRader, typeOgNavn } from "./vindu.js";
import { kopierTilUtklipp, melding } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";
import { erStudent } from "../felles/rolle.js";
import { escapeHtml } from "../felles/util.js";

const LAERER = `<p class="ml-ingress">Her ser studentene notatene de har skrevet på kortene og i spilleren, og det de vil spørre om i timen. Notatene ligger bare i nettleseren deres, så du kan ikke se dem. Du kan prøve det selv ved å velge Student på forsiden i et privat vindu.</p>`;

const SKJELETT = `
  <p class="ml-ingress">Notatene du har skrevet på kortene og i spilleren. De lagres bare i denne nettleseren, så læreren ser dem ikke.</p>
  <section class="sh-del" aria-labelledby="nt-spor-tittel">
    <div class="sh-hode">
      <h3 id="nt-spor-tittel"></h3>
      <button type="button" class="btn small ghost" data-nt="kopier">Kopier spørsmålene</button>
    </div>
    <p class="muted ml-tom" id="nt-spor-tom">Ingen spørsmål ennå. Huk av «Spør om dette i timen» på et notat.</p>
    <ul class="ml-rader" id="nt-spor"></ul>
  </section>
  <section class="sh-del" aria-labelledby="nt-alle-tittel">
    <h3 id="nt-alle-tittel"></h3>
    <p class="muted ml-tom" id="nt-alle-tom">Ingen notater ennå. Trykk på notatarket øverst på et kort eller i spilleren.</p>
    <ul class="ml-rader" id="nt-alle"></ul>
  </section>`;

const HAKE_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
const UT_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

let rot = null;

function koble(el) {
  if (el.dataset.koblet) return;
  el.dataset.koblet = "1";
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    const vis = b?.closest("[data-rad]")?.dataset.rad;
    const valg = b?.dataset.nt;
    if (valg === "kopier") kopier();
    else if (valg === "spurt") { endreNotater((d) => settSpor(d, vis, false)); kvitter("Tatt bort fra spørsmålene"); }
    else if (valg === "slett") sporSlett(vis);
    else if (vis) apnePost({ vis, navn: lesNotater().notater[vis]?.navn || "" });
  });
}

async function kopier() {
  const { sporsmal } = delt(lesNotater());
  const tekst = sporsmalTekst(sporsmal, postNavn);
  try {
    await kopierTilUtklipp(tekst);
    kvitter(sporsmal.length === 1 ? "Spørsmålet er kopiert" : `${sporsmal.length} spørsmål er kopiert`);
  } catch (e) {
    // Utklippstavla er sperret: vis teksten, så den kan merkes og kopieres.
    melding(tekst, { tittel: "Spør om dette i timen" });
  }
}

function rad(n, spor) {
  const o = slaaOpp(n.vis), navn = postNavn(n, o);
  const knapp = (valg, tekst, svg) => `<button type="button" class="ml-knapp" data-nt="${valg}" title="${tekst}" aria-label="${tekst}: ${escapeHtml(navn)}">${svg}</button>`;
  return {
    nokkel: n.vis, borte: o.borte, radklasse: "ml-post nt-post", klasse: `ml-apne${o.borte ? " ml-borte" : ""}`,
    inni: `${typeOgNavn(o.type, navn)}${o.borte ? '<span class="ml-info">ikke tilgjengelig nå</span>' : ""}${n.tekst.trim() ? `<span class="nt-tekst">${escapeHtml(n.tekst)}</span>` : ""}`,
    etter: `<span class="ml-knapper">${spor ? knapp("spurt", "Ferdig spurt", HAKE_SVG) : ""}${knapp("slett", "Slett notatet", UT_SVG)}</span>`,
  };
}

// Tegner fanen inn i `el` første gang, og på nytt når noe er endret.
export function tegnNotater(el = rot) {
  if (!el) return;
  rot = el;
  if (!erStudent()) { el.innerHTML = LAERER; return; }
  if (!el.querySelector("#nt-spor")) { el.innerHTML = SKJELETT; koble(el); }
  const { sporsmal, notater } = delt(lesNotater());
  const del = (id, tittel, liste) => {
    el.querySelector(`#nt-${id}-tittel`).textContent = liste.length ? `${tittel} (${liste.length})` : tittel;
    el.querySelector(`#nt-${id}-tom`).hidden = liste.length > 0;
    const ul = el.querySelector(`#nt-${id}`);
    ul.hidden = !liste.length;
    settRader(ul, liste.map((n) => rad(n, id === "spor")));
  };
  del("spor", "Spør om dette i timen", sporsmal);
  del("alle", "Notater", notater);
  el.querySelector('[data-nt="kopier"]').hidden = !sporsmal.length;
}
