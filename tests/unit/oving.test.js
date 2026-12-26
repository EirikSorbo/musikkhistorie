// Øv på lista (v7.64): svarene, rekkefølgen, runden og kopien.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  tomOving, normaliserOving, settSvar, iRekkefolge, flettOving, ovVis, harOving,
  nyRunde, kortNaa, framdrift, svarPaa, hoppOver, resultat,
} from "../../js/egne/oving-modell.js";
import { kopiTekst, lesKopi } from "../../js/egne/egne-kopi.js";
import { tomt as tomListe, lagListe } from "../../js/egne/egne-modell.js";

const les = (sti) => readFileSync(new URL(`../../${sti}`, import.meta.url), "utf8");
const A = "artist:a", B = "artist:b", C = "artist:c";
// Svarer gjennom runden til den er ferdig, og gir kortene i den rekkefølgen de kom.
function spill(r, kan) {
  const kom = [];
  while (kortNaa(r)) { kom.push(kortNaa(r)); r = svarPaa(r, kan(kortNaa(r), framdrift(r).igjen)); assert.ok(kom.length < 50); }
  return { r, kom };
}

test("bare artister, sjangre og innovasjoner kan øves på", () => {
  for (const v of ["artist:a", "sjanger:Blues", "tech:t1"]) assert.equal(ovVis(v), v);
  for (const v of ["yt:aaaaaaaaaaa", "tiår:1950", "undersjanger:X", "side:rotter", "slide:x", "", null]) assert.equal(ovVis(v), null, String(v));
});

test("svarene: siste svar gjelder, og ugyldig innhold forkastes", () => {
  const d = settSvar(settSvar(tomOving(), A, false, 1), A, true, 2);
  assert.deepEqual(d.svar, { [A]: { kan: true, tid: 2 } });
  assert.equal(settSvar(d, "yt:aaaaaaaaaaa", true), d);
  for (const raa of [null, 3, [], { svar: [] }, { svar: "x" }]) assert.deepEqual(normaliserOving(raa), tomOving());
  assert.deepEqual(normaliserOving({ svar: { [A]: { kan: true, tid: 5 }, [B]: { kan: "ja", tid: 5 }, [C]: { kan: true }, "yt:aaaaaaaaaaa": { kan: true, tid: 5 } } }).svar,
    { [A]: { kan: true, tid: 5 } });
  assert.equal(harOving(tomOving()), false);
});

test("rekkefølgen: usikre, så ubesvarte, så de som sitter med den eldste først", () => {
  let d = tomOving();
  for (const [v, kan, tid] of [["artist:ny-kan", true, 9], ["artist:gammel-kan", true, 2], ["artist:usikker", false, 5]]) d = settSvar(d, v, kan, tid);
  const liste = ["artist:ny-kan", "artist:x", "artist:gammel-kan", "artist:usikker", "artist:y"];
  assert.deepEqual(iRekkefolge(d, liste), ["artist:usikker", "artist:x", "artist:y", "artist:gammel-kan", "artist:ny-kan"]);
  assert.equal(liste[0], "artist:ny-kan", "lista selv er urørt");
});

test("runden: det usikre kommer igjen én gang til slutt, og det første svaret teller", () => {
  const { r, kom } = spill(nyRunde([A, B, C]), (v, igjen) => igjen || v !== A);
  assert.deepEqual(kom, [A, B, C, A]);
  assert.deepEqual(resultat(r), { kunne: 2, usikre: [A], av: 3 });
  assert.deepEqual(spill(nyRunde([A, B]), () => false).kom, [A, B, A, B]);
  assert.deepEqual(spill(nyRunde([A, B]), (v) => v === A).kom, [A, B], "B ville kommet to ganger på rad");
  assert.deepEqual(spill(nyRunde([A]), () => false).kom, [A]);
  assert.deepEqual(resultat(spill(nyRunde([A]), () => false).r).usikre, [A]);
});

test("framdriften skiller første gang fra gjentakelsen, og et kort som er borte, telles ikke", () => {
  let r = nyRunde([A, B, C]);
  assert.deepEqual(framdrift(r), { nr: 1, av: 3, igjen: false });
  r = svarPaa(r, false);
  r = hoppOver(r);
  assert.equal(kortNaa(r), C);
  assert.deepEqual(framdrift(r), { nr: 2, av: 2, igjen: false });
  r = svarPaa(r, true);
  assert.deepEqual(framdrift(r), { nr: 1, av: 1, igjen: true });
  r = hoppOver(r);
  assert.equal(kortNaa(r), null);
  assert.deepEqual(resultat(r), { kunne: 1, usikre: [A], av: 2 });
});

test("kopien: svarene følger med, det nyeste gjelder, og en delt liste har dem aldri", () => {
  const her = settSvar(settSvar(tomOving(), A, true, 20), B, true, 5);
  const der = settSvar(settSvar(settSvar(tomOving(), A, false, 10), B, false, 15), C, true, 1);
  const kopi = lesKopi(kopiTekst(tomListe(), { oving: der }));
  assert.deepEqual(kopi.oving, normaliserOving(der));
  const f = flettOving(her, kopi.oving);
  assert.equal(f.nye, 2);
  assert.deepEqual(f.data.svar, { [A]: { kan: true, tid: 20 }, [B]: { kan: false, tid: 15 }, [C]: { kan: true, tid: 1 } });
  const enListe = kopiTekst(lagListe(tomListe(), "A").data);
  assert.doesNotMatch(enListe, /oving/);
  assert.deepEqual(lesKopi(enListe).oving, tomOving());
});

test("øvingen har egen bryter, og er skjult fra start", () => {
  assert.match(les("js/felles/feature-flags.js"), /\n  oving: +true,/);
  assert.match(les("js/laerer/teacher-desk.js"), /\{ id: "oving", navn: "[^"]+", student: \["oving"\] \}/);
});
