// ============================================================================
//  QUIZ — bildene, lyden og videoene i spørsmålene (v7.67)
// ----------------------------------------------------------------------------
//  Et medie er en nettadresse eller en fil som bare ligger på lærerens maskin
//  (Razzias mapper). Filene velges når runden starter. De leses rett fra disken
//  og lastes ikke opp noe sted, så de vises på lerretet, men ikke på mobilene.
//
//  Lyden spilles i lærerens vindu, som er samme maskin som lerretet. YouTube
//  går i appens egen spiller. Andre videoer støttes ikke.
// ============================================================================

import { erLokalMedie } from "./quiz-modell.js";
import { ytMaal } from "../visning/presentasjon-modell.js";
import { safeUrl, wikimediaThumb } from "../felles/util.js";

const filer = new Map();   // filnavn → blob-adresse

const norm = (navn) => String(navn).normalize("NFC").toLowerCase();
export function filNavn(m) {
  const siste = String(m.url).split(/[\\/]/).pop();
  try { return decodeURIComponent(siste); } catch { return siste; }
}

export function leggTilFiler(liste) {
  for (const f of liste) {
    const n = norm(f.name);
    if (filer.has(n)) URL.revokeObjectURL(filer.get(n));
    filer.set(n, URL.createObjectURL(f));
  }
}

export const erYoutube = (m) => m?.type === "video" && !!ytMaal(m.url)?.video;
const erFil = (m) => erLokalMedie(m) && m.type !== "video";
export const lokaleFiler = (sporsmal) => sporsmal.filter((q) => erFil(q.media));
export const manglendeFiler = (sporsmal) => [...new Set(lokaleFiler(sporsmal).filter((q) => !filer.has(norm(filNavn(q.media)))).map((q) => filNavn(q.media)))];
export const kanIkkeVises = (sporsmal) => sporsmal.filter((q) => q.media?.type === "video" && !erYoutube(q.media));

// Adressen mediet kan hentes fra nå, eller "" når det ikke går.
export function medieAdresse(m, bredde = 1280) {
  if (!m) return "";
  if (erLokalMedie(m)) return filer.get(norm(filNavn(m))) || "";
  const url = safeUrl(m.url);
  return url ? wikimediaThumb(url, bredde) || url : "";
}

export function forhaandslast(q) {
  const url = q?.media?.type === "image" ? medieAdresse(q.media) : "";
  if (url) new Image().src = url;
}

// ----------------------------------------------------------------------------
//  Lyden
// ----------------------------------------------------------------------------

let lyd = null;

export function stoppLyd() {
  if (!lyd) return;
  lyd.onplay = lyd.onpause = lyd.onended = lyd.onerror = null;
  lyd.pause();
  lyd = null;
}
// "" | "spiller" | "pause" | "feil"
export const lydTilstand = () => (!lyd ? "" : lyd.error ? "feil" : lyd.paused ? "pause" : "spiller");

export function startLyd(url, vedEndring) {
  stoppLyd();
  if (!url) return;
  lyd = new Audio(url);
  lyd.onplay = lyd.onpause = lyd.onended = lyd.onerror = vedEndring;
  // Etter en omlasting må læreren trykke selv: nettleseren sperrer lyd uten et trykk.
  lyd.play().catch(vedEndring);
}
export function veksleLyd() {
  if (!lyd) return;
  if (lyd.paused) lyd.play().catch(() => {}); else lyd.pause();
}
