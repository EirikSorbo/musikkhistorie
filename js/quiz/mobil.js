// ============================================================================
//  FELLES FOR MOBILSIDENE — quizen i timen og duellen (v7.69)
// ----------------------------------------------------------------------------
//  Lagringen i nettleseren, skjermlåsen, og feltet der et tallsvar velges med
//  knapper, glidebryter eller tastatur. Kjenner ikke spillet.
// ============================================================================

import { escapeHtml } from "../felles/util.js";

export const lesLokalt = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const husk = (k, x) => { try { if (x === null) localStorage.removeItem(k); else localStorage.setItem(k, x); } catch { /* lagringen er sperret */ } };
export const lesObjekt = (k) => { try { return JSON.parse(lesLokalt(k)); } catch { return null; } };

export const NAVN = "pensum-quiz-navn";

// Skjermen skal ikke slukke mens spillet går. Nettleseren slipper låsen når
// siden legges bort, så den tas igjen når siden er framme.
let laas = null, holdes = false;
async function ta() { try { laas = await navigator.wakeLock?.request("screen"); } catch { /* støttes ikke */ } }
export function holdSkjermen() { holdes = true; void ta(); }
export function slippSkjermen() { holdes = false; laas?.release?.().catch(() => {}); laas = null; }
document.addEventListener("visibilitychange", () => { if (holdes && document.visibilityState === "visible") void ta(); });

// ----------------------------------------------------------------------------
//  Tallsvaret. o = { min, max, steg, enhet }
// ----------------------------------------------------------------------------

export const midtpaa = (o) => Number((o.min + Math.round((o.max - o.min) / 2 / o.steg) * o.steg).toFixed(6));

export const tallfeltHtml = (o, verdi) => `<div class="qm-tall"><label for="qm-tall">${o.enhet ? `Svaret i ${escapeHtml(o.enhet)}` : "Svaret ditt"}</label>
  <div class="qm-tallrad"><button type="button" class="btn" data-qm-steg="-1" aria-label="Mindre">−</button><input id="qm-tall" type="number" inputmode="decimal" min="${o.min}" max="${o.max}" step="${o.steg}" value="${verdi}"><button type="button" class="btn" data-qm-steg="1" aria-label="Mer">+</button></div>
  <input id="qm-glid" type="range" min="${o.min}" max="${o.max}" step="${o.steg}" value="${verdi}" aria-label="Dra for å velge">
  <p class="qm-ender"><span>${o.min}</span><span>${o.max}</span></p>
  <button type="button" class="btn primary" data-qm="send">Send svaret</button></div>`;

const innenfor = (x, o) => { const n = Math.min(o.max, Math.max(o.min, Number(String(x).replace(",", ".")))); return Number.isFinite(n) ? n : null; };
export const tallISkjema = (o) => { const f = document.getElementById("qm-tall"); return f && f.value !== "" ? innenfor(f.value, o) : null; };

function sett(x, o, fra = null) {
  const n = innenfor(x, o);
  if (n !== null) for (const id of ["qm-tall", "qm-glid"]) if (id !== fra) document.getElementById(id).value = n;
  return n;
}
// Tar et trykk eller en endring i feltet. Returnerer det nye tallet, eller null
// når hendelsen ikke gjaldt feltet.
export function tallHendelse(e, o) {
  const steg = e.type === "click" ? e.target.closest?.("[data-qm-steg]")?.dataset.qmSteg : null;
  if (steg) return sett(Number((Number(document.getElementById("qm-tall").value) + Number(steg) * o.steg).toFixed(6)), o);
  if (e.type !== "input") return null;
  if (e.target.id === "qm-glid") return sett(e.target.value, o, "qm-glid");
  const n = Number(e.target.value);
  return e.target.id === "qm-tall" && e.target.value !== "" && n >= o.min && n <= o.max ? sett(n, o, "qm-tall") : null;
}
