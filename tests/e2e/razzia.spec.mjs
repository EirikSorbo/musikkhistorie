// ============================================================================
//  QUIZ I TIMEN (v7.66), i emulatoren: lærerens vindu og flere mobiler
// ----------------------------------------------------------------------------
//  Hele løpet fra kode til resultat, omlasting på begge sider, sene spillere,
//  navn som tas bort, håndsopprekning, 60 spillere samtidig, og at fasiten
//  aldri kommer til mobilen før tiden er ute.
// ============================================================================
import { test, expect } from "@playwright/test";
import { såFrø, lesDok, rydd } from "./frø.mjs";
import { forbered, loggInnSomLaerer, appFeil } from "./hjelp.mjs";
import { FIL, spm, leggQuiz } from "./quiz-frø.mjs";
import { rtdb, rtdbMobil, klargjorSpill, mobil } from "./spillrom.mjs";

// Kort lesetid, så testen ikke venter.
const kort = (q, mer = {}) => ({ ...q, cooldown: 3, ...mer });
const RASK = {
  ...FIL, subject: "Rask",
  questions: [
    kort(FIL.questions[0]),
    kort({ type: "multi", question: "Hvem spilte blues?", answers: ["Bessie Smith", "Muddy Waters", "Otis Redding"], solutions: [0, 1], time: 20, note: "" }),
    kort(FIL.questions[2]),
  ],
};

test.beforeEach(async () => { await såFrø(); await klargjorSpill(); });
test.afterAll(async () => { await rydd(); });

const V = "#modal-quiz-spill";
async function apneSpillet(page, id = "qrask111", fil = RASK) {
  await leggQuiz(id, fil, { sjekket: true });
  await loggInnSomLaerer(page);
  await page.locator("#btn-t-inn-quizer").click();
  await page.locator(`[data-qz-apne="${id}"]`).click();
  await page.locator('#modal-quiz [data-qk="spill"]').click();
  await expect(page.locator(V)).toHaveClass(/open/);
}
async function lagRom(page) {
  await page.locator(`${V} [data-qp="start"]`).click();
  await expect(page.locator(".qp-kode")).toBeVisible();
  return (await page.locator(".qp-kode").textContent()).replace(/\s/g, "");
}
const svar = (m, tekst) => m.locator("[data-qm-svar]", { hasText: tekst });

test("tre mobiler: koden, spørsmålene, poengene, resultatet og tallene som lagres", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const feil = await forbered(page, { rolle: null });
  await apneSpillet(page);
  const kode = await lagRom(page);
  await expect(page.locator(".qp-qr svg")).toBeVisible();
  await expect(page.locator(`${V} .btn.primary`)).toBeDisabled();
  const [kari, ola] = [await mobil(browser, kode, "Kari"), await mobil(browser, kode, "Ola")];
  await expect(kari.locator(".qm-stor")).toHaveText("Du er med, Kari");
  await expect(page.locator(".qp-med h3")).toHaveText("2 er med");
  // Alt mobilen får over nettet, samles, så testen kan lete etter fasiten.
  await page.keyboard.press("ArrowRight");
  await expect(kari.locator(".qm-klar")).toBeVisible();
  await expect(page.locator(".qp-klar")).toHaveText("Gjør deg klar");
  await expect(kari.locator("[data-qm-svar]")).toHaveCount(4);
  await expect(page.locator(".qp-svar li")).toHaveCount(4);
  const foer = JSON.stringify((await rtdb(`spill/${kode}/visning`)));
  expect(foer).not.toMatch(/fasit":\s*\[|Forklaringen|solutions/);
  await svar(kari, "Muddy Waters").click();
  await expect(kari.locator(".qm-stor")).toHaveText("Svaret er sendt");
  await expect(page.locator("#qp-svart")).toHaveText("1 av 2 har svart");
  await svar(ola, "Galt en").click();
  // Alle har svart: fasiten kommer av seg selv.
  await expect(page.locator(".qp-svar .rett")).toContainText("Muddy Waters");
  await expect(kari.locator(".qm-dom")).toHaveText("Riktig");
  await expect(kari.locator(".qm-pluss")).toContainText(/\+\d+ poeng/);
  await expect(ola.locator(".qm-dom")).toHaveText("Feil");
  await expect(ola.locator(".qm-midt")).toContainText("Riktig svar: Muddy Waters");
  await expect(ola.locator(".qm-note")).toHaveText("Forklaringen.");
  await expect(page.locator(".qp-stilling li").first()).toContainText("Kari");
  // En som kommer sent, er med på neste spørsmål.
  const per = await mobil(browser, null, null);
  await per.locator("#qm-kode").fill(kode);
  await per.locator("#qm-navn").fill("Per");
  await per.locator("#qm-bli .btn").click();
  await expect(per.locator(".qm-dom")).toHaveText("Du svarte ikke");
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(kari.locator("[data-qm-svar]")).toHaveCount(3);
  await svar(kari, "Bessie").click();
  await svar(kari, "Muddy").click();
  await kari.locator('[data-qm="send"]').click();
  await svar(per, "Otis").click();
  await per.locator('[data-qm="send"]').click();
  await expect(page.locator("#qp-svart")).toHaveText("2 av 3 har svart");
  await page.keyboard.press("s");
  await expect(ola.locator(".qm-dom")).toHaveText("Du svarte ikke");
  await expect(kari.locator(".qm-pluss")).toContainText("2 på rad");
  await expect(per.locator(".qm-plass")).toContainText("av 3");
  // Tallsvar med glider, felt og knapper.
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(kari.locator("#qm-tall")).toHaveValue("1950");
  await kari.locator('[data-qm-steg="1"]').click({ clickCount: 4 });
  await expect(kari.locator("#qm-tall")).toHaveValue("1954");
  await kari.locator('[data-qm="send"]').click();
  await ola.locator("#qm-tall").fill("1956");
  await ola.locator('[data-qm="send"]').click();
  await per.locator('[data-qm="send"]').click();
  await expect(page.locator(".qp-riktigtall")).toHaveText("1954");
  await expect(page.locator(".qp-linje i")).toHaveCount(4);
  await expect(ola.locator(".qm-dom")).toHaveText("Riktig");
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(page.locator(".qp-pall .p1")).toContainText("Kari");
  await expect(page.locator(".qp-pall .p2")).toContainText("Ola");
  await expect(kari.locator(".qm-stor")).toHaveText("Du vant!");
  await expect(per.locator(".qm-stor")).toContainText("Du ble nummer 3 av 3");
  await expect(page.locator(".qp-vanskelig")).toContainText("% riktig");
  // Svarene er borte med en gang, resten når læreren er ferdig.
  await expect.poll(async () => (await rtdb(`spill/${kode}`))?.svar ?? null).toBeNull();
  await page.locator(`${V} [data-qp="ferdig"]`).click();
  await expect(page.locator(V)).not.toHaveClass(/open/);
  await expect.poll(() => rtdb(`spill/${kode}`)).toBeNull();
  await expect(kari.locator(".qm-stor")).toHaveText("Du vant!");
  await expect.poll(async () => (await lesDok("quizer", "qrask111")).sporsmal.map((s) => s.treff)).toEqual([{ riktig: 1, svar: 2 }, { riktig: 1, svar: 2 }, { riktig: 2, svar: 3 }]);
  const o = (await lesDok("quizer", "oversikt")).quizer.qrask111;
  expect(o.brukt).toBe(new Date().toISOString().slice(0, 10));
  expect(JSON.stringify(await lesDok("quizer", "qrask111"))).not.toMatch(/Kari|Ola/);
  for (const f of [feil, kari._feil, ola._feil, per._feil]) expect(appFeil(f)).toEqual([]);
});

test("omlasting: læreren og mobilen fortsetter der de var, med samme poeng", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await forbered(page, { rolle: null });
  await apneSpillet(page);
  const kode = await lagRom(page);
  const kari = await mobil(browser, kode, "Kari"), ola = await mobil(browser, kode, "Ola");
  await expect(page.locator(".qp-med h3")).toHaveText("2 er med");
  await page.locator(`${V} [data-qp="neste"]`).click();
  await svar(kari, "Muddy Waters").click();
  await expect(kari.locator(".qm-stor")).toHaveText("Svaret er sendt");
  await kari.reload();
  await expect(kari.locator(".qm-stor")).toHaveText("Svaret er sendt");
  await page.reload();
  await expect(page.locator(V)).toHaveClass(/open/);
  await expect(page.locator("#qp-svart")).toHaveText("1 av 2 har svart");
  await svar(ola, "Muddy Waters").click();
  await expect(page.locator(".qp-stilling li")).toHaveCount(2);
  const poeng = await page.locator(".qp-stilling").textContent();
  await page.reload();
  await expect(page.locator(".qp-stilling")).toHaveText(poeng);
  await kari.reload();
  await expect(kari.locator(".qm-dom")).toHaveText("Riktig");
  // Avslutt midt i: resultatet kan vises likevel.
  await page.locator(`${V} [data-qp="avslutt"]`).click();
  await page.locator(".modal-valg").getByRole("button", { name: "Vis resultatet" }).click();
  await expect(page.locator(".qp-pall .p1")).toContainText("Kari");
  await page.reload();
  await expect(page.locator(".qp-pall .p1")).toContainText("Kari");
  await page.locator(`${V} [data-qp="ferdig"]`).click();
  await expect.poll(() => rtdb(`spill/${kode}`)).toBeNull();
});

test("læreren tar bort et navn, stenger for flere, og feil kode gir beskjed", async ({ page, browser }) => {
  test.setTimeout(40_000);
  await forbered(page, { rolle: null });
  await apneSpillet(page);
  const kode = await lagRom(page);
  const m = await mobil(browser, kode, "Tullenavn");
  await page.locator(".qp-fjern").click();
  await expect(m.locator(".qm-feil")).toHaveText("Navnet ditt er tatt bort. Velg et annet.");
  await m.locator("#qm-navn").fill("Kari");
  await m.locator("#qm-bli .btn").click();
  await expect(page.locator(".qp-med li")).toHaveText(["Kari"]);
  await page.locator(`${V} [data-qp="neste"]`).click();
  await svar(m, "Muddy").click();
  await page.locator(`${V} [data-qp="steng"]`).click();
  const sen = await mobil(browser, kode, null);
  await sen.locator("#qm-navn").fill("Sen");
  await expect.poll(async () => (await rtdb(`spill/${kode}/visning`)).stengt).toBe(true);
  await sen.locator("#qm-bli .btn").click();
  await expect(sen.locator(".qm-feil")).toHaveText("Quizen er stengt for flere.");
  await sen.locator("#qm-kode").fill("999999");
  await sen.locator("#qm-bli .btn").click();
  await expect(sen.locator(".qm-feil")).toHaveText("Fant ingen quiz med den koden.");
  await page.locator(`${V} [data-qp="avslutt"]`).click();
  await page.locator(".modal-valg").getByRole("button", { name: "Avslutt" }).click();
  await expect(m.locator(".qm-feil")).toHaveText("Quizen er over.");
});

test("med håndsopprekning går det uten nett, og fasiten venter på læreren", async ({ page }) => {
  await forbered(page, { rolle: null });
  await apneSpillet(page);
  await page.locator(`${V} input[value="hand"]`).check();
  await expect(page.locator("[data-bare-mobil]")).toBeHidden();
  await page.locator(`${V} [data-qp="start"]`).click();
  await expect(page.locator(".qp-svar li")).toHaveCount(4);
  await expect(page.locator(".qp-kodeliten, #qp-svart")).toHaveCount(0);
  await page.locator(`${V} [data-qp="fasit"]`).click();
  await expect(page.locator(".qp-svar .rett")).toContainText("Muddy Waters");
  await expect(page.locator(".qp-svar li > b, .qp-stilling")).toHaveCount(0);
  // Kortet spørsmålet bygger på, åpnes oppå, og spillet står der etterpå.
  await page.locator('[data-qp="kort"]').click();
  await expect(page.locator("#modal-detail")).toHaveClass(/open/);
  await page.keyboard.press("Escape");
  await expect(page.locator("#modal-detail")).not.toHaveClass(/open/);
  for (let i = 0; i < 2; i++) {
    await page.locator(`${V} [data-qp="neste"]`).click();
    await page.locator(`${V} [data-qp="fasit"]`).click();
  }
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(page.locator("#qp-kropp")).toContainText("Det var alle spørsmålene");
  expect(await rtdb("spill")).toBeNull();
  await page.locator(`${V} [data-qp="ferdig"]`).click();
  await expect.poll(async () => (await lesDok("quizer", "qrask111")).brukt).toBe(new Date().toISOString().slice(0, 10));
});

test("60 spillere svarer samtidig, og alle får riktig poeng og plass", async ({ page }) => {
  await forbered(page, { rolle: null });
  await apneSpillet(page, "qmange11", { ...RASK, questions: [kort(spm("Hvem?", "Riktig"))] });
  const kode = await lagRom(page);
  const id = (i) => `simulert-${String(i).padStart(12, "0")}`, T = { ".sv": "timestamp" };
  const inn = await Promise.all(Array.from({ length: 60 }, (_, i) => rtdbMobil(`spill/${kode}/spillere/${id(i)}`, { n: `Spiller ${i}`, t: T })));
  expect(inn.every((r) => r.ok)).toBe(true);
  await expect(page.locator(".qp-med h3")).toHaveText("60 er med");
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(page.locator(".qp-svar li")).toHaveCount(4);
  const vis = await rtdb(`spill/${kode}/visning`), riktig = vis.svar.indexOf("Riktig");
  const ut = await Promise.all(Array.from({ length: 60 }, (_, i) => rtdbMobil(`spill/${kode}/svar/q0/${id(i)}`, { v: String(i % 3 ? riktig : (riktig + 1) % 4), t: T })));
  expect(ut.every((r) => r.ok)).toBe(true);
  await expect(page.locator(".qp-svar .rett > b")).toHaveText("40");
  const stilling = await expect.poll(async () => Object.keys((await rtdb(`spill/${kode}/stilling`)) || {}).length).toBe(60).then(() => rtdb(`spill/${kode}/stilling`));
  expect(Object.values(stilling).filter((s) => s.r === 1 && s.d > 0)).toHaveLength(40);
  expect(Object.values(stilling).filter((s) => s.r === 0 && s.p === 0 && s.pl === 41)).toHaveLength(20);
});

test("fasiten når aldri mobilen før tiden er ute, heller ikke i det som sendes over nettet", async ({ page, browser }) => {
  await forbered(page, { rolle: null });
  await apneSpillet(page);
  const kode = await lagRom(page);
  const c = await browser.newContext({ viewport: { width: 375, height: 740 } });
  const m = await c.newPage(), mottatt = [];
  m.on("websocket", (ws) => ws.on("framereceived", (f) => mottatt.push(String(f.payload))));
  await m.goto(`/quiz.html?emulator=1&kode=${kode}`);
  await m.locator("#qm-navn").fill("Kari");
  await m.locator("#qm-bli .btn").click();
  await expect(m.locator(".qm-stor")).toBeVisible();
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(m.locator("[data-qm-svar]")).toHaveCount(4);
  expect(mottatt.join("")).toContain("Hvem gjorde deltabluesen elektrisk?");
  expect(mottatt.join("")).not.toMatch(/"fasit":|Forklaringen/);
  await page.keyboard.press("s");
  await expect(m.locator(".qm-dom")).toBeVisible();
  expect(mottatt.join("")).toMatch(/"fasit":/);
});
