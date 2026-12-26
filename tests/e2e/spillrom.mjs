// ============================================================================
//  SPILLDATABASEN I TESTENE (v7.66)
// ----------------------------------------------------------------------------
//  Leser og skriver Realtime Database-emulatoren rett, forbi reglene, og legger
//  inn reglene fra database.rules.json. spillere() lager mobiler i egne
//  nettlesere, uten innlogging, som hos studentene.
// ============================================================================
import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";

const BASE = "http://127.0.0.1:9000";
const EIER = { headers: { authorization: "Bearer owner" } };
const adr = (sti) => `${BASE}/${sti}.json?ns=demo-pensum`;

export async function rtdb(sti, verdi) {
  const r = await fetch(adr(sti), verdi === undefined ? EIER : { ...EIER, method: "PUT", body: JSON.stringify(verdi) });
  if (!r.ok) throw new Error(`${sti}: ${r.status} ${await r.text()}`);
  return r.json();
}
// Som en mobil: uten innlogging, så reglene gjelder.
export const rtdbMobil = (sti, verdi) => fetch(adr(sti), { method: "PUT", body: JSON.stringify(verdi) });

export async function klargjorSpill() {
  const r = await fetch(adr(".settings/rules"), { ...EIER, method: "PUT", body: readFileSync(new URL("../../database.rules.json", import.meta.url), "utf8") });
  if (!r.ok) throw new Error(`reglene: ${r.status} ${await r.text()}`);
  await rtdb("", null);
}

export async function mobil(browser, kode, navn, { kontekst = null } = {}) {
  const c = kontekst || await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true });
  const page = await c.newPage();
  const feil = [];
  page.on("pageerror", (e) => feil.push(String(e?.message || e)));
  page.on("console", (m) => { if (m.type() === "error") feil.push(m.text()); });
  page._feil = feil;
  await page.goto(`/quiz.html?emulator=1${kode ? `&kode=${kode}` : ""}`);
  if (navn) {
    await page.locator("#qm-navn").fill(navn);
    await page.locator("#qm-bli .btn").click();
    await expect(page.locator(".qm-stor, .qm-spm, .qm-dom")).toBeVisible();
  }
  return page;
}
