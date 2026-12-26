// ============================================================================
//  DUELLEN (v7.69), i emulatoren: to mobiler, uten innlogging, med de ekte reglene
// ============================================================================
import { test, expect } from "@playwright/test";
import { såFrø, skrivDok, rydd, INNHOLD, byggTestpakke } from "./frø.mjs";
import { forbered, apne, appFeil } from "./hjelp.mjs";
import { FIL, leggQuiz } from "./quiz-frø.mjs";
import { klargjorSpill, rtdb, rtdbMobil } from "./spillrom.mjs";
import { apenPost } from "../../js/quiz/quiz-modell.js";
import { duellSporsmal, nyDuell } from "../../js/quiz/duell-modell.js";

const synlig = (mer = {}) => skrivDok("content", "synlighet", { ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, quiz: false, duell: false, ...mer } });
let quiz;

test.beforeEach(async () => {
  await såFrø();
  await klargjorSpill();
  quiz = await leggQuiz("qapen111", FIL, { sjekket: true, apen: true });
  await skrivDok("content", "apneQuizer", { quizer: { qapen111: apenPost(quiz) } });
  await synlig();
  await byggTestpakke();
});
test.afterAll(async () => { await rydd(); });

async function mobilside(browser) {
  const c = await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true });
  const p = await c.newPage();
  p._feil = await forbered(p);
  return p;
}
const FASIT = { "Hvem gjorde": "Muddy Waters", "Hvilket selskap": "Chess" };
// Svarer på spørsmålet som står: riktig, galt, eller et tall.
async function svar(p, rett, tall) {
  await expect(p.locator("[data-du-svar]:enabled, #qm-tall").first()).toBeVisible({ timeout: 12_000 });
  if (await p.locator("#qm-tall").count()) {
    await p.locator("#qm-tall").fill(String(tall));
    return p.locator('[data-qm="send"]').click();
  }
  const q = await p.locator("#du-spm").textContent(), riktig = FASIT[Object.keys(FASIT).find((k) => q.startsWith(k))];
  await p.locator("[data-du-svar]", { hasText: rett ? riktig : "Galt en" }).click();
}
const poeng = async (p) => (await p.locator(".du-tavle dd").allTextContents()).map(Number);
const neste = (p) => p.locator('[data-du="klar"]').click();

// Et rom rett i databasen, for testene som ikke handler om å lage det.
async function rom(kode, mer = {}) {
  await rtdb(`duell/${kode}`, { oppsett: { quiz: JSON.stringify(nyDuell({ id: quiz.id, tittel: quiz.tittel, sporsmal: duellSporsmal(quiz) })), tid: 10, laget: Date.now() }, spillere: { a: { n: "Kari", t: Date.now() } }, ...mer });
}
const som = (p, kode, hvem, navn) => p.addInitScript(([k, h, n]) => { if (!sessionStorage.getItem("satt")) { sessionStorage.setItem("satt", "1"); localStorage.setItem("pensum-duell", JSON.stringify({ kode: k, hvem: h, navn: n })); } }, [kode, hvem, navn]);

test("fra quizen i appen til resultat og omkamp", async ({ browser }) => {
  test.setTimeout(75_000);
  const a = await mobilside(browser), b = await mobilside(browser);
  await apne(a, "/index.html");
  await a.locator(".nav-quiz").click();
  await a.locator('[data-so-quiz="qapen111"]').click();
  await a.locator('[data-so="duell"]').click();
  await expect(a.locator("#du-lag")).toContainText("Chicago");
  await a.locator("#du-lag .btn").click();
  await expect(a.locator(".qm-feil")).toHaveText("Skriv et navn.");
  await a.locator("#du-navn").fill("Kari");
  await a.locator("#du-lag .btn").click();
  await expect(a.locator(".du-venter .qp-qr svg")).toBeVisible();
  const kode = (await a.locator(".du-kode").textContent()).replace(/\D/g, "");
  await b.goto(`/quiz.html?emulator=1&duell=${kode}`);
  await expect(b.locator("h1")).toHaveText("Duell mot Kari");
  await b.locator("#du-navn").fill("Ola");
  await b.locator("#du-bli .btn").click();
  await expect(a.locator("#du-spm")).toBeVisible();
  for (let i = 1; i <= 3; i++) {
    await expect(a.locator(".qm-topp")).toContainText(`Spørsmål ${i} av 3`);
    await expect(b.locator(".qm-topp")).toContainText(`Spørsmål ${i} av 3`);
    expect(await a.locator("#du-spm").textContent()).toBe(await b.locator("#du-spm").textContent());
    await svar(a, true, 1954);
    await expect(a.locator("#quiz")).toContainText("Venter på Ola");
    await expect(b.locator("#quiz")).not.toContainText("Kari har svart");
    await svar(b, false, 1950);
    await expect(a.locator(".so-dom")).toContainText(/Riktig|Blink/);
    await expect(b.locator(".so-dom")).toContainText(/Feil|Ikke nærmest/);
    await expect.poll(async () => { const [x, y] = await poeng(a), [z, w] = await poeng(b); return x === w && y === z && x > 500 * i && y === 0; }).toBe(true);
    await neste(a);
    if (i < 3) await expect(a.locator(".ov-knapper")).toContainText("Venter på Ola");
    await neste(b);
  }
  await expect(a.locator("#du-resultat")).toHaveText("Du vant!");
  await expect(b.locator("#du-resultat")).toHaveText("Kari vant");
  await expect(b.locator(".so-gjennom > li")).toHaveCount(3);
  await expect(b.locator('.so-gjennom a[href*="vis="]')).toHaveAttribute("href", "index.html?vis=artist%3Amuddy");
  await b.locator('[data-du="omkamp"]').click();
  await expect(b.locator(".du-venter")).toContainText("Venter på omkampen");
  await expect(a.locator(".du-slutt")).toContainText("Ola vil ha omkamp.");
  await a.locator('[data-du="omkamp"]').click();
  await expect(a.locator("#du-spm")).toBeVisible();
  await expect(b.locator("#du-spm")).toBeVisible();
  expect(await poeng(a)).toEqual([0, 0]);
  await expect.poll(() => rtdb(`duell/${kode}`)).toBeNull();
  expect(appFeil([...a._feil, ...b._feil])).toEqual([]);
});

test("koden skrevet inn, omlasting midt i, og den ene avslutter", async ({ browser }) => {
  await rom("654321");
  const a = await mobilside(browser), b = await mobilside(browser);
  await som(a, "654321", "a", "Kari");
  await a.goto("/quiz.html?emulator=1");
  await expect(a.locator(".du-venter")).toBeVisible();
  await b.goto("/quiz.html?emulator=1");
  await b.locator("#qm-kode").fill("654321");
  await b.locator("#qm-navn").fill("Ola");
  await b.locator("#qm-bli .btn").click();
  await svar(b, true, 1954);
  await b.reload();
  await expect(b.locator("#quiz")).toContainText("Venter på Kari");
  await svar(a, false, 1931);
  await expect(b.locator(".so-dom")).toContainText(/Riktig|Blink/);
  // En tredje slipper ikke inn.
  const c = await mobilside(browser);
  await c.goto("/quiz.html?emulator=1&duell=654321");
  await expect(c.locator("#quiz")).toContainText("Duellen er full");
  expect((await rtdbMobil("duell/654321/spillere/b", { n: "Per", t: { ".sv": "timestamp" } })).status).toBe(401);
  await a.locator('[data-du="spor"]').click();
  await a.locator('[data-du="avslutt"]').click();
  await expect(a.locator("#du-resultat")).toHaveText("Du avsluttet duellen");
  await expect(b.locator("#du-resultat")).toHaveText("Kari avsluttet duellen");
  await expect(b.locator('[data-du="omkamp"]')).toHaveCount(0);
  await b.locator('[data-du="ut"]').click();
  await expect(b).toHaveURL(/index\.html/);
  await expect(b.locator("#modal-solo")).toHaveClass(/open/);
});

test("tiden går ut for den som er borte, og den andre går videre alene", async ({ browser }) => {
  test.setTimeout(60_000);
  await rom("654321", { spillere: { a: { n: "Kari", t: 1 }, b: { n: "Ola", t: 2 } } });
  // Bare Ola er der. Kari laget rommet, så Ola må starte spørsmålet selv.
  const b = await mobilside(browser);
  await som(b, "654321", "b", "Ola");
  await b.goto("/quiz.html?emulator=1");
  await svar(b, true, 1954);
  await expect(b.locator(".so-dom")).toContainText(/Riktig|Blink/, { timeout: 15_000 });
  await neste(b);
  await b.locator('[data-du="alene"]').click({ timeout: 12_000 });
  await expect(b.locator(".qm-topp")).toContainText("Spørsmål 2 av 3");
});

test("bryteren av: ingen duellknapp. Ukjent kode og tom start: tydelig beskjed", async ({ browser }) => {
  await synlig({ duell: true });
  await byggTestpakke();
  const p = await mobilside(browser);
  await apne(p, "/index.html?quiz=1");
  await p.locator('[data-so-quiz="qapen111"]').click();
  await expect(p.locator('#modal-solo [type="submit"]')).toBeVisible();
  await expect(p.locator('[data-so="duell"]')).toHaveCount(0);
  await p.goto("/quiz.html?duell=ny");
  await expect(p.locator("#quiz")).toContainText("Velg en quiz først");
  await p.goto("/quiz.html?duell=123123");
  await expect(p.locator("#quiz")).toContainText("Fant ikke duellen");
  await p.goto("/quiz.html?kode=123123");
  await p.locator("#qm-navn").fill("Per");
  await p.locator("#qm-bli .btn").click();
  await expect(p.locator(".qm-feil")).toHaveText("Fant ingen quiz med den koden.");
});
