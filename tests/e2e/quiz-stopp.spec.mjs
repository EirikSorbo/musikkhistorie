// ============================================================================
//  QUIZEN I VISNINGEN (v7.67), i emulatoren
// ----------------------------------------------------------------------------
//  Quizen som stopp i kjøreplanen, lerretet som følger med uten å tegne alt på
//  nytt, filer fra maskinen, lyd og YouTube i spørsmålene, omlasting midt i en
//  quiz, og at studentene hopper over stoppet.
// ============================================================================
import { test, expect } from "@playwright/test";
import { såFrø, skrivDok, lesDok, rydd, INNHOLD } from "./frø.mjs";
import { forbered, apne, loggInnSomLaerer, appFeil } from "./hjelp.mjs";
import { FIL, spm, leggQuiz } from "./quiz-frø.mjs";
import { klargjorSpill, mobil } from "./spillrom.mjs";
import { falskYouTube } from "./falsk-youtube.mjs";

const V = "#modal-quiz-spill";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC", "base64");
// Et sekund stillhet som WAV.
const WAV = (() => {
  const n = 8000, b = Buffer.alloc(44 + n, 128);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
  return b;
})();
const kort = (q) => ({ ...q, cooldown: 3 });
const MEDIER = {
  ...FIL, subject: "Med bilder",
  questions: [
    kort(spm("Hvem er dette?", "Bessie Smith", { media: { type: "image", url: "/media/portrett.png" } })),
    kort(spm("Hva hører du?", "Blues", { media: { type: "audio", url: "/media/klipp.wav" } })),
    kort(spm("Hva skjer i videoen?", "Konsert", { media: { type: "video", url: "https://www.youtube.com/watch?v=6CSiU0j_lFA" } })),
  ],
};
const PLANER = {
  pq: { tittel: "Bluestimen", laget: "2026-12-20T10:00:00.000Z", dato: "2026-12-20", delt: true, stopp: [{ vis: "artist:muddy" }, { vis: "quiz:qmedier1" }, { vis: "artist:bessie" }] },
};

test.beforeEach(async () => {
  await såFrø();
  await klargjorSpill();
  await leggQuiz("qmedier1", MEDIER, { sjekket: true });
  await skrivDok("content", "presentasjoner", { planer: PLANER });
  await skrivDok("content", "synlighet", { ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, fraTimene: false } });
});
test.afterAll(async () => { await rydd(); });

const teller = (page) => page.locator("#pres-teller");
async function tilQuizen(page) {
  await loggInnSomLaerer(page);
  await apne(page, "/index.html?presentasjon=pq");
  await expect(teller(page)).toHaveText("Oversikt");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#modal-detail")).toContainText("Muddy Waters");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(V)).toHaveClass(/open/);
  await expect(teller(page)).toHaveText("2/3");
}

test("stoppet spilles på lerretet med bilde, lyd og YouTube, og → går videre etterpå", async ({ page }) => {
  test.setTimeout(90_000);
  await falskYouTube(page.context());
  const feil = await forbered(page, { rolle: "teacher" });
  await tilQuizen(page);
  // Filene på maskinen velges.
  await expect(page.locator("#qp-filer")).toContainText("Mangler: portrett.png, klipp.wav");
  const [velger] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-qp="filer"]').click()]);
  await velger.setFiles([{ name: "portrett.png", mimeType: "image/png", buffer: PNG }, { name: "klipp.wav", mimeType: "audio/wav", buffer: WAV }]);
  await expect(page.locator("#qp-filer")).toHaveText("Filene er klare.");
  // Lerretet viser en kopi, uten valgene og knappene.
  const [lerret] = await Promise.all([page.context().waitForEvent("page"), page.locator("#pres-lerret").click()]);
  const lerretFeil = [];
  lerret.on("pageerror", (e) => lerretFeil.push(String(e?.message || e)));
  lerret.on("console", (m) => { if (m.type() === "error") lerretFeil.push(m.text()); });
  const L = lerret.locator(V);
  await expect(L).toHaveClass(/open/);
  await expect(L).toContainText("Med bilder");
  await expect(L.locator("fieldset").first()).toBeHidden();
  await expect(L.locator(".qp-styring")).toBeHidden();
  await page.locator(`${V} input[value="hand"]`).check();
  await page.locator(`${V} [data-qp="start"]`).click();
  // Bildet fra maskinen vises på begge, og står når svarene kommer og klokka går.
  const bilde = L.locator("img.qp-bilde");
  await expect(bilde).toBeVisible();
  await expect.poll(() => bilde.evaluate((x) => x.naturalWidth)).toBe(10);
  await expect(L.locator(".qp-svar li")).toHaveCount(4);
  await bilde.evaluate((x) => { x.merket = true; });
  const foer = await L.locator("#qp-klokke b").textContent();
  await expect.poll(() => L.locator("#qp-klokke b").textContent()).not.toBe(foer);
  expect(await bilde.evaluate((x) => x.merket === true)).toBe(true);
  await page.keyboard.press("ArrowRight");
  await expect(L.locator(".qp-svar .rett")).toContainText("Bessie Smith");
  // Lyden går i lærerens vindu.
  await page.keyboard.press("ArrowRight");
  await expect(L.locator(".qp-lyd")).toHaveText("Hør etter");
  await expect(page.locator('[data-qp="lyd"]')).toHaveText(/Pause lyden|Spill lyden/);
  await page.keyboard.press("ArrowRight");
  await expect(L.locator(".qp-svar .rett")).toContainText("Blues");
  // Videoen: spørsmålet venter til læreren viser svarene.
  await page.keyboard.press("ArrowRight");
  await expect(L.locator(".qp-lyd")).toHaveText("Se og hør først");
  await page.locator('[data-qp="video"]').click();
  await expect(page.locator("#modal-yt")).toHaveClass(/open/);
  await expect(lerret.locator("#modal-yt")).toHaveClass(/open/);
  await page.keyboard.press("Escape");
  await expect(page.locator("#modal-yt")).not.toHaveClass(/open/);
  await expect(lerret.locator("#modal-yt")).not.toHaveClass(/open/);
  await expect(L.locator(".qp-lyd")).toHaveText("Se og hør først");
  await page.keyboard.press("ArrowRight");
  await expect(L.locator(".qp-svar li")).toHaveCount(4);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(L).toContainText("Det var alle spørsmålene");
  // → fra resultatet er neste stopp.
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(V)).not.toHaveClass(/open/);
  await expect(page.locator("#modal-detail")).toContainText("Bessie Smith");
  await expect(lerret.locator("#modal-detail")).toContainText("Bessie Smith");
  await expect.poll(async () => (await lesDok("quizer", "qmedier1")).brukt).not.toBe("");
  expect(appFeil(feil)).toEqual([]);
  expect(appFeil(lerretFeil)).toEqual([]);
});

test("omlasting midt i quizen på et stopp: den fortsetter, og filene kan velges på nytt", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await forbered(page, { rolle: "teacher" });
  await tilQuizen(page);
  await page.locator(`${V} [data-qp="start"]`).click();
  const kode = (await page.locator(".qp-kode").textContent()).replace(/\s/g, "");
  const m = await mobil(browser, kode, "Kari");
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(m.locator(".qm-hint")).toHaveText("Bildet er på skjermen i rommet");
  await m.locator("[data-qm-svar]", { hasText: "Bessie" }).click();
  await expect(page.locator(".qp-svar .rett")).toContainText("Bessie");
  await page.reload();
  await expect(page.locator(".qp-svar .rett")).toContainText("Bessie");
  await expect(teller(page)).toHaveText("2/3");
  await expect(page.locator(`${V} [data-qp="filer"]`)).toBeVisible();
  // Neste stopp midt i quizen: spør først.
  await page.locator("#pres-neste").click();
  await page.locator(".modal-valg").getByRole("button", { name: "Avslutt" }).click();
  await expect(page.locator(V)).not.toHaveClass(/open/);
  await expect(m.locator(".qm-feil")).toHaveText("Quizen er over.");
});

test("læreren finner quizen i søket i visningen", async ({ page }) => {
  await forbered(page, { rolle: "teacher" });
  await loggInnSomLaerer(page);
  await apne(page, "/index.html?presentasjon");
  await page.keyboard.press("s");
  await page.locator("#sok-felt").fill("med bilder");
  await page.locator("#sok-treff [data-sok-i]", { hasText: "Med bilder" }).click();
  await expect(page.locator(V)).toHaveClass(/open/);
  await expect(page.locator(V)).toContainText("3 spørsmål");
});

test("studentene hopper over quizen i en delt time, og den telles ikke", async ({ page }) => {
  const feil = await forbered(page);
  const lest = [];
  page.on("request", (r) => { if (/quiz-(lager|spill|modell)\.js/.test(r.url())) lest.push(r.url()); });
  await apne(page, "/index.html?presentasjon=pq&gjennomgang=1");
  await expect(teller(page)).toHaveText("Oversikt");
  await page.locator("#pres-neste").click();
  await expect(teller(page)).toHaveText("1/2");
  await page.locator("#pres-neste").click();
  await expect(page.locator("#modal-detail")).toContainText("Bessie Smith");
  await expect(teller(page)).toHaveText("2/2");
  expect(lest).toEqual([]);
  expect(appFeil(feil)).toEqual([]);
});

test("skjemaet: bildet fra kortet, en fil på maskinen, og et lytteeksempel som kort", async ({ page }) => {
  await forbered(page, { rolle: "teacher" });
  await leggQuiz("qrett111", FIL, { sjekket: true });
  await loggInnSomLaerer(page);
  await page.locator("#btn-t-inn-quizer").click();
  await page.locator('[data-qz-apne="qrett111"]').click();
  await page.locator('[data-qk-rett="1"]').click();
  await page.locator('[data-qk="kortbilde"]').click();
  await expect(page.locator("#qs-msg")).toHaveText("Velg kortet spørsmålet bygger på først.");
  const navn = await page.locator("#qs-kortliste option").evaluateAll((x) => x.map((o) => o.value));
  const eks = navn.find((n) => n.endsWith("(lytteeksempel)"));
  expect(eks).toBeTruthy();
  await page.locator("#qs-kort").fill(eks);
  await page.locator("#qs-fil").setInputFiles({ name: "Ukjent portrett.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("#qs-medie")).toHaveValue("Ukjent portrett.png");
  await page.locator('#qs button[type="submit"]').click();
  await expect(page.locator('.qz-liste [data-nr="1"] img.qz-bilde')).toBeVisible();
  await expect.poll(async () => (await lesDok("quizer", "qrett111")).sporsmal[1].media).toEqual({ type: "image", url: "/media/Ukjent portrett.png" });
  expect((await lesDok("quizer", "qrett111")).sporsmal[1].kort).toMatch(/^yt:/);
});
