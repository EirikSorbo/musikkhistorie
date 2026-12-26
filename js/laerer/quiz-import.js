// ============================================================================
//  QUIZ — importen (v7.65)
// ----------------------------------------------------------------------------
//  Lim inn svaret fra KI-en, eller velg eller slipp én eller flere filer. Før
//  noe lagres, står hver quiz i en liste med sjangeren den havner på, og det
//  som er galt. Feil stopper quizen, advarsler gjør det ikke.
//
//  Finnes det en quiz med samme navn på samme sjanger, velger læreren om den
//  skal erstattes eller om begge skal stå. En erstattet quiz beholder id-en,
//  men må sjekkes på nytt, og er ikke lenger åpen for studentene.
// ============================================================================

import { finnJson, finnQuizer, lesQuiz, kontroller, finnSted, stedNavn, nokkel, erKlar } from "../quiz/quiz-modell.js";
import { quizTre, quizPoster } from "../quiz/quiz-liste.js";
import { hentAlle, lagre, feiltekst } from "../quiz/quiz-lager.js";
import { kortFinnes, stedValg } from "./quiz-hjelp.js";
import { byggVindu } from "../egne/vindu.js";
import { modalOpen, modalClose, melding } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";
import { escapeHtml } from "../felles/util.js";

const ID = "modal-quiz-import";
let rader = [];        // [{ quiz, fra, med, erstatt }]
let finnesFra = null;  // spørsmålene som alt ligger der: nøkkel → tittel
let lagrer = false;
let etterpaa = null;

function vindu() {
  const fra = document.getElementById(ID);
  if (fra) return fra;
  const m = byggVindu(ID, "Importer quizer", `
    <div id="qi-inn">
      <label class="qz-felt">Lim inn svaret fra KI-en
        <textarea id="qi-tekst" rows="6" spellcheck="false"></textarea>
      </label>
      <div class="ml-knapperad">
        <button type="button" class="btn small primary" data-qi="les">Les teksten</button>
        <button type="button" class="btn small" data-qi="velg">Velg filer</button>
        <span class="muted qi-slipp">Du kan også slippe filer her.</span>
      </div>
      <input type="file" id="qi-filer" accept=".json,application/json" multiple hidden aria-label="Velg quizfiler">
    </div>
    <p id="qi-melding" class="form-msg" role="status"></p>
    <div id="qi-liste"></div>
    <div class="modal-foot-right" id="qi-fot" hidden>
      <button type="button" class="btn small ghost" data-qi="tom">Tøm lista</button>
      <button type="button" class="btn small primary" data-qi="lagre"></button>
    </div>`, "modal-innhold");
  m.addEventListener("click", (e) => {
    const valg = e.target.closest("[data-qi]")?.dataset.qi;
    if (valg === "les") lesTekst();
    else if (valg === "velg") m.querySelector("#qi-filer").click();
    else if (valg === "tom") { rader = []; tegn(); }
    else if (valg === "lagre") void lagreValgte();
  });
  m.addEventListener("change", (e) => {
    if (e.target.id === "qi-filer") {
      const filer = [...e.target.files];
      e.target.value = "";
      return void lesFiler(filer);
    }
    const r = rader[Number(e.target.closest("[data-rad]")?.dataset.rad)];
    if (!r) return;
    if (e.target.matches("[data-qi-med]")) r.med = e.target.checked;
    else if (e.target.matches("[data-qi-sted]")) { r.quiz.sted = e.target.value; r.quiz.sjangernavn = e.target.value ? stedNavn(e.target.value, quizTre()) : ""; }
    else if (e.target.matches("[data-qi-like]")) r.erstatt = e.target.value === "erstatt";
    tegn();
  });
  // Filer kan slippes hvor som helst i vinduet.
  m.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); m.classList.add("qi-over"); } });
  m.addEventListener("dragleave", (e) => { if (!m.contains(e.relatedTarget)) m.classList.remove("qi-over"); });
  m.addEventListener("drop", (e) => {
    m.classList.remove("qi-over");
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    void lesFiler([...e.dataTransfer.files]);
  });
  m._beforeClose = () => { rader = []; m.querySelector("#qi-tekst").value = ""; return true; };
  return m;
}

const si = (tekst, klasse = "") => { const el = document.getElementById("qi-melding"); el.textContent = tekst; el.className = `form-msg ${klasse}`.trim(); };

// `ferdig` kalles med quizene når de er lagret.
export async function apneQuizImport({ ferdig = null } = {}) {
  const m = vindu();
  etterpaa = ferdig;
  rader = [];
  finnesFra = null;
  si("");
  tegn();
  modalOpen(m);
  m.querySelector("#qi-tekst").focus();
  // Quizene som alt ligger der, til kontrollen av gjentatte spørsmål.
  try {
    const alle = await hentAlle();
    finnesFra = alle.map((q) => ({ id: q.id, tittel: q.tittel, sporsmal: q.sporsmal.map((s) => nokkel(s.question)) }));
    if (rader.length) tegn();
  } catch (err) { si(feiltekst(err), "error"); }
}

function leggTil(raa, fra) {
  const tre = quizTre();
  const funnet = finnQuizer(raa).map((r) => lesQuiz(r));
  for (const quiz of funnet) {
    quiz.sted = finnSted(quiz, tre);
    if (quiz.sted) quiz.sjangernavn = stedNavn(quiz.sted, tre);
    rader.push({ quiz, fra, med: true, erstatt: true });
  }
  return funnet.length;
}

function lesTekst() {
  const felt = document.getElementById("qi-tekst");
  if (!felt.value.trim()) return si("Lim inn svaret først.", "warn");
  const n = leggTil(finnJson(felt.value), "");
  if (!n) return si("Jeg fant ingen quiz i teksten. Kopier hele svaret, fra den første klammen til den siste.", "error");
  felt.value = "";
  si("");
  tegn();
}

async function lesFiler(filer) {
  const uten = [];
  for (const f of filer) {
    let n = 0;
    try { n = leggTil(finnJson(await f.text()), f.name); } catch { /* fila kunne ikke leses */ }
    if (!n) uten.push(f.name);
  }
  si(uten.length ? `Fant ingen quiz i ${uten.join(", ")}.` : "", "error");
  tegn();
}

const likQuiz = (q) => quizPoster().find((p) => p.sted === q.sted && nokkel(p.tittel) === nokkel(q.tittel)) || null;

// Spørsmålene fra de andre quizene, uten den som eventuelt erstattes.
function kjente(utenId) {
  const ut = new Map();
  for (const q of finnesFra || []) if (q.id !== utenId) for (const s of q.sporsmal) if (s && !ut.has(s)) ut.set(s, q.tittel);
  return ut;
}

function vurder(r) {
  const lik = likQuiz(r.quiz);
  const k = kontroller(r.quiz, { kortFinnes, finnesFra: kjente(lik && r.erstatt ? lik.id : null) });
  if (!r.quiz.sted) k.advarsler.unshift({ nr: 0, tekst: r.quiz.sjangernavn ? `Fant ikke sjangeren «${r.quiz.sjangernavn}» i treet. Velg en, eller la den stå uten.` : "Quizen har ingen sjanger. Velg en, eller la den stå uten." });
  return { ...k, lik };
}

const punkter = (liste, klasse, tittel) => (liste.length ? `<div class="${klasse}"><b>${tittel}</b><ul>${liste.slice(0, 8).map((x) => `<li>${escapeHtml(x.tekst)}</li>`).join("")}${liste.length > 8 ? `<li>Og ${liste.length - 8} til.</li>` : ""}</ul></div>` : "");

function radHtml(r, i) {
  const { feil, advarsler, lik } = r.vurdert;
  const kan = !feil.length, n = r.quiz.sporsmal.length;
  return `<li class="qi-rad${kan ? "" : " qi-stoppet"}" data-rad="${i}">
    <div class="qi-hode">
      <label class="qi-med"><input type="checkbox" data-qi-med${r.med && kan ? " checked" : ""}${kan ? "" : " disabled"}> <b>${escapeHtml(r.quiz.tittel || "(uten tittel)")}</b></label>
      <span class="muted">${n} spørsmål${r.fra ? ` fra ${escapeHtml(r.fra)}` : ""}</span>
    </div>
    <div class="qi-valg">
      <label>Sjanger <select data-qi-sted>${stedValg(r.quiz.sted, { tom: "Uten sjanger" })}</select></label>
      ${lik && kan ? `<label>Navnet er brukt <select data-qi-like><option value="erstatt"${r.erstatt ? " selected" : ""}>Erstatt den gamle${erKlar(lik) ? " (den er sjekket)" : ""}</option><option value="behold"${r.erstatt ? "" : " selected"}>Behold begge</option></select></label>` : ""}
    </div>
    ${punkter(feil, "qi-feil", "Må rettes før den kan lagres")}
    ${punkter(advarsler, "qi-advarsel", "Verdt å se på")}
  </li>`;
}

function tegn() {
  for (const r of rader) r.vurdert = vurder(r);
  // Valget som ble endret, beholder fokuset når lista tegnes på nytt.
  const i = document.activeElement?.closest?.("#qi-liste [data-rad]")?.dataset.rad;
  const felt = ["med", "sted", "like"].find((x) => document.activeElement?.matches?.(`[data-qi-${x}]`));
  document.getElementById("qi-liste").innerHTML = rader.length ? `<ul class="qi-rader">${rader.map(radHtml).join("")}</ul>` : "";
  if (felt) document.querySelector(`#qi-liste [data-rad="${i}"] [data-qi-${felt}]`)?.focus();
  const klare = rader.filter((r) => r.med && !r.vurdert.feil.length).length;
  document.getElementById("qi-fot").hidden = !rader.length;
  const b = document.querySelector(`#${ID} [data-qi="lagre"]`);
  b.textContent = klare === 1 ? "Lagre quizen" : `Lagre ${klare} quizer`;
  b.disabled = !klare || lagrer;
}

async function lagreValgte() {
  const med = rader.filter((r) => r.med && !r.vurdert.feil.length);
  if (!med.length || lagrer) return;
  lagrer = true;
  tegn();
  try {
    const iBruk = new Set();
    const lagret = await lagre(med.map((r) => {
      const { undersokelse, ...q } = r.quiz, lik = r.erstatt ? likQuiz(q) : null;
      // To quizer i samme import kan ikke erstatte den samme.
      if (!lik || iBruk.has(lik.id)) return q;
      iBruk.add(lik.id);
      return { ...q, id: lik.id, laget: lik.laget, brukt: "" };
    }));
    kvitter(lagret.length === 1 ? "Quizen er lagret" : `${lagret.length} quizer er lagret`);
    rader = rader.filter((r) => !med.includes(r));
    const ferdig = etterpaa;
    if (!rader.length) modalClose(document.getElementById(ID));
    ferdig?.(lagret);
  } catch (err) {
    melding(`Quizene ble ikke lagret. ${feiltekst(err)}`);
  } finally {
    lagrer = false;
    tegn();
  }
}
