// Generuje ikony i ekrany startowe Androida z public/textures/livi.png (512x512).
// Wymaga playwright-core + lokalnej przeglądarki (Edge/Chrome) — skrypt pomocniczy, nie jest częścią builda.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = 'file:///' + path.join(root, 'public/textures/livi.png').replace(/\\/g, '/');
const res = path.join(root, 'android/app/src/main/res');
const EDGE = process.env.BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const executablePath = fs.existsSync(EDGE) ? EDGE : undefined;

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage();
await page.goto(src);

// Rysuje obraz na płótnie (kwadrat lub prostokąt) z podanym tłem i zapisuje PNG jako base64.
async function render(w, h, mode) {
  return page.evaluate(async ({ w, h, mode }) => {
    const img = document.querySelector('img');
    if (img && !img.complete) await new Promise(r => { img.onload = r; img.onerror = r; });
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    if (mode === 'bg') { g.fillStyle = '#0b100d'; g.fillRect(0, 0, w, h); }
    if (mode === 'round') {
      g.save(); g.beginPath(); g.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, Math.PI * 2); g.clip();
      g.fillStyle = '#0b100d'; g.fillRect(0, 0, w, h);
      const s = Math.min(w, h) * 0.86, x = (w - s) / 2, y = (h - s) / 2;
      g.drawImage(img, x, y, s, s); g.restore();
    } else if (mode === 'fg') {
      // Adaptive foreground: logo w centralnym bezpiecznym obszarze 66/108.
      const s = Math.min(w, h) * (66 / 108), x = (w - s) / 2, y = (h - s) / 2;
      g.drawImage(img, x, y, s, s);
    } else if (mode === 'splash') {
      const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, '#132018'); grad.addColorStop(1, '#0b100d');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      const s = Math.min(w, h) * 0.42, x = (w - s) / 2, y = h / 2 - s * 0.62;
      g.drawImage(img, x, y, s, s);
      g.fillStyle = '#f6e8c2'; g.textAlign = 'center'; g.font = `bold ${Math.round(Math.min(w, h) * 0.075)}px sans-serif`;
      g.fillText('MINESTARS', w / 2, h / 2 + s * 0.62);
      g.fillStyle = '#b8a67a'; g.font = `${Math.round(Math.min(w, h) * 0.032)}px sans-serif`;
      g.fillText('Minecraft RPG', w / 2, h / 2 + s * 0.62 + Math.round(Math.min(w, h) * 0.06));
    } else {
      if (mode === 'bg') { /* tło */ }
      const s = Math.min(w, h) * (mode === 'icon' ? 0.9 : 0.86), x = (w - s) / 2, y = (h - s) / 2;
      g.drawImage(img, x, y, s, s);
    }
    return c.toDataURL('image/png').split(',')[1];
  }, { w, h, mode });
}
async function save(rel, w, h, mode) {
  const b64 = await render(w, h, mode);
  const out = path.join(res, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));
  console.log('ok', rel, w + 'x' + h);
}

const density = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(density)) {
  await save(`mipmap-${d}/ic_launcher.png`, Math.round(48 * k), Math.round(48 * k), 'icon');
  await save(`mipmap-${d}/ic_launcher_round.png`, Math.round(48 * k), Math.round(48 * k), 'round');
  await save(`mipmap-${d}/ic_launcher_foreground.png`, Math.round(108 * k), Math.round(108 * k), 'fg');
}
// Ekrany startowe (port/land, wszystkie gęstości + bazowy drawable 480x320).
const ratios = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(ratios)) {
  await save(`drawable-port-${d}/splash.png`, Math.round(320 * k), Math.round(480 * k), 'splash');
  await save(`drawable-land-${d}/splash.png`, Math.round(480 * k), Math.round(320 * k), 'splash');
}
await save('drawable/splash.png', 480, 320, 'splash');
await browser.close();
console.log('Ikony i splash gotowe.');
