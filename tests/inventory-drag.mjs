import { chromium } from 'playwright-core';

const API = 'http://127.0.0.1:3000/api';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const reg = await fetch(API + '/auth/register', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: `qa.pw.${Date.now()}@example.com`, password: 'Test12345!' }),
}).then(r => r.json());

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });

const fail = m => { console.log('FAIL: ' + m); process.exitCode = 1; };
try {
  await page.goto('http://localhost:5173/');
  await page.evaluate(t => { localStorage.setItem('ms_token', t); localStorage.removeItem('ms_slots2'); localStorage.removeItem('ms_slots_uid'); }, reg.token);
  await page.goto('http://localhost:5173/?r=pw1');
  await page.waitForSelector('button:has-text("EKWIPUNEK")');
  await page.click('button:has-text("EKWIPUNEK")');
  await page.waitForSelector('.inv-hotbar .inv-slot');

  const state = () => page.evaluate(() => {
    const els = [...document.querySelectorAll('.inv-grid:not(.inv-hotbar) .inv-slot, .inv-hotbar .inv-slot')];
    const q = el => { const n = el.querySelector('.qty'); return n ? Number(n.textContent) : 0; };
    const g = document.querySelector('.drag-ghost');
    const ghost = g ? Number(g.lastElementChild?.textContent || 0) : 0;
    return { total: els.reduce((a, el) => a + q(el), 0) + ghost, ghost, hot: [...document.querySelectorAll('.inv-hotbar .inv-slot')].map(q) };
  });

  const center = async i => { const b = await page.locator('.inv-hotbar .inv-slot').nth(i).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

  const before = await state();
  console.log('start', before);

  const [x0, y0] = await center(0);
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(200);
  const picked = await state();
  console.log('po podniesieniu', picked);
  if (picked.total !== before.total) fail('podniesienie zmienilo sume');
  if (picked.ghost !== before.hot[0]) fail('kursor nie ma calego stosu');

  const [x5, y5] = await center(5);
  const [x6, y6] = await center(6);
  const [x7, y7] = await center(7);
  await page.mouse.move(x5, y5);
  await page.mouse.down();
  await page.mouse.move(x6, y6, { steps: 8 });
  await page.mouse.move(x7, y7, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const afterDrag = await state();
  console.log('po przeciagnieciu', afterDrag);
  if (afterDrag.total !== before.total) fail('drag zmienil sume sztuk');
  if (!(afterDrag.hot[5] === 1 && afterDrag.hot[6] === 1 && afterDrag.hot[7] === 1)) fail('nie po jednej sztuce na slot');
  if (afterDrag.ghost !== picked.ghost - 3) fail('kursor nie zmniejszyl sie o 3');

  const [x8, y8] = await center(8);
  await page.mouse.move(x8, y8); await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(200);
  const afterClick = await state();
  console.log('po kliknieciu w pusty', afterClick);
  if (afterClick.total !== before.total) fail('klik zmienil sume');
  if (afterClick.hot[8] !== afterDrag.ghost) fail('klik nie odlozyl calego stosu');

  await page.screenshot({ path: 'C:/Users/lited/AppData/Local/Temp/opencode/drag-ok.png' });
  if (!process.exitCode) console.log('PASS');
} finally {
  await browser.close();
}
