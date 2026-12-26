// ============================================================================
//  QUIZENE PÅ LÆRERSIDEN (v7.65), i emulatoren
// ----------------------------------------------------------------------------
//  Import fra tekst og filer, kontrollen før lagring, sjekkingen, oppdraget,
//  eksporten til Razzia og sikkerhetskopien. Og at gjester og studenter ikke
//  får se dem.
// ============================================================================
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { såFrø, lesDok, lesSamling, skrivDok, rydd } from "./frø.mjs";
import { FIL, EB, idFor, spm, leggQuiz } from "./quiz-frø.mjs";
import { forbered, apne, loggInnSomLaerer, appFeil } from "./hjelp.mjs";

async function ventPaa(les, krav, tid = 8000) {
  const slutt = Date.now() + tid;
  let sist = null;
  while (Date.now() < slutt) {
    sist = await les();
    if (krav(sist)) return sist;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Ble aldri som ventet: ${JSON.stringify(sist)?.slice(0, 500)}`);
}

test.beforeEach(async () => { await såFrø(); });
test.afterAll(async () => { await rydd(); });

const apneQuizer = async (page) => {
  await loggInnSomLaerer(page);
  await page.locator("#btn-t-inn-quizer").click();
  await expect(page.locator("#modal-quizer")).toHaveClass(/open/);
};

test("svaret fra KI-en limes inn, sjekkes, og quizen blir klar", async ({ page }) => {
  const feil = await forbered(page, { rolle: null });
  await apneQuizer(page);
  const liste = page.locator("#modal-quizer");
  await expect(liste.locator(".qz-tall")).toHaveText("Ingen quizer ennå.");
  await expect(liste.locator(`[data-sted="${EB}"]`)).toHaveClass(/tom/);
  await liste.locator('[data-qz="importer"]').click();
  const inn = page.locator("#modal-quiz-import");
  await inn.locator("#qi-tekst").fill(`Her er quizen:\n\`\`\`json\n${JSON.stringify(FIL)}\n\`\`\``);
  await inn.locator('[data-qi="les"]').click();
  await expect(inn.locator(".qi-rad")).toHaveCount(1);
  await expect(inn.locator("[data-qi-sted]")).toHaveValue(EB);
  await expect(inn.locator(".qi-feil, .qi-advarsel")).toHaveCount(0);
  await inn.locator('[data-qi="lagre"]').click();
  // Én quiz åpnes med en gang.
  const vindu = page.locator("#modal-quiz");
  await expect(vindu).toHaveClass(/open/);
  await expect(vindu.locator("h2")).toHaveText("Chicago");
  await expect(vindu.locator(".qz-liste > li")).toHaveCount(3);
  await expect(vindu.locator(".qz-svar .riktig").first()).toContainText("Muddy Waters");
  await expect(vindu.locator("[data-qk-kort]")).toHaveText("Muddy Waters (artist)");
  await vindu.locator('[data-qk="sjekk"]').click();
  await expect(vindu.locator(".ov-topp")).toContainText("Spørsmål 1 av 3");
  await vindu.locator('[data-qk="godkjenn"]').click();
  await expect(vindu.locator(".ov-topp")).toContainText("Spørsmål 2 av 3");
  // Rett nummer to: fasiten flyttes, og forklaringen endres.
  await vindu.locator("[data-qk-rett]").click();
  await vindu.locator("#qs-note").fill("Chess lå i Chicago.");
  await vindu.locator('#qs button[type="submit"]').click();
  await expect(vindu.locator(".ov-topp")).toContainText("Spørsmål 3 av 3");
  await vindu.locator('[data-qk="godkjenn"]').click();
  await expect(vindu.locator(".qz-status")).toContainText("Klar");
  const [dok] = await ventPaa(async () => (await lesSamling("quizer")).filter((d) => d.sporsmal), (d) => d[0]?.sporsmal.every((s) => s.sjekket));
  expect(dok.sted).toBe(EB);
  expect(dok.apen).toBe(false);
  expect(dok.sporsmal[1].note).toBe("Chess lå i Chicago.");
  expect(dok.sporsmal[0]).toMatchObject({ kort: "artist:muddy", godta: "Waters", solutions: [0] });
  const o = await ventPaa(() => lesDok("quizer", "oversikt"), (d) => Object.values(d?.quizer || {})[0]?.sjekket === 3);
  expect(Object.values(o.quizer)[0]).toMatchObject({ tittel: "Chicago", sted: EB, antall: 3, sjekket: 3, solo: 3 });
  // Tilbake i lista står den under sjangeren.
  await vindu.locator(".modal-close").first().click();
  await expect(liste.locator(`[data-sted="${EB}"] .qz-quiz`)).toContainText("Chicago");
  await expect(liste.locator(`[data-sted="${EB}"] .qz-merke`)).toHaveText("Klar");
  await expect(liste.locator(".qz-tall")).toContainText("1 quiz, 1 er klar.");
  expect(appFeil(feil)).toEqual([]);
});

test("importen: feil stopper, advarsler ikke, og en quiz med samme navn kan erstattes", async ({ page }) => {
  await forbered(page, { rolle: null });
  await leggQuiz("qgammel1", FIL, { sjekket: true, apen: true });
  await apneQuizer(page);
  await page.locator('#modal-quizer [data-qz="importer"]').click();
  const inn = page.locator("#modal-quiz-import");
  const uten = { ...FIL, subject: "Uten fasit", questions: [{ ...spm("Hva?", "x"), solutions: [] }] };
  const ukjent = { gameMode: "quiz", subject: "Fra Razzia", questions: [{ question: "Bra?", answers: ["Ja", "Nei"], solutions: 0, cooldown: 5, time: 15 }] };
  await inn.locator("#qi-filer").setInputFiles([
    { name: "samle.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ quizer: [FIL, uten] })) },
    { name: "gammel.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(ukjent)) },
    { name: "tull.json", mimeType: "application/json", buffer: Buffer.from("ikke json") },
  ]);
  await expect(inn.locator(".qi-rad")).toHaveCount(3);
  await expect(inn.locator("#qi-melding")).toHaveText("Fant ingen quiz i tull.json.");
  const rad = (n) => inn.locator(".qi-rad").nth(n);
  await expect(rad(0).locator("[data-qi-like]")).toHaveValue("erstatt");
  await expect(rad(0).locator(".qi-advarsel")).toHaveCount(0);
  await expect(rad(1).locator(".qi-feil")).toContainText("Spørsmål 1 mangler fasit.");
  await expect(rad(1).locator("[data-qi-med]")).toBeDisabled();
  await expect(rad(2).locator(".qi-advarsel")).toContainText("Quizen har ingen sjanger.");
  await rad(2).locator("[data-qi-sted]").selectOption("blandet");
  await expect(rad(2).locator(".qi-advarsel")).not.toContainText("ingen sjanger");
  // Beholdes begge, er spørsmålene gjentakelser.
  await rad(0).locator("[data-qi-like]").selectOption("behold");
  await expect(rad(0).locator(".qi-advarsel")).toContainText("Spørsmål 1 finnes alt i «Chicago».");
  await rad(0).locator("[data-qi-like]").selectOption("erstatt");
  await inn.locator('[data-qi="lagre"]').click();
  await expect(inn.locator(".qi-rad")).toHaveCount(1);
  const alle = (await lesSamling("quizer")).filter((d) => d.sporsmal);
  expect(alle.map((q) => [q.tittel, q.sted]).sort()).toEqual([["Chicago", EB], ["Fra Razzia", "blandet"]]);
  const ny = await lesDok("quizer", "qgammel1");
  expect(ny.sporsmal.some((s) => s.sjekket)).toBe(false);
  expect(ny.apen).toBe(false);
});

test("kontrollen med KI får spørsmålene uten fasit, og det som ikke stemmer, kommer først", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await forbered(page, { rolle: null });
  await leggQuiz("qkontroll");
  await apneQuizer(page);
  await page.locator('[data-qz-apne="qkontroll"]').click();
  const vindu = page.locator("#modal-quiz");
  await vindu.locator('[data-qk="kontroll"]').click();
  await vindu.locator('[data-qk="kopier-kontroll"]').click();
  await expect(page.locator("#kvittering")).toContainText("Spørsmålene er kopiert");
  const tekst = await page.evaluate(() => navigator.clipboard.readText());
  expect(tekst).toContain("1. Hvem gjorde deltabluesen elektrisk?");
  expect(tekst).not.toContain("solutions");
  expect(tekst).not.toContain("Forklaringen");
  await vindu.locator("#qk-svar").fill('[{"nr":1,"svar":"A","sikker":true},{"nr":2,"svar":"B","sikker":true,"hvorfor":"Det var et annet selskap."},{"nr":3,"svar":1954,"sikker":true}]');
  await vindu.locator('[data-qk="les-kontroll"]').click();
  await page.locator(".modal-valg .btn.primary").click();
  await expect(vindu.locator(".qz-funn")).toHaveCount(1);
  await vindu.locator('[data-qk="sjekk"]').click();
  await expect(vindu.locator(".ov-topp")).toContainText("Spørsmål 2 av 3");
  await expect(vindu.locator(".qz-funn")).toHaveText("Kontrollen svarte «Galt en», men fasiten er «Chess». Det var et annet selskap.");
  // Ta ut: neste spørsmål står klart, og quizen har to igjen.
  await vindu.locator("[data-qk-ut]").click();
  await page.locator(".modal-valg .btn.danger, .modal-valg .btn.primary").last().click();
  await expect(vindu.locator(".ov-topp")).toContainText("av 2");
  const d = await ventPaa(() => lesDok("quizer", "qkontroll"), (x) => x?.sporsmal.length === 2);
  expect(d.sporsmal.map((s) => s.kontroll?.dom)).toEqual(["ok", "ok"]);
});

test("oppdraget bygger på pensumet og nevner det som er brukt før", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await forbered(page, { rolle: null });
  await skrivDok("notater", "artist:muddy", { tekst: "HEMMELIG NOTAT", oppdatert: "2026-12-01" });
  await leggQuiz("qbrukt11");
  await apneQuizer(page);
  await page.locator(`[data-qz-oppdrag="${EB}"]`).click();
  const vindu = page.locator("#modal-quiz-oppdrag");
  await expect(vindu.locator("#qo-sted")).toHaveValue(EB);
  await expect(vindu.locator("#qo-brukte")).toContainText("Du har én quiz her fra før.");
  await vindu.locator("#qo-onsker").fill("Ta med noe om Chess.");
  await vindu.locator('.qz-typer input[value="estimation"]').check();
  await vindu.locator('button[type="submit"]').click();
  await expect(page.locator("#kvittering")).toContainText("Oppdraget er kopiert");
  const t = await page.evaluate(() => navigator.clipboard.readText());
  expect(t).toContain("Elektrisk blues fra Chicago.");
  expect(t).toContain("- artist:muddy | Muddy Waters | Muddy Waters tok deltabluesen");
  expect(t).toContain("- Hvem gjorde deltabluesen elektrisk?");
  expect(t).toContain("Ta med noe om Chess.");
  expect(t).toContain(`"sted":"${EB}"`);
  expect(t).toContain("Tallsvar:");
  expect(t).not.toContain("HEMMELIG");
});

test("filtrene, søket i spørsmålene, tallet på sjangerkortet og fila til Razzia", async ({ page }) => {
  await forbered(page, { rolle: null });
  await leggQuiz("qklar111", FIL, { sjekket: true });
  await leggQuiz("qny11111", { ...FIL, subject: "Stax", historieapp: { sted: idFor("Soul") }, questions: [spm("Hvem var stemmen på Stax?", "Otis Redding")] });
  await leggQuiz("qborte11", { ...FIL, subject: "Foreldreløs", historieapp: { sted: "finnes-ikke", sjanger: "Gammel sjanger" } });
  await apneQuizer(page);
  const liste = page.locator("#modal-quizer");
  await expect(liste.locator(".qz-quiz")).toHaveCount(3);
  await expect(liste.locator(".qz-gruppe").last()).toContainText("Uten sjanger");
  await liste.locator('[data-qz-filter="klare"]').click();
  await expect(liste.locator(".qz-navn")).toHaveText(["Chicago"]);
  await liste.locator('[data-qz-filter="uten"]').click();
  await expect(liste.locator(".qz-quiz")).toHaveCount(0);
  await expect(liste.locator(`[data-sted="${EB}"]`)).toHaveCount(0);
  await liste.locator('[data-qz-filter="alle"]').click();
  await liste.locator(".qz-sok").fill("stemmen på");
  await expect(liste.locator(".qz-navn")).toHaveText(["Stax"]);
  await liste.locator(".qz-sok").fill("");
  await liste.locator('[data-qz-apne="qklar111"]').click();
  const [fil] = await Promise.all([page.waitForEvent("download"), page.locator('#modal-quiz [data-qk="razzia"]').click()]);
  expect(fil.suggestedFilename()).toBe("electric-blues--chicago.json");
  const r = JSON.parse(await readFile(await fil.path(), "utf8"));
  expect(r.gameMode).toBe("quiz");
  expect(r.questions[0].answers[r.questions[0].solutions[0]]).toBe("Muddy Waters");
  expect(r.questions[0].sjekket).toBeUndefined();
  // Sjangerkortet viser tallet og åpner lista ved sjangeren.
  await page.goto("/teacher.html?vis=sjanger:Electric%20blues");
  const knapp = page.locator("#modal-sjanger .gx-quiz-btn");
  await expect(knapp).toHaveText("1 quiz");
  await knapp.click();
  await expect(liste.locator(`[data-sted="${EB}"]`)).toHaveClass(/vist/);
});

test("quizene er med i sikkerhetskopien og kan hentes inn igjen, og det kan notatene også", async ({ page }) => {
  await forbered(page, { rolle: null });
  await leggQuiz("qkopi111", FIL, { sjekket: true });
  await skrivDok("notater", "artist:muddy", { tekst: "Mitt notat", oppdatert: "2026-12-01" });
  await loggInnSomLaerer(page);
  await page.evaluate(() => document.getElementById("modal-settings").classList.add("open"));
  await expect(page.locator("#artist-list")).toContainText("Muddy Waters");
  let fil = null;
  await expect(async () => {
    const d = page.waitForEvent("download", { timeout: 1500 });
    await page.evaluate(() => document.getElementById("btn-export").click());
    try { fil = await d; } catch (e) { await page.locator(".modal-valg .btn.primary").last().click(); throw e; }
  }).toPass();
  const data = JSON.parse(await readFile(await fil.path(), "utf8"));
  expect(data.quizer).toHaveLength(1);
  expect(data.quizer[0].historieapp.id).toBe("qkopi111");
  // Hent inn bare notatene og quizene, etter at de er slettet.
  await såFrø();
  await page.reload();
  await expect(page.locator("#artist-list")).toContainText("Muddy Waters");
  const kopi = { formatVersion: 1, notater: data.notater, quizer: data.quizer };
  await page.locator("#input-import").setInputFiles({ name: "kopi.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(kopi)) });
  await expect(page.locator(".modal-valg").last()).toContainText(/1 private notater .*1 quiz/);
  await page.locator(".modal-valg .btn.primary").last().click();
  const q = await ventPaa(() => lesDok("quizer", "qkopi111"), Boolean);
  expect(q.sporsmal.every((s) => s.sjekket)).toBe(true);
  expect((await ventPaa(() => lesDok("notater", "artist:muddy"), Boolean)).tekst).toBe("Mitt notat");
});

test("en gjest får vite hvorfor quizene ikke vises, og henter dem aldri", async ({ page }) => {
  const feil = await forbered(page, { rolle: null });
  await leggQuiz("qhemmelig");
  await page.addInitScript(() => { localStorage.removeItem("pensum-klasse"); localStorage.setItem("pensum-gjest", "1"); });
  await apne(page, "/teacher.html");
  await expect(page.locator("body")).toHaveClass(/er-gjest/);
  await page.locator(".modal-melding").getByRole("button", { name: "OK" }).click();
  await page.locator("#btn-t-inn-quizer").click();
  await expect(page.locator("#modal-quizer .qz-grupper")).toContainText("vises ikke i gjestevisningen");
  await expect(page.locator("#modal-quizer .qz-styring")).toBeHidden();
  await expect(page.locator("#modal-quizer")).not.toContainText("Chicago");
  expect(appFeil(feil)).toEqual([]);
});
