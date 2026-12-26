// ============================================================================
//  ØV PÅ LISTA — vinduet (v7.64)
// ----------------------------------------------------------------------------
//  Kortet viser navnet og bildet. Studenten tenker etter, snur det for å se
//  oppsummeringspunktene, og svarer «Kan» eller «Usikker». Etter runden står
//  det hvor mange studenten kunne, og hvilke som bør leses på nytt.
//
//  Bare artister, sjangre og innovasjoner med oppsummeringspunkter er med.
//  Resten av lista hoppes over, og vinduet sier hvor mange.
//
//  Egen bryter i «Synlig for studentene» (`oving`): punktene kan være skjult
//  på kortene og likevel brukes her. Rundene og svarene: oving-modell.js.
// ============================================================================

import {
  nyRunde, kortNaa, framdrift, svarPaa, hoppOver, resultat, settSvar, iRekkefolge, ovVis,
} from "./oving-modell.js";
import { lesOving, endreOving } from "./egne-lager.js";
import { slaaOpp, navnFor, apnePost } from "./oppslag.js";
import { byggVindu, settRader, typeOgNavn } from "./vindu.js";
import { modalOpen, modalClose } from "../ui/ui-modal.js";
import { imgTag, fmtCredit } from "../ui/ui-helpers.js";
import { normaliserPunkter, punkterHtml } from "../felles/punkter.js";
import { SKJUL_I_STUDENTVISNING } from "../felles/feature-flags.js";
import { erStudentRolle } from "../felles/rolle.js";
import { parseVisVerdi } from "../felles/vis-lenke.js";
import { escapeHtml, safeUrl } from "../felles/util.js";
import { GENEALOGY } from "../sjangre/genre-model.js";
import { resolveDescAny } from "../sjangre/genre-descriptions.js";
import { getState } from "../data/app-state.js";

const ID = "modal-ov";

export const ovingSynlig = () => !erStudentRolle() || !SKJUL_I_STUDENTVISNING.oving;

// ----------------------------------------------------------------------------
//  Kortene
// ----------------------------------------------------------------------------

function kilde(m) {
  const s = getState();
  if (m.hva === "artist") return (s.artists || []).find((a) => a.id === m.id);
  if (m.hva === "tech") return (s.techItems || []).find((t) => t.id === m.id);
  const n = GENEALOGY.find((x) => x.l === m.id || x.f === m.id);
  return n && resolveDescAny(s.genreDescs, [n.l, n.f], "main");
}

// { vis, type, navn, punkter, bilde, kreditt }, eller null når kortet ikke kan
// øves på: feil type, uten punkter, eller ikke synlig for brukeren.
function ovKort(vis) {
  if (!ovVis(vis)) return null;
  const o = slaaOpp(vis);
  const k = o.borte || !o.navn ? null : kilde(parseVisVerdi(vis));
  const punkter = normaliserPunkter(k?.punkter);
  return punkter.length ? { vis, type: o.type, navn: o.navn, punkter, bilde: safeUrl(k.imageUrl), kreditt: k.imageCredit } : null;
}

export const kanOves = (poster) => poster.map((p) => p.vis).filter(ovKort);

// ----------------------------------------------------------------------------
//  Vinduet
// ----------------------------------------------------------------------------

let runde = null;
let hele = [];      // alle kortene lista har å øve på
let snudd = false;

function vindu() {
  const fra = document.getElementById(ID);
  if (fra) return fra;
  const m = byggVindu(ID, "", `
    <div id="ov-runde">
      <div class="ov-topp"><span id="ov-tall" role="status"></span><span class="sh-bar" aria-hidden="true"><i></i></span></div>
      <article class="ov-kort">
        <div id="ov-bilde"></div>
        <div class="ov-forside">
          <span class="ml-type" id="ov-type"></span>
          <h3 id="ov-navn"></h3>
          <p class="muted" id="ov-tenk">Tenk etter hva du husker før du ser punktene.</p>
        </div>
        <div class="ov-svar" id="ov-svar" tabindex="-1" role="group" aria-label="Punktene"></div>
      </article>
      <div class="ov-knapper">
        <button type="button" class="btn primary" data-ov="snu" aria-describedby="ov-navn">Vis punktene</button>
        <button type="button" class="btn ghost" data-ov="usikker">Usikker</button>
        <button type="button" class="btn primary" data-ov="kan">Kan</button>
      </div>
    </div>
    <div id="ov-slutt">
      <h3 id="ov-resultat" tabindex="-1"></h3>
      <p class="muted" id="ov-resultat-tekst"></p>
      <ul class="ml-rader" id="ov-usikre"></ul>
      <div class="ov-knapper">
        <button type="button" class="btn primary" data-ov="usikre"></button>
        <button type="button" class="btn ghost" data-ov="alle">Øv på alle igjen</button>
        <button type="button" class="btn ghost" data-ov="ferdig">Ferdig</button>
      </div>
    </div>
    <p class="muted" id="ov-utelatt"></p>`);
  m.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    const valg = b?.dataset.ov, rad = b?.closest("[data-rad]")?.dataset.rad;
    if (valg === "snu") snu();
    else if (valg === "kan" || valg === "usikker") svar(valg === "kan");
    else if (valg === "apne") apnePost({ vis: kortNaa(runde) });
    else if (valg === "usikre") start(resultat(runde).usikre);
    else if (valg === "alle") start(iRekkefolge(lesOving(), hele));
    else if (valg === "ferdig") modalClose(m);
    else if (rad) apnePost({ vis: rad });
  });
  return m;
}

const vis = (id, paa) => { document.getElementById(id).hidden = !paa; };
const knapp = (valg) => document.querySelector(`#${ID} [data-ov="${valg}"]`);

export function apneOving(navn, poster) {
  const m = vindu();
  hele = kanOves(poster);
  if (!hele.length) return;
  m.querySelector("h2").textContent = `Øv: ${navn}`;
  const ute = poster.length - hele.length;
  vis("ov-utelatt", ute > 0);
  document.getElementById("ov-utelatt").textContent =
    `${ute} i lista er ikke med. Bare artister, sjangre og innovasjoner med oppsummeringspunkter kan øves på.`;
  modalOpen(m);
  start(iRekkefolge(lesOving(), hele));
}

function start(viser) {
  runde = nyRunde(viser);
  tegnKort();
}

function tegnKort() {
  let k = null;
  while (kortNaa(runde) && !(k = ovKort(kortNaa(runde)))) runde = hoppOver(runde);
  if (!k) { tegnSlutt(); return; }
  snudd = false;
  vis("ov-runde", true);
  vis("ov-slutt", false);
  const f = framdrift(runde);
  document.getElementById("ov-tall").textContent = `${f.igjen ? "En gang til: " : ""}${f.nr} av ${f.av}`;
  document.querySelector(`#${ID} .sh-bar i`).style.width = `${Math.round(((f.nr - 1) / f.av) * 100)}%`;
  document.getElementById("ov-bilde").innerHTML = k.bilde ? `<figure>${imgTag(k.bilde, "", 330)}${fmtCredit(k.kreditt)}</figure>` : "";
  document.getElementById("ov-type").textContent = k.type;
  document.getElementById("ov-navn").textContent = k.navn;
  document.getElementById("ov-svar").innerHTML =
    `${punkterHtml(k.punkter)}<button type="button" class="dv-lenke" data-ov="apne" aria-label="Åpne kortet: ${escapeHtml(k.navn)}">Åpne kortet</button>`;
  visSide();
  knapp("snu").focus({ preventScroll: true });
  document.querySelector(`#${ID} .modal`).scrollTop = 0;
}

function visSide() {
  vis("ov-tenk", !snudd);
  vis("ov-svar", snudd);
  knapp("snu").hidden = snudd;
  knapp("kan").hidden = knapp("usikker").hidden = !snudd;
}

// Fokuset går til punktene, så skjermleseren leser dem, og Tab går videre til svarene.
function snu() {
  snudd = true;
  visSide();
  document.getElementById("ov-svar").focus({ preventScroll: true });
}

function svar(kan) {
  if (!snudd) return;
  if (!framdrift(runde).igjen) endreOving((d) => settSvar(d, kortNaa(runde), kan));
  runde = svarPaa(runde, kan);
  tegnKort();
}

function tegnSlutt() {
  vis("ov-runde", false);
  vis("ov-slutt", true);
  const r = resultat(runde), n = r.usikre.length;
  const overskrift = document.getElementById("ov-resultat");
  overskrift.textContent = n || !r.av ? `Du kunne ${r.kunne} av ${r.av}` : r.av === 1 ? "Du kunne kortet" : `Du kunne alle ${r.av}`;
  document.getElementById("ov-resultat-tekst").textContent = n === 1
    ? "Dette var du usikker på. Det kommer først neste gang."
    : "Disse var du usikker på. De kommer først neste gang.";
  vis("ov-resultat-tekst", n > 0);
  vis("ov-usikre", n > 0);
  settRader(document.getElementById("ov-usikre"), r.usikre.map((v) => ({
    nokkel: v, klasse: "ml-apne", inni: typeOgNavn(slaaOpp(v).type, navnFor(v)),
  })));
  knapp("usikre").hidden = !n;
  knapp("usikre").textContent = `Øv på ${n === 1 ? "det usikre" : `de ${n} usikre`}`;
  overskrift.focus({ preventScroll: true });
  document.querySelector(`#${ID} .modal`).scrollTop = 0;
}
