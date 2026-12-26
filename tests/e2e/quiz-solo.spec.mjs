// ============================================================================
//  SOLO (v7.68), i emulatoren: læreren åpner, studentene tar quizen alene
// ============================================================================
import { test, expect } from "@playwright/test";
import { såFrø, skrivDok, lesDok, rydd, INNHOLD, byggTestpakke } from "./frø.mjs";
import { forbered, apne, loggInnSomLaerer, appFeil } from "./hjelp.mjs";
import { FIL, EB, spm, leggQuiz } from "./quiz-frø.mjs";
import { apenPost } from "../../js/quiz/quiz-modell.js";

const V = "#modal-solo";
const synlig = (mer) => skrivDok("content", "synlighet", { ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, quiz: false, ...mer } });
// En quiz som alt er åpnet, slik quiz-lager.js ville skrevet den.
async function apen(id, fil = FIL) {
  const q = await leggQuiz(id, fil, { sjekket: true, apen: true });
  const d = (await lesDok("content", "apneQuizer")) || { quizer: {} };
  d.quizer[id] = apenPost(q);
  await skrivDok("content", "apneQuizer", d);
}
const primar = (page) => page.locator(`${V} .ov-knapper .btn.primary`);

test.beforeEach(async () => { await såFrø(); });
test.afterAll(async () => { await rydd(); });

test("læreren åpner og stenger, og studentenes liste følger med", async ({ page }) => {
  const feil = await forbered(page, { rolle: null });
  await synlig();
  await leggQuiz("qklar111", FIL, { sjekket: true, brukt: "2026-12-10" });
  await leggQuiz("qklar222", { ...FIL, subject: "Chicago 2" }, { sjekket: true, brukt: "2026-12-10" });
  await leggQuiz("qusjekket", { ...FIL, subject: "Ikke klar" });
  await loggInnSomLaerer(page);
  await page.locator("#btn-t-inn-quizer").click();
  await expect(page.locator(".qz-sist")).toContainText("2 quizer ble brukt 10. des.");
  // En quiz som ikke er sjekket, kan ikke åpnes, men læreren kan prøve den.
  await page.locator('[data-qz-apne="qusjekket"]').click();
  await expect(page.locator('[data-qk="apen"]')).toHaveCount(0);
  await page.locator('[data-qk="prov"]').click();
  await expect(page.locator(V)).toContainText("Ingenting lagres");
  await primar(page).click();
  await page.locator(`${V} [data-so-svar]`, { hasText: "Muddy Waters" }).click();
  await expect(page.locator(`${V} .so-dom`)).toHaveText("Riktig");
  expect(await page.evaluate(() => localStorage.getItem("pensum-quiz-solo"))).toBeNull();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  // Én åpnes og stenges fra vinduet sitt.
  await page.locator('[data-qz-apne="qklar111"]').click();
  await page.locator('[data-qk="apen"]').click();
  await expect(page.locator(".qz-status")).toContainText("Åpen for studentene");
  await expect.poll(async () => (await lesDok("content", "apneQuizer"))?.quizer?.qklar111).toEqual({ tittel: "Chicago", sted: EB, sjangernavn: "Electric blues", niva: "grunnleggende", antall: 3 });
  expect((await lesDok("quizer", "qklar111")).apen).toBe(true);
  await page.locator('[data-qk="apen"]').click();
  await expect.poll(async () => (await lesDok("content", "apneQuizer")).quizer.qklar111).toBeUndefined();
  await page.keyboard.press("Escape");
  // De siste åpnes samlet.
  await page.locator('[data-qz="apne-sist"]').click();
  await expect(page.locator(".qz-sist")).toBeHidden();
  await expect.poll(async () => Object.keys((await lesDok("content", "apneQuizer")).quizer).sort()).toEqual(["qklar111", "qklar222"]);
  await expect(page.locator('[data-qz-apne="qklar111"] .qz-merke')).toHaveText("Åpen");
  // Slettes quizen, forsvinner den fra lista.
  await page.locator('[data-qz-apne="qklar222"]').click();
  await page.locator('[data-qk="slett"]').click();
  await page.locator(".modal-valg").getByRole("button", { name: "Slett" }).click();
  await expect.poll(async () => Object.keys((await lesDok("content", "apneQuizer")).quizer)).toEqual(["qklar111"]);
  expect(appFeil(feil)).toEqual([]);
});

test("studenten tar quizen med alternativer, tar pause, fortsetter etter omlasting og ser resultatet", async ({ page }) => {
  await synlig();
  await apen("qapen111", { ...FIL, questions: [...FIL.questions, { type: "multi", question: "Hvem spilte gitar?", answers: ["Muddy", "Buddy", "Bessie", "Ma"], solutions: [0, 1], note: "" }] });
  await byggTestpakke();
  const feil = await forbered(page);
  await apne(page, "/index.html");
  await page.locator(".nav-quiz").click();
  await expect(page.locator(V)).toContainText("Electric blues · 4 spørsmål · Grunnleggende");
  await page.locator('[data-so-quiz="qapen111"]').click();
  await primar(page).click();
  await expect(page.locator(".so-spill .ov-topp")).toContainText("Spørsmål 1 av 4");
  await page.locator(`${V} [data-so-svar]`, { hasText: "Galt en" }).click();
  await expect(page.locator(".so-dom")).toHaveText("Ikke riktig");
  await expect(page.locator(".qp-svar .rett")).toContainText("Muddy Waters");
  await expect(page.locator(".qp-svar .mitt")).toContainText("Galt en");
  await expect(primar(page)).toBeFocused();
  // Lenka til kortet åpner det oppå, og lukkes tilbake til quizen.
  await page.locator(`${V} [data-so-kort]`).click();
  await expect(page.locator("#modal-detail")).toContainText("Muddy Waters");
  await page.keyboard.press("Escape");
  await primar(page).click();
  // Bokstavene velger svar.
  const plass = await page.locator(`${V} [data-so-svar]`).allTextContents().then((x) => x.findIndex((t) => t.includes("Chess")));
  await page.keyboard.press("abcd"[plass]);
  await expect(page.locator(".so-dom")).toHaveText("Riktig");
  await page.reload();
  await page.locator(".nav-quiz").click();
  await expect(page.locator(".so-status")).toHaveText("På nr. 2 av 4");
  await page.locator('[data-so-quiz="qapen111"]').click();
  await expect(primar(page)).toHaveText("Fortsett på nr. 2");
  await primar(page).click();
  await expect(page.locator(".so-dom")).toHaveText("Riktig");
  await primar(page).click();
  // Tallet kan være litt feil, og Enter svarer.
  await expect(page.locator("#so-tekst")).toBeFocused();
  await page.keyboard.type("1955");
  await page.keyboard.press("Enter");
  await expect(page.locator(".so-dom")).toHaveText("Riktig");
  await page.keyboard.press("Enter");
  await expect(primar(page)).toBeDisabled();
  for (const n of ["Muddy", "Buddy"]) await page.locator(`${V} [data-so-svar]`, { hasText: n }).click();
  await primar(page).click();
  await expect(page.locator(".so-dom")).toHaveText("Riktig");
  await primar(page).click();
  await expect(page.locator("#so-resultat")).toHaveText("3 av 4 riktige");
  await expect(page.locator(".so-gjennom > .feil")).toContainText("Du svarte Galt en");
  await page.locator(`${V} [data-so="alle"]`).click();
  await expect(page.locator(".so-status")).toHaveText("Sist 3 av 4");
  expect(appFeil(feil)).toEqual([]);
});

test("skriv svaret, skjult fasit og klokka", async ({ page }) => {
  await synlig();
  await apen("qapen111");
  await byggTestpakke();
  await forbered(page);
  await apne(page, "/index.html?quiz=1");
  await page.locator('[data-so-quiz="qapen111"]').click();
  await page.locator(`${V} input[value="skriv"]`).check();
  await primar(page).click();
  await page.locator("#so-tekst").fill("Mudy Waters");
  await primar(page).click();
  await expect(page.locator(".so-dom")).toHaveText("Riktig");
  await primar(page).click();
  await page.locator("#so-tekst").fill("Sjakk");
  await page.keyboard.press("Enter");
  await expect(page.locator(".so-dom")).toHaveText("Ikke riktig. Du skrev «Sjakk»");
  await page.locator('[data-so="endre"]').click();
  await expect(page.locator(".so-dom")).toHaveText("Riktig");
  // Pause, bytte til skjult fasit, og fortsette.
  await page.locator('[data-so="pause"]').click();
  await page.locator(`${V} input[value="skjult"]`).check();
  await primar(page).click();
  await primar(page).click();
  await expect(page.locator(`${V} [data-so-svar]`)).toHaveCount(0);
  await page.locator('[data-so="vis"]').click();
  await expect(page.locator(".so-fasit")).toContainText("1954");
  await page.locator('[data-so="bommet"]').click();
  await expect(page.locator("#so-resultat")).toHaveText("2 av 3 riktige");
});

test("klokka går bare mens spørsmålet er framme, og svarer når tiden er ute", async ({ page }) => {
  test.setTimeout(60_000);
  await synlig();
  await apen("qapen111");
  await byggTestpakke();
  await forbered(page);
  await apne(page, "/index.html");
  await page.locator(".nav-quiz").click();
  await expect(page.locator(V)).toHaveClass(/open/);
  await page.keyboard.press("Escape");
  await expect(page.locator(V)).not.toHaveClass(/open/);
  await page.locator(".nav-quiz").click();
  await page.locator('[data-so-quiz="qapen111"]').click();
  await page.locator(`${V} select`).selectOption("15");
  await primar(page).click();
  const tid = page.locator("#so-klokke b");
  await expect.poll(async () => Number(await tid.textContent())).toBeLessThan(14);
  // Noe ligger oppå: klokka står.
  await page.keyboard.press("s");
  await expect(page.locator("#modal-sok")).toHaveClass(/open/);
  const sto = await tid.textContent();
  await page.waitForTimeout(1500);
  expect(await tid.textContent()).toBe(sto);
  await page.keyboard.press("Escape");
  await expect(page.locator(".so-dom")).toHaveText("Du rakk ikke å svare", { timeout: 20_000 });
});

test("bryteren av: ingen inngang. Stengt mens lista står åpen: tydelig beskjed", async ({ page }) => {
  await apen("qapen111");
  await synlig({ quiz: true });
  await byggTestpakke();
  await forbered(page);
  await apne(page, "/index.html?vis=sjanger:Electric%20blues");
  await expect(page.locator("#modal-sjanger")).toHaveClass(/open/);
  await expect(page.locator(".gx-solo-btn")).toHaveCount(0);
  await expect(page.locator(".nav-quiz")).toBeHidden();
  await synlig();
  await byggTestpakke();
  await apne(page, "/index.html?vis=sjanger:Electric%20blues");
  await page.locator(".gx-solo-btn").click();
  await expect(page.locator(`${V}-tittel`)).toHaveText("Chicago");
  await skrivDok("quizer", "qapen111", { ...(await lesDok("quizer", "qapen111")), apen: false });
  await primar(page).click();
  await expect(page.locator(`${V} [role="alert"]`)).toHaveText("Quizen er ikke åpen lenger.");
});

test("en åpen quiz er med i den delte timen", async ({ page }) => {
  await synlig({ fraTimene: false });
  await apen("qapen111");
  await leggQuiz("qstengt1", { ...FIL, subject: "Stengt" }, { sjekket: true });
  await skrivDok("content", "presentasjoner", { planer: { pq: { tittel: "Bluestimen", laget: "2026-12-20T10:00:00.000Z", dato: "2026-12-20", delt: true, stopp: [{ vis: "artist:muddy" }, { vis: "quiz:qstengt1" }, { vis: "quiz:qapen111" }, { vis: "artist:bessie" }] } } });
  await byggTestpakke();
  const feil = await forbered(page);
  await apne(page, "/index.html?presentasjon=pq&gjennomgang=1");
  await expect(page.locator("#modal-pres-oversikt")).toContainText("Quizer");
  await expect(page.locator("#modal-pres-oversikt")).not.toContainText("Stengt");
  await page.locator("#pres-neste").click();
  await expect(page.locator("#pres-teller")).toHaveText("1/3");
  await page.locator("#pres-neste").click();
  await expect(page.locator(`${V}-tittel`)).toHaveText("Chicago");
  await primar(page).click();
  await expect(page.locator(".so-spill")).toBeVisible();
  await page.keyboard.press("2");
  await expect(page.locator(".so-dom")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator(".so-spill .ov-topp")).toContainText("Spørsmål 2 av 3");
  await page.locator("#pres-neste").click();
  await expect(page.locator("#modal-detail")).toContainText("Bessie Smith");
  expect(appFeil(feil)).toEqual([]);
});

test("studenten finner en åpen quiz i søket, men ikke en stengt", async ({ page }) => {
  await synlig();
  await apen("qapen111", { ...FIL, subject: "Prøve i Chicago" });
  await leggQuiz("qstengt1", { ...FIL, subject: "Prøve som er stengt" }, { sjekket: true });
  await byggTestpakke();
  await forbered(page);
  await apne(page, "/index.html");
  await expect(page.locator(".nav-quiz")).toBeVisible();
  await page.keyboard.press("s");
  await page.locator("#sok-felt").fill("prøve");
  await expect(page.locator('[data-sok-gruppe="quiz"] [data-sok-i]')).toHaveCount(1);
  await page.locator('[data-sok-gruppe="quiz"] [data-sok-i]').click();
  await expect(page.locator(`${V}-tittel`)).toHaveText("Prøve i Chicago");
});
