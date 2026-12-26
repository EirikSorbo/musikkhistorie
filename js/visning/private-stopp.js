// ============================================================================
//  STOPP SOM BARE LÆREREN SER — slidene og quizene i en kjøreplan (v7.67)
// ----------------------------------------------------------------------------
//  Studentene kan ikke lese dem, så de hoppes over og telles ikke når en time
//  er delt eller gås gjennom. En quiz læreren har åpnet (v7.68), er med.
//  Ren modul.
// ============================================================================

import { erSlideVis } from "./slides-modell.js";
import { finnApen } from "../quiz/apne-quizer.js";

export const erQuizVis = (vis) => /^quiz:q[a-z0-9]{5,24}$/.test(String(vis || ""));
export const erPrivatStopp = (vis) => erSlideVis(vis) || (erQuizVis(vis) && !finnApen(vis.slice(5)));
