// ============================================================================
//  PRESENTASJONSVISNING — ren modell (v5.24)
// ----------------------------------------------------------------------------
//  Node-testbar logikk for presentasjonsvisningen (js/visning/presentasjon.js er
//  browser-delen): hvilke seksjoner hver detaljflate har, hva de tre
//  detaljnivåene viser, og parsing av YouTube-lenker for den innebygde
//  spilleren. Beslutninger låst 2026-09-17: tre nivåer (Overskrift/Kjerne/
//  Alt) + unntak per seksjon.
//
//  Seksjons-ID-ene er kontrakten mot data-sekt-attributtene i renderne
//  (ui.js, genealogy.js, ui-tech.js og markupen i explore-modals.js) — en
//  test låser at de to sidene stemmer overens.
// ============================================================================

import { parseVisVerdi } from "../felles/vis-lenke.js";
import { finnSelskapId } from "../felles/plateselskaper.js";

// Flatene som styres av detaljnivået, med seksjonene i visningsrekkefølge.
// Navnene vises i tannhjul-panelet. Flater som ikke står her (varmekart,
// tidslinje, sider …) viser alltid alt.
export const FLATER = {
  artist: [
    { id: "bilde", navn: "Bilde" },
    { id: "fakta", navn: "Fakta (levetid, plateselskap …)" },
    { id: "tags", navn: "Instrument og sjanger" },
    { id: "stripe", navn: "Innflytelseslinje" },
    { id: "punkter", navn: "Oppsummering i punkter" },
    { id: "beskrivelse", navn: "Beskrivelse" },
    { id: "verk", navn: "Sentrale verk" },
    { id: "lytte", navn: "Lytteeksempler" },
    { id: "beslektede", navn: "Beslektede artister" },
  ],
  sjanger: [
    { id: "stripe", navn: "Varmestripe" },
    { id: "era", navn: "Epoke" },
    { id: "punkter", navn: "Oppsummering i punkter" },
    { id: "beskrivelse", navn: "Beskrivelse" },
    // v7.28: lytteeksemplene som er merket sentrale for sjangeren.
    { id: "sentrale", navn: "Sentrale lytteeksempler" },
    { id: "lytt", navn: "Hør etter" },
    { id: "relasjoner", navn: "Slektskap (vokste ut av …)" },
    { id: "artister", navn: "Artister i sjangeren (navneliste)" },
  ],
  tech: [
    { id: "bilde", navn: "Bilde" },
    { id: "fakta", navn: "Fakta (årstall)" },
    { id: "punkter", navn: "Oppsummering i punkter" },
    { id: "beskrivelse", navn: "Beskrivelse" },
    // v6.07 (K6): artistene som nevner innovasjonen.
    { id: "artister", navn: "Artister som nevner den" },
  ],
  // Tiårsvinduet med faner (v6.07, S1): musikkfanens sjangre og artister, og
  // teknologifanens liste over innovasjonskortene i høyrespalta.
  tiår: [
    { id: "tekst", navn: "Teksten" },
    { id: "tidslinje", navn: "Tidslinjen" },
    { id: "musikk", navn: "Musikken (sjangre, artister, lytting)" },
  ],
  historie: [
    { id: "striper", navn: "Varmestriper" },
    { id: "tekst", navn: "Historien" },
  ],
};

// Seksjoner som ALDRI vises på lerretet, uansett nivå og unntak (v5.29):
// kildene hører hjemme i appen, ikke i en forelesning. De står derfor heller
// ikke i FLATER, så tannhjul-panelet viser ingen død avkryssing.
export const ALDRI_I_VISNING = new Set(["kilder"]);

// Hva nivå 1 (Overskrift) og 2 (Kjerne) viser. Nivå 3 (Alt) er alle
// seksjonene, så det trenger ingen liste.
export const NIVAA_SEKT = {
  // Artistkortet (brukerens oppsett 2026-09-17): nivå 1 er bildet i fokus,
  // levetiden og innflytelseslinja — den ERSTATTER årstallslinja, som først
  // kommer på nivå 3 (se FAKTA_MIN). Lytteeksemplene står fra nivå 1
  // (brukerkrav 2026-09-19: musikken er poenget på alle nivåer). Nivå 2
  // legger til instrument/sjanger og de beslektede artistene (brukerkrav
  // 2026-09-29, før bare nivå 3); beskrivelsen kommer på nivå 3.
  // Oppsummeringspunktene (v5.50) står på nivå 2 og gjelder bare der; se
  // PUNKT_FLATER under erSynlig for hvordan de erstatter beskrivelsen.
  artist: {
    1: ["bilde", "fakta", "stripe", "lytte"],
    2: ["bilde", "fakta", "stripe", "tags", "punkter", "lytte", "beslektede"],
  },
  // Artistene i sjangeren (v5.89, brukerønske 2026-09-29) står som navneliste
  // til høyre fra nivå 2, også på nivå 3; punktene blir stående til venstre.
  // De sentrale lytteeksemplene (v7.28) står fra nivå 1, som lytteeksemplene
  // på artistkortet: musikken er poenget på alle nivåer.
  sjanger: {
    1: ["stripe", "era", "sentrale"],
    2: ["stripe", "era", "punkter", "beskrivelse", "sentrale", "relasjoner", "artister"],
  },
  tech: {
    1: ["bilde", "fakta"],
    2: ["bilde", "fakta", "punkter", "beskrivelse"],
  },
  // Tiårstekstene ER poengene man snakker til, så de står fra nivå 1.
  tiår: {
    1: ["tekst", "tidslinje", "musikk"],
    2: ["tekst", "tidslinje", "musikk"],
  },
  historie: {
    1: ["striper"],
    2: ["striper", "tekst"],
  },
};

export const NIVAA_NAVN = { 1: "Overskrift", 2: "Kjerne", 3: "Alt" };

// Skal en seksjon vises? `unntak` er et objekt {"flate.sekt": true/false}
// satt i tannhjul-panelet — det overstyrer nivået begge veier («nivå 2, men
// uten verk» eller «nivå 1, men med beskrivelse»). En flate modellen ikke
// kjenner viser alltid alt; en ukjent seksjon på en kjent flate følger
// nivå 3-regelen (vises bare på Alt) — konservativt, så en ny seksjon aldri
// lekker inn på Overskrift-nivået ved en glipp.
//
// Oppsummeringspunktene (v5.50, brukervalg 2026-09-24) på artist-, sjanger- og
// teknologikortet: bare på nivå 2, der de ERSTATTER beskrivelsen; nivå 3 viser
// hele beskrivelsen uten punktene. `harPunkter` sier om kortet faktisk har
// punkter: mangler de, viser nivå 2 beskrivelsen som før (sjanger og tech),
// så ingenting forsvinner før innholdet er skrevet. Unntak overstyrer også her.
export const PUNKT_FLATER = new Set(["artist", "sjanger", "tech"]);

export function erSynlig(flate, sekt, nivaa, unntak, { harPunkter = false } = {}) {
  if (ALDRI_I_VISNING.has(sekt)) return false;
  const u = unntak ? unntak[`${flate}.${sekt}`] : undefined;
  if (u === true) return true;
  if (u === false) return false;
  if (!(flate in NIVAA_SEKT)) return true;
  const n = Number(nivaa);
  if (PUNKT_FLATER.has(flate)) {
    if (sekt === "punkter") return n === 2;
    if (sekt === "beskrivelse" && n === 2 && harPunkter) return false;
  }
  if (n >= 3) return true;
  return (NIVAA_SEKT[flate][nivaa] || []).includes(sekt);
}

// Enkeltlinjer i faktablokka (data-fakta på hver linje) styres finere enn
// seksjonen de ligger i: tallet er LAVESTE nivå linja vises på, og null
// betyr aldri. Linjer som ikke står her, følger seksjonen sin.
export const FAKTA_MIN = {
  // Bare levetiden på lerretet, fra nivå 1 (under bildet). Innflytelsesårene
  // står som stripe, og plateselskap og virkested hører til appen, ikke
  // fremvisningen (brukerkrav 2026-09-19: heller ikke på nivå 3).
  artist: { levetid: 1, innflytelse: null, plateselskap: null, virkested: null, kjønn: null },
  // Kategori og instrument er navigasjon i appen, ikke noe å vise fram.
  tech: { kategori: null, instrument: null },
};

export function faktaSynlig(flate, nokkel, nivaa) {
  const regler = FAKTA_MIN[flate];
  if (!regler || !(nokkel in regler)) return true;
  const min = regler[nokkel];
  return min !== null && Number(nivaa) >= min;
}

// ----------------------------------------------------------------------------
//  YouTube-parsing for den innebygde spilleren
// ----------------------------------------------------------------------------

const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]);
const ID_OK = /^[A-Za-z0-9_-]{6,20}$/;
const LIST_OK = /^[A-Za-z0-9_-]{10,60}$/;

// { video, list, start } for en YouTube-lenke som KAN bygges inn, ellers null.
// Søkelenker (results?search_query=…, slik slektstreets spor er) har ingen
// video-ID og gir null — de skal åpne i ny fane som før.
// `start` er sekunder fra en t=/start=-parameter (v5.29): en lærer som limer
// inn «…&t=1m30s» i et lytteeksempel får starttidspunktet med på kjøpet.
export function ytMaal(url) {
  let u;
  try { u = new URL(String(url)); } catch (e) { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase();
  const sti = u.pathname;
  const start = lesStart(u);

  if (host === "youtu.be") {
    const id = sti.slice(1).split("/")[0];
    return ID_OK.test(id) ? { video: id, list: lesList(u), start } : null;
  }
  if (!YT_HOSTS.has(host)) return null;

  if (sti === "/watch") {
    const id = u.searchParams.get("v") || "";
    if (ID_OK.test(id)) return { video: id, list: lesList(u), start };
    return null;
  }
  const m = sti.match(/^\/(shorts|embed|live)\/([A-Za-z0-9_-]{6,20})/);
  if (m && m[2] !== "videoseries") return { video: m[2], list: lesList(u), start };
  if (sti === "/playlist") {
    const list = lesList(u);
    return list ? { video: null, list, start } : null;
  }
  return null;
}

function lesList(u) {
  const list = u.searchParams.get("list") || "";
  return LIST_OK.test(list) ? list : null;
}

function lesStart(u) {
  return parseTid(u.searchParams.get("t") || u.searchParams.get("start") || "");
}

// «1:23» → 83, «83» → 83, «1m30s» → 90 (YouTubes egen t-form), «1:02:03» →
// 3723. Ugyldig eller tomt → null. Negative og absurde verdier avvises, så
// et tullverdi-felt aldri havner i en lenke.
export function parseTid(tekst) {
  const t = String(tekst ?? "").trim().toLowerCase();
  if (!t) return null;
  let sek = null;
  if (/^\d+$/.test(t)) sek = Number(t);
  else if (/^(\d+:)?\d{1,2}:\d{1,2}$/.test(t)) {
    sek = t.split(":").reduce((sum, d) => sum * 60 + Number(d), 0);
  } else {
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    if (!m || (!m[1] && !m[2] && !m[3])) return null;
    sek = Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
  }
  if (!Number.isFinite(sek) || sek < 0 || sek > 86400) return null;
  return Math.round(sek);
}

// 83 → «1:23», 3723 → «1:02:03». null/0 → tom streng (0 er «fra start»).
export function formatTid(sek) {
  const s = Math.max(0, Math.round(Number(sek) || 0));
  if (!s) return "";
  const t = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const to = (n) => String(n).padStart(2, "0");
  return t ? `${t}:${to(m)}:${to(r)}` : `${m}:${to(r)}`;
}

// ----------------------------------------------------------------------------
//  Kjøreplaner (fase 4, v5.25): forberedte stopp læreren blar gjennom med
//  piltaster eller klikker. Lagres samlet i ETT Firestore-dokument
//  (content/presentasjoner, husets varmekart-mønster): { planer: { <id>:
//  { tittel, laget, stopp: [{ vis, nivaa?, unntak? }] } } }. `vis` er samme
//  verdi som ?vis=-lenkene (vis-lenke.js), så et stopp ER en dyp lenke.
// ----------------------------------------------------------------------------

const PLAN_ID_TEGN = "abcdefghijklmnopqrstuvwxyz23456789";

export function nyPlanId() {
  const tilfeldig = new Uint32Array(6);
  globalThis.crypto.getRandomValues(tilfeldig);
  return "plan-" + [...tilfeldig].map((n) => PLAN_ID_TEGN[n % PLAN_ID_TEGN.length]).join("");
}

// Ett stopp, vasket: vis må være en ikke-tom streng, nivået klemmes til 1-3
// (eller utelates), unntak må være et objekt. Alt annet gir null.
function normaliserStopp(raa) {
  if (!raa || typeof raa.vis !== "string" || !raa.vis) return null;
  const ut = { vis: raa.vis };
  const n = Number(raa.nivaa);
  if (n >= 1 && n <= 3) ut.nivaa = Math.round(n);
  if (raa.unntak && typeof raa.unntak === "object" && !Array.isArray(raa.unntak)) ut.unntak = raa.unntak;
  return ut;
}

// En hel stoppliste, vasket stopp for stopp.
function normaliserStoppliste(raa) {
  return (Array.isArray(raa) ? raa : []).map(normaliserStopp).filter(Boolean);
}

// Vasker hele planer-feltet fra Firestore. Dokumentet er offentlig lesbart og
// skrives av editoren, men avspilleren skal aldri knekke på et håndredigert
// eller halvgammelt dokument: ødelagte planer og stopp droppes stille.
// Gruppenavnet på en plan (v7.15): én linje, høyst GRUPPE_MAKS tegn. Tomt
// betyr ingen gruppe.
export const GRUPPE_MAKS = 60;
export function normaliserGruppe(g) {
  return typeof g === "string" ? g.replace(/\s+/g, " ").trim().slice(0, GRUPPE_MAKS).trim() : "";
}

export function normaliserPlaner(raa) {
  const ut = {};
  if (!raa || typeof raa !== "object") return ut;
  for (const [id, plan] of Object.entries(raa)) {
    if (!plan || typeof plan !== "object") continue;
    const stopp = normaliserStoppliste(plan.stopp);
    ut[id] = {
      tittel: typeof plan.tittel === "string" && plan.tittel.trim() ? plan.tittel.trim() : "(uten tittel)",
      laget: typeof plan.laget === "string" ? plan.laget : "",
      stopp,
    };
    // En TIME (v6.10, U1): en plan med dato for timen, og delt = vist for
    // studentene under «Fra timene». Bare gyldige verdier følger med.
    if (typeof plan.dato === "string" && /^\d{4}-\d{2}-\d{2}$/.test(plan.dato)) ut[id].dato = plan.dato;
    if (plan.delt === true) ut[id].delt = true;
    // Gruppen (v7.15): høyst én per plan, for eksempel «Klassen høst 2026».
    // Gruppens oversikt over det som er gått gjennom: js/visning/gjennomgang.js.
    const gruppe = normaliserGruppe(plan.gruppe);
    if (gruppe) ut[id].gruppe = gruppe;
    // Gruppens referanse (v7.16): planen «Gått gjennom» måler de andre mot.
    // Bare meningsfull i en gruppe.
    if (gruppe && plan.referanse === true) ut[id].referanse = true;
    // Samleøktenes merker (v5.43): { <øktId>: løpenummer }, se brukSamleOps.
    if (plan.samle && typeof plan.samle === "object" && !Array.isArray(plan.samle)) {
      const merker = Object.fromEntries(Object.entries(plan.samle).filter(([, n]) => Number.isInteger(n) && n > 0));
      if (Object.keys(merker).length) ut[id].samle = merker;
    }
  }
  return ut;
}

// Planen som alt heter `tittel` (v7.26), som [id, plan], eller null. Store og
// små bokstaver og mellomrom teller ikke. Har flere samme tittel, gjelder den
// nyeste. «Lag kjøreplan» på utskriftssiden spør da om stoppene skal erstattes
// (to like «R&B 1954–1985» ble laget med ti minutters mellomrom 6.11).
const tittelNokkel = (t) => String(t || "").replace(/\s+/g, " ").trim().toLocaleLowerCase("nb");
export function planMedTittel(planer, tittel) {
  const n = tittelNokkel(tittel);
  if (!n) return null;
  let funnet = null;
  for (const [id, p] of Object.entries(planer || {})) {
    if (!p || tittelNokkel(p.tittel) !== n) continue;
    if (!funnet || String(p.laget || "") > String(funnet[1].laget || "")) funnet = [id, p];
  }
  return funnet;
}

// «Flytt til plass» i redigeringen (v7.26): teksten læreren skrev, som indeks
// i en plan med `antall` stopp. 1 er øverst; for stort tall gir nederst og 0
// eller mindre øverst. Ikke et helt tall gir null.
export function plassFraTekst(tekst, antall) {
  const t = String(tekst ?? "").trim();
  if (!/^-?\d+$/.test(t) || !(antall >= 1)) return null;
  return Math.min(antall, Math.max(1, Number(t))) - 1;
}

// Neste stoppindeks: klemmes i [0, antall-1], ingen rundgang — etter siste
// stopp blir man stående der (en forelesning skal ikke hoppe til start ved
// ett tastetrykk for mye).
export function klampStopp(i, antall) {
  if (!Number.isFinite(antall) || antall < 1) return 0;
  return Math.min(antall - 1, Math.max(0, Math.trunc(Number(i) || 0)));
}

// Vanlig YouTube-adresse fra et yt-måls deler — motstykket til ytMaal. Brukt
// av «Åpne på YouTube»-reserven og av kjøreplan-stopp
// («yt:<id>[:<liste>][:<sekunder>]»).
export function ytWatchUrl(video, list, start) {
  const u = new URL(video ? "https://www.youtube.com/watch" : "https://www.youtube.com/playlist");
  if (video) u.searchParams.set("v", video);
  if (list) u.searchParams.set("list", list);
  if (start) u.searchParams.set("t", String(start));
  return u.href;
}

// Starttiden til et lytteeksempel bor i selve lenka (t=), og ytMaal leser
// den derfra. medStarttid skriver den (v5.88, starttidsfeltet i rad-
// editoren): «t=<sek>s», YouTubes egen form, som de lagrede lenkene bruker.
// Tom eller 0 fjerner tiden, og en gammel «start=» ryddes alltid bort (t
// vinner uansett i lesStart). Andre parametre (v, list, si) står urørt.
// Lenker som ikke er YouTube, eller ikke kan leses, returneres uendret.
export function medStarttid(url, sek) {
  if (!ytMaal(url)) return url;
  const u = new URL(String(url).trim());
  u.searchParams.delete("start");
  const s = Math.round(Number(sek) || 0);
  if (s > 0) u.searchParams.set("t", `${s}s`);
  else u.searchParams.delete("t");
  return u.href;
}

// Starttiden i en lenke som tekst for feltet («6:35»), tom uten tid.
export function starttidTekst(url) {
  return formatTid(ytMaal(url)?.start);
}

// Inn- og uttoning i spilleren (v6.40, brukerbestilling 2026-10-05): et
// klipp tones inn fra svart, med lyden, på YT_TONING_MS, og ut til svart like
// lenge før slutten og når spilleren lukkes. yt-spiller.js gjør toningen;
// avgjørelsen for hvert tikk mens videoen spiller, er ren logikk og bor her.
export const YT_TONING_MS = 1500;

// "ut" når det er YT_TONING_MS eller mindre igjen av videoen og den er tonet
// inn, "inn" når den er tonet ut, men spolt tilbake et godt stykke fra
// slutten, ellers null. `varighet` og `posisjon` i sekunder; ukjent varighet
// (0, direktesending) gir aldri toning.
export function toningsSteg(tilstand, varighet, posisjon) {
  if (!(varighet > 0) || !Number.isFinite(posisjon)) return null;
  const igjen = (varighet - posisjon) * 1000;
  if (tilstand === "inn" && igjen <= YT_TONING_MS) return "ut";
  if (tilstand === "ut" && igjen > YT_TONING_MS + 500) return "inn";
  return null;
}

// Embed-URL for spilleren (privacy-varianten uten sporingscookies før
// avspilling). autoplay er trygt: spilleren åpnes alltid av et klikk.
// `start` (sekunder) overstyrer et eventuelt tidspunkt i selve lenka, og
// `jsapi` slår på styre-API-et spilleren bruker til å lese av tiden.
// `kø` (v5.74) er flere video-ID-er som skal spilles etter den første, i
// rekkefølge: YouTubes «playlist»-parameter tar en kommadelt liste uten at
// noen spilleliste må lagres. Brukes av «Spill alle lytteeksemplene» på
// kjøreplanens oversiktskort. Ikke sammen med en ekte spilleliste (list).
// `autoplay: false` (v6.40) brukes når spilleren selv starter videoen
// gjennom API-et, etter å ha skrudd volumet ned for inntoningen (YT_TONING_MS).
export function ytEmbedUrl(url, { start = null, jsapi = false, kø = [], autoplay = true } = {}) {
  const maal = ytMaal(url);
  if (!maal) return null;
  const p = new URLSearchParams({ autoplay: autoplay ? "1" : "0", rel: "0" });
  const fra = start != null ? start : maal.start;
  if (fra) p.set("start", String(fra));
  if (jsapi) p.set("enablejsapi", "1");
  if (maal.video) {
    if (maal.list) p.set("list", maal.list);
    const rest = [...new Set((kø || []).filter((id) => ID_OK.test(String(id || "")) && id !== maal.video))];
    // Hovedvideoen står først i køen også (v6.40): YouTube spiller bare
    // videoene i «playlist» og hoppet over den i stien (prøvd 2026-10-05).
    if (rest.length && !maal.list) p.set("playlist", [maal.video, ...rest].join(","));
    return `https://www.youtube-nocookie.com/embed/${maal.video}?${p}`;
  }
  p.set("list", maal.list);
  return `https://www.youtube-nocookie.com/embed/videoseries?${p}`;
}

// Én lenke som spiller flere videoer på YouTube (v5.74): watch_videos lager
// en midlertidig spilleliste av ID-ene (verifisert 2026-09-27: adressen blir
// til watch?v=…&list=TLGG…). Høyst YT_LISTE_MAKS per lenke; lengre lister
// deles, så en lang lytteliste blir to eller flere lenker. Brukt av heftets
// lytteliste (som QR-kode) og av «Spill alle på YouTube» i spillelistene.
export const YT_LISTE_MAKS = 50;

export function ytSpillelisteUrl(ider) {
  const rene = [...new Set((ider || []).filter((id) => ID_OK.test(String(id || ""))))];
  const ut = [];
  for (let i = 0; i < rene.length; i += YT_LISTE_MAKS) {
    ut.push(`https://www.youtube.com/watch_videos?video_ids=${rene.slice(i, i + YT_LISTE_MAKS).join(",")}`);
  }
  return ut;
}

// Motsatt vei (v5.77): video-ID-ene i en watch_videos-lenke, så den innebygde
// spilleren kan spille lista som kø i stedet for å sende brukeren til
// YouTube. null for alt som ikke er en slik lenke.
export function ytSpillelisteIder(url) {
  let u;
  try { u = new URL(String(url)); } catch (e) { return null; }
  if (!YT_HOSTS.has(u.hostname.toLowerCase()) || u.pathname !== "/watch_videos") return null;
  const ider = String(u.searchParams.get("video_ids") || "").split(",").map((s) => s.trim()).filter((id) => ID_OK.test(id));
  return ider.length ? [...new Set(ider)] : null;
}

// ----------------------------------------------------------------------------
//  Lytteeksempler: tittelen på et yt-mål slås opp blant artistenes egne
//  eksempler. Delt av spilleren (explore-apne), editoren og oversiktskortet,
//  som hver hadde sin egen kopi av løkka.
// ----------------------------------------------------------------------------

// «Hound Dog (Elvis Presley)», eller null når videoen ikke er noens
// lytteeksempel (kalleren velger reserven selv).
export function lytteeksempelNavn(videoId, artister) {
  const e = finnLytteeksempel(videoId, artister);
  return e ? `${e.label} (${e.artist})` : null;
}

// Selve eksempelet (v5.77, heftets lytteliste): artistens navn, etiketten,
// årstallene og lenka, eller null når ingen synlig artist har videoen.
export function finnLytteeksempel(videoId, artister) {
  if (!videoId) return null;
  for (const a of artister || []) {
    const eks = (a?.musicExamples || []).find((x) => ytMaal(x?.url || "")?.video === videoId);
    if (eks) {
      return {
        artist: a.name || "(uten navn)", artistId: a.id ?? null, label: eks.label || "Lytteeksempel", url: String(eks.url),
        year: eks.year ?? null, performanceYear: eks.performanceYear ?? null,
      };
    }
  }
  return null;
}

// ----------------------------------------------------------------------------
//  Oversiktskortet (v5.36): hver kjøreplan åpner og slutter med et kort som
//  viser hva planen inneholder, gruppert etter kategori (brukerkrav: ikke i
//  planens rekkefølge). Kortene er VIRTUELLE: de lagres ikke i planen, men
//  legges på av avspilleren. Posisjonene er derfor 0 = oversikt, 1..n =
//  planens stopp og n+1 = oppsummering, og ?stopp=<k> i URL-en betyr det
//  samme. (Fram til v5.35 var ?stopp 1-basert over stoppene alene, så
//  «stopp=1» peker fortsatt på første stopp.)
// ----------------------------------------------------------------------------

// Hvor i avspillingen posisjon `i` er, for en plan med `antall` stopp.
// Posisjonen klemmes i [0, antall+1], samme «ingen rundgang»-regel som før.
export function planPosisjon(i, antall) {
  const n = Math.max(0, Math.trunc(Number(antall) || 0));
  const pos = klampStopp(i, n + 2);
  if (pos === 0) return { pos, oversikt: "start" };
  if (pos === n + 1) return { pos, oversikt: "slutt" };
  return { pos, stopp: pos - 1 };
}

// Teksten på telleren i verktøylinja.
export function tellerTekst(i, antall) {
  const p = planPosisjon(i, antall);
  if (p.oversikt === "start") return "Oversikt";
  if (p.oversikt === "slutt") return "Oppsummering";
  return `${p.stopp + 1}/${antall}`;
}

// Kolonnene på oversikten og oppsummeringen, fra venstre. Rekkefølgen er
// brukervalg 2026-11-10 (v7.30): fra det store bildet og ned til det enkelte,
// med tiårene sist. Før var det artister, lytteeksempler, sjangre, tiår,
// teknologi, instrumenter og oversikter.
export const OVERSIKT_KATEGORIER = [
  { id: "oversikter", navn: "Oversikter" },
  { id: "sjangre", navn: "Sjangre" },
  { id: "artister", navn: "Artister" },
  { id: "lytteeksempler", navn: "Lytteeksempler" },
  { id: "teknologi", navn: "Teknologi" },
  { id: "instrumenter", navn: "Instrumenter" },
  { id: "tiaar", navn: "Tiår" },
  { id: "quizer", navn: "Quizer" },
];

export const VISNING_NAVN = {
  tidslinje: "Tidslinjen", sjangerperioder: "Sjangerperiodene",
  himmel: "Sjangerhimmelen", referanser: "Referansene",
  "store-bildet": "Det store bildet", slektstre: "Slektstreet",
  podkaster: "Podkastene",
  // Vinduene med egen adresse fra v6.08 (S7).
  sjangre: "Sjangrene", undersjangre: "Undersjangrene", artister: "Artistene", lytt: "Spillelistene",
  plateselskaper: "Plateselskapene",
};
const SIDE_NAVN = { omHistorie: "Om historie", rotter: "Røtter før 1910" };

// Ett stopp som punkt på oversikten: kategori, tekst, og eventuelt en detalj
// (tidspunkt, samfunn/teknologi) og en egen sorteringsnøkkel. null = utelat:
// en slettet artist eller et slettet kort skal ikke stå som «(ukjent)» på
// lerretet (stoppet selv droppes også stille av avspilleren). Før listene
// har landet, mangler punktet bare til snapshotet tegner kortet på nytt.
function oversiktPunkt(m, oppslag) {
  switch (m.hva) {
    case "artist": {
      const a = (oppslag.artister || []).find((x) => x.id === m.id);
      return a ? { kat: "artister", tekst: a.name } : null;
    }
    case "yt": {
      const fra = formatTid(Number(m.ekstra) || 0);
      return {
        kat: "lytteeksempler",
        tekst: lytteeksempelNavn(m.id, oppslag.artister) || "Lytteeksempel",
        detalj: fra ? `fra ${fra}` : "",
      };
    }
    case "sjanger": case "undersjanger":
      return { kat: "sjangre", tekst: m.id || "(uten navn)" };
    case "historie":
      return m.id ? { kat: "sjangre", tekst: `Historien om ${m.id}` }
        : { kat: "oversikter", tekst: "Sjangerhistoriene" };
    case "oversikt":
      return { kat: "oversikter", tekst: `Oversikt over ${m.id || "metasjangeren"}` };
    case "galleri":
      return { kat: "oversikter", tekst: `Artistgalleri: ${m.id || "sjangeren"}` };
    case "kobling": {
      const [fra, til] = String(m.id || "").split("__");
      const navn = (id) => oppslag.nodeNavn?.(id) || id || "?";
      return { kat: "sjangre", tekst: `${navn(fra)} → ${navn(til)}` };
    }
    case "tiår": {
      // Fanene (v6.07): teknologi, samfunn, musikk. Uten modus = samfunn.
      const fane = m.modus === "tech" ? "teknologi" : m.modus === "musikk" ? "musikk" : "samfunn";
      const aar = Number(m.id);
      return {
        kat: "tiaar", tekst: `${m.id}-tallet`, detalj: fane,
        // Tiårene i tidsrekkefølge, og fanene i fanerekkefølgen innenfor tiåret.
        sort: (Number.isFinite(aar) ? aar : 9999) * 3 + ({ teknologi: 0, samfunn: 1, musikk: 2 })[fane],
      };
    }
    case "tech": {
      const t = (oppslag.tech || []).find((x) => x.id === m.id);
      return t ? { kat: "teknologi", tekst: t.name } : null;
    }
    case "teknologi":
      return { kat: "teknologi", tekst: m.id ? `Teknologi: ${m.id}` : "Teknologioversikten" };
    case "instrument":
      return { kat: "instrumenter", tekst: m.id || "Instrumentene" };
    case "varmekart":
      return { kat: "oversikter", tekst: m.id ? `Varmekartet: ${m.id}` : "Varmekartet" };
    case "side":
      return { kat: "oversikter", tekst: SIDE_NAVN[m.id] || "Slik bruker du appen" };
    // Slides (v7.06) er lærerens private sider og står aldri på oversikten
    // (den vises også for studenter og på lerretet).
    case "slide":
      return null;
    // En quiz (v7.67) er også lærerens, til den er åpnet for studentene (v7.68).
    case "quiz": {
      const navn = oppslag.quizNavn?.(m.id);
      return navn ? { kat: "quizer", tekst: navn } : null;
    }
    // Plateselskapene (v6.37) står blant oversiktene, med navnet fra lista.
    case "plateselskap":
      return { kat: "oversikter", tekst: `Plateselskap: ${finnSelskapId(m.id)?.navn || m.id || "?"}` };
    default:
      return { kat: "oversikter", tekst: VISNING_NAVN[m.hva] || m.hva };
  }
}

// Planens stopp gruppert for oversiktskortet. `oppslag` gir navnene:
// { artister, tech, nodeNavn(id) }. Hvert mål står én gang (samme kort i
// samme modus to ganger i planen er ett punkt), og `stopp` er indeksen til
// FØRSTE forekomst i planen, så et klikk kan hoppe dit. Innenfor en kategori
// sorteres alfabetisk (tiårene i tidsrekkefølge). Tomme kategorier utelates.
export function planOversikt(stopp, oppslag = {}) {
  const grupper = new Map(OVERSIKT_KATEGORIER.map((k) => [k.id, []]));
  // Nøkkel → punktet: et mål som står flere ganger, er ett punkt, men husker
  // alle plassene sine (stoppene), så «gått gjennom» gjelder hvilken som helst
  // av dem (v6.80).
  const sett = new Map();
  (Array.isArray(stopp) ? stopp : []).forEach((s, i) => {
    const m = parseVisVerdi(s?.vis);
    if (!m) return;
    // Tiårets samfunnsvisning har to skrivemåter (uten modus og «society»).
    const modus = m.hva === "tiår" ? (["tech", "musikk"].includes(m.modus) ? m.modus : "") : (m.modus || "");
    const nokkel = [m.hva, m.id || "", modus, m.ekstra || ""].join(":");
    if (sett.has(nokkel)) { sett.get(nokkel).stoppene.push(i); return; }
    const p = oversiktPunkt(m, oppslag);
    if (!p) return;
    const punkt = { tekst: p.tekst, detalj: p.detalj || "", stopp: i, stoppene: [i], sort: p.sort };
    sett.set(nokkel, punkt);
    grupper.get(p.kat).push(punkt);
  });
  return OVERSIKT_KATEGORIER
    .map((k) => ({
      ...k,
      punkter: grupper.get(k.id)
        .sort((a, b) => (a.sort != null && b.sort != null
          ? a.sort - b.sort
          : a.tekst.localeCompare(b.tekst, "nb")))
        .map(({ sort: _s, ...rest }) => rest),
    }))
    .filter((k) => k.punkter.length);
}

// Hvor langt visningen har kommet, for et punkt i oversikten (v6.80,
// brukerønske 2026-10-12): «naa» når et av stoppene er det som vises,
// «besokt» når et av dem er vist før i visningen, ellers "". `besokt` er
// stoppenes plasser i planen (0-basert), `naa` plassen som vises (eller null).
export function oversiktStatus(stoppene, besokt, naa) {
  const liste = Array.isArray(stoppene) ? stoppene : [];
  if (naa != null && liste.includes(naa)) return "naa";
  const sett = besokt instanceof Set ? besokt : new Set(besokt || []);
  return liste.some((i) => sett.has(i)) ? "besokt" : "";
}

// ----------------------------------------------------------------------------
//  «Legg til her» (v5.37, brukerkrav 2026-09-18): en innskytelse midt i
//  fremvisningen, søkt opp som avstikker, settes inn i kjøreplanen der man
//  står. Kjernen er ren og testbar; lagringen bor i plan-meny.js og knappen
//  i verktøylinja (presentasjon.js).
// ----------------------------------------------------------------------------

// Plassen i planens stoppliste et nytt stopp skal inn på, sett fra posisjon
// `pos`: rett etter gjeldende stopp, først i planen fra oversikten, og sist
// fra oppsummeringen. Den nye posisjonen i avspillingen blir indeks + 1.
export function innsettingsIndeks(pos, antall) {
  const n = Math.max(0, Math.trunc(Number(antall) || 0));
  return Math.min(planPosisjon(pos, n).pos, n);
}

// Stopp som er lagt til planen et annet sted mens editoren sto åpen (v7.03,
// audit v5.93 funn 5): «Bygg på», plussknappen eller tasten + fra et kort som
// er åpnet med «Vis». Editoren lagrer hele lista, så uten dette forsvant de
// uten varsel. `grunnlag` er stoppene (vis) planen hadde da kladden ble tatt,
// `naa` planens stopp nå, `kladd` editorens stopp. Et stopp regnes som nytt
// når det verken var der fra før eller står i kladden.
export function stoppLagtTilSiden(grunnlag, naa, kladd) {
  const kjent = new Set([...(grunnlag || []), ...(kladd || []).map((s) => s?.vis)]);
  const ut = [];
  for (const s of naa || []) {
    if (!s?.vis || kjent.has(s.vis)) continue;
    kjent.add(s.vis);
    ut.push({ ...s });
  }
  return ut;
}

// Planene med `stopp` satt inn i planen `planId` på plass `indeks` (klemmes
// til lista). Nye objekter, inndata røres ikke, så avspillerens egen kopi og
// state-snapshotet aldri endres i det stille. Kaster når planen er borte.
export function medStoppSattInn(planer, planId, indeks, stopp) {
  const plan = planer?.[planId];
  if (!plan) throw new Error("Kjøreplanen finnes ikke lenger.");
  const i = Math.min(Math.max(0, Math.trunc(Number(indeks) || 0)), plan.stopp.length);
  return {
    ...planer,
    [planId]: { ...plan, stopp: [...plan.stopp.slice(0, i), stopp, ...plan.stopp.slice(i)] },
  };
}

// Ett stopp med nytt nivå og/eller nye unntak (v5.74, «Husk visningen på
// dette stoppet» i tannhjulpanelet). Samme form som medStoppSattInn: nye
// objekter, inndata røres ikke. `endring` kan ha `nivaa` (1–3, ellers fjernes
// det) og `unntak` (objekt; tomt objekt fjerner unntakene). Felt som ikke
// står i endringen, beholdes. Kaster når planen eller stoppet er borte.
export function medStoppOppdatert(planer, planId, indeks, endring = {}) {
  const plan = planer?.[planId];
  if (!plan) throw new Error("Kjøreplanen finnes ikke lenger.");
  const i = Math.trunc(Number(indeks));
  if (!(i >= 0 && i < plan.stopp.length)) throw new Error("Stoppet finnes ikke i planen.");
  const gammel = plan.stopp[i];
  const nytt = { vis: gammel.vis };
  const n = Number("nivaa" in endring ? endring.nivaa : gammel.nivaa);
  if (n >= 1 && n <= 3) nytt.nivaa = Math.round(n);
  const u = "unntak" in endring ? endring.unntak : gammel.unntak;
  if (u && typeof u === "object" && !Array.isArray(u) && Object.keys(u).length) nytt.unntak = { ...u };
  return {
    ...planer,
    [planId]: { ...plan, stopp: plan.stopp.map((s, k) => (k === i ? nytt : s)) },
  };
}

// ----------------------------------------------------------------------------
//  Samleøktas lagring (v5.43, audit v5.42 funn 1 og 3). Økta skriver ikke for
//  hvert kort, og den skriver aldri en egen kopi av planen. Den husker bare
//  sine HANDLINGER som planen ennå ikke viser:
//    { t: "legg", vis }          nytt stopp sist
//    { t: "erstatt", fra, til }  siste stopp med målet `fra` blir `til`
//                                (erstatningsregelen: åpning, så valg)
//    { t: "fjern", vis }         siste stopp med målet `vis` fjernes (Angre)
//  Hver skriving er den FERSKE planen i state med handlingene lagt oppå, så
//  redigeringer og tillegg gjort andre steder står. Skrivingen stempler
//  planen med øktas merke (plan.samle[øktId] = løpenummer). Firestores lokale
//  visning er alltid «serveren + det som er i kø», så merket i state sier
//  nøyaktig hvilke av øktas skrivinger planen inneholder: også på en ny side
//  (skrivinger som forsvant med forrige side) og etter at en avvist skriving
//  er rullet tilbake. Det den ikke inneholder, sendes på nytt.
// ----------------------------------------------------------------------------

function sisteMed(liste, vis) {
  for (let i = liste.length - 1; i >= 0; i--) if (liste[i].vis === vis) return i;
  return -1;
}

// Handlingene lagt oppå en stoppliste. Ny liste; inndata røres ikke. En
// handling som peker på et stopp som ikke finnes lenger (fjernet i editoren
// imens), gjør det nærmeste: erstatt legger til, fjern gjør ingenting.
export function brukSamleOps(stopp, ops) {
  const ut = (stopp || []).map((s) => ({ ...s }));
  for (const op of ops || []) {
    if (op.t === "legg") ut.push({ vis: op.vis });
    else if (op.t === "erstatt") {
      const i = sisteMed(ut, op.fra);
      if (i >= 0) ut[i] = { vis: op.til };
      else ut.push({ vis: op.til });
    } else if (op.t === "fjern") {
      const i = sisteMed(ut, op.vis);
      if (i >= 0) ut.splice(i, 1);
    }
  }
  return ut;
}

// Vasker handlinger lest tilbake fra sessionStorage.
export function normaliserSamleOps(raa) {
  const ok = (v) => typeof v === "string" && v.length > 0;
  return (Array.isArray(raa) ? raa : []).filter((op) => op && (
    (op.t === "legg" && ok(op.vis)) || (op.t === "fjern" && ok(op.vis))
    || (op.t === "erstatt" && ok(op.fra) && ok(op.til))
  )).map((op) => (op.t === "erstatt" ? { t: op.t, fra: op.fra, til: op.til } : { t: op.t, vis: op.vis }));
}

// Hvor langt planen har kommet med øktas skrivinger (løpenummeret i merket),
// 0 når planen ikke har økta i merket (eller ikke finnes).
export function samleMerke(plan, øktId) {
  const n = plan?.samle?.[øktId];
  return Number.isInteger(n) && n > 0 ? n : 0;
}

// Skrivingene planen ikke viser, eldste først: ikke speilet ennå, avvist og
// rullet tilbake, eller tapt med forrige side.
export function samleVentende(sendt, merke) {
  return (sendt || []).filter((b) => b.n > merke);
}

// ----------------------------------------------------------------------------
//  Sidehistorikken (v5.95, brukerønske 2026-10-01): ← og → i visningsmodus
//  går til forrige og neste side som er vist, som nettleserens tilbake og
//  fram. En «side» er målet (vis-verdien) til kortet som står øverst. Rene
//  funksjoner; presentasjon.js registrerer sidene og åpner målene.
//  Tilstanden er { liste, idx }: sidene i rekkefølge og hvor man står.
// ----------------------------------------------------------------------------
export const HISTORIKK_MAKS = 100;
export const TOM_HISTORIKK = Object.freeze({ liste: [], idx: -1 });

// Teller som en side? Ikke tomt lerret, og ikke lytteeksempelet: spilleren
// ligger oppå et kort og endrer målet sitt når køen går videre.
export function erHistorikkSide(vis) {
  return typeof vis === "string" && vis !== "" && !vis.startsWith("yt:");
}

// Et lytteeksempel som er et eget stopp i kjøreplanen, er likevel en side
// (v7.49, brukerønske 2026-11-19): da spilles det igjen når læreren går
// tilbake med ← fra kortet etter. Før ble det hoppet over, og ← fra videoen
// gikk to kort tilbake. Et lytteeksempel spilt oppå et kort er fortsatt ingen side.
const erYtVis = (vis) => typeof vis === "string" && /^yt:[^:]/.test(vis);
export function erPlanVideo(vis, planStopp) {
  return erYtVis(vis) && Array.isArray(planStopp) && planStopp.some((s) => s?.vis === vis);
}

// En side vises. Samme side som nå: ingenting. Siden rett bak eller rett
// foran (← på kortet lukker det øverste og viser det under, eller kortet
// åpnes igjen): flytt dit og behold resten. Ellers: ny side, og det som lå
// foran forkastes, som i nettleseren.
// `planStopp`: stoppene i kjøreplanen som spilles. Et lytteeksempel som er et
// av dem, er en side (erPlanVideo).
export function historikkBesok(h, vis, { planStopp = null } = {}) {
  if (!erHistorikkSide(vis) && !erPlanVideo(vis, planStopp)) return h;
  const { liste, idx } = h || TOM_HISTORIKK;
  if (liste[idx] === vis) return h;
  if (idx > 0 && liste[idx - 1] === vis) return { liste, idx: idx - 1 };
  if (idx + 1 < liste.length && liste[idx + 1] === vis) return { liste, idx: idx + 1 };
  const ny = [...liste.slice(0, idx + 1), vis].slice(-HISTORIKK_MAKS);
  return { liste: ny, idx: ny.length - 1 };
}

// Ett steg tilbake (-1) eller fram (+1): ny tilstand og siden som skal
// åpnes, eller null ved enden.
export function historikkSteg(h, retning) {
  const { liste, idx } = h || TOM_HISTORIKK;
  const ny = idx + retning;
  if (ny < 0 || ny >= liste.length) return null;
  return { h: { liste, idx: ny }, vis: liste[ny] };
}

// ← (v7.49): står noe øverst som ikke er siden historikken står på, for
// eksempel et lytteeksempel spilt oppå kortet, går ← til den siden i stedet
// for til siden før den (da ble kortet under videoen hoppet over). Samme
// video med en annen starttid er samme side. Uten noe øverst (oversikten,
// søket): ett steg tilbake som før.
const ytId = (vis) => (erYtVis(vis) ? vis.split(":")[1] : null);
const sammeSide = (a, b) => a === b || (!!ytId(a) && ytId(a) === ytId(b));
export function historikkTilbake(h, vist) {
  const { liste, idx } = h || TOM_HISTORIKK;
  const her = liste[idx];
  if (typeof vist === "string" && vist !== "" && her && !sammeSide(vist, her)) return { h: { liste, idx }, vis: her };
  return historikkSteg(h, -1);
}

// Lest tilbake fra sessionStorage: alt som ikke ser riktig ut, blir tomt.
export function normaliserHistorikk(raa) {
  // Lytteeksemplene i lista er stopp i en kjøreplan (bare de registreres).
  const liste = Array.isArray(raa?.liste) ? raa.liste.filter((v) => erHistorikkSide(v) || erYtVis(v)).slice(-HISTORIKK_MAKS) : [];
  const idx = Number.isInteger(raa?.idx) ? Math.min(Math.max(raa.idx, -1), liste.length - 1) : liste.length - 1;
  return { liste, idx: liste.length ? Math.max(idx, 0) : -1 };
}

// ----------------------------------------------------------------------------
//  Hurtigtaster (v5.38, brukerens utvalg 2026-09-18). Tastekartet er rene
//  funksjoner, så testene kan låse det: tastetrykk + situasjon inn,
//  handlingens navn ut (eller null). Vaktene bor HER, så ingen tast kan
//  slippe gjennom mens læreren skriver i et felt eller holder en
//  modifikator (Ctrl/Cmd/Alt tilhører nettleseren og operativsystemet).
// ----------------------------------------------------------------------------

// Visningsmodus. `plan`: en kjøreplan spilles; `iSkrivefelt`: fokus står i
// et felt der tastene er tekst.
// `video`: lytteeksempelet ligger øverst (mellomrom og K spiller og pauser,
// så læreren ikke må klikke i videoen; audit v5.42 funn 10).
export function presTast(e, { plan = false, iSkrivefelt = false, tomtFelt = false, video = false } = {}) {
  if (!e || e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = String(e.key || "");
  // Presentasjonsklikkernes blataster tas alltid, også fra et skrivefelt.
  if (plan && k === "PageDown") return "neste";
  if (plan && k === "PageUp") return "forrige";
  // Venstre og høyre pil også fra et TOMT tekst- eller søkefelt (v6.56): en
  // liste som åpnes, gir søkefeltet sitt fokus, og da gjorde pilene ingenting.
  if (iSkrivefelt && tomtFelt && k === "ArrowLeft") return "sideTilbake";
  if (iSkrivefelt && tomtFelt && k === "ArrowRight") return "sideFram";
  if (iSkrivefelt) return null;
  // Pilene (v5.95, brukerønske 2026-10-01): opp og ned blar i kjøreplanens
  // stopp, venstre og høyre i sidene som er vist (som nettleserens tilbake
  // og fram), også i fri visning. Uten plan scroller opp og ned som før.
  // Fra v6.49 (brukerønske 2026-10-06) går venstre og høyre til forrige og
  // neste STOPP når det ikke finnes noen side å gå til (presentasjon.js).
  if (plan) {
    if (k === "ArrowUp") return "neste";
    if (k === "ArrowDown") return "forrige";
    if (k === "Home") return "oversikt";
    if (k === "End") return "oppsummering";
  }
  if (k === "ArrowLeft") return "sideTilbake";
  if (k === "ArrowRight") return "sideFram";
  if (k === "1" || k === "2" || k === "3") return `nivaa${k}`;
  // Av/på-tastene skal ikke blinke fram og tilbake når de holdes inne.
  if (e.repeat) return null;
  if (plan && (k === "t" || k === "T")) return "tilStoppet";
  // O (v6.72, brukerønske 2026-10-11): oversikten over planen vises oppå
  // stoppet, uten å flytte posisjonen. Samme tast lukker den igjen.
  if (plan && (k === "o" || k === "O")) return "kikkOversikt";
  if (plan && k === "+") return "leggTil";
  if (k === "f" || k === "F") return "fullskjerm";
  if (k === "a" || k === "A") return "skala";
  // «.» er det mange presentasjonsklikkere sender fra svart-skjerm-knappen.
  if (k === "b" || k === "B" || k === ".") return "svart";
  if (k === "?") return "hjelp";
  // Innstillingene (tannhjulet) og Avslutt (v6.49, brukerønske 2026-10-06).
  if (k === ",") return "innstillinger";
  // Private notater (v6.50): bare i lærerens eget vindu, aldri på lerretet.
  if (k === "p" || k === "P") return "notater";
  // Å: rett til redigering av notatet til kortet som vises (v6.51).
  if (k === "å" || k === "Å") return "notatRediger";
  if (k === "x" || k === "X") return "avslutt";
  // R (v6.72): rask påminnelse som bare gjelder denne visningen.
  if (k === "r" || k === "R") return "paminnelse";
  // Navn fra timen (v5.82): lærerens notatliste. Handlingen gis alltid;
  // presentasjon.js gjør ingenting med den utenfor en lærerøkt.
  if (k === "n" || k === "N") return "timeliste";
  // Menyen nede til høyre av og på (v5.93, brukerønske 2026-09-29). Tastene
  // lyttes på dokumentet, så de virker like godt når menyen er skjult.
  if (k === "m" || k === "M") return "meny";
  if (video && (k === " " || k === "k" || k === "K")) return "spill";
  return null;
}

// Samleøkta (planleggingsmodus): + legger kortet øverst til, Ctrl/Cmd+Z
// angrer siste stopp. Utenfor skrivefelt: der er begge tekstens egne.
export function samleTast(e, { iSkrivefelt = false } = {}) {
  // Ingen gjentakelse, heller ikke for Angre: en holdt Cmd+Z fjernet 10–30
  // stopp på et halvt sekund (audit v5.42 funn 27).
  if (!e || e.altKey || iSkrivefelt || e.repeat) return null;
  const k = String(e.key || "");
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (k === "z" || k === "Z")) return "angre";
  if (e.ctrlKey || e.metaKey) return null;
  if (k === "+") return "leggTil";
  return null;
}

// Oversikten tasten ? viser i visningsmodus. `plan`: gruppa vises bare når
// en kjøreplan spilles; `laerer`: raden vises bare i lærerøkter.
export const PRES_TASTER = [
  { gruppe: "Kjøreplan", plan: true, rader: [
    { taster: ["↑", "PageDown"], hva: "Neste stopp" },
    { taster: ["↓", "PageUp"], hva: "Forrige stopp" },
    { taster: ["Home"], hva: "Til oversikten" },
    { taster: ["End"], hva: "Til oppsummeringen" },
    { taster: ["O"], hva: "Vis oversikten med det dere har gått gjennom, uten å forlate stoppet (O igjen eller Esc lukker)" },
    { taster: ["T"], hva: "Tilbake til stoppet etter en avstikker" },
    { taster: ["+"], hva: "Legg kortet du viser inn i kjøreplanen her", laerer: true },
  ] },
  { gruppe: "Visning", rader: [
    { taster: ["←"], hva: "Forrige side du har vist, ellers forrige stopp" },
    { taster: ["→"], hva: "Neste side du har vist (etter ←), ellers neste stopp" },
    { taster: ["1", "2", "3"], hva: "Detaljnivå" },
    { taster: ["A"], hva: "Tekststørrelse: A, A+, A++" },
    { taster: ["F"], hva: "Fullskjerm av og på" },
    { taster: ["B", "."], hva: "Svart skjerm, samme tast tilbake" },
    { taster: ["M"], hva: "Vis eller skjul menyen nede til høyre (tastene virker uansett)" },
    { taster: [","], hva: "Innstillinger" },
    { taster: ["R"], hva: "Ny påminnelse i denne visningen (om noen minutter eller på et klokkeslett)" },
    { taster: ["X"], hva: "Avslutt visningen" },
    { taster: ["Mellomrom", "K"], hva: "Spill av eller pause lytteeksempelet" },
  ] },
  { gruppe: "Ellers", rader: [
    { taster: ["S"], hva: "Søk" },
    { taster: ["L"], hva: "Lytt: spill det første lytteeksempelet til artisten som vises" },
    { taster: ["N"], hva: "Navn fra timen: noter en artist som kom opp, og hvem som foreslo den", laerer: true },
    { taster: ["P"], hva: "Private notater for kortet som vises (bare på din skjerm)", laerer: true },
    { taster: ["Å"], hva: "Rediger de private notatene til kortet som vises", laerer: true },
    { taster: ["Esc"], hva: "Lukk øverste kort" },
    { taster: ["?"], hva: "Vis eller skjul hurtigtastene" },
  ] },
];


// ----------------------------------------------------------------------------
//  Artistkortets lerret (v5.40, brukerens oppsett 2026-09-19): hvor hver
//  seksjon står når kortet vises. «topp» = innflytelseslinja over hele
//  bredden; «hoyre» = bildet (med levetiden under) og de beslektede
//  artistene under det; «venstre» = resten, i rekkefølge. Ukjente (nye)
//  seksjoner havner i tekstspalta, der de gjør minst skade. DOM-flyttingen
//  bor i js/visning/pres-artist.js.
// ----------------------------------------------------------------------------
export function artistPlassering(sekt) {
  if (sekt === "stripe") return "topp";
  if (sekt === "bilde" || sekt === "beslektede") return "hoyre";
  return "venstre";
}

// ----------------------------------------------------------------------------
//  Sjangerkortets lerret (v5.89, brukerønske 2026-09-29): varmestripa øverst
//  over hele bredden, artistene i sjangeren (navnelista) i en egen spalte til
//  høyre, og resten (punkter eller beskrivelse, «Hør etter», slektskap) til
//  venstre. Epokelinja står under stripa som bildetekst (v5.91), så punktene
//  og «Artister»-overskriften begynner på samme linje. DOM-flyttingen bor i
//  js/visning/pres-sjanger.js.
// ----------------------------------------------------------------------------
export function sjangerPlassering(sekt) {
  if (sekt === "stripe" || sekt === "era") return "topp";
  if (sekt === "artister") return "hoyre";
  return "venstre";
}

// ---------------------------------------------------------------------------
//  TIMENE (v6.10, strukturgjennomgangen U1)
// ---------------------------------------------------------------------------
// Det læreren viste i en visning, i rekkefølge, som stopp i en time. Hvert mål
// én gang (første gang det ble vist), INGEN grense på antallet (brukerkrav
// 2026-10-03: en time kan fort passere 30 kort). Ugyldige verdier faller bort.
export function timeStopp(logg) {
  const sett = new Set();
  const ut = [];
  for (const vis of Array.isArray(logg) ? logg : []) {
    if (typeof vis !== "string" || !parseVisVerdi(vis) || sett.has(vis)) continue;
    sett.add(vis);
    ut.push({ vis });
  }
  return ut;
}

// De delte timene, nyeste først (dato, så laget), for «Fra timene».
export function delteTimer(planer) {
  return Object.entries(planer || {})
    .filter(([, p]) => p && p.delt === true && Array.isArray(p.stopp) && p.stopp.length)
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => String(b.dato || "").localeCompare(String(a.dato || "")) || String(b.laget || "").localeCompare(String(a.laget || "")));
}

// ----------------------------------------------------------------------------
//  Lerret på annen skjerm og private notater (v6.50, brukerbestilling
//  2026-10-07). Lærerens vindu er styringen, og et eget lerretvindu på
//  prosjektoren følger det over en BroadcastChannel (js/visning/lerret.js).
//  Avgjørelsene som kan tas uten DOM, bor her og testes.
// ----------------------------------------------------------------------------

export const LERRET_KANAL = "pensum-lerret";

// Lærerens egne verktøy, som aldri vises på lerretet: «Navn fra timen» har
// studentenes fornavn, kjøreplan-editoren og tastoversikten er styring.
// Dialoger uten id (spørsmål og bekreftelser) holdes også utenfor. Fra v7.01
// også innstillingene (de viser lærerkontoen) og lærerhåndboken.
export const LERRET_PRIVAT = new Set(["modal-timeliste", "modal-pres-taster", "modal-visning", "modal-vk-edit", "modal-proposal", "modal-settings", "modal-laerer-handbok"]);

// Notatene følger kortet: artist, sjanger, innovasjon og tiår. Nøkkelen er
// dokument-id-en i notater-samlingen. Tiåret har ett notat for begge fanene,
// og id-en kodes, så en skråstrek i et sjangernavn ikke lager en understi.
export const NOTAT_TYPER = ["artist", "sjanger", "tech", "tiår"];

export function notatNokkel(vis) {
  const m = parseVisVerdi(vis);
  if (!m || !NOTAT_TYPER.includes(m.hva) || !m.id) return null;
  return `${m.hva}:${encodeURIComponent(m.id)}`;
}

// Hva lerretet må gjøre for at kortstabelen skal bli lik styringens. Begge
// lister står nederst først. Et kort med mål ({ vis }) åpnes av lerretet
// selv; et kort uten mål ({ id, hash }) vises som en kopi av styringens HTML
// (søket, artistlistene, kjøreplanens oversikt). Felles bunn beholdes, og
// lerretet lukker det som ligger over og åpner neste kort, ett om gangen,
// så rekkefølgen blir riktig også når et kort må vente på dataene sine.
export function lerretAvstem(naa, maal) {
  const a = Array.isArray(naa) ? naa : [];
  const b = Array.isArray(maal) ? maal : [];
  const lik = (x, y) => (x?.vis || y?.vis ? !!x?.vis && x.vis === y?.vis : !!x?.id && x.id === y?.id);
  let k = 0;
  while (k < a.length && k < b.length && lik(a[k], b[k])) k++;
  const oppdater = [];
  for (let i = 0; i < k; i++) if (!b[i].vis && a[i].hash !== b[i].hash) oppdater.push(i);
  return {
    lukk: a.length - k,
    aapne: k < b.length ? b[k] : null,
    oppdater,
    ferdig: a.length === k && b.length === k && !oppdater.length,
  };
}

// Taster som trykkes i lerretvinduet: F er lerretets egen fullskjerm, alt
// annet sendes til styringen (en klikker kobler seg til vinduet som har
// fokus, og det kan være lerretet etter at læreren klikket der for å få
// fullskjerm). Modifikatorer tilhører nettleseren.
export function lerretTast(e) {
  if (!e || e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = String(e.key || "");
  if (k === "f" || k === "F") return "full";
  if (!k || k === "Shift" || k === "Control" || k === "Alt" || k === "Meta") return null;
  return "send";
}

// Hva lerretets spiller skal gjøre for å følge styringens. `leder` og
// `egen`: { tilstand, tid } der tilstand er YouTubes (1 spiller, 2 pause,
// 3 bufrer, 0 ferdig); `leder.spolt` er satt når læreren spolte. Tiden
// rettes bare da, og bare når forskjellen er tydelig: starter styringens
// video et par sekunder etter lerretets, skal ikke lyden på lerretet hoppe
// tilbake for å vente på den.
export function ytFolg(leder, egen) {
  if (!leder || !egen) return { spol: null, handling: null };
  const spiller = (t) => t === 1 || t === 3;
  const spol = leder.spolt && Number.isFinite(leder.tid) && Number.isFinite(egen.tid) && Math.abs(leder.tid - egen.tid) > 2 ? leder.tid : null;
  let handling = null;
  if (leder.tilstand === 2 && spiller(egen.tilstand)) handling = "pause";
  else if (spiller(leder.tilstand) && !spiller(egen.tilstand) && egen.tilstand !== 0) handling = "spill";
  return { spol, handling };
}

// Utsnittet i slektstreet (v6.52): styringens kamera (gx-camera.js setter
// transform="translate(tx,ty) scale(sc)" på #gx-cam) som midtpunkt og synlig
// bredde i treets egne koordinater. Lerretet har en annen skjermstørrelse, så
// det er utsnittet som speiles, ikke pikslene: samme midtpunkt og samme bredde
// av treet, uansett hvor stor scenen er. null når noe mangler.
export function treUtsnitt(transform, sw, sh) {
  const m = String(transform || "").match(/translate\(\s*(-?[\d.e+-]+)[ ,]+(-?[\d.e+-]+)\s*\)\s*scale\(\s*(-?[\d.e+-]+)\s*\)/);
  if (!m || !(sw > 0) || !(sh > 0)) return null;
  const tx = Number(m[1]), ty = Number(m[2]), sc = Number(m[3]);
  if (![tx, ty, sc].every(Number.isFinite) || sc <= 0) return null;
  const rund = (x) => Math.round(x * 10) / 10;
  return { cx: rund((sw / 2 - tx) / sc), cy: rund((sh / 2 - ty) / sc), bredde: rund(sw / sc) };
}

// Motsatt vei, for lerretets egen scene: transform-verdien som viser utsnittet.
export function treTransform(u, sw, sh) {
  if (!u || !(u.bredde > 0) || !(sw > 0) || !(sh > 0)) return null;
  const sc = sw / u.bredde;
  const tx = sw / 2 - u.cx * sc, ty = sh / 2 - u.cy * sc;
  const f = (x) => Math.round(x * 1000) / 1000;
  return `translate(${f(tx)},${f(ty)}) scale(${f(sc)})`;
}

// ----------------------------------------------------------------------------
//  Påminnelser i en kjøreplan (v6.70, brukerbestilling 2026-10-11)
// ----------------------------------------------------------------------------
//  En påminnelse dukker opp som et kort i lærerens vindu, enten et visst antall
//  minutter etter at planen ble startet («etter») eller på et klokkeslett
//  («klokka»), og blir stående til læreren lukker den. Med «lerret» vises den
//  også på lerretet. Lista lagres i samlingen notater (bare læreren kan lese
//  den) under paminnelseNokkel(planId), som JSON i feltet tekst; det holder
//  reglene for notater uendret (tekst, høyst 10 000 tegn).

export const PAMINNELSE_MAKS = 20;
export const PAMINNELSE_TEKST_MAKS = 1000;
export const paminnelseNokkel = (planId) => `paminnelser:${planId}`;

const KL = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Én ren påminnelse, eller null når den ikke kan brukes.
function rensEn(p, i) {
  if (!p || typeof p !== "object") return null;
  const tekst = String(p.tekst || "").trim().slice(0, PAMINNELSE_TEKST_MAKS);
  if (!tekst) return null;
  const id = String(p.id || `p${i}`).slice(0, 40);
  const lerret = !!p.lerret;
  // Rask påminnelse (v6.72): et fast tidspunkt i ms, bare i sessionStorage.
  if (p.type === "naar") {
    const naar = Number(p.naar);
    if (!Number.isFinite(naar) || naar <= 0) return null;
    return { id, type: "naar", naar, tekst, lerret };
  }
  if (p.type === "klokka") {
    const kl = String(p.kl || "").trim();
    if (!KL.test(kl)) return null;
    return { id, type: "klokka", kl, tekst, lerret };
  }
  const min = Math.round(Number(p.min));
  if (!Number.isFinite(min) || min < 0 || min > 600) return null;
  return { id, type: "etter", min, tekst, lerret };
}

export function rensPaminnelser(liste) {
  if (!Array.isArray(liste)) return [];
  const sett = new Set();
  const ut = [];
  liste.forEach((p, i) => {
    const r = rensEn(p, i);
    if (!r || sett.has(r.id)) return;
    sett.add(r.id);
    ut.push(r);
  });
  return ut.slice(0, PAMINNELSE_MAKS);
}

export function lesPaminnelser(tekst) {
  try { return rensPaminnelser(JSON.parse(tekst || "[]")); } catch (e) { return []; }
}

// Reglene for notater tillater høyst 10 000 tegn i tekst. Editoren sier fra
// før lagring når lista blir for lang (mange lange påminnelser).
export const PAMINNELSE_LAGRING_MAKS = 10000;
export const paminnelserForLange = (liste) => skrivPaminnelser(liste).length > PAMINNELSE_LAGRING_MAKS;

// Tom liste blir tom tekst, så lagreNotat sletter dokumentet.
export function skrivPaminnelser(liste) {
  const rene = rensPaminnelser(liste);
  return rene.length ? JSON.stringify(rene) : "";
}

// Tidspunktet påminnelsen forfaller (ms), regnet fra planens start. Et
// klokkeslett gjelder starttidens dag og bare FRA starten: en påminnelse
// kl. 10.15 i en visning som startet 10.20, kommer ikke.
export function paminnelseTid(p, startMs) {
  if (!p) return null;
  if (p.type === "naar") return Number.isFinite(p.naar) ? p.naar : null;
  if (!Number.isFinite(startMs)) return null;
  if (p.type === "etter") return startMs + p.min * 60000;
  const m = KL.exec(p.kl || "");
  if (!m) return null;
  const d = new Date(startMs);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  const t = d.getTime();
  return t >= startMs ? t : null;
}

// Påminnelsene som skal fram nå: forfalt, og ikke vist før i denne visningen.
// I tidsrekkefølge.
export function forfalnePaminnelser(liste, startMs, naaMs, vist = []) {
  const allerede = new Set(vist);
  return rensPaminnelser(liste)
    .map((p) => ({ p, t: paminnelseTid(p, startMs) }))
    .filter(({ p, t }) => t != null && t <= naaMs && !allerede.has(p.id))
    .sort((a, b) => a.t - b.t)
    .map(({ p }) => p);
}

const toSiffer = (n) => String(n).padStart(2, "0");
const klokkeTekst = (ms) => { const d = new Date(ms); return `${toSiffer(d.getHours())}.${toSiffer(d.getMinutes())}`; };

export function paminnelseEtikett(p) {
  if (!p) return "";
  if (p.type === "naar") return `Kl. ${klokkeTekst(p.naar)}`;
  return p.type === "klokka" ? `Kl. ${p.kl.replace(":", ".")}` : `${p.min} min etter start`;
}

// ----------------------------------------------------------------------------
//  Raske påminnelser (v6.72) med tidsknapper (v6.74, brukerønske 2026-10-11)
// ----------------------------------------------------------------------------
//  En rask påminnelse (tasten R) gjelder bare visningen som går: «om N
//  minutter» eller «kl. HH:MM», gjort om til et fast tidspunkt (type «naar»).
//  Tidsknappene (PAMINNELSE_PRESET_MIN og foerHeleTimen) fyller ut tiden.
//  FRI_PLAN er id-en fri visning bruker for starttiden og hva som er vist.
//  Den faste lista for fri visning (v6.72) er tatt bort igjen i v6.74:
//  tidsknappene erstatter den (brukervalg 2026-10-11). Planenes id-er
//  begynner med «plan-», så «fri» kan aldri kollidere med en plan.

export const FRI_PLAN = "fri";

// Knappene i panelet: hvert tiende og hvert femtende minutt, opp til 120
// (75 og 105 kom til i v6.77). Kvarterene (n % 15 === 0) får ramme i
// aksentfargen i panelet.
export const PAMINNELSE_PRESET_MIN = [10, 15, 20, 30, 40, 45, 50, 60, 70, 75, 80, 90, 100, 105, 110, 120];

// De to knappene øverst: `minFoer` minutter før førstkommende hele time (kl.
// 10.17 gir 10.58), og samme tid timen etter (11.58). Har tidspunktet alt
// passert (kl. 10.59), er det neste time som gjelder. Tidspunkt i ms.
// Teksten de to knappene legger rett inn, uten skjema (v6.75, brukerønske
// 2026-10-11): den første er pausen, den andre slutten på timen.
export const HEL_TIME_TEKST = ["Pause om 2 minutter", "Timen er over om 2 minutter"];

export function foerHeleTimen(naaMs, minFoer = 2) {
  const d = new Date(naaMs);
  d.setMinutes(60 - minFoer, 0, 0);
  let forste = d.getTime();
  if (forste <= naaMs) forste += 3600000;
  return [forste, forste + 3600000];
}
export const RASK_MAKS = 20;

// { p } med en ren påminnelse, eller { feil } med teksten læreren skal se.
export function raskPaminnelse({ type, min, kl, naar: tid, tekst, lerret } = {}, naaMs = Date.now()) {
  const t = String(tekst || "").trim().slice(0, PAMINNELSE_TEKST_MAKS);
  if (!t) return { feil: "Skriv hva som skal stå i påminnelsen." };
  let naar;
  if (type === "naar") {
    // Et ferdig tidspunkt (knappene «før hel time»): virker også over midnatt.
    naar = Math.round(Number(tid));
    if (!Number.isFinite(naar) || naar <= naaMs) return { feil: "Tidspunktet har alt passert." };
  } else if (type === "kl") {
    const m = KL.exec(String(kl || "").trim());
    if (!m) return { feil: "Skriv et klokkeslett, for eksempel 10:30." };
    const d = new Date(naaMs);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    naar = d.getTime();
    if (naar <= naaMs) return { feil: `Klokka ${m[1]}.${m[2]} har alt passert i dag.` };
  } else {
    const n = Number(min);
    if (!Number.isFinite(n) || n < 1 || n > 600) return { feil: "Skriv et antall minutter fra 1 til 600." };
    naar = naaMs + Math.round(n) * 60000;
  }
  return { p: { id: `r${naaMs.toString(36)}`, type: "naar", naar, tekst: t, lerret: !!lerret } };
}

// ----------------------------------------------------------------------------
//  Gjennomgang for studentene (v7.48, brukerbestilling 2026-11-19): en delt
//  time kan blas gjennom i visningen. Fra v7.49 startes den fra kortet bak
//  Visning-ikonet (js/visning/fra-timene.js). Lenka merker visningen som
//  gjennomgang, og da er lærerens verktøy borte, også når læreren selv bruker
//  den for å se det studentene ser. Avslutt går tilbake til kortet.
// ----------------------------------------------------------------------------

export const GJENNOMGANG_PARAM = "gjennomgang";

export function gjennomgangLenke(planId) {
  return `index.html?presentasjon=${encodeURIComponent(planId)}&${GJENNOMGANG_PARAM}=1`;
}

// Veien tilbake: forsiden med kortet bak Visning-ikonet åpent (?visning=1).
export const GJENNOMGANG_TILBAKE = "index.html?visning=1";

// Kan planen spilles i denne visningen? Samme regel som timevinduet
// (timeTilgjengelig, v6.23 Fable F6): læreren spiller alle planene, alle
// andre bare en delt time, og bare med «Fra timene» på. Før v7.48 spilte
// ?presentasjon=<id> hvilken som helst plan. «vent» så lenge innloggingen
// ikke er avklart: planen kan være lærerens egen.
export function planTilgang(plan, { laerer = false, authAvklart = true, fraTimene = false } = {}) {
  if (!plan) return "nei";
  if (laerer) return "ja";
  if (plan.delt === true && fraTimene) return "ja";
  return authAvklart ? "nei" : "vent";
}

// Neste stopp som ikke er en slide (lærerens private sider), fra plassen
// `fra` i planen, eller -1. For «neste: …» ved telleren når slidene hoppes over.
export function nesteUtenSlide(stopp, fra, erSlide) {
  const liste = Array.isArray(stopp) ? stopp : [];
  for (let i = Math.max(0, fra); i < liste.length; i++) {
    if (!erSlide(liste[i]?.vis)) return i;
  }
  return -1;
}

// Telleren når slidene hoppes over (v7.48): plassen blant stoppene som ikke
// er slides, og antallet av dem, så studenten ser «1/3» og ikke «1/4».
export function tellerUtenSlides(i, stopp, erSlide) {
  const liste = Array.isArray(stopp) ? stopp : [];
  const p = planPosisjon(i, liste.length);
  if (p.oversikt === "start") return "Oversikt";
  if (p.oversikt === "slutt") return "Oppsummering";
  const ekte = (s) => !erSlide(s?.vis);
  const antall = liste.filter(ekte).length;
  const nr = liste.slice(0, p.stopp + 1).filter(ekte).length;
  return `${Math.max(nr, 1)}/${antall}`;
}

// Antallet stopp i overskriften på oversikten, uten slidene når de hoppes over.
export function antallStopp(stopp, utenSlides, erSlide) {
  const liste = Array.isArray(stopp) ? stopp : [];
  return utenSlides ? liste.filter((s) => !erSlide(s?.vis)).length : liste.length;
}
