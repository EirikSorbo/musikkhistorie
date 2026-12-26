// ============================================================================
//  QUIZ — merket foran hvert svar: farge, form og bokstav (v7.66)
// ----------------------------------------------------------------------------
//  Samme merke på lerretet og på mobilen. Formen og bokstaven gjør at svarene
//  kan skilles også uten fargesyn. Fargene står i css/styles.css (.qp-merke).
// ============================================================================
import { BOKSTAVER } from "./spill-modell.js";

const FORMER = [
  '<path d="M20 5L37 35H3z"/>',
  '<path d="M20 2l18 18-18 18L2 20z"/>',
  '<circle cx="20" cy="20" r="17"/>',
  '<rect x="4" y="4" width="32" height="32"/>',
];

export const svarmerke = (i) => `<span class="qp-merke m${i}"><svg viewBox="0 0 40 40" aria-hidden="true">${FORMER[i]}</svg><span>${BOKSTAVER[i]}</span></span>`;
