import { NPCS, STRUCTS, CROP_GROW_MS, CRYPT_GATE, tileAt, resourceAt, hash, isRiver, biome, isMine, CHESTS, MOB_TYPES, isInterior, interiorAt, interiorNpcSpot, interiorOrigin, INT_W, INT_H, MINE_OFFSET, MINE_W, MINE_H, mountainTier, mountainLevel, mountainRocky, CROPS, cropDef, ANIMAL_TYPES, isWaterTile, npcPosAt, VILLAGES, bellPosAt } from './shared/game.js';
// Styl: top-down pixel art (jak w Minecraft Legends / Stardew): plamy trawy, pomarańczowe ścieżki,
// fioletowa rzeka z liliami, stragany z kolorową markizą, postacie chibi z obrysem.
const T = 32; // kafel 32px, piksel tekstury = 2px
const OUT = '#2b1b10';
const rng = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pick = (a, r) => a[(r() * a.length) | 0];
const hex = c => { if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]; return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; };
const shade = (c, f) => { const k = v => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0'); const [r, g, b] = hex(c); return '#' + k(r) + k(g) + k(b); };
const sn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
const rxAt = y => 24 + Math.round(Math.sin(y * .12) * 3);
const skinCache = new Map();
// Chunk-cache statycznego terenu: offscreen 10x10 kafelkow blitowany na glowny kontekst.
// Cache modulo­wy (przezywa klatki); czyszczony przy zmianie textur przez build().
const CHUNK = 10, CHUNK_PAD = 24, chunkCacheMod = new Map();
const getCachedChunk = (cx, cy, zone, render) => {
  const k = cx + ',' + cy + '|' + zone;
  if (chunkCacheMod.has(k)) return chunkCacheMod.get(k);
  const cv = document.createElement('canvas'); cv.width = cv.height = CHUNK * T + CHUNK_PAD * 2;
  const g2 = cv.getContext('2d'); g2.imageSmoothingEnabled = false;
  const ox = cx * CHUNK * T - CHUNK_PAD, oy = cy * CHUNK * T - CHUNK_PAD;
  for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) {
    const wx = cx * CHUNK + lx, wy = cy * CHUNK + ly;
    render(g2, wx * T - ox, wy * T - oy, wx, wy);
  }
  const en = { cv, ox, oy };
  if (chunkCacheMod.size > 64) chunkCacheMod.delete(chunkCacheMod.keys().next().value);
  chunkCacheMod.set(k, en);
  return en;
};
const skinFor = nick => {
  const key = SKIN + '|' + String(nick || 'Steve');
  if (!skinCache.has(key)) { const img = new Image(); img.src = SKIN + encodeURIComponent(String(nick || 'Steve')); skinCache.set(key, img); }
  return skinCache.get(key);
};

function mk(fn, seed) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 16; const g = cv.getContext('2d'), im = g.createImageData(16, 16), r = rng(seed);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) im.data.set([...hex(fn(x, y, r)), 255], (y * 16 + x) * 4);
  g.putImageData(im, 0, 0); return cv;
}
const GRASS_PAL = [
  ['#8bbc3e', '#85b63b', '#91c143', '#7fb039'], // jasna
  ['#80b238', '#7aac35', '#86b83d', '#75a632'], // średnia
  ['#74a634', '#6fa032', '#7aad38', '#6a9a2f'], // ciemna
  ['#3a7330', '#336a2c', '#427d35', '#2d6027'], // las
];
function grassTex(pal, seed) {
  const r0 = rng(seed * 77), tufts = []; for (let i = 0; i < 3; i++) tufts.push([2 + (r0() * 11 | 0), 3 + (r0() * 10 | 0)]);
  const dk = shade(pal[0], .8), lt = shade(pal[0], 1.14);
  return mk((x, y, r) => {
    const q = r();
    for (const [tx, ty] of tufts) { if ((x === tx && y === ty) || (x === tx - 1 && y === ty - 1) || (x === tx + 1 && y === ty - 1)) return dk; if (x === tx && y === ty - 1) return lt; }
    return q < .8 ? pal[0] : pick(pal, r);
  }, seed);
}
let TX = null;
function build() {
  if (TX) { chunkCacheMod.clear(); }
  const P = (pal, seed) => mk((x, y, r) => pick(pal, r), seed);
  const stone = ['#7d7d7d', '#868686', '#747474', '#7d7d7d', '#8c8c8c'];
  const ore = (col, seed) => { const spots = new Set(['3,3', '4,3', '3,4', '10,5', '11,5', '11,6', '6,10', '7,10', '7,11', '12,11', '12,12', '2,12', '3,12']); return mk((x, y, r) => spots.has(x + ',' + y) ? col : pick(stone, r), seed); };
  return {
    grass: GRASS_PAL.map((pal, ti) => [1, 2, 3, 4].map(i => grassTex(pal, ti * 10 + i))),
    dirt: P(['#866043', '#7a553a', '#8f6a4b', '#6f4c33', '#80593d'], 5),
    path: [0, 1, 2, 3].map(i => mk((x, y, r) => { const q = r(); return q < .7 ? '#c98f4e' : q < .82 ? '#bf8544' : q < .92 ? '#d49c5a' : '#b57a3c'; }, 40 + i)),
    stone: P(stone, 7), cave: P(['#3c3c40', '#434347', '#37373b', '#3c3c40'], 8),
    cliffTop: mk((x, y, r) => { const q = r(); if (hash(x * 3 + 11, y * 7 + 5) > .93) return '#6e6e75'; if (hash(x + 7, y + 13) > .975) return '#a9a9b0'; return q < .5 ? '#909097' : q < .8 ? '#98989f' : '#88888f'; }, 220),
    cliffSide: mk((x, y, r) => { const q = r(); if (y % 7 === 0) return '#4b4b53'; if (y % 7 === 6) return '#6f6f77'; if (hash(x * 5 + 3, y * 9 + 1) > .93) return '#45454d'; return q < .5 ? '#5c5c64' : q < .8 ? '#65656d' : '#54545c'; }, 221),
    // Skalne podłoże gór: jasny kamień z pęknięciami, żwirem i ciemniejszymi płatami.
    // Skalne podłoże gór: 3 piętra kamienia, im wyżej tym ciemniejsze bloki.
    rockTier: [['#a3a3aa', '#ababb2', '#98989f', '#b2b2b9'], ['#86868e', '#8e8e96', '#7b7b83', '#96969e'], ['#686870', '#707078', '#5f5f67', '#787880']].map((pal, ti) => [0, 1, 2, 3].map(i => mk((x, y, r) => {
      const q = r();
      if (hash(x * 3 + i * 17, y * 5 - 9 + ti * 31) > .955) return shade(pal[0], .72);
      if (hash(x + i * 41, y - i * 13 + ti * 7) > .9) return shade(pal[0], 1.1);
      if ((x + i * 5) % 7 === 0) return shade(pal[0], .86);
      return q < .45 ? pal[0] : q < .72 ? pal[1] : q < .9 ? pal[2] : pal[3];
    }, 140 + ti * 10 + i))),
    cobble: mk((x, y, r) => { const row = (y / 4) | 0, off = row % 2 ? 3 : 0; return ((x + off) % 5 === 0 || y % 4 === 0) ? '#4d4d4d' : ['#707070', '#7c7c7c', '#686868', '#848484'][(((x + off) / 5 | 0) * 7 + row * 3) % 4]; }, 9),
    planks: mk((x, y, r) => y % 4 === 0 ? '#9a7440' : pick(['#c79e5f', '#bf9556', '#cfa468'], r), 10),
    log: mk((x, y, r) => pick(x % 4 === 0 ? ['#4e3b22', '#52391f'] : ['#6b5232', '#745a38', '#5e4629'], r), 12),
    sand: P(['#dbd3a0', '#d3cb97', '#e2daa8', '#d8cf9c'], 14),
    water: [0, 1, 2, 3].map(f => mk((x, y, r) => { const q = r(), wv = (x + f * 4 + (y >> 2) * 5) % 16; if (y % 5 === 1 && wv < 4) return wv === 1 || wv === 2 ? '#e4e0ff' : '#a89cff'; return q < .55 ? '#4a3fd6' : q < .8 ? '#4338c9' : q < .93 ? '#5446e0' : '#3a2fb8'; }, 50 + f)),
    coal_ore: ore('#1b1b1b', 30), iron_ore: ore('#c9a47c', 31), gold_ore: ore('#fcee4b', 32), diamond_ore: ore('#5decf5', 33),
    deepstone: P(['#3a3a40', '#414147', '#34343a', '#3d3d43'], 61),
    mineFloor: [0, 1, 2, 3].map(i => mk((x, y, r) => {
      const q = r();
      if (hash(x + 31 * i, y - 17) > .92) return '#2a2a30';
      return q < .58 ? '#3d3d43' : q < .8 ? '#46464c' : q < .93 ? '#34343a' : '#505058';
    }, 70 + i)),
    mineAccent: P(['#6b4a2a', '#5b3f24', '#7a5530'], 82),
    stoneB: P(['#868686', '#7d7d7d', '#8f8f8f', '#777'], 83),
    stoneC: P(['#747474', '#7d7d7d', '#6c6c6c', '#888'], 84),
    dirtB: P(['#7a553a', '#866043', '#6f4c33', '#8f6a4b'], 85),
  };
}
// Serwerowe zwierzęta są rysowane z lustra WS (o.animals).
// Dekoracyjni mieszkańcy (bez interakcji) – ożywiają wioskę jak na zdjęciu
// Dekoracyjni mieszkańcy usunięci — NPC z shared (NPCS) + interiorNpcSpot.
let SKIN = '/api/skins/';
let SC = null;
const scratch = (w, h) => { if (!SC || SC.a.width < w || SC.a.height < h) { const m = () => { const c = document.createElement('canvas'); c.width = Math.max(w, 96); c.height = Math.max(h, 96); return c; }; SC = { a: m(), b: m() }; } return SC; };

export function drawScene(ctx, c, o) {
  TX = TX || build(); const X = TX;
  SKIN = String(o.apiBase || '').replace(/\/+$/, '') + '/api/skins/';
  const { time, remSet, blocks, fills, crops, cryptOpen, bossOpen, weather, particles, target, walking, dir, name, marks, px, py, skin, mobs, chests, players, effects, swingAt, hurtAt, light, cape, day, animals, equipped, held } = o;
  const mount = o.mount || null;
  const cx0 = Math.round((px + .5) * T - c.width / 2), cy0 = Math.round((py + .5) * T - c.height / 2);
  let g = ctx; // aktualny kontekst (główny albo bufor obrysu)
  const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), w, h); };
  const img = (t, x, y, w = T, h = T) => g.drawImage(t, Math.round(x), Math.round(y), w, h);
  const rep = (t, x, y, w, h) => { g.save(); g.beginPath(); g.rect(Math.round(x), Math.round(y), w, h); g.clip(); for (let j = 0; j < h; j += T) for (let i = 0; i < w; i += T) img(t, x + i, y + j); g.restore(); };
  const shadow = (x, y, rx) => { g.fillStyle = '#0004'; g.beginPath(); g.ellipse(Math.round(x), Math.round(y), rx, rx * .36, 0, 0, 7); g.fill(); };
  const frame = (x, y, w, h, fill, edge = OUT) => { R(x, y, w, h, edge); R(x + 2, y + 2, w - 4, h - 4, fill); };
  const label = (t, x, y) => { ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; const w = ctx.measureText(t).width; R(x - w / 2 - 4, y - 11, w + 8, 15, '#000a'); ctx.fillStyle = '#fff'; ctx.fillText(t, x, y); };
  const fillSetD = new Set((fills || []).map(b => b.x + ',' + b.y));
  const res = (x, y) => (remSet.has(x + ',' + y) || fillSetD.has(x + ',' + y) ? null : resourceAt(x, y));
  // rysuje sprite w buforze i nakłada ciemny obrys (jak postacie na zdjęciu); (0,0) = stopy na środku
  const outlined = (ax, ay, bw, bh, fn) => {
    const { a, b } = scratch(bw, bh), ga = a.getContext('2d'), gb = b.getContext('2d'), ox = bw / 2, oy = bh - 5;
    ga.setTransform(1, 0, 0, 1, 0, 0); ga.clearRect(0, 0, a.width, a.height); ga.imageSmoothingEnabled = false; ga.translate(ox, oy);
    g = ga; fn(); g = ctx;
    gb.setTransform(1, 0, 0, 1, 0, 0); gb.globalCompositeOperation = 'source-over'; gb.clearRect(0, 0, b.width, b.height); gb.drawImage(a, 0, 0);
    gb.globalCompositeOperation = 'source-in'; gb.fillStyle = OUT; gb.fillRect(0, 0, b.width, b.height); gb.globalCompositeOperation = 'source-over';
    const dx = Math.round(ax - ox), dy = Math.round(ay - oy);
    for (const [ex, ey] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) ctx.drawImage(b, 0, 0, bw, bh, dx + ex, dy + ey, bw, bh);
    ctx.drawImage(a, 0, 0, bw, bh, dx, dy, bw, bh);
  };
  ctx.clearRect(0, 0, c.width, c.height); ctx.imageSmoothingEnabled = false;
  const minX = Math.floor(cx0 / T) - 1, minY = Math.floor(cy0 / T) - 2, cols = Math.ceil(c.width / T) + 3, rows = Math.ceil(c.height / T) + 6;
  const objs = [], decks = [];

  // ---------- elementy terenu ----------
  const groundTone = (wx, wy) => { const bb = biome(wx, wy); if (bb === 'meadow') return 0; if (bb === 'forest') return 3; const n = sn(wx * .16 + 3, wy * .16) * .8 + sn(wx * .5, wy * .5) * .2; return n < .4 ? 2 : n > .6 ? 0 : 1; };
  const jag = (sx, sy, side, col, depth, seed) => { // poszarpany brzeg (trawa wchodząca na ścieżkę)
    for (let i = 0; i < T; i += 4) { const d = depth + (hash(seed + i, side * 7) > .5 ? 2 : 0); if (side === 0) R(sx + i, sy, 4, d, col); else if (side === 1) R(sx + i, sy + T - d, 4, d, col); else if (side === 2) R(sx, sy + i, d, 4, col); else R(sx + T - d, sy + i, d, 4, col); }
  };
  const lily = (sx, sy, wx, wy) => {
    const b = Math.round(Math.sin(time * .002 + wx * 3 + wy)), cx = sx + 8 + ((hash(wx, wy * 3) * 10) | 0), cy = sy + 8 + ((hash(wx * 5, wy) * 10) | 0) + b;
    g.fillStyle = '#2f6a22'; g.beginPath(); g.ellipse(cx, cy, 9, 6, 0, 0, 7); g.fill(); g.fillStyle = '#5ca838'; g.beginPath(); g.ellipse(cx, cy - 1, 7, 4.5, 0, 0, 7); g.fill();
    R(cx, cy - 1, 9, 2, '#4a3fd6'); R(cx - 4, cy - 3, 3, 1, '#7ac850');
    if (hash(wx * 2, wy * 9) > .6) { R(cx - 3, cy - 3, 4, 4, '#f4a0c0'); R(cx - 2, cy - 2, 2, 2, '#fff2a0'); }
  };
  const flower = (x, y, col) => { R(x + 1, y + 3, 1, 4, '#2f6a22'); R(x, y, 3, 3, col); R(x + 1, y + 1, 1, 1, '#fff6b0'); };
  const tuft = (sx, sy, v) => { const d = '#3b7a2a', l = '#6bb040'; for (let i = 0; i < 4; i++) { const bx = sx + 6 + i * 5, h = 8 + ((hash(bx, v * 99) * 6) | 0); R(bx, sy + 26 - h, 3, h, i % 2 ? d : l); R(bx + 1, sy + 26 - h, 1, 3, '#a4d868'); } };
  const bridgeWater = (sx, sy) => { img(X.water[(time / 400 | 0) % 4], sx, sy); R(sx, sy + 4, T, 28, '#0005'); };
  const bridgeDeck = (sx, sy, wx) => {
    const top = sy - 6, hh = T + 12;
    R(sx, top + 4, T, hh - 8, '#c89a55'); for (let i = 0; i < T; i += 8) R(sx + i, top + 4, 1, hh - 8, '#9a6e34'); for (let j = 8; j < hh - 8; j += 12) R(sx, top + j, T, 1, '#a8793a');
    for (const k of [3, 17]) { R(sx + k, sy + 4, 12, 22, OUT); R(sx + k + 1, sy + 5, 10, 20, '#6d52d8'); R(sx + k + 1, sy + 5, 10, 3, '#9a86ff'); R(sx + k + 5, sy + 5, 2, 20, '#5a3a18'); R(sx + k + 1, sy + 14, 10, 2, '#5a3a18'); }
    R(sx, top, T, 8, OUT); R(sx, top + 1, T, 6, '#8a5a2a'); R(sx, top + 1, T, 2, '#b88a48'); R(sx, top + hh - 8, T, 8, OUT); R(sx, top + hh - 7, T, 6, '#8a5a2a'); R(sx, top + hh - 7, T, 2, '#b88a48');
    if (wx % 2 === 0) for (const yy of [top - 6, top + hh - 10]) { R(sx, yy, 8, 16, OUT); R(sx + 1, yy + 1, 6, 14, '#6a4624'); R(sx + 1, yy + 1, 6, 3, '#b88a48'); }
  };
  const farmTile = (sx, sy, wx, wy) => {
    const fs = STRUCTS.find(s => s.t === 'farm'), wheat = (wx - fs.x) === 1;
    R(sx, sy, T, T, '#5b3a1e'); R(sx, sy + 12, T, 2, '#4a2f18'); R(sx, sy + 28, T, 2, '#4a2f18'); R(sx, sy + 2, T, 2, '#6c4727');
    for (let k = 0; k < 4; k++) for (const yy of [2, 18]) {
      const x = sx + 2 + k * 8, y = sy + yy;
      if (wheat) { R(x + 1, y + 4, 2, 9, '#4f9030'); R(x, y, 4, 7, '#e0c040'); R(x + 1, y, 2, 2, '#f4de70'); R(x - 1, y + 8, 2, 3, '#6fae3a'); }
      else { R(x - 1, y + 2, 8, 6, '#2f7a2a'); R(x, y, 6, 4, '#4aa23a'); R(x + 2, y + 6, 3, 4, '#e8872a'); R(x + 1, y + 1, 2, 2, '#6cc04a'); }
    }
    const fr = (cond, fn) => { if (cond) fn(); };
    fr(tileAt(wx - 1, wy) !== 'farm', () => { R(sx, sy, 5, T, OUT); R(sx + 1, sy, 3, T, '#9a9a94'); R(sx + 1, sy + 14, 3, 2, '#6a6a64'); });
    fr(tileAt(wx + 1, wy) !== 'farm', () => { R(sx + T - 5, sy, 5, T, OUT); R(sx + T - 4, sy, 3, T, '#9a9a94'); R(sx + T - 4, sy + 14, 3, 2, '#6a6a64'); });
    fr(tileAt(wx, wy - 1) !== 'farm', () => { R(sx, sy, T, 5, OUT); R(sx, sy + 1, T, 3, '#9a9a94'); });
    fr(tileAt(wx, wy + 1) !== 'farm', () => { R(sx, sy + T - 5, T, 5, OUT); R(sx, sy + T - 4, T, 3, '#9a9a94'); });
  };

  // ---------- obiekty wysokie ----------
  const placed = new Set(blocks.map(b => b.x + ',' + b.y));
  const solid = (x, y) => { const r = res(x, y); return (!!r && r !== 'tree') || placed.has(x + ',' + y); };
  const block = (sx, sy, tex, wx, wy) => {
    const up = solid(wx, wy - 1), dn = solid(wx, wy + 1), lf = solid(wx - 1, wy), rt = solid(wx + 1, wy);
    if (!dn) shadow(sx + 18, sy + 31, 17);
    img(tex, sx, sy - 8); if (!dn) { g.drawImage(tex, 0, 11, 16, 5, sx, sy + 24, T, 8); R(sx, sy + 24, T, 8, '#0006'); }
    R(sx, sy - 8, T, up ? 1 : 2, up ? '#00000022' : '#ffffff40'); if (!lf) R(sx, sy - 8, 2, T + 8, '#ffffff1e'); if (!rt) R(sx + T - 3, sy - 8, 3, T + 8, '#0000002e'); else R(sx + T - 1, sy - 8, 1, T + 8, '#00000018');
    g.fillStyle = OUT; if (!up) g.fillRect(sx, sy - 9, T, 2); if (!dn) g.fillRect(sx, sy + 30, T, 2); if (!lf) g.fillRect(sx - 1, sy - 9, 2, T + 11); if (!rt) g.fillRect(sx + T - 1, sy - 9, 2, T + 11);
  };
  // Głaz: zaokrąglona skała z cieniem i żyłką rudy zamiast pełnego bloku.
  // Głaz: blok kamienia z górną płaszczyzną, bokiem i cieniem (styl Minecrafta).
  // Głaz: blok kamienia z górną płaszczyzną, bokiem i cieniem (styl Minecrafta).
  const boulder = (sx, sy, wx, wy, kind) => {
    const lvl = mountainLevel(wx, wy) || 1;
    const h = hash(wx * 3.1, wy * 5.7);
    const tex = kind === 'coal_ore' ? X.coal_ore : (h > .55 ? X.stoneB : X.stoneC);
    const dark = Math.min(.38, (lvl - 1) * .07);
    shadow(sx + 17, sy + 31, 14);
    img(tex, sx + 2, sy - 6, 28, 26);
    R(sx + 2, sy - 6, 28, 2, '#ffffff38');
    R(sx + 2, sy - 6, 2, 26, '#ffffff1c');
    R(sx + 28, sy - 6, 2, 26, '#0000003a');
    R(sx + 2, sy + 18, 28, 4, '#00000055');
    if (dark > 0) { g.globalAlpha = dark; R(sx + 2, sy - 6, 28, 26, '#000'); g.globalAlpha = 1; }
  };
  const tree = (sx, sy, v, wx, wy) => {
    shadow(sx + 16, sy + 31, 22);
    R(sx + 9, sy + 4, 14, 27, '#1c120a'); R(sx + 11, sy + 4, 10, 27, '#6b4a2a'); R(sx + 11, sy + 4, 3, 27, '#8a6a40'); R(sx + 18, sy + 4, 3, 27, '#563a1f'); R(sx + 8, sy + 28, 16, 3, '#563a1f');
    const widths = [3, 5, 7, 7, 5, 3], top = sy - 42; const L = ['#74c24a', '#66b640'], M = ['#4f9f3a', '#459233'], D = ['#357f2c', '#2c7226'];
    const spans = widths.map((w, i) => ({ x: sx + 16 - w * 4, y: top + i * 8, w: w * 8 }));
    for (const s of spans) R(s.x - 2, s.y - 2, s.w + 4, 12, '#173a1a');
    spans.forEach((s, i) => { for (let j = 0; j < s.w; j += 8) { const h = hash(wx * 13 + i * 3 + j, wy * 7 + i), pal = i < 2 ? L : i < 4 ? M : D; R(s.x + j, s.y, 8, 8, h > .5 ? pal[0] : pal[1]); if (h > .62) R(s.x + j + 2, s.y + 2, 4, 3, shade(pal[0], 1.18)); if (h < .25) R(s.x + j + 3, s.y + 4, 4, 3, shade(pal[1], .82)); } });
    if (v > .8) { R(sx + 6, sy - 12, 4, 4, '#d32f2f'); R(sx + 24, sy - 22, 4, 4, '#d32f2f'); R(sx + 14, sy - 30, 4, 4, '#d32f2f'); }
  };
  const planter = (x, y, flowers) => { R(x, y + 4, 18, 12, OUT); R(x + 1, y + 5, 16, 10, '#6a4624'); R(x + 1, y + 5, 16, 3, '#85602f'); for (let i = 0; i < 4; i++) { R(x + 2 + i * 4, y, 3, 6, '#2f7a2a'); R(x + 1 + i * 4, y - 3, 4, 4, flowers[i % flowers.length]); } };
  const house = (x, y, w, h) => {
    const rh = Math.round(h * .5); shadow(x + w / 2, y + h + 3, w * .6);
    R(x + 2, y + rh - 6, w - 4, h - rh + 6, OUT); R(x + 4, y + rh - 4, w - 8, h - rh + 2, '#4a2e14');
    for (let i = 0; i < w - 8; i += 8) { R(x + 4 + i, y + rh, 1, h - rh, '#33200c'); R(x + 5 + i, y + rh, 1, h - rh, '#5c3a1c'); }
    rep(X.cobble, x + 3, y + h - 8, w - 6, 8); R(x + 3, y + h - 8, w - 6, 1, '#0006');
    const dw = 26, dx = x + w / 2 - dw / 2, dy = y + h - 46;
    R(dx - 3, dy - 3, dw + 6, 41, OUT); R(dx, dy, dw, 38, '#7a4e26'); for (let i = 6; i < dw; i += 6) R(dx + i, dy, 1, 38, '#5c3a1c'); R(dx, dy, dw, 3, '#946236');
    for (const [a, b] of [[3, 5], [14, 5], [3, 16], [14, 16]]) { R(dx + a - 1, dy + b - 1, 11, 11, '#3a240f'); R(dx + a, dy + b, 9, 9, '#f2dd9a'); R(dx + a, dy + b, 9, 2, '#fff3c4'); } R(dx + dw - 6, dy + 28, 3, 3, '#e8c870');
    const rx0 = x - 4, rw = w + 8, ry0 = y - 18, rhh = rh + 22;
    R(rx0 - 2, ry0 - 2, rw + 4, rhh + 4, OUT); R(rx0, ry0, rw, rhh, '#7b5428');
    for (let i = 0; i < rw; i += 8) {
      const t = i / rw, col = t < .12 ? '#d6b068' : t > .86 ? '#a07a38' : (i / 8) % 2 ? '#c4994e' : '#cfa659';
      R(rx0 + i + 1, ry0 + 1, 7, rhh - 2, col); R(rx0 + i + 1, ry0 + 1, 7, 3, shade(col, 1.12));
      for (let j = 12 + ((i / 8) % 3) * 6; j < rhh - 6; j += 22) R(rx0 + i + 1, ry0 + j, 7, 1, shade(col, .78));
    }
    R(rx0, ry0 + rhh - 7, rw, 7, '#4a2e14'); R(rx0, ry0 + rhh - 7, rw, 2, '#6a4624');
    if (w >= 96) { planter(x + 8, y + h - 24, ['#d83c3c', '#e86a3a']); planter(x + w - 26, y + h - 24, ['#4a8ae8', '#8ab8ff']); }
  };
  const stall = (x, y, w, h, idx) => {
    shadow(x + w / 2, y + h - 1, w * .56);
    for (const px0 of [x + 3, x + w - 10]) { R(px0 - 1, y + 24, 9, h - 22, OUT); R(px0, y + 24, 7, h - 24, '#6a4624'); R(px0, y + 24, 2, h - 24, '#85602f'); }
    R(x + 1, y + h - 28, w - 2, 18, OUT); R(x + 3, y + h - 26, w - 6, 14, '#b88e48'); R(x + 3, y + h - 26, w - 6, 3, '#d4a85c'); R(x + 3, y + h - 15, w - 6, 3, '#8a6430');
    const it = idx % 3, iy = y + h - 40;
    R(x + 9, iy - 2, 12, 16, '#9a9a9a'); R(x + 10, iy - 1, 10, 14, '#f0f0f0'); for (const [a, b] of [[12, 2], [16, 5], [13, 9], [17, 11]]) R(x + a, iy + b, 3, 3, '#c43b3b');
    if (it === 0) { R(x + w - 24, iy + 6, 14, 8, '#555'); R(x + w - 22, iy + 2, 10, 5, '#888'); R(x + w - 26, iy + 10, 4, 4, '#555'); }
    else if (it === 1) { R(x + w - 22, iy + 5, 9, 9, '#7ac0f0'); R(x + w - 20, iy + 1, 5, 5, '#e8e8e8'); R(x + w - 21, iy + 8, 7, 4, '#f4a030'); }
    else { R(x + w - 26, iy + 6, 14, 3, '#7a5a2a'); R(x + w - 22, iy + 2, 3, 11, '#6a4a1a'); R(x + w - 28, iy + 4, 4, 7, '#8a8a8a'); }
    const ay = y - 22, ah = 52, cw = w - 28; R(x - 2, ay - 2, w + 4, ah + 4, OUT);
    for (const sx2 of [x, x + w - 14]) { R(sx2, ay, 14, ah, '#c79a55'); for (let j = 8; j < ah; j += 9) R(sx2, ay + j, 14, 1, '#8a5f2a'); R(sx2 + 2, ay + 2, 2, ah - 4, '#d9b070'); }
    const sw = cw / 2, shh = ah / 4;
    for (let r = 0; r < 4; r++) for (let cc = 0; cc < 2; cc++) { const col = r === 3 ? (cc ? '#d8802a' : '#e9e9ea') : (r + cc) % 2 ? '#f0b830' : '#ececee'; R(x + 14 + cc * sw, ay + r * shh, sw, shh, col); R(x + 14 + cc * sw, ay + r * shh, sw, 2, shade(col, 1.08)); R(x + 14 + cc * sw, ay + r * shh + shh - 2, sw, 2, shade(col, .84)); }
    R(x + 14, ay, 1, ah, '#0002'); R(x + w - 15, ay, 1, ah, '#0002'); R(x, ay + ah - 5, w, 5, '#0003');
  };
  const torch = (x, y, s) => {
    const f = Math.sin(time * .02 + s.x) * 2, gl = g.createRadialGradient(x + 16, y - 20, 2, x + 16, y - 20, 46); gl.addColorStop(0, '#ffcf5a55'); gl.addColorStop(1, '#ffcf5a00'); g.fillStyle = gl; g.fillRect(x - 40, y - 70, 112, 110);
    R(x + 9, y - 10, 14, 42, OUT); R(x + 11, y - 10, 10, 42, '#6a4624'); R(x + 11, y - 10, 3, 42, '#85602f');
    R(x + 1, y - 18, 30, 5, OUT); R(x + 2, y - 17, 28, 3, '#5a3a18'); R(x + 8, y - 26, 16, 20, OUT); R(x + 10, y - 24, 12, 16, '#7a5228');
    for (const [fx, fy, big] of [[x + 2, y - 28, 0], [x + 24, y - 28, 0], [x + 12, y - 40, 1]]) { R(fx, fy - f, big ? 8 : 6, (big ? 14 : 10) + f, '#ff9a2a'); R(fx + 1, fy + 2 - f, big ? 6 : 4, big ? 10 : 7, '#ffd04a'); R(fx + 2, fy + 5, big ? 4 : 2, 4, '#fff4b0'); }
  };
  const hay = (x, y) => {
    shadow(x + 17, y + 31, 17); R(x, y - 6, T, 38, OUT); R(x + 2, y - 4, T - 4, 8, '#f0cc50'); R(x + 2, y + 4, T - 4, 24, '#d8b030');
    for (let j = 8; j < 28; j += 5) R(x + 2, y + j, T - 4, 1, '#b08a20'); for (let i = 5; i < T - 4; i += 6) R(x + i, y - 3, 1, 6, '#c89c28');
    R(x + 2, y + 12, T - 4, 3, '#6a4a1a'); R(x + 2, y + 24, T - 4, 4, '#0003');
  };
  const mineEntrance = (x, y, w, h) => {
    const cx = x + w / 2, base = y + h;
    shadow(cx, base - 2, w * .58);
    // skalne wzgórze
    for (let i = 0; i < 5; i++) {
      const ww = w * (1 - i * .11), xx = cx - ww / 2, yy = base - 20 - i * 13;
      R(xx - 2, yy - 2, ww + 4, 16, OUT);
      R(xx, yy, ww, 14, i % 2 ? '#5c5c63' : '#696970');
      for (let j = 0; j < ww; j += 10) R(xx + j, yy + 2, 6, 3, i % 2 ? '#77777e' : '#85858c');
    }
    // drewniana rama wejścia
    const dw = Math.round(w * .46), dh = 58, dx = cx - dw / 2, dy = base - dh - 2;
    R(dx - 5, dy - 5, dw + 10, dh + 10, OUT);
    R(dx, dy, dw, dh, '#2b2118');
    R(dx + 5, dy + 5, dw - 10, dh - 5, '#070708');
    for (const px of [dx - 3, dx + dw - 3]) {
      R(px, dy - 7, 8, dh + 9, OUT); R(px + 1, dy - 6, 6, dh + 7, '#6d4a27'); R(px + 1, dy - 6, 2, dh + 7, '#8a6135');
    }
    R(dx - 3, dy - 9, dw + 10, 8, OUT); R(dx, dy - 8, dw + 4, 6, '#6d4a27'); R(dx, dy - 8, dw + 4, 2, '#956b3c');
    // latarnia i tory
    const flame = Math.sin(time * .02) * 1.5;
    R(cx + dw / 2 + 10, base - 40, 10, 22, OUT); R(cx + dw / 2 + 12, base - 38, 6, 18, '#5a3a18');
    R(cx + dw / 2 + 9, base - 44 - flame, 12, 10, '#ff9a2a'); R(cx + dw / 2 + 11, base - 42 - flame, 8, 7, '#ffe07a');
    for (let i = -1; i < 9; i++) { R(cx - 24 + i * 6, base - 5, 3, 3, '#9a7440'); R(cx - 24 + i * 6, base - 1, 3, 3, '#6a4a22'); }
    label('KOPALNIA', cx, y - 8);
  };
  const struct = s => {
    const x = s.x * T - cx0, y = s.y * T - cy0, w = s.w * T, h = s.h * T;
    if (x > c.width + 80 || y > c.height + 120 || x + w < -80 || y + h < -120) return;
    if (s.t === 'house') house(x, y, w, h); else if (s.t === 'stall') stall(x, y, w, h, s.x); else if (s.t === 'torch') torch(x, y, s); else if (s.t === 'hay') hay(x, y); else if (s.t === 'mine') mineEntrance(x, y, w, h);
  };

  // ---------- postacie ----------
  const part = (im, sx, sy, sw, sh, dx, dy, dw, dh, flip) => { if (flip) { g.save(); g.translate(Math.round(dx + dw), Math.round(dy)); g.scale(-1, 1); g.drawImage(im, sx, sy, sw, sh, 0, 0, dw, dh); g.restore(); } else g.drawImage(im, sx, sy, sw, sh, Math.round(dx), Math.round(dy), dw, dh); };
  const steve = (back, side) => { // wersja rysowana kodem, gdy skin się jeszcze ładuje
    const sk = '#c48a62', hair = '#6a3a1e', sh = Math.sin(time * .018) * (walking ? 3 : 0), ll = Math.max(0, sh), rl = Math.max(0, -sh);
    R(-9, -9 - ll, 9, 9 + ll, '#3a3a8f'); R(0, -9 - rl, 9, 9 + rl, '#3a3a8f'); R(-9, -3 - ll, 9, 3, '#6a6a6a'); R(0, -3 - rl, 9, 3, '#6a6a6a');
    R(-10, -23, 20, 14, '#2a9db8'); R(-10, -23, 20, 2, '#58c4d8'); R(-17, -23 + sh * .5, 7, 13, '#2a9db8'); R(10, -23 - sh * .5, 7, 13, '#2a9db8'); R(-17, -13 + sh * .5, 7, 4, sk); R(10, -13 - sh * .5, 7, 4, sk);
    R(-16, -55, 32, 32, sk); R(-16, -55, 32, 11, hair); R(-16, -55, 4, 18, hair); R(12, -55, 4, 18, hair);
    if (!back) { R(-11, -40, 8, 6, '#fff'); R(3, -40, 8, 6, '#fff'); R(-7, -40, 4, 6, '#3a56c8'); R(3, -40, 4, 6, '#3a56c8'); R(-5, -29, 10, 3, '#8a4a30'); } else R(-16, -55, 32, 20, hair);
  };
  const player = () => {
    const x = c.width / 2, y = c.height / 2 + 14, sw = Math.sin(time * .018) * (walking ? 3 : 0);
    const lift = mount ? 15 : 0, py0 = y - lift;
    shadow(x, y, 17);
    /* Wierzchowiec pod graczem: sylwetka konia/osła ze siodłem. */
    if (mount) {
      const hc = mount === 'donkey' ? '#9a9088' : '#8a5a3a', hd = mount === 'donkey' ? '#6a615a' : '#5a3a22', hl = mount === 'donkey' ? '#b4aaa0' : '#a66e48';
      const gs = walking ? Math.round(Math.sin(time * .02) * 3) : 0;
      for (const [lx, d] of [[-17, 1], [-8, -1], [8, 1], [17, -1]]) R(x + lx - 3, y - 15 + (d > 0 ? Math.max(0, gs) : Math.max(0, -gs)) * .6, 6, 15, hd);
      R(x - 22, y - 36, 44, 23, hc); R(x - 22, y - 36, 44, 4, hl); R(x - 22, y - 17, 44, 4, hd);
      R(x - 26, y - 32, 5, 15, hd);
      R(x + 13, y - 50, 11, 18, hc); R(x + 17, y - 59, 15, 12, hc); R(x + 16, y - 64, 4, 7, hc); R(x + 26, y - 64, 4, 7, hc);
      if (mount === 'donkey') { R(x + 18, y - 70, 4, 7, '#8a8078'); R(x + 28, y - 70, 4, 7, '#8a8078'); }
      R(x + 31, y - 52, 7, 6, '#e8dcc8'); R(x + 22, y - 55, 3, 3, '#111');
      R(x - 11, y - 40, 23, 7, '#6e431f'); R(x - 11, y - 40, 23, 2, '#a8743e'); R(x - 4, y - 44, 7, 5, '#4a2c12');
      R(x - 2, y - 33, 3, 12, '#3a2410');
    }
    if (isWaterTile(Math.round(px), Math.round(py)) && o.boat && !mount) { R(x - 18, y - 6, 36, 10, '#6a4624'); R(x - 18, y - 6, 36, 3, '#96683e'); R(x - 12, y - 12, 24, 6, '#8a6135'); }
    if (!skin || !skin.complete || !skin.naturalWidth) { const back = Math.abs(dir.x) <= Math.abs(dir.y) && dir.y < 0; outlined(x, py0, 64, 84, () => steve(back, false)); label(name, x, py0 - 66); return; }
    const modern = skin.naturalHeight >= 64, side = Math.abs(dir.x) > Math.abs(dir.y) && dir.x !== 0, back = !side && dir.y < 0, flip = side && dir.x < 0;
    const F = back ? { h: [24, 8], b: [32, 20], a: [52, 20], l: [12, 20] } : side ? { h: [0, 8], b: [16, 20], a: [40, 20], l: [0, 20] } : { h: [8, 8], b: [20, 20], a: [44, 20], l: [4, 20] };
    const ll = Math.max(0, sw), rl = Math.max(0, -sw), bob = walking ? -Math.abs(sw) * .35 : 0;
    outlined(x, py0, 72, 88, () => {
      if (side) { part(skin, F.l[0], F.l[1], 4, 12, -4.5 - sw * .9, -9 - ll, 9, 9 + ll, flip); part(skin, F.l[0], F.l[1], 4, 12, -4.5 + sw * .9, -9 - rl, 9, 9 + rl, flip); }
      else { part(skin, F.l[0], F.l[1], 4, 12, -9, -9 - ll, 9, 9 + ll, false); modern && !back ? part(skin, 20, 52, 4, 12, 0, -9 - rl, 9, 9 + rl, false) : part(skin, F.l[0], F.l[1], 4, 12, 0, -9 - rl, 9, 9 + rl, true); }
      g.save(); g.translate(0, bob);
      if (side) { part(skin, F.b[0], F.b[1], 4, 12, -8, -23, 16, 14, flip); part(skin, F.a[0], F.a[1], 4, 12, -4 - sw * .8, -23, 8, 13, flip); }
      else {
        part(skin, F.b[0], F.b[1], 8, 12, -10, -23, 20, 14, false);
        if (modern) part(skin, back ? 32 : 20, 36, 8, 12, -10, -23, 20, 14, false);
        part(skin, F.a[0], F.a[1], 4, 12, -17, -23 + sw * .5, 7, 13, false); modern && !back ? part(skin, 36, 52, 4, 12, 10, -23 - sw * .5, 7, 13, false) : part(skin, F.a[0], F.a[1], 4, 12, 10, -23 - sw * .5, 7, 13, true);
      }
      part(skin, F.h[0], F.h[1], 8, 8, -16, -55, 32, 32, flip);
      if (!back && !side) part(skin, 40, 8, 8, 8, -16, -55, 32, 32, false); else if (back) part(skin, 56, 8, 8, 8, -16, -55, 32, 32, false); else part(skin, 32, 8, 8, 8, -16, -55, 32, 32, flip);
      g.restore();
      if (cape && cape.complete && cape.naturalWidth && (back || side)) { g.save(); g.translate(0, bob); g.drawImage(cape, 0, 0, cape.naturalWidth, cape.naturalHeight, side ? (flip ? 4 : -12) : -12, -23, side ? 8 : 24, 24); g.restore(); }
      /* Warstwy zbroi: kolor zależny od materiału (skóra / żelazo / mithril). */
      if (equipped) {
        const ac = k => !k ? null : /mithril/.test(k) ? ['#3fb8a8', '#7fe0d0', '#1f6a60'] : /iron/.test(k) ? ['#c8ccd4', '#eef1f6', '#8a909a'] : ['#8a5a32', '#a97648', '#5a3a1e'];
        g.save(); g.translate(0, bob);
        const ch = ac(equipped.chest), hl = ac(equipped.helmet), lg = ac(equipped.legs), bt = ac(equipped.boots);
        if (lg) { if (side) R(-8, -12, 16, 6, lg[0]); else { R(-9, -12, 8, 5, lg[0]); R(1, -12, 8, 5, lg[0]); } }
        if (bt) { if (side) R(-5, -4, 9, 4, bt[0]); else { R(-9, -4, 8, 4, bt[0]); R(1, -4, 8, 4, bt[0]); } }
        if (ch) { if (side) R(-8, -23, 16, 11, ch[0]); else { R(-10, -23, 20, 12, ch[0]); R(-10, -23, 20, 3, ch[1]); } }
        if (hl) { if (!side) { R(-16, -55, 32, 9, hl[0]); R(-16, -55, 32, 2, hl[1]); } else R(-12, -55, 24, 9, hl[0]); }
        g.restore();
      }
      /* Trzymany przedmiot w prawej ręce. */
      if (held) {
        const hk = String(held);
        const hc = /diamond|mithril/.test(hk) ? '#7fe0d0' : /iron/.test(hk) ? '#d8dce4' : /stone/.test(hk) ? '#a8a8a8' : /wooden/.test(hk) ? '#a97648' : /snowball/.test(hk) ? '#eef6ff' : /torch/.test(hk) ? '#ffb84a' : /sword|pickaxe/.test(hk) ? '#9a9aa8' : '#c9a86a';
        g.save(); g.translate(0, bob);
        const hx = side ? (flip ? -22 : 14) : 18;
        if (/sword/.test(hk)) { R(hx - 2, -34, 5, 18, OUT); R(hx - 1, -33, 3, 16, hc); R(hx - 4, -18, 9, 3, '#5a3a1e'); }
        else if (/pickaxe/.test(hk)) { R(hx, -36, 3, 20, '#6a4624'); R(hx - 6, -38, 16, 4, hc); }
        else if (/snowball/.test(hk)) { R(hx - 3, -24, 8, 8, OUT); R(hx - 2, -23, 6, 6, hc); }
        else if (/torch/.test(hk)) { R(hx, -30, 4, 14, '#6a4624'); R(hx - 1, -34, 6, 6, '#ffb84a'); }
        else { R(hx - 3, -26, 8, 10, OUT); R(hx - 2, -25, 6, 8, hc); }
        g.restore();
      }
    });
    label(name, x, py0 - 66);
  };
  const villagerSprite = (n, bob) => {
    const skinC = '#c08a65', dark = '#00000033';
    R(-9, -20 + bob, 18, 20 - bob, n.color); R(-9, -5, 18, 5, dark);
    if (n.apron) { R(-6, -22 + bob, 12, 22 - bob, n.apron); R(-9, -12, 18, 2, '#7a5a2a'); }
    R(-11, -18 + bob, 22, 8, shade(n.color, 1.12)); R(-11, -18 + bob, 22, 2, '#ffffff25'); R(-11, -12 + bob, 22, 2, dark); R(-5, -16 + bob, 10, 4, skinC);
    R(-11, -43 + bob, 22, 23, skinC); R(-11, -43 + bob, 22, 5, '#5a3a22'); R(-10, -37 + bob, 20, 3, '#4a3020');
    R(-8, -32 + bob, 6, 4, '#fff'); R(2, -32 + bob, 6, 4, '#fff'); R(-6, -31 + bob, 3, 3, '#3f7a35'); R(3, -31 + bob, 3, 3, '#3f7a35');
    R(-3, -30 + bob, 6, 11, '#a8734f'); R(-3, -21 + bob, 6, 2, '#8a5a3a');
    if (n.hat === 'helmet') { R(-12, -49 + bob, 24, 8, '#e0b020'); R(-12, -49 + bob, 24, 2, '#f4d860'); R(-3, -54 + bob, 6, 6, '#fff0a0'); }
    if (n.hat === 'straw') { R(-19, -47 + bob, 38, 7, '#d4a83c'); R(-19, -47 + bob, 38, 2, '#f0d068'); R(-10, -55 + bob, 20, 9, '#f0d068'); R(-10, -49 + bob, 20, 2, '#a07a28'); R(-10, -55 + bob, 20, 2, '#f8e088'); }
  };
  const villager = n => {
    const x = n.x * T - cx0 + 16, y = n.y * T - cy0 + 30; if (x < -50 || y < -60 || x > c.width + 50 || y > c.height + 90) return;
    const bob = n.sleeping ? 0 : Math.round(Math.sin(time * .004 + n.x) * 1); shadow(x, y, 15);
    outlined(x, y, 64, 80, () => { const s = n.skin && skinFor(n.skin); if (s && s.complete && s.naturalWidth) { part(s, 4, 20, 4, 12, -9, -9, 9, 9, false); part(s, 4, 20, 4, 12, 0, -9, 9, 9, true); part(s, 20, 20, 8, 12, -10, -23, 20, 14, false); part(s, 44, 20, 4, 12, -17, -23, 7, 13, false); part(s, 44, 20, 4, 12, 10, -23, 7, 13, true); part(s, 8, 8, 8, 8, -16, -55, 32, 32, false); part(s, 40, 8, 8, 8, -16, -55, 32, 32, false); } else villagerSprite(n, bob); });
    label(n.sleeping ? n.name + ' zZz' : n.name, x, y - 66 - (n.hat ? 6 : 0));
    if (marks[n.id]) { const m = Math.sin(time * .008) * 3, bx = x - 8, by = y - 104 + m; R(bx - 2, by - 2, 20, 26, OUT); R(bx, by, 16, 22, '#ffd84a'); R(bx, by, 16, 3, '#fff3a0'); R(bx + 6, by + 4, 4, 9, '#5a3a00'); R(bx + 6, by + 16, 4, 4, '#5a3a00'); }
  };
  const ambient = a => {
    const wx = a.x + Math.sin(time * a.sp + a.ph) * a.ax, wy = a.y + Math.cos(time * a.sp * 1.3 + a.ph) * a.ay, x = wx * T - cx0 + 16, y = wy * T - cy0 + 30;
    if (x < -50 || y < -60 || x > c.width + 50 || y > c.height + 90) return;
    const step = Math.abs(Math.sin(time * .006 + a.ph)); shadow(x, y, 14); outlined(x, y, 64, 80, () => villagerSprite(a, Math.round(-step * 1.4)));
    return wy;
  };
  const animal = a => {
    if (!a || !a.alive || a.ridden) return;
    const bx = a.x * T - cx0 + 16, by = a.y * T - cy0 + 30;
    if (bx < -60 || by < -70 || bx > c.width + 60 || by > c.height + 80) return;
    const isHit = a.hit && time - a.hit < 140;
    shadow(bx, by, 15);
    outlined(bx, by, 56, 48, () => {
      const leg = Math.round(Math.sin(time * .008 + a.x * 3) * 2);
      const baby = a.baby ? .6 : 1;
      g.save(); g.scale(baby, baby);
      const pal = {
        cow: ['#7a5230', '#96683e', '#4a2e18', '#e8c0b8'],
        pig: ['#eda0aa', '#f8c0c8', '#c97684', '#e07880'],
        chicken: ['#f5f5f0', '#ffffff', '#d8d8d0', '#e8a13a'],
        sheep: ['#e8e8e8', '#ffffff', '#b8b8b8', '#d9b79a'],
        wolf: ['#9aa0a8', '#b8bec6', '#5f646c', '#2b2e33'],
        horse: ['#8a5a3a', '#a66e48', '#5a3a22', '#e8dcc8'],
        donkey: ['#9a9088', '#b4aaa0', '#6a615a', '#d8d0c8'],
        bee: ['#f0c21e', '#f8da52', '#2a1e10', '#ffe680'],
      }[a.type] || ['#7a5230', '#96683e', '#4a2e18', '#e8c0b8'];
      if (a.type === 'bee') {
        R(-10, -26, 20, 14, '#f0c21e'); R(-6, -26, 4, 14, '#2a1e10'); R(2, -26, 4, 14, '#2a1e10');
        R(-8, -32, 8, 7, '#dff4ffcc'); R(2, -32, 8, 7, '#dff4ffcc');
        R(6, -24, 8, 8, '#f6d64a'); R(10, -22, 2, 2, '#111');
        g.restore();
        const def = ANIMAL_TYPES[a.type]; const nm = a.name || (def ? def.name : a.type);
        label(nm + (a.baby ? ' (małe)' : ''), bx, by - 38);
        if (a.hp < a.maxHp) healthBar(bx, by - 30, Math.max(0, a.hp / Math.max(1, a.maxHp)));
        return;
      }
      for (const [lx, d] of [[-11, 1], [-3, -1], [3, 1], [11, -1]]) R(lx - 2, -8, 5, 8 - (d > 0 ? Math.max(0, leg) : Math.max(0, -leg)), pal[2]);
      R(-14, -22, 28, 15, pal[0]); R(-14, -22, 28, 3, pal[1]); R(-14, -10, 28, 3, pal[2]);
      if (a.type === 'cow') { R(-10, -20, 8, 7, '#ece4d4'); R(2, -16, 7, 6, '#ece4d4'); }
      if (a.type === 'sheep') { R(-14, -24, 28, 4, '#fff'); R(-16, -20, 3, 9, '#f4f4f4'); }
      const hc = a.type === 'pig' ? '#f4a8b0' : a.type === 'sheep' ? '#d9b79a' : a.type === 'chicken' ? '#f7f7f2' : a.type === 'wolf' ? '#a8aeb8' : a.type === 'horse' ? '#8a5a3a' : a.type === 'donkey' ? '#9a9088' : '#5a3c2a';
      if (a.type === 'horse' || a.type === 'donkey') {
        R(-16, -24, 4, 14, pal[2]); /* ogon */
        R(-2, -35, 4, 14, pal[2]); /* grzywa */
        R(10, -38, 4, 9, hc); R(20, -38, 4, 9, hc); /* uszy */
        if (a.type === 'donkey') { R(6, -42, 4, 6, '#8a8078'); R(22, -42, 4, 6, '#8a8078'); }
        R(22, -22, 6, 6, pal[3]); /* pysk */
        if (a.saddle) { R(-9, -26, 18, 5, '#6e431f'); R(-9, -26, 18, 2, '#a8743e'); R(-2, -29, 5, 4, '#4a2c12'); R(-1, -21, 3, 11, '#3a2410'); }
      }
      R(10, -30, 16, 15, hc); R(10, -30, 16, 3, shade(hc, 1.15));
      R(12, -25, 3, 3, '#111'); R(20, -25, 3, 3, '#111');
      if (a.type === 'pig') { R(21, -22, 7, 6, pal[3]); R(23, -20, 2, 2, '#7a3a40'); R(26, -20, 2, 2, '#7a3a40'); }
      if (a.type === 'cow') { R(22, -22, 6, 6, pal[3]); R(8, -34, 3, 6, '#e0d8c0'); R(24, -34, 3, 6, '#e0d8c0'); }
      if (a.type === 'sheep') { R(10, -32, 16, 4, '#fff'); }
      if (a.type === 'chicken') { R(16, -22, 5, 5, pal[3]); R(13, -28, 3, 3, '#d33'); R(20, -28, 3, 3, '#d33'); }
      if (a.type === 'wolf') { R(22, -24, 6, 5, '#3a3d42'); R(24, -22, 2, 2, '#111'); R(12, -33, 3, 5, '#7d838d'); R(20, -33, 3, 5, '#7d838d'); if (a.collar) { R(9, -24, 4, 6, '#c94a3a'); R(9, -24, 4, 2, '#e87a6a'); } }
      g.restore();
    });
    if (isHit) { g.globalAlpha = .4; g.fillStyle = '#fff'; g.fillRect(bx - 18, by - 34, 36, 34); g.globalAlpha = 1; }
    const def = ANIMAL_TYPES[a.type];
    const nm = a.name || (a.tame && a.type === 'wolf' ? 'Wilk' : (def ? def.name : a.type));
    label(nm + (a.baby ? ' (małe)' : '') + (a.mountedBy ? ' · w siodle' : ''), bx, by - 38);
    if (a.hp < a.maxHp) healthBar(bx, by - 30, Math.max(0, a.hp / Math.max(1, a.maxHp)));
  };
  const signSprite = (sx, sy, text) => {
    shadow(sx + 16, sy + 30, 14);
    R(sx + 3, sy + 6, 26, 18, OUT); R(sx + 4, sy + 7, 24, 16, '#8a6135'); R(sx + 4, sy + 7, 24, 3, '#b88a48');
    R(sx + 14, sy + 24, 4, 8, '#5a3a1c');
    if (text) { g.font = 'bold 8px monospace'; g.textAlign = 'center'; g.fillStyle = '#2b1b10'; const t = String(text).slice(0, 18); g.fillText(t.length > 14 ? t.slice(0, 14) : t, sx + 16, sy + 17); }
  };
  const frameSprite = (sx, sy, text) => {
    shadow(sx + 16, sy + 30, 14);
    R(sx + 4, sy + 4, 24, 24, OUT); R(sx + 5, sy + 5, 22, 22, '#a07a3a'); R(sx + 8, sy + 8, 16, 16, '#d9c9a8');
    R(sx + 13, sy + 13, 6, 6, '#8a6a34');
    if (text) { g.font = 'bold 7px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#2b1b10'; g.fillText(String(text).slice(0, 14), sx + 16, sy + 24); }
  };
  const waterFillSprite = (sx, sy) => { const wt = (X.water && X.water[(time / 400 | 0) % 4]) || X.dirt; img(wt, sx, sy); R(sx, sy + T - 3, T, 3, '#2c2496'); };
  const composterSprite = (sx, sy) => {
    shadow(sx + 16, sy + 30, 16);
    R(sx + 2, sy + 2, 28, 28, OUT); R(sx + 4, sy + 4, 24, 24, '#6a4624'); R(sx + 4, sy + 4, 24, 4, '#8a6135');
    for (let i = 0; i < 4; i++) R(sx + 5, sy + 9 + i * 5, 22, 2, '#4a2e16');
    R(sx + 7, sy + 6, 18, 4, '#3f6e2a'); R(sx + 10, sy + 6, 5, 3, '#6aa540'); R(sx + 18, sy + 6, 4, 3, '#8a5a2a');
  };
  const bellSprite = (sx, sy) => {
    shadow(sx + 16, sy + 30, 12);
    R(sx + 13, sy - 6, 6, 34, '#3a2a1a'); R(sx + 7, sy - 4, 18, 4, '#5a4020');
    R(sx + 9, sy + 2, 14, 12, OUT); R(sx + 10, sy + 3, 12, 10, '#e0b020'); R(sx + 10, sy + 3, 12, 3, '#f8dc6a');
    R(sx + 15, sy + 14, 2, 3, '#8a6a10');
  };
  const chestBlockSprite = (sx, sy) => {
    shadow(sx + 16, sy + 30, 15);
    R(sx + 2, sy + 6, 28, 24, OUT); R(sx + 4, sy + 8, 24, 20, '#8a5a2a'); R(sx + 4, sy + 8, 24, 4, '#a97434'); R(sx + 14, sy + 14, 4, 8, '#e8c860');
  };
  const furnaceSprite = (sx, sy) => {
    shadow(sx + 16, sy + 30, 16);
    R(sx + 1, sy - 4, 30, 32, OUT); R(sx + 2, sy - 3, 28, 30, '#8a8a90');
    R(sx + 4, sy - 1, 24, 26, '#6e6e74'); R(sx + 7, sy + 8, 18, 12, '#2a2a2a');
    R(sx + 9, sy + 12, 14, 6, '#ff9a2a'); R(sx + 2, sy - 3, 28, 2, '#a8a8ae');
  };
  const tableSprite = (sx, sy) => {
    shadow(sx + 16, sy + 30, 16);
    img(X.planks, sx + 1, sy - 2, 30, 20);
    R(sx + 1, sy + 16, 30, 5, '#00000055');
    R(sx + 4, sy + 2, 24, 2, '#ffffff2e');
    R(sx + 5, sy + 20, 3, 10, '#8a6135'); R(sx + 24, sy + 20, 3, 10, '#8a6135');
    R(sx + 9, sy + 4, 4, 4, '#e8c860'); R(sx + 18, sy + 4, 4, 4, '#c94a3a');
  };
  const anvilSprite = (sx, sy) => {
    shadow(sx + 16, sy + 30, 17);
    R(sx + 2, sy + 2, 28, 6, OUT); R(sx + 3, sy + 3, 26, 4, '#5a5e66'); R(sx + 3, sy + 3, 26, 1, '#8a8e98');
    R(sx + 4, sy + 8, 24, 12, OUT); R(sx + 5, sy + 9, 22, 10, '#4a4d55'); R(sx + 5, sy + 9, 22, 3, '#6b6f79');
    R(sx + 9, sy + 19, 14, 9, OUT); R(sx + 10, sy + 20, 12, 7, '#3a3d44');
    R(sx + 14, sy + 13, 4, 2, '#2a2c31'); R(sx + 7, sy + 22, 18, 2, '#00000055');
  };
  const enchantSprite = (sx, sy) => {
    shadow(sx + 16, sy + 30, 18);
    R(sx + 4, sy + 12, 4, 18, OUT); R(sx + 5, sy + 13, 2, 16, '#6a4624');
    R(sx + 24, sy + 12, 4, 18, OUT); R(sx + 25, sy + 13, 2, 16, '#6a4624');
    R(sx + 2, sy + 4, 28, 10, OUT); R(sx + 3, sy + 5, 26, 8, '#38285a'); R(sx + 3, sy + 5, 26, 2, '#6a4a9a');
    for (let i = 0; i < 6; i++) R(sx + 5 + i * 4, sy + 7, 2, 5, i % 2 ? '#b040ff' : '#8a5ae0');
    R(sx + 13, sy - 8, 6, 12, '#b040ff'); R(sx + 15, sy - 6, 2, 8, '#f0d8ff');
  };
  const bedSprite = (sx, sy) => {
    shadow(sx + 16, sy + 30, 16);
    R(sx + 2, sy + 6, 28, 20, OUT); R(sx + 3, sy + 7, 26, 18, '#c94a3a');
    R(sx + 3, sy + 7, 26, 7, '#f2f2f2');
    R(sx + 6, sy + 8, 10, 5, '#e2e2e2');
  };
  const chestSprite = ch => {
    const x = ch.x * T - cx0 + 16, y = ch.y * T - cy0 + 30;
    if (x < -50 || y < -50 || x > c.width + 50 || y > c.height + 60) return;
    shadow(x, y, 15);
    R(x - 14, y - 20, 28, 22, OUT);
    R(x - 12, y - 18, 24, 18, '#8a5a2a');
    R(x - 12, y - 18, 24, 4, '#a97434');
    R(x - 12, y - 6, 24, 2, '#5a3a16');
    R(x - 2, y - 12, 4, 8, '#e8c860');
    R(x - 1, y - 10, 2, 4, '#6a4a16');
    if (ch.opened) { R(x - 12, y - 28, 24, 8, OUT); R(x - 10, y - 27, 20, 5, '#5a3a16'); R(x - 10, y - 27, 20, 2, '#9a6a30'); }
    else { R(x - 12, y - 24, 24, 6, OUT); R(x - 10, y - 23, 20, 4, '#a97434'); }
    const m = Math.sin(time * .006 + ch.x) * 2;
    label(ch.opened ? 'Pusta skrzynia' : 'Skrzynia', x, y - 34 + m);
  };
  const healthBar = (x, y, pct, col = '#e05252') => {
    R(x - 18, y, 36, 5, '#1a1410'); R(x - 17, y + 1, 34, 3, '#3a2020');
    R(x - 17, y + 1, Math.max(0, Math.min(34, 34 * pct)), 3, col);
  };
  const mobSprite = (m, swing) => {
    const P = {
      zombie: { robe: '#2f6f8f', skin: '#5f9045', hair: '#3f6a2e', eye: '#1a2a1a', nose: '#4a7a36' },
      husk: { robe: '#8a7448', skin: '#c2aa78', hair: '#8a7448', eye: '#2a2418', nose: '#a88f5a' },
      skeleton: { robe: '#b8b4a4', skin: '#e8e4d4', hair: '#c8c4b4', eye: '#1a1a1a', nose: '#b8b4a4' },
      spider: { robe: '#25252c', skin: '#33333c', hair: '#1d1d23', eye: '#e04040', nose: '#1d1d23' },
      cave_spider: { robe: '#3a2a54', skin: '#4a3a68', hair: '#2d2040', eye: '#ff5050', nose: '#2d2040' },
      slime: { robe: '#3f9a35', skin: '#66c254', hair: '#3f9a35', eye: '#1a3a16', nose: '#3f9a35' },
      creeper: { robe: '#2f7a2a', skin: '#4caf50', hair: '#2f7a2a', eye: '#111111', nose: '#2a5a2a' },
      enderman: { robe: '#16121e', skin: '#1a1426', hair: '#16121e', eye: '#e070ff', nose: '#1a1426' },
      witch: { robe: '#5a3a7a', skin: '#c08a65', hair: '#3a2450', eye: '#3f7a35', nose: '#a8734f' },
      magma_cube: { robe: '#c45a1a', skin: '#ffb02a', hair: '#3a1a10', eye: '#2a0a00', nose: '#c45a1a' },
      guardian: { robe: '#2f7a7a', skin: '#3f8a8a', hair: '#2a6a6a', eye: '#e07030', nose: '#2a6a6a' },
      frost_guardian: { robe: '#4a8ab0', skin: '#8ac8e8', hair: '#bfe8ff', eye: '#2a6a9a', nose: '#7ab8d8' },
      ravager: { robe: '#5a4a3a', skin: '#6a5a4a', hair: '#3a2e24', eye: '#d84a3a', nose: '#4a3e32' },
      arena_champion: { robe: '#8a6a2a', skin: '#c8a04a', hair: '#6a4a1a', eye: '#ffd24a', nose: '#a8823a' },
    };
    const p = P[m.type] || P.zombie, tall = m.type === 'enderman', big = m.type === 'guardian' || m.type === 'frost_guardian' || m.type === 'arena_champion', sc = big ? 1.5 : m.type === 'ravager' ? 1.35 : 1;
    g.save(); g.scale(sc, sc);
    const h = tall ? 10 : 0;
    const bob = m.type === 'slime' || m.type === 'magma_cube' ? Math.round(Math.abs(Math.sin(time * .006 + m.x)) * 4) : 0;
    R(-8, -8, 7, 8, shade(p.robe, .7)); R(1, -8, 7, 8, shade(p.robe, .7));
    if (m.type === 'spider' || m.type === 'cave_spider') { for (let i = 0; i < 4; i++) { R(-30, -6 - i * 5 + (i % 2 ? swing : -swing), 18, 3, '#111'); R(12, -6 - i * 5 + (i % 2 ? -swing : swing), 18, 3, '#111'); } }
    if (m.type === 'zombie' || m.type === 'husk') { R(-22, -20 - h + swing + bob, 8, 14, p.skin); R(14, -20 - h - swing + bob, 8, 14, p.skin); R(-8, -8, 7, 8, '#2a3a6a'); R(1, -8, 7, 8, '#2a3a6a'); }
    R(-7, -16 - h + bob, 14, 10 + h, p.robe); R(-7, -16 - h + bob, 14, 3, shade(p.robe, 1.2)); R(-7, -9, 14, 2, '#00000033');
    R(-10, -14 - h + swing + bob, 20, 5, shade(p.robe, 1.1)); R(-10, -14 - h + swing + bob, 20, 2, '#ffffff25'); R(-4, -12 - h + swing + bob, 8, 3, p.skin);
    R(-16, -48 - h + bob, 32, 32, p.skin); R(-16, -48 - h + bob, 32, 7, p.hair); R(-15, -41 - h + bob, 30, 3, shade(p.hair, .8));
    R(-12, -34 - h + bob, 9, 6, '#ffffff'); R(3, -34 - h + bob, 9, 6, '#ffffff'); R(-9, -33 - h + bob, 5, 5, p.eye); R(4, -33 - h + bob, 5, 5, p.eye);
    R(-4, -31 - h + bob, 8, 13, p.nose); R(-4, -20 - h + bob, 8, 2, shade(p.nose, .8));
    if (m.type === 'witch') { R(-20, -52 - h + bob, 40, 5, '#2a1a3a'); R(-12, -64 - h + bob, 24, 13, '#3a2450'); R(-7, -74 - h + bob, 14, 11, '#4a3068'); }
    if (m.type === 'skeleton') { R(-16, -51 - h + bob, 32, 3, '#ffffff'); for (let i = 0; i < 3; i++) R(-6, -15 - h + bob + i * 3, 12, 1, '#7a7a72'); R(-18, -22 - h + bob, 3, 14, '#6a4a2a'); R(-20, -24 - h + bob, 3, 18, '#c8c4b4'); }
    if (m.type === 'creeper') { for (let i = 0; i < 24; i++) R(-16 + (i * 7) % 32, -48 - h + bob + (i * 11) % 30, 4, 4, i % 2 ? '#3d9a3d' : '#7bd07b'); R(-12, -38 - h + bob, 8, 8, '#111'); R(4, -38 - h + bob, 8, 8, '#111'); R(-4, -32 - h + bob, 8, 14, '#111'); R(-8, -26 - h + bob, 4, 10, '#111'); R(4, -26 - h + bob, 4, 10, '#111'); }
    if (m.type === 'guardian') for (let i = 0; i < 5; i++) R(-15 + i * 7, -56 - h + bob, 4, 8, '#2a6a6a');
    if (m.type === 'frost_guardian') for (let i = 0; i < 5; i++) R(-15 + i * 7, -56 - h + bob, 4, 8, '#8ac8e8');
    if (m.type === 'enderman') { g.globalAlpha = .6 * Math.abs(Math.sin(time * .01 + m.x)); R(-14, -30, 3, 3, '#b040ff'); R(12, -22, 3, 3, '#b040ff'); g.globalAlpha = 1; }
    g.restore();
  };
  const mob = m => {
    if (!m.alive) return;
    const bx = m.x * T - cx0 + 16, by = m.y * T - cy0 + 30;
    if (bx < -70 || by < -80 || bx > c.width + 70 || by > c.height + 90) return;
    const step = Math.sin(time * .012 + m.x) * 2, bob = Math.round(Math.abs(Math.sin(time * .008 + m.y)) * 1.5);
    shadow(bx, by, 15);
    outlined(bx, by, 84, 110, () => mobSprite(m, Math.round(step)));
    if (m.tel && time < m.tel) {
      const k = 1 - Math.max(0, m.tel - time) / 600;
      g.strokeStyle = m.type === 'guardian' ? '#ff9a2a' : '#ff5a4a';
      g.globalAlpha = .45 + .45 * Math.sin(time * .03);
      g.lineWidth = 3;
      g.beginPath(); g.ellipse(bx, by - 2, 20 + k * 10, 9 + k * 5, 0, 0, 7); g.stroke();
      g.globalAlpha = 1;
      R(bx - 6, by - 96 - bob, 12, 16, '#1a0a0a'); R(bx - 4, by - 94 - bob, 2, 7, '#ff6b5a'); R(bx - 4, by - 86 - bob, 2, 2, '#ff6b5a');
    }
    label(m.name || 'Potwór', bx, by - 80 - bob);
    if (m.hp < m.maxHp) healthBar(bx, by - 72 - bob, m.hp / m.maxHp);
    if (m.hit && time - m.hit < 140) { g.globalAlpha = .45; g.fillStyle = '#fff'; g.fillRect(bx - 18, by - 52, 36, 52); g.globalAlpha = 1; }
  };
  const remote = p => {
    const bx = p.x * T - cx0 + 16, by = p.y * T - cy0 + 30;
    if (bx < -60 || by < -80 || bx > c.width + 60 || by > c.height + 80) return;
    shadow(bx, by, 15);
    const s = skinFor(p.username || 'Steve');
    outlined(bx, by, 64, 82, () => {
      if (!s || !s.complete || !s.naturalWidth) {
        R(-9, -9, 9, 9, '#3a3a8f'); R(0, -9, 9, 9, '#3a3a8f');
        R(-10, -23, 20, 14, '#2a9db8'); R(-16, -55, 32, 32, '#c48a62'); R(-16, -55, 32, 11, '#6a3a1e');
      } else {
        part(s, 4, 20, 4, 12, -9, -9, 9, 9, false); part(s, 4, 20, 4, 12, 0, -9, 9, 9, true);
        part(s, 20, 20, 8, 12, -10, -23, 20, 14, false);
        part(s, 44, 20, 4, 12, -17, -23, 7, 13, false); part(s, 44, 20, 4, 12, 10, -23, 7, 13, true);
        part(s, 8, 8, 8, 8, -16, -55, 32, 32, false);
        part(s, 40, 8, 8, 8, -16, -55, 32, 32, false);
      }
    });
    label((p.username || 'Gracz') + '  Lv.' + (p.level || 1), bx, by - 66);
  };
  const effect = e => {
    const age = Math.min(1, (time - e.born) / 800);
    if (age >= 1) return;
    const x = e.x * T - cx0 + 16, y = e.y * T - cy0 + 8 - age * 30;
    ctx.save(); ctx.globalAlpha = 1 - age; ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = '#1a1208'; ctx.fillStyle = e.color || '#fff';
    ctx.strokeText(e.text || '', x, y); ctx.fillText(e.text || '', x, y);
    ctx.restore();
  };

  // ---------- warstwa terenu (chunk-cache: statyczny teren do offscreen, 10x10 kafelków) ----------
  const locMask = isInterior(px, py) ? (() => { const ib = interiorAt(px, py), o = ib && interiorOrigin(ib); return (x, y) => !!o && x >= o.x && x < o.x + INT_W && y >= o.y && y < o.y + INT_H; })() : isMine(px, py) ? ((x, y) => { const lx = x - MINE_OFFSET, ly = y - MINE_OFFSET; return lx >= 0 && ly >= 0 && lx < MINE_W && ly < MINE_H; }) : null;
  const chunkKey = (cx, cy) => cx + ',' + cy;
  const staticTile = (wx, wy) => tileAt(wx, wy);
  const drawStaticTile = (g2, sx, sy, wx, wy) => {
    const t = staticTile(wx, wy), v = hash(wx, wy);
    const R2 = (x, y, w, h, col) => { g2.fillStyle = col; g2.fillRect(Math.round(x), Math.round(y), w, h); };
    const img2 = (tex, x, y, w = T, h = T) => g2.drawImage(tex, Math.round(x), Math.round(y), w, h);
    const rep2 = (tex, x, y, w, h) => { g2.save(); g2.beginPath(); g2.rect(Math.round(x), Math.round(y), w, h); g2.clip(); for (let j = 0; j < h; j += T) for (let i = 0; i < w; i += T) img2(tex, x + i, y + j); g2.restore(); };
    const tone = groundTone(wx, wy), gcol = GRASS_PAL[tone][0];
    if (t.startsWith('int')) {
      const bg2 = interiorAt(wx, wy)?.bg;
      if (t === 'intwall') { img2(bg2 === 'stone' ? X.stoneB : X.planks, sx, sy); R2(sx, sy + T - 4, T, 4, '#00000055'); }
      else if (t === 'intfloor') { if (bg2 === 'stone') { img2(X.stoneB, sx, sy); R2(sx, sy, T, T, '#00000018'); } else { img2(X.planks, sx, sy); if ((wx + wy) % 2 === 0) R2(sx, sy, T, T, '#ffffff10'); } }
      else if (t === 'intdoor') { img2(X.planks, sx, sy); R2(sx + 4, sy + 2, T - 8, T - 4, '#5a3a1c'); R2(sx + 6, sy + 4, T - 12, T - 8, '#7a5a2a'); R2(sx + T - 10, sy + 16, 4, 4, '#e8c860'); }
      else if (t === 'intfurnace') { R2(sx + 1, sy + 2, T - 2, T - 4, '#8a8a90'); R2(sx + 4, sy + 8, T - 8, 12, '#2a2a2a'); R2(sx + 8, sy + 12, T - 16, 6, '#ff9a2a'); }
      else if (t === 'intanvil') { R2(sx + 2, sy + 8, T - 4, 6, '#5a5e66'); R2(sx + 6, sy + 14, T - 12, 8, '#3a3d44'); R2(sx + 4, sy + 22, T - 8, 4, '#00000055'); }
      else if (t === 'inttable') { img2(X.planks, sx, sy); R2(sx + 2, sy + 6, T - 4, 14, '#8a5a2a'); R2(sx + 10, sy + 10, 6, 6, '#e8c860'); }
      else if (t === 'intbed') { R2(sx + 2, sy + 4, T - 4, T - 8, '#c94a3a'); R2(sx + 2, sy + 4, T - 4, 10, '#f2f2f2'); R2(sx + 6, sy + 6, 12, 6, '#e2e2e2'); }
      else if (t === 'intbar') { img2(X.planks, sx, sy); R2(sx, sy + 4, T, 10, '#6a4624'); R2(sx + 4, sy + 16, 4, 8, '#d9b070'); R2(sx + 18, sy + 16, 4, 8, '#b0403a'); }
      else if (t === 'intbarrel') { R2(sx + 4, sy + 4, T - 8, T - 6, '#6a4624'); R2(sx + 4, sy + 12, T - 8, 3, '#2b1b10'); R2(sx + 4, sy + 22, T - 8, 3, '#2b1b10'); }
      else if (t === 'intfireplace') { R2(sx + 2, sy, T - 4, T, '#6e6e74'); R2(sx + 6, sy + 10, T - 12, 14, '#2a2a2a'); R2(sx + 10, sy + 14, 10, 8, '#ff9a2a'); }
      else { R2(sx + 4, sy + 6, T - 8, T - 10, '#3a5a3a'); R2(sx + 10, sy + 2, 6, 8, '#4a8a4a'); R2(sx + 8, sy + 12, T - 16, 8, '#2f7a2a'); }
      return;
    }
    if (t.startsWith('temple')) {
      if (t === 'templewall') { img2(X.stoneB, sx, sy); R2(sx, sy, T, 6, '#a88a4f'); R2(sx, sy + T - 4, T, 4, '#00000055'); }
      else if (t === 'templedoor') { img2(X.stoneB, sx, sy); R2(sx + 6, sy + 2, T - 12, T - 4, '#6a4a1c'); R2(sx + 9, sy + 5, T - 18, T - 10, '#8a6a34'); R2(sx + T / 2 - 1, sy + 14, 4, 6, '#e8c860'); }
      else if (t === 'templetrap') { img2(X.stoneB, sx, sy); R2(sx + 4, sy + 10, 6, 14, '#3a3a40'); R2(sx + 14, sy + 10, 6, 14, '#3a3a40'); R2(sx + 24, sy + 10, 6, 14, '#c94a3a'); }
      else { img2(X.stoneB, sx, sy); R2(sx, sy, T, T, '#a88a4f18'); if ((wx + wy) % 2 === 0) R2(sx, sy, T, T, '#ffffff10'); }
      return;
    }
    if (t.startsWith('arena')) {
      // Koloseum: piaskowe mury, brama z pochodniami i wydeptany piasek areny.
      if (t === 'arenawall') {
        img2(X.stoneB, sx, sy);
        R2(sx, sy, T, 8, '#d8b878'); R2(sx, sy + 8, T, 3, '#a88a4f'); R2(sx, sy + T - 5, T, 5, '#00000055');
        R2(sx + 3, sy + 13, 5, 10, '#8a7a5a'); R2(sx + T - 9, sy + 13, 5, 10, '#8a7a5a');
        if ((wx + wy) % 3 === 0) R2(sx + 12, sy + T - 9, 8, 4, '#b89860');
      } else if (t === 'arenadoor') {
        img2(X.stoneB, sx, sy);
        R2(sx + 4, sy + 2, T - 8, T - 4, '#6a4a1c'); R2(sx + 7, sy + 5, T - 14, T - 10, '#8a6a34');
        R2(sx + 4, sy + 2, 3, T - 4, '#e8c860'); R2(sx + T - 7, sy + 2, 3, T - 4, '#e8c860');
        R2(sx + 2, sy + 8, 4, 4, '#ff9a2a'); R2(sx + T - 6, sy + 8, 4, 4, '#ff9a2a');
      } else {
        img2(X.sand, sx, sy);
        R2(sx, sy, T, T, '#d8b87822');
        if ((wx + wy) % 2 === 0) R2(sx, sy, T, T, '#ffffff0c');
        if (v > .86) R2(sx + 6 + (v * 8 | 0), sy + 10, 6, 3, '#8a6a3a55');
        if (v > .95) { R2(sx + 20, sy + 18, 5, 2, '#a83a3a66'); R2(sx + 22, sy + 21, 3, 1, '#a83a3a55'); }
      }
      return;
    }
    if (t === 'cave') {
      const lvl = mountainLevel(wx, wy) || 1, STEP = 24, lift = (lvl - 1) * STEP, topY = sy - lift;
      const rocky = mountainRocky(wx, wy);
      const topTex = rocky ? X.cliffTop : X.grass[tone][(v * 4) | 0];
      const sideTex = rocky ? X.cliffSide : X.dirt;
      const up = mountainLevel(wx, wy - 1) || 0, dn = mountainLevel(wx, wy + 1) || 0;
      const lf = mountainLevel(wx - 1, wy) || 0, rt = mountainLevel(wx + 1, wy) || 0;
      if (dn < lvl) { const wh = Math.min(2, lvl - dn) * STEP; rep2(sideTex, sx, topY + T, T, wh); if (!rocky) R2(sx, topY + T, T, 4, '#5f9a3a'); R2(sx, topY + T + wh - 3, T, 3, '#00000055'); }
      if (rt < lvl) { const rw = 8; rep2(sideTex, sx + T, topY + 4, rw, T - 4); if (!rocky) R2(sx + T, topY + 4, rw, 3, '#5f9a3a'); R2(sx + T + rw - 1, topY + 4, 1, T - 4, '#00000055'); }
      img2(topTex, sx, topY);
      if (up < lvl) R2(sx, topY, T, 2, '#ffffff30');
      if (lf < lvl) R2(sx, topY, 2, T, '#00000030');
      if (!rocky && hash(wx * 5 + 2, wy * 9 + 4) > .9) { const d = '#3b7a2a', l = '#6bb040'; for (let i = 0; i < 4; i++) { const bx = sx + 6 + i * 5, h = 8 + ((hash(bx, (wx * 3 + wy) * 99) * 6) | 0); R2(bx, topY + 26 - h, 3, h, i % 2 ? d : l); } }
      if (rocky && hash(wx * 3 + 5, wy * 7 + 2) > .92) { R2(sx + 10, topY + 9, 6, 4, '#5e5e66'); R2(sx + 20, topY + 22, 5, 3, '#5e5e66'); }
      return;
    }
    if (t === 'bank' || t === 'path' || t === 'sand' || t === 'water') {
      if (t === 'water') { img2(X.water[0], sx, sy); return; }
      if (t === 'sand') { img2(X.sand, sx, sy); return; }
      if (t === 'path') { img2(X.path[(v * 4) | 0], sx, sy); const jag2 = (side, col, depth, seed) => { for (let i = 0; i < T; i += 4) { const d = depth + (hash(seed + i, side * 7) > .5 ? 2 : 0); if (side === 0) R2(sx + i, sy, 4, d, col); else if (side === 1) R2(sx + i, sy + T - d, 4, d, col); else if (side === 2) R2(sx, sy + i, d, 4, col); else R2(sx + T - d, sy + i, d, 4, col); } }; const pc = n => tileAt(wx + n[0], wy + n[1]); if (pc([0, -1]) !== 'path') jag2(0, gcol, 2, wx); if (pc([0, 1]) !== 'path') jag2(1, gcol, 2, wx + 40); if (pc([-1, 0]) !== 'path') jag2(2, gcol, 2, wy); if (pc([1, 0]) !== 'path') jag2(3, gcol, 2, wy + 40); return; }
      img2(X.grass[tone][(v * 4) | 0], sx, sy);
      const jag3 = (side, col, depth, seed) => { for (let i = 0; i < T; i += 4) { const d = depth + (hash(seed + i, side * 7) > .5 ? 2 : 0); if (side === 0) R2(sx + i, sy, 4, d, col); else if (side === 1) R2(sx + i, sy + T - d, 4, d, col); else if (side === 2) R2(sx, sy + i, d, 4, col); else R2(sx + T - d, sy + i, d, 4, col); } };
      const toWater = Math.sign(rxAt(wy) - wx);
      const edgeSide = toWater > 0 ? 2 : 3;
      jag3(edgeSide, '#2c2496', 3, wy); jag3(edgeSide, '#3f7a28', 8, wy + 5); jag3(edgeSide, '#2c2496', 3, wy);
      if (v > .72) { const d = '#3b7a2a', l = '#6bb040'; for (let i = 0; i < 4; i++) { const bx = sx + 6 + i * 5, h = 8 + ((hash(bx, (wx * 3 + wy) * 99) * 6) | 0); R2(bx, sy + 26 - h, 3, h, i % 2 ? d : l); } }
      return;
    }
    if (t === 'farm') {
      R2(sx, sy, T, T, '#5b3a1e'); R2(sx, sy + 12, T, 2, '#4a2f18'); R2(sx, sy + 28, T, 2, '#4a2f18'); R2(sx, sy + 2, T, 2, '#6c4727');
      const fs = STRUCTS.find(s => s.t === 'farm'), wheat = fs ? (wx - fs.x) === 1 : false;
      for (let k = 0; k < 4; k++) for (const yy of [2, 18]) { const x = sx + 2 + k * 8, y = sy + yy; if (wheat) { R2(x + 1, y + 4, 2, 9, '#4f9030'); R2(x, y, 4, 7, '#e0c040'); R2(x + 1, y, 2, 2, '#f4de70'); R2(x - 1, y + 8, 2, 3, '#6fae3a'); } else { R2(x - 1, y + 2, 8, 6, '#2f7a2a'); R2(x, y, 6, 4, '#4aa23a'); R2(x + 2, y + 6, 3, 4, '#e8872a'); R2(x + 1, y + 1, 2, 2, '#6cc04a'); } }
      if (tileAt(wx - 1, wy) !== 'farm') { R2(sx, sy, 5, T, OUT); R2(sx + 1, sy, 3, T, '#9a9a94'); }
      if (tileAt(wx + 1, wy) !== 'farm') { R2(sx + T - 5, sy, 5, T, OUT); R2(sx + T - 4, sy, 3, T, '#9a9a94'); }
      if (tileAt(wx, wy - 1) !== 'farm') { R2(sx, sy, T, 5, OUT); R2(sx, sy + 1, T, 3, '#9a9a94'); }
      if (tileAt(wx, wy + 1) !== 'farm') { R2(sx, sy + T - 5, T, 5, OUT); R2(sx, sy + T - 4, T, 3, '#9a9a94'); }
      return;
    }
    img2(X.grass[tone][(v * 4) | 0], sx, sy);
    if (t === 'flower') { const cs = ['#f4e04a', '#4a8ae8', '#e84a4a', '#f4f4f4', '#f08a2a']; const fl = (x, y, col) => { R2(x + 1, y + 3, 1, 4, '#2f6a22'); R2(x, y, 3, 3, col); R2(x + 1, y + 1, 1, 1, '#fff6b0'); }; fl(sx + 5, sy + 6, cs[(v * 977 | 0) % 5]); fl(sx + 18, sy + 14, cs[(v * 311 | 0) % 5]); fl(sx + 10, sy + 21, cs[(v * 53 | 0) % 5]); }
    else if (hash(wx * 3 + 1, wy * 5) > .975) { R2(sx + 13, sy + 13, 1, 4, '#2f6a22'); R2(sx + 12, sy + 10, 3, 3, '#f4e04a'); }
    else if (hash(wx * 5 + 3, wy * 2) > .93 && t === 'grass') { const d = '#3b7a2a', l = '#6bb040'; for (let i = 0; i < 4; i++) { const bx = sx + 6 + i * 5, h = 8 + ((hash(bx, (wx * 3 + wy) * 99) * 6) | 0); R2(bx, sy + 26 - h, 3, h, i % 2 ? d : l); } }
    const bb = biome(wx, wy);
    if (bb === 'jungle') { R2(sx, sy, T, T, '#0a3a1266'); if (hash(wx * 7 + 1, wy * 5 + 2) > .82) { R2(sx + 6, sy + 4, 3, 18, '#2f7a2a'); R2(sx + 20, sy + 10, 3, 16, '#3c8a33'); } }
    if (bb === 'meadow') { R2(sx, sy, T, T, '#a6d84e1e'); if (hash(wx * 13 + 5, wy * 7 + 3) > .6) { R2(sx + 1, sy + 8, 1, 4, '#2f6a22'); R2(sx, sy + 5, 3, 3, ['#f4e04a', '#e84a4a', '#f4f4f4'][(v * 977 | 0) % 3]); } if (hash(wx * 7 + 2, wy * 11 + 6) > .72) { R2(sx + 19, sy + 17, 1, 4, '#2f6a22'); R2(sx + 18, sy + 14, 3, 3, ['#4a8ae8', '#f08a2a', '#f4e04a'][(v * 311 | 0) % 3]); } }
    if (bb === 'badlands') { R2(sx, sy, T, T, '#a8552066'); if (hash(wx * 3 + 4, wy) > .6) { R2(sx, sy + 8, T, 4, '#8a3f18aa'); R2(sx, sy + 22, T, 3, '#c97a3aaa'); } }
  };
  const zoneKey = locMask ? 'loc' : '';
  const getChunk = (cx, cy) => {
    const k = chunkKey(cx, cy);
    const en = getCachedChunk(cx, cy, zoneKey, (g2, sx, sy, wx, wy) => {
      if (locMask && !locMask(wx, wy)) { g2.fillStyle = '#000'; g2.fillRect(sx, sy, T, T); return; }
      drawStaticTile(g2, sx, sy, wx, wy);
    });
    return en;
  };
  // Blit chunkow statycznego terenu przed petla dynamiczna (woda animowana, mosty, dziury zostaja co klatke).
  const ccx0 = Math.floor(minX / CHUNK), ccx1 = Math.floor((minX + cols - 1) / CHUNK);
  const ccy0 = Math.floor(minY / CHUNK), ccy1 = Math.floor((minY + rows - 1) / CHUNK);
  for (let cy = ccy0; cy <= ccy1; cy++) for (let cx = ccx0; cx <= ccx1; cx++) {
    const en = getChunk(cx, cy);
    ctx.drawImage(en.cv, Math.round(en.ox - cx0), Math.round(en.oy - cy0));
  }
  for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
    const wx = minX + gx, wy = minY + gy, sx = wx * T - cx0, sy = wy * T - cy0, v = hash(wx, wy), t = tileAt(wx, wy); if (locMask && !locMask(wx, wy)) { R(sx, sy, T, T, '#000'); continue; }
    if (t === 'path' && isRiver(wx, wy)) { bridgeWater(sx, sy); decks.push(() => bridgeDeck(sx, sy, wx)); }
    else if (t === 'water') {
      img(X.water[((time / 400 | 0) + wx + wy) % 4], sx, sy);
      if (hash(wx * 7 + 2, wy * 3 + 1) > .88) lily(sx, sy, wx, wy);
      const rx = rxAt(wy); if (wx === rx - 1) R(sx, sy, 3, T, '#2c2496'); if (wx === rx + 1) R(sx + T - 3, sy, 3, T, '#2c2496');
    }
    // Pozostale statyczne kafelki (grass/path/sand/cave/int/farm/bank-bez-wody/kwiaty-biom) zostaly juz
    // narysowane przez blit chunk-cache; tu tylko dziury po kopaniu i obiekty zalezne od stanu (resource/bloki).
    if (remSet.has(wx + ',' + wy)) {
      // wykopana kratka: widoczny dół (ziemia + cień)
      rep(X.dirt, sx, sy, T, T);
      R(sx + 2, sy + 2, T - 4, T - 4, '#35261a');
      R(sx + 2, sy + 2, T - 4, 6, '#1d1409');
      R(sx + 2, sy + T - 8, T - 4, 6, '#7a5a3a');
      R(sx + 2, sy + 2, 6, T - 4, '#1d1409');
      R(sx + T - 8, sy + 2, 6, T - 4, '#4a3520');
      R(sx + 9, sy + 10, T - 18, T - 18, '#00000055');
    }
    const r = res(wx, wy);
    if (r === 'flower') { flower(sx + 5, sy + 6, ['#e84a4a', '#4a8ae8', '#f4e04a'][(v * 977 | 0) % 3]); flower(sx + 17, sy + 15, '#f4f4f4'); }
    else if (r === 'tree') { const tl = ((mountainLevel(wx, wy) || 1) - 1) * 18; objs.push({ y: wy, f: () => tree(sx, sy - (t === 'cave' ? tl : 0), v, wx, wy) }); }
    else if (r && t === 'cave') { if (!mountainRocky(wx, wy)) { const bl = ((mountainLevel(wx, wy) || 1) - 1) * 24; objs.push({ y: wy, f: () => boulder(sx, sy - bl, wx, wy, r) }); } }
    else if (r) {
      const tex = r === 'stone' ? (hash(wx * 7, wy * 3) > .5 ? X.stoneB : X.stoneC) : (X[r] || X.stone);
      objs.push({ y: wy, f: () => block(sx, sy, tex, wx, wy) });
    }
  }
  decks.forEach(f => f());
  if (target) { g.strokeStyle = '#fff'; g.globalAlpha = .6 + .3 * Math.sin(time * .01); g.lineWidth = 2; g.strokeRect(target.x * T - cx0 + 1, target.y * T - cy0 + 1, 30, 30); g.globalAlpha = 1; }
  (fills || []).forEach(b => {
    const sx = b.x * T - cx0, sy = b.y * T - cy0;
    if (sx < -40 || sy < -40 || sx > c.width + 40 || sy > c.height + 40) return;
    const tex = b.blockKey === 'block-stone' ? X.stoneB : b.blockKey === 'block-wood' ? X.planks : X.dirt;
    if (['anvil', 'enchanting_table', 'furnace', 'crafting_table', 'torch', 'bed', 'alchemy_table', 'oak_sign', 'item_frame', 'chest', 'composter'].includes(b.blockKey)) {
      objs.push({ y: b.y, f: () => b.blockKey === 'anvil' ? anvilSprite(sx, sy) : b.blockKey === 'enchanting_table' ? enchantSprite(sx, sy) : b.blockKey === 'furnace' ? furnaceSprite(sx, sy) : b.blockKey === 'crafting_table' ? tableSprite(sx, sy) : b.blockKey === 'bed' ? bedSprite(sx, sy) : b.blockKey === 'oak_sign' ? signSprite(sx, sy, b.text) : b.blockKey === 'item_frame' ? frameSprite(sx, sy, b.text) : b.blockKey === 'chest' ? chestBlockSprite(sx, sy) : b.blockKey === 'composter' ? composterSprite(sx, sy) : torch(sx, sy, { x: b.x }) });
      return;
    }
    img(tex, sx, sy); R(sx, sy, T, T, '#00000012'); R(sx, sy + T - 3, T, 3, '#00000033');
  });
  {
    const m = o.mine ? o.mine.current : null;
    if (m && m.end > m.start) {
      const pct = Math.max(0, Math.min(1, (time - m.start) / (m.end - m.start)));
      const bx = m.x * T - cx0 + 3, by = m.y * T - cy0 - 14, bw = T - 6, bh = 6;
      R(bx - 1, by - 1, bw + 2, bh + 2, OUT);
      for (let i = 0; i < 10; i++) R(bx + i * bw / 10, by, bw / 10 - 0.6, bh, pct * 10 > i ? '#8ce070' : '#2a2a2a');
      const cracks = Math.floor(pct * 5);
      for (let i = 0; i < cracks; i++) {
        const ox = m.x * T - cx0 + 6 + ((i * 7) % 20), oy = m.y * T - cy0 + 6 + ((i * 11) % 20);
        R(ox, oy, 2, 6, '#00000066'); R(ox + 2, oy + 4, 4, 2, '#00000066');
      }
    }
  }
  if (!cryptOpen && isMine(px, py)) {
    const gx = CRYPT_GATE.x * T - cx0, gy = CRYPT_GATE.y * T - cy0;
    if (gx > -40 && gy > -40 && gx < c.width + 40 && gy < c.height + 40) {
      R(gx, gy + T - 6, T, 6, '#3a2a18');
      for (let i = 0; i < 4; i++) R(gx + 4 + i * 8, gy, 3, T - 4, '#7a5a34');
      R(gx + 2, gy + 6, T - 4, 3, '#a8844c');
    }
  }
  (crops || []).forEach(c => {
    const sx = c.x * T - cx0, sy = c.y * T - cy0;
    if (sx < -30 || sy < -30 || sx > c.width + 30 || sy > c.height + 30) return;
    const def = (c.crop && CROPS[c.crop]) || CROPS.wheat;
    if (c.wetUntil && c.wetUntil > Date.now()) R(sx + 2, sy + 24, 28, 6, '#3a4a6a99');
    const ripe = time - c.t >= def.grow;
    const k = c.crop || 'wheat';
    if (ripe) {
      if (k === 'carrot') { R(sx + 10, sy + 14, 3, 10, '#e8742a'); R(sx + 16, sy + 12, 3, 12, '#f08a3a'); R(sx + 22, sy + 15, 3, 9, '#e8742a'); R(sx + 8, sy + 8, 4, 8, '#4a8a2a'); R(sx + 20, sy + 7, 4, 9, '#5aa038'); }
      else if (k === 'potato') { R(sx + 9, sy + 16, 7, 6, '#c9a86a'); R(sx + 18, sy + 14, 7, 7, '#b8955a'); R(sx + 12, sy + 9, 4, 8, '#5aa038'); R(sx + 22, sy + 10, 4, 7, '#4a8a2a'); }
      else if (k === 'beetroot') { R(sx + 11, sy + 13, 9, 9, '#a81e3c'); R(sx + 14, sy + 8, 3, 6, '#4a8a2a'); R(sx + 18, sy + 10, 3, 5, '#5aa038'); }
      else if (k === 'pumpkin') { R(sx + 6, sy + 12, 20, 15, '#d97a1e'); R(sx + 10, sy + 12, 3, 15, '#b85f16'); R(sx + 19, sy + 12, 3, 15, '#b85f16'); R(sx + 14, sy + 8, 4, 5, '#4a8a2a'); }
      else if (k === 'melon') { R(sx + 6, sy + 13, 20, 14, '#7ab648'); R(sx + 10, sy + 13, 3, 14, '#5a9432'); R(sx + 19, sy + 13, 3, 14, '#5a9432'); R(sx + 14, sy + 9, 4, 5, '#4a8a2a'); }
      else { R(sx + 8, sy + 10, 2, 18, '#b8a040'); R(sx + 15, sy + 8, 2, 20, '#c8ae48'); R(sx + 22, sy + 12, 2, 16, '#b8a040'); R(sx + 6, sy + 8, 6, 3, '#e8d24a'); R(sx + 13, sy + 6, 6, 3, '#f0dc5a'); R(sx + 20, sy + 10, 6, 3, '#e8d24a'); R(sx + 7, sy + 24, 18, 2, '#8a7a30'); }
    } else {
      const h = Math.min(1, (time - c.t) / Math.max(1, def.grow));
      const hh = 3 + Math.round(h * 6);
      R(sx + 14, sy + 24 - hh, 2, hh, '#4a8a2a'); R(sx + 10, sy + 24 - hh, 4, 3, '#6ab040'); R(sx + 18, sy + 24 - hh, 4, 3, '#6ab040');
      if (h > .5) { if (k === 'pumpkin') R(sx + 12, sy + 20, 8, 6, '#7ab648'); else if (k === 'melon') R(sx + 12, sy + 20, 8, 6, '#8ac858'); else if (k === 'carrot') R(sx + 13, sy + 20, 5, 5, '#e8742a'); else if (k === 'potato') R(sx + 13, sy + 20, 6, 5, '#c9a86a'); else if (k === 'beetroot') R(sx + 13, sy + 20, 6, 5, '#a81e3c'); }
    }
  });
  (particles || []).forEach(p => {
    const age = (time - p.born) / 700;
    if (age < 0 || age > 1) return;
    g.globalAlpha = 1 - age;
    R(p.x * T - cx0, p.y * T - cy0, 4, 4, p.color);
    g.globalAlpha = 1;
  });
  blocks.forEach(b => { const sx = b.x * T - cx0, sy = b.y * T - cy0; if (sx < -40 || sy < -60 || sx > c.width + 40 || sy > c.height + 40) return; const tex = b.blockKey === 'block-stone' ? (hash(b.x, b.y) > .5 ? X.cobble : X.stoneB) : b.blockKey === 'block-wood' ? X.planks : (hash(b.x, b.y) > .5 ? X.dirtB : X.dirt); objs.push({ y: b.y, f: () => b.blockKey === 'torch' ? torch(sx, sy, { x: b.x }) : b.blockKey === 'alchemy_table' ? tableSprite(sx, sy) : b.blockKey === 'crafting_table' ? tableSprite(sx, sy) : b.blockKey === 'bed' ? bedSprite(sx, sy) : b.blockKey === 'furnace' ? furnaceSprite(sx, sy) : b.blockKey === 'anvil' ? anvilSprite(sx, sy) : b.blockKey === 'enchanting_table' ? enchantSprite(sx, sy) : b.blockKey === 'oak_sign' ? signSprite(sx, sy, b.text) : b.blockKey === 'item_frame' ? frameSprite(sx, sy, b.text) : b.blockKey === 'water' ? waterFillSprite(sx, sy) : b.blockKey === 'chest' ? chestBlockSprite(sx, sy) : b.blockKey === 'composter' ? composterSprite(sx, sy) : block(sx, sy, tex, b.x, b.y) }); });
  if (!isInterior(px, py)) (typeof VILLAGES !== 'undefined' ? VILLAGES : []).forEach(v => { const bp = bellPosAt(v); const sx = bp.x * T - cx0, sy = bp.y * T - cy0; if (sx > -60 && sy > -60 && sx < c.width + 60 && sy < c.height + 60) objs.push({ y: bp.y + .4, f: () => bellSprite(sx, sy) }); });
  (chests || []).forEach(ch => { if (ch.x !== undefined && ch.y !== undefined && (!locMask || locMask(ch.x, ch.y))) objs.push({ y: ch.y, f: () => chestSprite(ch) }); });
  (mobs || []).forEach(m => { if (!locMask || locMask(Math.round(m.x), Math.round(m.y))) objs.push({ y: m.y, f: () => mob(m) }); });
  if (!isInterior(px, py)) STRUCTS.forEach(s => { if (s.t !== 'farm') objs.push({ y: s.y + s.h - 1, f: () => struct(s) }); });
  { const nowN = Date.now(); if (isInterior(px, py)) { const ib = interiorAt(px, py); if (ib) for (const n0 of NPCS) { const sp = npcPosAt(n0, nowN); if (sp.indoors && sp.building === ib.id) objs.push({ y: sp.y, f: () => villager({ ...n0, x: sp.x, y: sp.y, sleeping: sp.sleeping }) }); } } else for (const n of NPCS) { const sp = npcPosAt(n, nowN); if (!sp.indoors) objs.push({ y: sp.y, f: () => villager(n) }); } }
  (animals || []).forEach(a => { if (a.alive && (!locMask || locMask(Math.round(a.x), Math.round(a.y)))) objs.push({ y: a.y, f: () => animal(a) }); });
  (players || []).forEach(p => objs.push({ y: p.y, f: () => remote(p) }));
  objs.push({ y: py, f: player });
  objs.sort((a, b) => a.y - b.y).forEach(o2 => o2.f());
  // efekty walki (liczby obrażeń, błysk miecza)
  (effects || []).forEach(effect);
  if (swingAt && time - swingAt < 190) {
    const side = Math.abs(dir.x) > Math.abs(dir.y);
    const sx = c.width / 2 + (side ? Math.sign(dir.x) * 26 : 0), sy = c.height / 2 - 8;
    ctx.save(); ctx.globalAlpha = .8 * (1 - (time - swingAt) / 190); ctx.strokeStyle = '#fff4c8'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(sx, sy, 34, side ? (dir.x > 0 ? -1.1 : 1.1) : (dir.y > 0 ? .4 : 2.7), side ? (dir.x > 0 ? .9 : 3.1) : (dir.y > 0 ? 2.7 : 5.0)); ctx.stroke(); ctx.restore();
  }
  // delikatne, ciepłe światło z lewego górnego rogu (jak na zdjęciu)
  const gr = ctx.createLinearGradient(0, 0, c.width, c.height); gr.addColorStop(0, 'rgba(255,250,190,.10)'); gr.addColorStop(.45, 'rgba(255,250,190,0)'); gr.addColorStop(1, 'rgba(25,20,70,.10)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, c.width, c.height);
  {
    const under = isMine(px, py) || isInterior(px, py);
    const isNight = typeof day === 'number' && day > .26 && day < .74;
    const strength = under ? 1 : (isNight ? .5 : 0);
    if (strength > 0) {
      const half = (light || 2.5) * T * (under ? 1 : 1.25), cxm = c.width / 2, cym = c.height / 2 + 4; const dark = ctx.createRadialGradient(cxm, cym, half * .45, cxm, cym, half * 1.35);
      dark.addColorStop(0, 'rgba(1,1,4,0)'); dark.addColorStop(.55, 'rgba(1,1,4,' + (.6 * strength).toFixed(3) + ')'); dark.addColorStop(1, 'rgba(1,1,4,' + (.99 * strength).toFixed(3) + ')');
      ctx.fillStyle = dark; ctx.fillRect(0, 0, c.width, c.height);
    }
  }
  {
    const w = weather ? weather.current : null;
    if (w && w.intensity > 0.02) {
      const a2 = w.intensity;
      ctx.fillStyle = 'rgba(20,30,55,' + (0.12 * a2).toFixed(3) + ')';
      ctx.fillRect(0, 0, c.width, c.height);
      if (w.kind === 'rain') {
        ctx.strokeStyle = 'rgba(180,210,255,' + (0.28 * a2).toFixed(3) + ')';
        ctx.lineWidth = 1;
        for (let i = 0; i < 70; i++) {
          const x = ((i * 137 + time * 0.35) % (c.width + 40)) - 20;
          const y = (i * 89 + time * 0.9) % c.height;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 14); ctx.stroke();
        }
      } else {
        ctx.fillStyle = 'rgba(255,255,255,' + (0.75 * a2).toFixed(3) + ')';
        for (let i = 0; i < 70; i++) {
          const x = (i * 151 + Math.sin(time * 0.001 + i) * 20 + time * 0.05) % c.width;
          const y = (i * 71 + time * 0.12) % c.height;
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }
  }
  if (typeof day === 'number') {
    const nt = .5 - .5 * Math.cos(day * Math.PI * 2);
    if (nt > .01) { ctx.fillStyle = 'rgba(10,14,44,' + (nt * .62).toFixed(3) + ')'; ctx.fillRect(0, 0, c.width, c.height); }
  }
  if (hurtAt && time - hurtAt < 420) {
    ctx.save(); ctx.globalAlpha = .35 * (1 - (time - hurtAt) / 420); ctx.fillStyle = '#a11212'; ctx.fillRect(0, 0, c.width, c.height); ctx.restore();
  }
}
