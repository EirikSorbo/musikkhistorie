// ============================================================================
//  DELT ÅPNER + ?vis=-RUTER (v5.22)
// ----------------------------------------------------------------------------
//  apneMaal er DET ENE stedet som kjenner inngangen til hver innholdstype.
//  Søket (explore-search.js), ?vis=-lenkene (ruteren under) og senere
//  kjøreplanen bruker samme dør — parallelle switcher har drevet fra
//  hverandre før (jf. audit v5.19 funn 1, 5 og 26).
//
//  Ruteren er snapshot-drevet, som applyPendingDeepLink i landing.js: målet
//  huskes til datagrunnlaget dets har landet, og åpnes så ÉN gang. Ingen
//  frister, ingen polling — sidene kaller provVisMaal fra snapshot-hookene.
// ============================================================================

import { onMainGenreClick, sjangerOpts } from "./explore-context.js";
import { opts, getState } from "../data/app-state.js";
import { showSubsjangerInfo } from "../ui/ui.js";
import { showEdgeInfo } from "../sjangre/genealogy.js";
import { openTechDetail, openTeknologi } from "./explore-tech.js";
import { openDecade } from "./explore-decade.js";
import { openRotter, openOmHistorie, openHistorier, openAppGuide, openKiErklaering, openLaererHandbok, openStoreBildet, openSjangerhimmel } from "./explore-innhold.js";
import { openInstrumenter, openPodkaster } from "./explore-instrument.js";
import { openVarmekart } from "./explore-varmekart.js";
import { openSjangerperioder } from "./explore-sjangerperioder.js";
import { openTidslinje } from "./explore-tidslinje.js";
import { openReferanser } from "./explore-referanser.js";
import { isGenreModelReady, onGenreModelChanged } from "../sjangre/genre-model.js";
import { parseVisVerdi } from "../felles/vis-lenke.js";
import { erLaerer } from "../ui/info-vindu.js";
import { ytWatchUrl, lytteeksempelNavn, normaliserPlaner } from "../visning/presentasjon-modell.js";
import { apneYtSpiller } from "../ui/yt-spiller.js";
import { openMetaOversikt } from "./explore-metaoversikt.js";
import { openArtistGalleri } from "./explore-visningssider.js";
import { openLytt } from "./explore-lytt.js";
import { openTime, timeTilgjengelig } from "./explore-timer.js";
import { openSlide } from "../visning/slide-kort.js";
import { finnSlide, slidesLastet, onSlidesEndret } from "../visning/slides-liste.js";
import { finnQuizPost, quizerLastet, onQuizerEndret } from "../quiz/quiz-liste.js";
import { finnApen } from "../quiz/apne-quizer.js";
import { apneSoloQuiz } from "../quiz/quiz-inngang.js";
import { erStudentRolle } from "../felles/rolle.js";
import { openSubgenreList, openUndersjangre } from "./explore-sjanger.js";
import { openPlateselskap, openPlateselskaper } from "./explore-plateselskap.js";
import { finnSelskapId, plateselskapeneSynlige, plateselskapSynlig } from "../felles/plateselskaper.js";
import { artistSjekketOk } from "../felles/sjekket.js";

// Tittel for et yt-stopp: let etter lytteeksempelet blant artistene, så
// spilleren kan vise «Hotel California (Eagles)» i stedet for «Avspilling».
// Oppslaget er delt med kjøreplan-editoren og oversiktskortet.
function ytTittel(videoId, s) {
  return lytteeksempelNavn(videoId, s.artists) || "Lytteeksempel";
}

// Åpner ett mål: { hva, id?, modus? }. Kortene åpnes OPPÅ det som alt står
// åpent (modaler stables), så ← fører tilbake dit man kom fra.
export function apneMaal(apne) {
  if (!apne) return;
  const s = getState();
  switch (apne.hva) {
    case "artist": {
      const a = (s.artists || []).find((x) => x.id === apne.id);
      if (a && artistSjekketOk(a) && opts.onArtistClick) opts.onArtistClick(a);
      return;
    }
    case "sjanger": return onMainGenreClick(apne.id);
    case "undersjanger": {
      showSubsjangerInfo(apne.id, sjangerOpts());
      return;
    }
    case "historie": return openHistorier(apne.id);
    // Metasjanger-oversikten (v5.94), visningsmodusens side for familien.
    case "oversikt": return openMetaOversikt(apne.id);
    case "galleri": return openArtistGalleri(apne.id);
    case "tech": {
      const t = (s.techItems || []).find((x) => x.id === apne.id);
      if (t) openTechDetail(t);
      return;
    }
    case "tiår": return openDecade(apne.id, apne.modus);
    // Et lytteeksempel (v5.28): spill i den innebygde spilleren. Tittelen
    // slås opp i artistenes egne eksempler når de har landet — best effort.
    // Fjerde ledd er starttidspunktet i sekunder (v5.29).
    case "yt": {
      const start = Number(apne.ekstra) || null;
      apneYtSpiller(ytWatchUrl(apne.id, apne.modus, start), ytTittel(apne.id, s), { start });
      return;
    }
    case "side":
      if (apne.id === "rotter") return openRotter();
      if (apne.id === "omHistorie") return openOmHistorie();
      if (apne.id === "kiErklaering") return openKiErklaering();
      // Lærerhåndboken (v7.42) er bare for læreren; en delt lenke gjør ingenting for andre.
      if (apne.id === "laererHandbok") return erLaerer() ? openLaererHandbok() : undefined;
      return openAppGuide();
    case "instrument": return openInstrumenter(apne.id);
    case "varmekart": return openVarmekart(apne.id);
    case "kobling": {
      const [fra, til] = String(apne.id).split("__");
      showEdgeInfo(fra, til, sjangerOpts());
      return;
    }
    case "podkaster": case "podkast": return openPodkaster();
    case "tidslinje": return openTidslinje();
    case "sjangerperioder": return openSjangerperioder();
    case "himmel": return void openSjangerhimmel();
    case "referanser": return openReferanser();
    case "store-bildet": return openStoreBildet();
    case "teknologi": return openTeknologi(apne.id || "");
    // Slektstreet er en egen side; siden vi står på gir handleren (forsiden
    // og lærersiden navigerer, tre-siden gir ingen — vi ER der).
    case "slektstre": return void opts.onSlektstre?.();
    case "lytt": return openLytt();
    case "sjangre": return openSubgenreList();
    case "undersjangre": return openUndersjangre();
    // Artister-vinduet bor på forsiden (landing.js), som gir åpneren.
    case "artister": return void opts.onOpenArtister?.();
    case "time": return openTime(apne.id);
    case "slide": return void openSlide(apne.id);
    // Læreren får spillet i timen (hentes først her), studentene tar quizen alene.
    case "quiz":
      if (iGjennomgang() || !finnQuizPost(apne.id)) return void apneSoloQuiz(apne.id);
      return void import("../quiz/quiz-spill.js").then((m) => m.apneSpillFor(apne.id)).catch((e) => console.warn("Quizen lot seg ikke åpne:", e?.message || e));
    case "plateselskap": return openPlateselskap(apne.id);
    case "plateselskaper": return openPlateselskaper();
  }
}

// Gjennomgangen av en delt time (presentasjon.js): også læreren er student der.
const iGjennomgang = () => document.body.classList.contains("pres-gjennomgang");

// Hva et mål trenger før det kan åpnes. «vent» = prøv igjen ved neste
// snapshot; «finnes-ikke» = data har landet og målet er borte (slettet kort,
// gammel lenke) — da droppes det med en stille advarsel i konsollen.
function klarFor(apne, s) {
  switch (apne.hva) {
    case "artist": {
      const a = (s.artists || []).find((x) => x.id === apne.id);
      // «Bare sjekket innhold» (v6.89): en lenke til et usjekket kort åpner
      // ingenting for studentene (og på lerretet, til QA-bryteren slås på).
      if (a) return artistSjekketOk(a) ? "klar" : "finnes-ikke";
      return s.artistsLoaded ? "finnes-ikke" : "vent";
    }
    case "tech":
      // techLoaded (v5.35) skiller «ikke landet ennå» fra «kortet er slettet».
      if ((s.techItems || []).some((x) => x.id === apne.id)) return "klar";
      return s.techLoaded ? "finnes-ikke" : "vent";
    case "sjanger": case "slektstre":
      return isGenreModelReady() ? "klar" : "vent";
    // Koblingskortet viser koblingsteksten (egen samling) og sjangrene i
    // begge ender; tidslinja og himmelen tegnes av artistene. Uten å vente på
    // dem åpnet en delt lenke et tomt kort som ble stående (audit v5.42 funn 18).
    case "kobling":
      return isGenreModelReady() && s.edgeDescsLoaded && s.genreDescsLoaded ? "klar" : "vent";
    case "himmel": case "tidslinje":
      return isGenreModelReady() && s.artistsLoaded ? "klar" : "vent";
    // Lytt-vinduet (v6.07) teller artistenes eksempler per metasjanger, og
    // Sjangre/Undersjangre/Artister (v6.08) tegnes av treet og artistene.
    // Sjangre viser periodene fra beskrivelsene, så de må ha landet også.
    case "sjangre":
      return isGenreModelReady() && s.artistsLoaded && s.genreDescsLoaded ? "klar" : "vent";
    case "lytt": case "undersjangre": case "artister":
      return isGenreModelReady() && s.artistsLoaded ? "klar" : "vent";
    // En time (v6.10): planene i content og artistene (navn og lytteeksempler).
    case "time":
      if (!(s.contentLoaded && s.artistsLoaded && isGenreModelReady())) return "vent";
      // En time som ikke er delt (eller med «Fra timene» av) finnes ikke for
      // studenten, så presentasjonen får varselet sitt (Fable F6).
      return timeTilgjengelig(normaliserPlaner(s.content?.presentasjoner?.planer)[apne.id]) ? "klar" : "finnes-ikke";
    // En slide (v7.06) bor i lærerens private notater. Uten lærerkonto lander
    // den aldri, så et mål for en student blir stående som «vent» uten å åpne noe.
    case "slide":
      if (finnSlide(apne.id)) return "klar";
      return slidesLastet() ? "finnes-ikke" : "vent";
    // En quiz (v7.67): lista leses bare for læreren, som slidene. Studentene har
    // de åpne (v7.68), som kommer med innholdet.
    case "quiz":
      if (finnQuizPost(apne.id)) return "klar";
      if (quizerLastet()) return "finnes-ikke";
      if (!iGjennomgang() && (erLaerer() || !erStudentRolle())) return "vent";
      return finnApen(apne.id) ? "klar" : s.contentLoaded ? "finnes-ikke" : "vent";
    // Oversikten tegnes av treet, periodene (genreDescriptions) og artistene.
    case "oversikt":
      return isGenreModelReady() && s.artistsLoaded && s.genreDescsLoaded ? "klar" : "vent";
    case "galleri":
      return isGenreModelReady() && s.artistsLoaded ? "klar" : "vent";
    case "undersjanger": case "historie":
      // Teksten bor i genreDescriptions og familien i treet: vent på begge,
      // så kortet ikke åpnes med «mangler»-tekst som straks byttes ut.
      return s.genreDescsLoaded && isGenreModelReady() ? "klar" : "vent";
    case "tiår":
      // Teknologifanen tegner innovasjonskortene i tiåret: vent på dem også.
      return Object.keys(s.decadeDescs || {}).length && (apne.modus !== "tech" || s.techLoaded) ? "klar" : "vent";
    case "teknologi":
      return s.techLoaded ? "klar" : "vent";
    case "side": case "sjangerperioder": case "referanser": case "store-bildet":
      return s.contentLoaded ? "klar" : "vent";
    case "varmekart":
      // Med metasjanger som id trengs også treet (gruppene bygges av det).
      return s.contentLoaded && (!apne.id || isGenreModelReady()) ? "klar" : "vent";
    case "instrument":
      return s.contentLoaded && s.artistsLoaded ? "klar" : "vent";
    // Plateselskapene (v6.37): teksten i content, artistene fra artistlista.
    // Bryteren bor også i content (content/synlighet), så når innholdet har
    // landet, vet vi om studentene får se kortene. Skjult = finnes ikke.
    case "plateselskap": case "plateselskaper":
      if (!(s.contentLoaded && s.artistsLoaded)) return "vent";
      if (!plateselskapeneSynlige()) return "finnes-ikke";
      if (apne.hva === "plateselskaper") return "klar";
      return finnSelskapId(apne.id) && plateselskapSynlig(apne.id) ? "klar" : "finnes-ikke";
    default:
      return "klar";   // podkaster: modalen tegnes på nytt når episodene lander
  }
}

let ventendeVis = null;

// Et mål som ikke finnes lenger (v5.75): presentasjonen viser en linje på
// lerretet i stedet for at læreren står med et tomt kort og bare en
// konsollmelding (audit v5.42 forslag 3). Sidene uten presentasjon lar
// leverandøren stå tom, og bare konsollen sier fra som før.
let visMaalFeilet = null;
export function setVisMaalFeilProvider(fn) { visMaalFeilet = fn; }

// Åpne et mål så snart datagrunnlaget dets har landet — brukes av ?vis=-
// lenkene og av kjøreplanens stopp (presentasjon.js). Et nytt mål erstatter
// et som fortsatt venter: det siste ønsket gjelder.
export function apneVisNaarKlart(maal) {
  if (!maal) return;
  ventendeVis = maal;
  provVisMaal();
}

// Leses ÉN gang ved oppstart (forsiden). try/catch: URL-API-et kan i teorien
// kastes av en misdannet query, og en dyp lenke skal aldri velte sidelasten.
export function lesVisFraUrl() {
  let verdi = null;
  try { verdi = new URLSearchParams(window.location.search).get("vis"); } catch (e) {}
  apneVisNaarKlart(parseVisVerdi(verdi || ""));
}

// Kalles fra snapshot-hookene. No-op når ingenting venter.
export function provVisMaal() {
  if (!ventendeVis) return;
  const status = klarFor(ventendeVis, getState());
  if (status === "vent") return;
  const maal = ventendeVis;
  ventendeVis = null;
  if (status === "klar") apneMaal(maal);
  else {
    console.warn("Dyp lenke peker på noe som ikke finnes lenger:", maal);
    try { visMaalFeilet?.(maal); } catch (e) { console.warn(e); }
  }
}

// Sjangertreet lander som egen hendelse (genre-model), ikke som et av sidens
// snapshot-hooks — sjanger-/tre-mål trenger dette dyttet. Treet bygges MIDT i
// innholds-snapshotet, før synligheten er brukt og state.content er satt
// (shared-data.js). Forsøket venter derfor til snapshotet er ferdig behandlet
// (v7.13, funnet av nettlesertestene): ellers ble en ?vis=plateselskap:…-lenke
// avvist som «finnes ikke», fordi lista (fra v7.12 bygd av content) og
// bryteren for plateselskapene ennå ikke var på plass.
if (typeof document !== "undefined") {
  onGenreModelChanged(() => queueMicrotask(provVisMaal));
  onSlidesEndret(() => provVisMaal());
  onQuizerEndret(() => provVisMaal());
}
