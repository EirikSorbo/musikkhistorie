// ============================================================================
//  QUIZ — poengreglene fra Razzia (v7.66)
// ----------------------------------------------------------------------------
//  Reglene er skrevet om fra Razzia 4.1.3 (https://github.com/Ralex91/Razzia),
//  så samme quiz gir samme poeng begge steder. Eksemplene i Razzias egne tester
//  er gjentatt i tests/unit/quiz-spill.test.js.
//
//  MIT License
//
//  Copyright (c) 2024 Ralex
//
//  Permission is hereby granted, free of charge, to any person obtaining a copy
//  of this software and associated documentation files (the "Software"), to deal
//  in the Software without restriction, including without limitation the rights
//  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
//  copies of the Software, and to permit persons to whom the Software is
//  furnished to do so, subject to the following conditions:
//
//  The above copyright notice and this permission notice shall be included in all
//  copies or substantial portions of the Software.
//
//  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
//  SOFTWARE.
// ============================================================================

export const MAKS_POENG = 1000;
const MIN_TREFF = 0.5;

// Hvor riktig svaret er, fra 0 til 1. `svar` er plassene til alternativene som
// er valgt, eller tallet i et tallsvar.
export function treffgrad({ type, solutions = [], options = {} }, svar) {
  if (type === "estimation") {
    const avstand = Math.abs(svar[0] - solutions[0]), margin = Number(options.margin) || 0;
    if (!svar.length || !solutions.length || !(avstand <= margin)) return 0;
    return margin === 0 ? 1 : 1 - (avstand / margin) * (1 - MIN_TREFF);
  }
  if (type === "multi") {
    const valgt = [...new Set(svar)], x = valgt.filter((i) => solutions.includes(i)).length, y = valgt.length - x;
    if (options.scoringMode === "strict") return x === solutions.length && !y ? 1 : 0;
    if (options.scoringMode === "lenient") return x / solutions.length;
    return Math.max((x - y) / solutions.length, 0);
  }
  return svar.length === 1 && solutions.includes(svar[0]) ? 1 : 0;
}

// Synker jevnt fra full pott til null når tiden er ute.
export const tidspoeng = (sekunder, tid, maks = MAKS_POENG) => Math.max(0, maks - (maks / tid) * Math.max(0, sekunder));

// Uten tidsgrense: den første får full pott, den siste halvparten.
export const rekkefolgepoeng = (plass, spillere, maks = MAKS_POENG) =>
  (spillere <= 1 ? maks : Math.round(maks - (plass / (spillere - 1)) * (maks / 2)));
