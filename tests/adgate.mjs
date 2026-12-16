// Smoke-test AdGateOverlay na webie (Playwright + Vite dev server):
// ładowanie → fallback (brak natywnego AdMob) → przycisk „POMIŃ” zamyka panel.
import fs from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const EDGE = process.env.BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const executablePath = fs.existsSync(EDGE) ? EDGE : undefined;

const server = await createServer({ server: { port: 5199, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls?.local?.[0] || 'http://127.0.0.1:5199/';
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
let failed = false;
const fail = m => { console.log('FAIL: ' + m); failed = true; };
try {
  await page.goto(base + 'tests/adgate.html');
  await page.waitForSelector('.ad-overlay .ad-box', { timeout: 8000 });
  const initial = await page.locator('.ad-box').innerText();
  if (!/REKLAMA/.test(initial)) fail('brak nagłówka REKLAMA w panelu: ' + initial);
  if (!/niewidoczny/i.test(initial)) fail('brak informacji o niewidzialności: ' + initial);
  // na webie showShopInterstitial zwraca {shown:false, reason:'web'} → fallback z przyciskiem POMIŃ
  await page.waitForSelector('.ad-skip', { timeout: 8000 });
  const boxText = await page.locator('.ad-box').innerText();
  if (!/POMIŃ/.test(boxText)) fail('brak przycisku POMIŃ');
  if (!/niedostępna/i.test(boxText)) fail('fallback bez komunikatu o niedostępnej reklamie: ' + boxText);
  if (await page.locator('.ad-overlay').count() !== 1) fail('panel powinien być widoczny przed kliknięciem');
  const bar = await page.locator('.ad-bar i').evaluate(el => el.style.width);
  if (!/%$/.test(bar)) fail('brak paska postępu: ' + bar);
  await page.click('.ad-skip');
  await page.waitForSelector('#closed', { timeout: 4000 });
  if (await page.locator('.ad-overlay').count() !== 0) fail('panel nie zniknął po POMIŃ');
  if (!(await page.evaluate(() => window.__adSkipped === true))) fail('onSkip nie został wywołany');
  if (!failed) console.log('OK: AdGateOverlay — ładowanie → fallback → POMIŃ');
} catch (e) {
  fail(e?.message || String(e));
} finally {
  await browser.close().catch(() => {});
  await server.close().catch(() => {});
}
if (failed) process.exitCode = 1;
