// ============================================================================
//  MINE LISTER — oppslaget: navn og tilgjengelighet for én adresse
//  (v7.62, lå i mine-lister.js)
// ----------------------------------------------------------------------------
//  Listene og historikken lagrer adresser («artist:<id>», «yt:<video>»). Her
//  slås de opp mot innholdet slik det er nå: hva kortet heter, om det kan
//  åpnes, og hvordan det åpnes. Deles av listene (mine-lister.js) og «Sett og
//  hørt» (sett-og-hort.js).
// ============================================================================

import { kanoniskVis, SIDER_I_HEFTET } from "../utskrift/utskrift-modell.js";
import { stoppEtikett, TYPE_NAVN } from "../visning/stopp-etikett.js";
import { finnLytteeksempel, ytMaal, ytWatchUrl } from "../visning/presentasjon-modell.js";
import { apneYtSpiller } from "../ui/yt-spiller.js";
import { apneVisNaarKlart } from "../utforsk/explore-apne.js";
import { SKJUL_I_STUDENTVISNING, SKJUL_I_HUBEN } from "../felles/feature-flags.js";
import { erStudentRolle } from "../felles/rolle.js";
import { isVisible } from "../felles/limits.js";
import { parseVisVerdi } from "../felles/vis-lenke.js";
import { getState } from "../data/app-state.js";

// { type, navn, borte }. `navn` er tomt når målet ikke finnes eller ikke er
// lastet ennå; da brukes navnet i posten. `borte` = kan ikke åpnes nå.
export function slaaOpp(vis) {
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

export const navnFor = (vis) => slaaOpp(vis).navn || parseVisVerdi(vis)?.id || "";

// { video, start, tittel } for et lytteeksempel, eller null for andre poster.
// Starttidspunktet bor i lytteeksempelet, så en retting der gjelder her også.
export function lytt(post) {
  const m = parseVisVerdi(post.vis);
  if (m?.hva !== "yt") return null;
  const e = finnLytteeksempel(m.id, getState().artists);
  return { video: m.id, start: (e && ytMaal(e.url)?.start) || null, tittel: slaaOpp(post.vis).navn || post.navn };
}

export function apnePost(post) {
  const l = lytt(post);
  if (l) apneYtSpiller(ytWatchUrl(l.video, null, l.start), l.tittel, { start: l.start });
  else apneVisNaarKlart(parseVisVerdi(post.vis));
}

// Navnet på en rad: det kortet har nå, ellers det som ble lagret.
export const postNavn = (p, o = slaaOpp(p.vis)) => o.navn || p.navn || parseVisVerdi(p.vis)?.id || "";
