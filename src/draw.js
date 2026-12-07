import { NPCS, STRUCTS, tileAt, resourceAt, hash, isRiver } from './shared/game.js';
const T = 32, S = 2; // kafel 32px, piksel skina = 2px
const rng = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pick = (a, r) => a[(r() * a.length) | 0];
const rgb = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
function mk(fn, seed) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 16; const g = cv.getContext('2d'), im = g.createImageData(16, 16), r = rng(seed);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) im.data.set([...rgb(fn(x, y, r)), 255], (y * 16 + x) * 4);
  g.putImageData(im, 0, 0); return cv;
}
let TX = null;
function build() {
  const P = (pal, seed) => mk((x, y, r) => pick(pal, r), seed);
  const stone = ['#7d7d7d', '#868686', '#747474', '#7d7d7d', '#8c8c8c'];
  const ore = (col, seed) => { const spots = new Set(['3,3', '4,3', '3,4', '10,5', '11,5', '11,6', '6,10', '7,10', '7,11', '12,11', '12,12', '2,12', '3,12']); return mk((x, y, r) => spots.has(x + ',' + y) ? col : pick(stone, r), seed); };
  return {
    grass: [1, 2, 3, 4].map(i => P(['#5da23a', '#67ae42', '#58983a', '#6fb847', '#62a83e'], i)),
    dirt: P(['#866043', '#7a553a', '#8f6a4b', '#6f4c33', '#80593d'], 5),
    path: mk((x, y, r) => (x < 1 || y < 1 || x > 14 || y > 14) ? '#7f6537' : pick(['#9b7d49', '#8f7242', '#a68a55', '#97794a'], r), 6),
    stone: P(stone, 7), cave: P(['#3c3c40', '#434347', '#37373b', '#3c3c40'], 8),
    cobble: mk((x, y, r) => { const row = (y / 4) | 0, off = row % 2 ? 3 : 0; return ((x + off) % 5 === 0 || y % 4 === 0) ? '#4d4d4d' : ['#707070', '#7c7c7c', '#686868', '#848484'][(((x + off) / 5 | 0) * 7 + row * 3) % 4]; }, 9),
    planks: mk((x, y, r) => y % 4 === 0 ? '#8f6e3f' : pick(['#b8945f', '#b08b57', '#bc9864'], r), 10),
    roof: mk((x, y, r) => y % 4 === 0 ? '#2a1a0e' : pick(['#4a3220', '#53391f', '#46301c'], r), 11),
    log: mk((x, y, r) => pick(x % 4 === 0 ? ['#4e3b22', '#52391f'] : ['#6b5232', '#745a38', '#5e4629'], r), 12),
    leaves: P(['#2f7a2a', '#3a8a33', '#256b22', '#44a03a', '#1f5c1d'], 13),
    sand: P(['#dbd3a0', '#d3cb97', '#e2daa8', '#d8cf9c'], 14),
    water: [0, 1, 2, 3].map(f => mk((x, y, r) => Math.sin((x + f * 4) * .8 + y * .5) > .8 ? '#6b98f0' : pick(['#3b6fe0', '#336ad8', '#4580ec', '#3b6fe0'], r), 20 + f)),
    farm: mk((x, y) => y % 4 < 2 ? '#4a2f1a' : '#5a3a22', 15),
    wheat: mk((x, y, r) => x % 4 === 1 ? (y < 5 ? '#d8c248' : '#6fae3a') : (x % 4 === 3 && y > 4 ? '#4f9030' : '#5a3a22'), 16),
    wool_w: P(['#e9ecec', '#e2e5e5'], 17), wool_r: P(['#b02e26', '#a52a22'], 18),
    coal_ore: ore('#1b1b1b', 30), iron_ore: ore('#d8af93', 31), gold_ore: ore('#fcee4b', 32), diamond_ore: ore('#5decf5', 33),
  };
}
const COWS = [{ x: 5, y: 17, c: '#6b4226', k: 'cow' }, { x: 19, y: 6, c: '#e8a0a0', k: 'pig' }, { x: 31, y: 15, c: '#6b4226', k: 'cow' }, { x: 6, y: 5, c: '#ececec', k: 'sheep' }];
const SKIN = 'https://minotar.net/skin/';

export function drawScene(ctx, c, o) {
  TX = TX || build(); const X = TX;
  const { time, remSet, blocks, target, walking, dir, name, marks, px, py, skin } = o;
  const cx0 = Math.round((px + .5) * T - c.width / 2), cy0 = Math.round((py + .5) * T - c.height / 2);
  const R = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  const img = (t, x, y, w = T, h = T) => ctx.drawImage(t, Math.round(x), Math.round(y), w, h);
  const rep = (t, x, y, w, h) => { ctx.save(); ctx.beginPath(); ctx.rect(Math.round(x), Math.round(y), w, h); ctx.clip(); for (let j = 0; j < h; j += T) for (let i = 0; i < w; i += T) img(t, x + i, y + j); ctx.restore(); };
  const shadow = (x, y, rx) => { ctx.fillStyle = '#0005'; ctx.beginPath(); ctx.ellipse(x, y, rx, rx * .38, 0, 0, 7); ctx.fill(); };
  const label = (t, x, y) => { ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; const w = ctx.measureText(t).width; R(x - w / 2 - 4, y - 11, w + 8, 15, '#000a'); ctx.fillStyle = '#fff'; ctx.fillText(t, x, y); };
  const res = (x, y) => (remSet.has(x + ',' + y) ? null : resourceAt(x, y));
  ctx.clearRect(0, 0, c.width, c.height); ctx.imageSmoothingEnabled = false;
  const minX = Math.floor(cx0 / T) - 1, minY = Math.floor(cy0 / T) - 2, cols = Math.ceil(c.width / T) + 3, rows = Math.ceil(c.height / T) + 6;
  const objs = [];
  const block = (sx, sy, tex) => { img(tex, sx, sy - 8); ctx.drawImage(tex, 0, 11, 16, 5, sx, sy + 24, T, 8); R(sx, sy + 24, T, 8, '#0006'); R(sx, sy - 8, T, 1, '#ffffff30'); R(sx + T - 2, sy - 8, 2, 32, '#0000002a'); };
  const tree = (sx, sy, v) => {
    shadow(sx + 16, sy + 30, 22);
    for (let k = 0; k < 3; k++) { img(X.log, sx, sy - 24 * k + 0, T, T); R(sx, sy - 24 * k + 24, T, 8, '#00000030'); }
    const lv = (x, y) => { img(X.leaves, x, y); R(x, y + 24, T, 8, '#0000003a'); R(x, y, T, 1, '#ffffff22'); };
    for (let i = -1; i <= 1; i++) lv(sx + i * T, sy - 62); for (let i = -1; i <= 1; i++) lv(sx + i * T, sy - 84); lv(sx, sy - 106);
    if (v > .8) { R(sx + 6, sy - 56, 4, 4, '#c62828'); R(sx - 20, sy - 78, 4, 4, '#c62828'); }
  };
  const struct = s => {
    const x = s.x * T - cx0, y = s.y * T - cy0, w = s.w * T, h = s.h * T;
    if (x > c.width + 80 || y > c.height + 120 || x + w < -80 || y + h < -120) return;
    if (s.t === 'house') {
      const rh = Math.round(h * .5); shadow(x + w / 2, y + h + 2, w * .6);
      rep(X.planks, x, y + rh, w, h - rh); rep(X.cobble, x, y + h - 14, w, 14); rep(X.log, x, y + rh, 10, h - rh); rep(X.log, x + w - 10, y + rh, 10, h - rh);
      rep(X.roof, x - 8, y - 12, w + 16, rh + 12); for (let j = 6; j < rh + 6; j += 12) R(x - 8, y - 12 + j, w + 16, 3, '#00000040'); R(x - 8, y - 12, w + 16, 3, '#ffffff20'); R(x - 8, y + rh, w + 16, 6, '#00000050');
      const dx = x + w / 2 - 10; rep(X.planks, dx, y + h - 38, 20, 36); R(dx, y + h - 38, 20, 36, '#3a240f70'); R(dx + 3, y + h - 34, 14, 10, '#9fd0f0'); R(dx + 14, y + h - 18, 3, 3, '#d8c070');
      for (const wx of [x + 18, x + w - 38]) { R(wx - 2, y + rh + 12, 24, 22, '#4e3b22'); R(wx, y + rh + 14, 20, 18, '#9fd0f0cc'); R(wx + 9, y + rh + 14, 2, 18, '#4e3b22'); R(wx, y + rh + 22, 20, 2, '#4e3b22'); }
    } else if (s.t === 'stall') {
      shadow(x + w / 2, y + h, w * .55); rep(X.log, x + 2, y + 18, 6, h - 18); rep(X.log, x + w - 8, y + 18, 6, h - 18);
      rep(X.planks, x, y + h - 26, w, 14); R(x, y + h - 14, w, 3, '#00000040'); R(x + w / 2 - 10, y + h - 40, 20, 14, '#8a5a22'); R(x + w / 2 - 10, y + h - 33, 20, 3, '#5a3a14'); R(x + w / 2 - 2, y + h - 34, 4, 5, '#d8c070');
      for (let i = 0; i < w / 16; i++) for (let j = 0; j < 2; j++) img((i + j) % 2 ? X.wool_w : X.wool_r, x + i * 16, y + j * 12, 16, 12); R(x, y + 24, w, 4, '#0000003c');
    } else if (s.t === 'torch') {
      const f = Math.sin(time * .02 + s.x) * 2; rep(X.log, x + 12, y - 4, 8, 34);
      ctx.fillStyle = '#ffcc4426'; ctx.beginPath(); ctx.arc(x + 16, y - 14, 38, 0, 7); ctx.fill(); R(x + 14, y - 22, 4, 18, '#7a5a2a'); R(x + 12, y - 30 - f, 8, 9 + f, '#ffb83a'); R(x + 14, y - 28, 4, 5, '#fff3a8');
    }
  };
  // --- skin gracza w widoku z przodu / tyłu / z boku ---
  const part = (im, sx, sy, sw, sh, dx, dy, flip) => { const w = sw * S, h = sh * S; if (flip) { ctx.save(); ctx.translate(Math.round(dx + w), Math.round(dy)); ctx.scale(-1, 1); ctx.drawImage(im, sx, sy, sw, sh, 0, 0, w, h); ctx.restore(); } else ctx.drawImage(im, sx, sy, sw, sh, Math.round(dx), Math.round(dy), w, h); };
  const player = () => {
    const x = c.width / 2, y = c.height / 2 + 14, sw = Math.sin(time * .018) * (walking ? 3 : 0);
    shadow(x, y, 15);
    if (!skin || !skin.complete || !skin.naturalWidth) { R(x - 8, y - 48, 16, 16, '#e0aa80'); R(x - 8, y - 32, 16, 22, '#2fa8c9'); R(x - 8, y - 10, 16, 10, '#3a4a9a'); label(name, x, y - 56); return; }
    const modern = skin.naturalHeight >= 64, side = Math.abs(dir.x) > Math.abs(dir.y) && dir.x !== 0, back = !side && dir.y < 0, flip = side && dir.x < 0;
    const F = back ? { h: [24, 8], b: [32, 20], a: [52, 20], l: [12, 20] } : side ? { h: [0, 8], b: [16, 20], a: [40, 20], l: [0, 20] } : { h: [8, 8], b: [20, 20], a: [44, 20], l: [4, 20] };
    const bw = side ? 4 : 8, bx = x - bw * S / 2, top = y - 32 * S + 0;
    // nogi, ciało, ręce, głowa (kolejność zależna od kierunku)
    if (side) { part(skin, F.l[0], F.l[1], 4, 12, x - 4 + sw, y - 24, flip); part(skin, F.l[0], F.l[1], 4, 12, x - 4 - sw, y - 24, flip); }
    else { part(skin, F.l[0], F.l[1], 4, 12, x - 8, y - 24 + sw, false); modern && !back ? part(skin, 20, 52, 4, 12, x, y - 24 - sw, false) : part(skin, F.l[0], F.l[1], 4, 12, x, y - 24 - sw, true); }
    part(skin, F.b[0], F.b[1], bw, 12, bx, y - 48, flip);
    if (side) part(skin, F.a[0], F.a[1], 4, 12, x - 4 - sw, y - 48, flip);
    else { part(skin, F.a[0], F.a[1], 4, 12, x - 16, y - 48 - sw, false); modern && !back ? part(skin, 36, 52, 4, 12, x + 8, y - 48 + sw, false) : part(skin, F.a[0], F.a[1], 4, 12, x + 8, y - 48 + sw, true); }
    part(skin, F.h[0], F.h[1], 8, 8, x - 8, y - 64, flip);
    if (!back && !side) part(skin, 40, 8, 8, 8, x - 8, y - 64, false); else if (back) part(skin, 56, 8, 8, 8, x - 8, y - 64, false);
    label(name, x, y - 72);
  };
  const villager = n => {
    const x = n.x * T - cx0 + 16, y = n.y * T - cy0 + 30; if (x < -50 || y < -60 || x > c.width + 50 || y > c.height + 90) return;
    const skinC = '#bd8b6a', dark = '#00000030'; shadow(x, y, 14);
    R(x - 8, y - 36, 16, 36, n.color); R(x - 8, y - 6, 16, 6, dark);
    if (n.apron) { R(x - 6, y - 36, 12, 34, n.apron); R(x - 8, y - 22, 16, 2, '#7a5a2a'); }
    R(x - 10, y - 30, 20, 8, n.color); R(x - 10, y - 30, 20, 2, '#ffffff22'); R(x - 10, y - 24, 20, 2, dark); R(x - 4, y - 28, 8, 4, skinC); // skrzyżowane ręce
    R(x - 8, y - 56, 16, 20, skinC); R(x - 8, y - 56, 16, 3, '#6b4a30'); R(x - 7, y - 50, 14, 2, '#3a2a1a'); // brwi
    R(x - 6, y - 47, 4, 3, '#fff'); R(x + 2, y - 47, 4, 3, '#fff'); R(x - 5, y - 46, 2, 2, '#3f7a35'); R(x + 3, y - 46, 2, 2, '#3f7a35');
    R(x - 2, y - 45, 4, 9, '#a8734f'); R(x - 2, y - 38, 4, 2, '#8a5a3a'); // duży nos
    if (n.hat === 'helmet') { R(x - 10, y - 60, 20, 7, '#e0b020'); R(x - 3, y - 64, 6, 5, '#fff0a0'); }
    label(n.name, x, y - 66);
    if (marks[n.id]) { const m = Math.sin(time * .008) * 3; R(x - 6, y - 98 + m, 12, 18, '#ffd84a'); R(x - 6, y - 98 + m, 12, 2, '#fff8'); ctx.fillStyle = '#5a3a00'; ctx.font = 'bold 14px sans-serif'; ctx.fillText('!', x, y - 83 + m); }
  };
  const animal = k => {
    const x = k.x * T - cx0 + 16, y = k.y * T - cy0 + 28 + Math.sin(time * .003 + k.x) * 1; if (x < -50 || y < -40 || x > c.width + 50 || y > c.height + 60) return;
    shadow(x, y, 15); const sz = k.k === 'pig' ? 0 : 3;
    R(x - 14, y - 22 - sz, 26, 16 + sz, k.c); R(x + 8, y - 26 - sz, 12, 12 + sz, k.c); R(x + 16, y - 18, 5, 5, k.k === 'pig' ? '#d97878' : '#cfc0b0');
    if (k.k === 'cow') { R(x - 8, y - 20, 9, 7, '#e9e0d0'); R(x + 10, y - 30, 3, 5, '#ddd'); } if (k.k === 'sheep') R(x + 10, y - 24, 8, 8, '#d9b79a');
    R(x + 12, y - 22, 2, 2, '#111'); for (const lx of [-12, -4, 6, 12]) R(x + lx, y - 6, 4, 8, '#00000050');
  };

  for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
    const wx = minX + gx, wy = minY + gy, sx = wx * T - cx0, sy = wy * T - cy0, v = hash(wx, wy), t = tileAt(wx, wy);
    if (t === 'path' && isRiver(wx, wy)) { img(X.water[(time / 400 | 0) % 4], sx, sy); rep(X.planks, sx, sy, T, T); R(sx, sy, T, 4, '#4e3b22'); R(sx, sy + T - 4, T, 4, '#4e3b22'); continue; }
    if (t === 'water') img(X.water[((time / 400 | 0) + wx + wy) % 4], sx, sy);
    else if (t === 'bank') img(X.dirt, sx, sy);
    else if (t === 'path') img(X.path, sx, sy);
    else if (t === 'sand') img(X.sand, sx, sy);
    else if (t === 'cave') img(X.cave, sx, sy);
    else if (t === 'farm') { img(X.farm, sx, sy); img(X.wheat, sx, sy); }
    else { img(X.grass[(v * 4) | 0], sx, sy); if (hash(wx * 3 + 1, wy * 5) > .975) { R(sx + 12, sy + 12, 4, 4, '#f4e04a'); R(sx + 14, sy + 16, 1, 5, '#3a8a33'); } }
    const r = res(wx, wy);
    if (r === 'tree') objs.push({ y: wy, f: () => tree(sx, sy, v) });
    else if (r) objs.push({ y: wy, f: () => block(sx, sy, X[r] || X.stone) });
  }
  if (target) { ctx.strokeStyle = '#fff'; ctx.globalAlpha = .6 + .3 * Math.sin(time * .01); ctx.lineWidth = 2; ctx.strokeRect(target.x * T - cx0 + 1, target.y * T - cy0 + 1, 30, 30); ctx.globalAlpha = 1; }
  blocks.forEach(b => { const sx = b.x * T - cx0, sy = b.y * T - cy0; if (sx < -40 || sy < -60 || sx > c.width + 40 || sy > c.height + 40) return; objs.push({ y: b.y, f: () => block(sx, sy, b.blockKey === 'block-stone' ? X.cobble : b.blockKey === 'block-wood' ? X.planks : X.dirt) }); });
  STRUCTS.forEach(s => { if (s.t !== 'farm') objs.push({ y: s.y + s.h - 1, f: () => struct(s) }); });
  NPCS.forEach(n => objs.push({ y: n.y, f: () => villager(n) }));
  COWS.forEach(k => objs.push({ y: k.y, f: () => animal(k) }));
  objs.push({ y: py, f: player });
  objs.sort((a, b) => a.y - b.y).forEach(o => o.f());
}
