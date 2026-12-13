// Wspólne dane i generator świata (używane przez frontend i backend).
export const SIZE = 250;
export const MAX_STACK = 64;
export const CHEST_SLOTS = 27;
export const WORLD_SEED = 20260607;
// Deterministyczny generator losowy (mulberry32): ten sam seed daje ten sam świat na froncie i backendzie.
export const seeded = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

export const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
// Góry: nieregularny masyw z poszarpanym brzegiem, zawsze obejmuje wejście do kopalni.
// Góry usunięte — wokół kopalni jest zwykły teren, zostaje tylko wejście.
const inMount = (x, y) => {
  const blob = (cx, cy, r) => Math.hypot((x - cx) / r, (y - cy) / (r * .82)) + (hash(Math.floor(x / 3), Math.floor(y / 3)) - .5) * .3 < 1;
  return blob(62, 22, 17) || blob(196, 74, 22) || blob(150, 196, 18);
};

/* ---------- Biomy ---------- */
// Klimat liczony z kilku niskoczęstotliwościowych fal – tanio i deterministycznie.
export function climate(x, y) {
  const temp = Math.sin(x * .028 + 1.1) + Math.cos(y * .023 - .6) + Math.sin((x + y) * .015 + .4) * .8;
  const moist = Math.cos(x * .021 - .8) + Math.sin(y * .026 + 2.1) + Math.cos((x - y) * .012 - .9) * .8;
  return { temp, moist };
}
export function biome(x, y) {
  if (inMount(x, y)) return 'mountains';
  const rx = 24 + Math.round(Math.sin(y * .12) * 3);
  const coast = Math.abs(x - rx);
  if (coast <= 4) return 'beach';
  const { temp: t, moist: m } = climate(x, y);
  // Krainy fabularne mają stałe regiony, żeby wioski zawsze pasowały do otoczenia.
  if (x > 188 && y > 162 && y < 218) return 'cherry';
  if (x < 92 && y > 148) return 'snowy';
  if (x > 118 && x < 176 && y > 150 && y < 214) return 'jungle';
  if (x > 20 && x < 74 && y > 38 && y < 74) return 'badlands';
  if (x > 118 && x < 192 && y < 82 && Math.hypot((x - 160) / 24, (y - 38) / 30) + (hash(Math.floor(x / 4), Math.floor(y / 4)) - .5) * .5 + (hash(x, y) - .5) * .1 < 1) return 'desert';
  if (x < 104 && y > 84 && y < 142 && m > .05) return 'swamp';
  if (t > 1.05 && m < -.25) return 'savanna';
  if (m > .55 && t < .15) return 'dark_forest';
  if (m > .15 && t < -.65) return 'snowy';
  if (m < -.35 && t > .45) return 'desert';
  if (t < -.1 && m > -.15) return 'forest';
  if (t > -.05 && t < .8 && m > -.02 && m < .48) return 'meadow';
  return 'plains';
}
export const BIOME_NAMES = {
  plains: ['Zielone Równiny', 'Łagodne łąki i kwiaty'],
  meadow: ['Kwietna Łąka', 'Morze kwiatów i głazów'],
  forest: ['Stary Bór', 'Gęste drzewa i cienie'],
  dark_forest: ['Mroczny Bór', 'Tu łatwo się zgubić'],
  desert: ['Pustynne Wydmy', 'Gorący piasek i skały'],
  savanna: ['Złota Sawanna', 'Wysokie trawy i akacje'],
  snowy: ['Mroźne Pola', 'Śnieg po horyzont'],
  swamp: ['Bagienne Moczary', 'Mgła, trzciny i zielona woda'],
  cherry: ['Wiśniowy Gaj', 'Różowe płatki na wietrze'],
  beach: ['Rzeczny Brzeg', 'Piasek nad wodą'],
  mountains: ['Kamienne Góry', 'Jaskinie pełne rud'],
  jungle: ['Dżungla', 'Gęste pnącza i paprocie'],
  badlands: ['Czerwone Skarpy', 'Wysuszona glina i pył'],
};

/* ---------- Wioski i miejsca ---------- */
export const VILLAGES = [
  { id: 'green', name: 'Zielone Doliny', subtitle: 'Wioska Wędrowców', x: 12, y: 12, r: 26, color: '#a8e879' },
  { id: 'desert', name: 'Piaskowa Ostoja', subtitle: 'Karawana na pustyni', x: 150, y: 40, r: 22, color: '#f0cf7a' },
  { id: 'snow', name: 'Mroźna Przystań', subtitle: 'Wioska pod śniegiem', x: 60, y: 180, r: 22, color: '#bfe4ff' },
  { id: 'cherry', name: 'Wiśniowy Zakątek', subtitle: 'Gaj kwitnącej wiśni', x: 200, y: 190, r: 22, color: '#ffb7d5' },
  { id: 'swamp', name: 'Bagienna Grota', subtitle: 'Chaty wśród moczar', x: 70, y: 110, r: 20, color: '#9fd47a' },
];
export function villageAt(x, y) {
  let best = null, bd = Infinity;
  for (const v of VILLAGES) {
    const d = Math.hypot(x - v.x, y - v.y);
    if (d <= v.r && d < bd) { bd = d; best = v; }
  }
  return best;
}
export function zoneInfo(x, y) {
  if (isMine(Number(x), Number(y))) return { name: 'KOPALNIA GŁĘBIN', subtitle: 'NIEBEZPIECZNE PODZIEMIA', color: '#ffcf7a', mine: true };
  const v = villageAt(Number(x), Number(y));
  if (v) return { name: v.name.toUpperCase(), subtitle: v.subtitle.toUpperCase(), color: v.color };
  const b = biome(x, y), n = BIOME_NAMES[b] || BIOME_NAMES.plains;
  return { name: n[0].toUpperCase(), subtitle: n[1].toUpperCase(), color: '#a8e879' };
}

const BASE_STRUCTS = [
  // Zielone Doliny
  { t: 'house', id: 'mayor', x: 10, y: 8, w: 4, h: 4 },
  { t: 'house', id: 'tavern', x: 20, y: 25, w: 3, h: 3 },
  { t: 'house', id: 'smithy', x: 18, y: 13, w: 4, h: 4 },
  { t: 'mine', id: 'mine', x: 44, y: 16, w: 4, h: 4 },
  { t: 'stall', x: 8, y: 10, w: 2, h: 2 }, { t: 'stall', x: 14, y: 9, w: 2, h: 2 },
  { t: 'torch', x: 10, y: 12, w: 1, h: 1 }, { t: 'torch', x: 13, y: 12, w: 1, h: 1 },
  { t: 'farm', x: 17, y: 9, w: 3, h: 3 },
  { t: 'hay', x: 20, y: 10, w: 1, h: 1 }, { t: 'hay', x: 20, y: 11, w: 1, h: 1 },
  // Piaskowa Ostoja
  { t: 'house', id: 'desert-hall', x: 144, y: 33, w: 6, h: 5 },
  { t: 'house', id: 'desert-house', x: 155, y: 42, w: 4, h: 4 },
  { t: 'stall', x: 142, y: 43, w: 2, h: 2 },
  { t: 'torch', x: 150, y: 31, w: 1, h: 1 }, { t: 'torch', x: 154, y: 38, w: 1, h: 1 },
  { t: 'hay', x: 158, y: 39, w: 1, h: 1 },
  // Mroźna Przystań
  { t: 'house', id: 'snow-lodge', x: 53, y: 171, w: 6, h: 5 },
  { t: 'house', id: 'snow-house', x: 64, y: 180, w: 4, h: 4 },
  { t: 'torch', x: 61, y: 169, w: 1, h: 1 }, { t: 'hay', x: 67, y: 177, w: 1, h: 1 },
  // Wiśniowy Zakątek
  { t: 'house', id: 'cherry-pavilion', x: 194, y: 183, w: 6, h: 5 },
  { t: 'house', id: 'cherry-house', x: 205, y: 190, w: 4, h: 4 },
  { t: 'torch', x: 202, y: 181, w: 1, h: 1 },
  // Bagienna Grota
  { t: 'house', id: 'swamp-hut', x: 65, y: 105, w: 5, h: 4 },
  { t: 'torch', x: 62, y: 103, w: 1, h: 1 },
  // Samotne miejsca
  { t: 'ruin', id: 'ruin-1', x: 86, y: 66, w: 5, h: 4 },
  { t: 'tent', id: 'camp-1', x: 118, y: 147, w: 4, h: 3 },
  { t: 'lighthouse', id: 'light-1', x: 206, y: 57, w: 3, h: 6 },
  { t: 'shrine', id: 'shrine-1', x: 168, y: 118, w: 4, h: 4 },
  { t: 'tower', id: 'tower-1', x: 58, y: 218, w: 4, h: 4 },
];
// Losowe (ale deterministyczne wg WORLD_SEED) przesunięcie budynków w obrębie wsi; domy nie nakładają się na siebie ani na zarezerwowane pola.
const jitterStructs = () => {
  const rnd = seeded(WORLD_SEED), placed = [];
  const overlaps = (a, b, pad = 2) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
  const reserved = s => s.t === 'mine' || s.t === 'farm' || !['house', 'stall', 'torch', 'hay'].includes(s.t) || s.id === 'mayor';
  return BASE_STRUCTS.map(s => {
    if (reserved(s)) { placed.push(s); return s; }
    let best = s;
    for (let i = 0; i < 24; i++) {
      const c = { ...s, x: s.x + Math.round((rnd() - .5) * 10), y: s.y + Math.round((rnd() - .5) * 8) };
      if (c.x < 30 && c.x > 5 && c.y > 17 && c.y < 22) continue;
      if (!placed.some(p => overlaps(c, p, s.t === 'house' ? 2 : 0))) { best = c; break; }
    }
    placed.push(best);
    return best;
  });
};
export const STRUCTS = jitterStructs();
// Przesunięcie każdej struktury względem pozycji bazowej; służy do przesuwania NPC, skrzyń i miejsc razem z budynkami.
const structShift = (bx, by) => {
  let best = null, bd = Infinity;
  BASE_STRUCTS.forEach((b, i) => {
    if (b.t === 'mine' || b.t === 'torch' || b.t === 'hay' || b.t === 'stall' || b.t === 'farm') return;
    const d = Math.abs(bx - (b.x + b.w / 2)) + Math.abs(by - (b.y + b.h / 2));
    if (d < bd) { bd = d; best = i; }
  });
  if (best === null || bd > 14) return { dx: 0, dy: 0 };
  return { dx: STRUCTS[best].x - BASE_STRUCTS[best].x, dy: STRUCTS[best].y - BASE_STRUCTS[best].y };
};
// Wysokość gór: gładki szum + odległość od środka masywu. Wyżej = ciemniejsze piętro.
const vnoise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
export const mountainLevel = (x, y) => {
  if (!inMount(x, y)) return 0;
  if (x >= 42 && x <= 52 && y >= 15 && y <= 23) return 1; // równy plac u stóp klifu
  const d = Math.min(1, Math.hypot((x - 64) / 24, (y - 21) / 17));
  const h = (1 - d) * .55 + vnoise(x * .07, y * .07) * .45;
  return h < .42 ? 1 : h < .52 ? 2 : h < .62 ? 3 : 4;
};
// Powierzchnia skalna: szczyty i strome półki. Reszta to trawiaste tarasy.
export const mountainRocky = (x, y) => mountainLevel(x, y) === 4;
// Trzy odcienie kamienia dla tekstur i głazów.
export const mountainTier = (x, y) => { const l = mountainLevel(x, y); return l === 0 ? 0 : l <= 2 ? 1 : l <= 4 ? 2 : 3; };
export const shiftWithStructs = list => list.map(o => {
  if (o.x === undefined || o.x >= 10000) return o;
  const { dx, dy } = structShift(o.x, o.y);
  return dx || dy ? { ...o, x: o.x + dx, y: o.y + dy } : o;
});
export const MINE_STRUCT = STRUCTS.find(s => s.t === 'mine');
export const isRiver = (x, y) => Math.abs(x - (24 + Math.round(Math.sin(y * .12) * 3))) <= 2;

export const PLACES = shiftWithStructs([
  { id: 'mine', name: 'Kopalnia Głębin', x: 46, y: 19, kind: 'mine', color: '#ffcf7a' },
  { id: 'ruin-1', name: 'Stare Ruiny', x: 88, y: 68, kind: 'ruin', color: '#b8b8c0' },
  { id: 'camp-1', name: 'Obóz Wędrowców', x: 120, y: 149, kind: 'camp', color: '#e8b070' },
  { id: 'light-1', name: 'Latarnia Morska', x: 207, y: 60, kind: 'lighthouse', color: '#ffe08a' },
  { id: 'shrine-1', name: 'Kapliczka Świtu', x: 170, y: 120, kind: 'shrine', color: '#b7e8ff' },
  { id: 'tower-1', name: 'Wieża Maga Azura', x: 60, y: 220, kind: 'tower', color: '#c9a0ff' },
  { id: 'glade', name: 'Polana Joniczki', x: 108, y: 64, kind: 'glade', color: '#ffb7e8' },
]);

/* ---------- Kopalnia: osobny, proceduralny poziom pod ziemią ---------- */
// Współrzędne kopalni są przesunięte o MINE_OFFSET, dzięki czemu cały świat
// (frontend i backend) może dalej używać jednego układu x,y.
export const MINE_OFFSET = 10000;
export const CRYPT_GATE = { x: MINE_OFFSET + 28, y: MINE_OFFSET + 13 };
export const MINE_W = 56;
export const MINE_H = 42;
export const MINE_SPAWN = { x: MINE_OFFSET + 28, y: MINE_OFFSET + 39 };
export const MINE_EXIT = { x: MINE_OFFSET + 28, y: MINE_OFFSET + 36 };
export const MINE_RETURN = { x: 43, y: 20 };
export const isMine = (x, y) => x >= MINE_OFFSET && y >= MINE_OFFSET;
export const zoneAt = (x, y) => isMine(Number(x), Number(y)) ? 'mine' : 'overworld';
export const boundsFor = (x, y) => (Number(x) >= 20000 && Number(y) < 10000)
  ? (() => { const ox = 20000 + Math.floor((Number(x) - 20000 + 3) / 20) * 20, oy = 100; return { minX: ox + 1, maxX: ox + 11, minY: oy + 1, maxY: oy + 8 }; })()
  : isMine(Number(x), Number(y))
  ? { minX: MINE_OFFSET + 1, maxX: MINE_OFFSET + MINE_W - 2, minY: MINE_OFFSET + 1, maxY: MINE_OFFSET + MINE_H - 2 }
  : { minX: 2, maxX: SIZE - 3, minY: 2, maxY: SIZE - 3 };

const MINE_ROOMS = [
  [22, 33, 15, 8], // wielka komora wejściowa
  [14, 16, 24, 9], // serce kopalni
  [5, 14, 10, 7],  // zachodnia hala
  [37, 14, 12, 7], // wschodnia hala
  [20, 4, 16, 9],  // mroźna grota bossa
  [6, 27, 11, 8],  // południowy zachód
  [40, 27, 11, 8], // południowy wschód
  [3, 5, 8, 6],    // krypta północno-zachodnia
  [48, 5, 6, 7],   // krypta północno-wschodnia
];
const MINE_CORRIDORS = [
  [27, 24, 5, 10], [10, 18, 5, 3], [37, 18, 6, 3], [25, 12, 5, 5],
  [9, 20, 3, 8], [44, 20, 3, 8], [16, 30, 7, 3], [6, 10, 4, 5],
  [49, 11, 3, 4], [10, 7, 11, 3], [35, 7, 15, 3],
];
const inRect = (lx, ly, [x, y, w, h]) => lx >= x && lx < x + w && ly >= y && ly < y + h;

export function mineTileAt(x, y) {
  const lx = x - MINE_OFFSET, ly = y - MINE_OFFSET;
  if (lx < 0 || ly < 0 || lx >= MINE_W || ly >= MINE_H) return 'minewall';
  if (lx === 28 && ly === 36) return 'mineexit';
  if (lx < 1 || ly < 1 || lx >= MINE_W - 1 || ly >= MINE_H - 1) return 'minewall';
  let floor = false;
  for (const r of MINE_ROOMS) if (inRect(lx, ly, r)) { floor = true; break; }
  if (!floor) for (const r of MINE_CORRIDORS) if (inRect(lx, ly, r)) { floor = true; break; }
  // Filary w sercu kopalni i ozdobne jaskinie w komorach.
  if (floor && inRect(lx, ly, MINE_ROOMS[1])) {
    const pillar = (lx - 14) % 6 === 0 && (ly - 16) % 4 === 0 && lx > 15 && lx < 36 && ly > 17 && ly < 23;
    if (pillar && hash(lx * 3, ly * 5) > .28) return 'minewall';
  }
  if (floor) return 'minefloor';
  // Naturalne szczeliny łączące komory — zawsze prowadzą do jakiejś komory.
  if (hash(Math.floor(lx / 4) + 333, Math.floor(ly / 4) + 777) > .9) return 'minefloor';
  return 'minewall';
}
// Poziom kopalni: 1 = okolice wejścia, 2 = środek, 3 = najgłębsze groty (północ).
export const mineLevelAt = (x, y) => { const ly = y - MINE_OFFSET; return ly >= 26 ? 1 : ly >= 13 ? 2 : 3; };
export function mineResourceAt(x, y) {
  if (mineTileAt(x, y) !== 'minewall') return null;
  const lx = x - MINE_OFFSET, ly = y - MINE_OFFSET;
  if (lx < 1 || ly < 1 || lx >= MINE_W - 1 || ly >= MINE_H - 1) return null;
  // Im dalej od wejścia (mniejsze ly), tym głębiej i tym lepsze rudy.
  const level = mineLevelAt(x, y), r = hash(x * 5 + 3, y * 7 + 9), vein = hash(Math.floor(lx / 3) + 7, Math.floor(ly / 3) + 13);
  if (level === 3) {
    if (vein > .6 && r > .84) return 'emerald_ore';
    if (vein > .55 && r > .8) return 'diamond_ore';
    if (r > .68) return 'gold_ore';
    if (r > .55) return 'iron_ore';
    if (r > .42) return 'coal_ore';
    return 'stone';
  }
  if (level === 2) {
    if (vein > .75 && r > .93) return 'diamond_ore';
    if (r > .78) return 'gold_ore';
    if (r > .58) return 'iron_ore';
    if (r > .42) return 'coal_ore';
    return 'stone';
  }
  if (r > .86) return 'iron_ore';
  if (r > .5) return 'coal_ore';
  return 'stone';
}

/* ---------- Świat powierzchni ---------- */
export function tileAt(x, y) {
  if (Number(x) >= 20000 && Number(y) < 10000) return interiorTileAt(x, y);
  if (isMine(x, y)) return mineTileAt(x, y);
  if (Math.abs(y - 19) < 1 && x > 10 && x < 44) return 'path'; // droga + most do kopalni
  const rx = 24 + Math.round(Math.sin(y * .12) * 3);
  if (Math.abs(x - rx) < 2) return 'water';
  if (Math.abs(x - rx) === 2) return 'bank';
  const s = STRUCTS.find(s => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
  if (s && ['house', 'farm', 'mine'].includes(s.t)) return s.t === 'farm' ? 'farm' : s.t === 'mine' ? 'mineentry' : 'house';
  if (x > 7 && x < 17 && y > 7 && y < 15) return 'path';
  // Ścieżki w wioskach (krzyż na środku).
  for (const v of VILLAGES) {
    const dx = Math.abs(x - v.x), dy = Math.abs(y - v.y);
    if (dx <= v.r && dy <= v.r && (dx <= 1 || dy <= 1)) return 'path';
  }
  if (inMount(x, y)) return 'cave';
  const b = biome(x, y);
  if (b === 'desert' || b === 'beach') return 'sand';
  if (b === 'snowy') return 'snow';
  if (b === 'savanna') return 'savanna';
  if (b === 'swamp') return 'swamp';
  if (b === 'cherry') return 'cherry';
  if (b === 'jungle') return 'grass';
  if (b === 'badlands') return 'sand';
  return hash(x, y) > .958 ? 'flower' : 'grass';
}
// Surowiec do wykopania na polu (null = puste). Głębiej w kopalni lepsze rudy.
export function resourceAt(x, y) {
  if (isMine(x, y)) return mineResourceAt(x, y);
  const t = tileAt(x, y);
  if (t === 'cave') {
    if (Math.abs(y - 19) <= 1 && x <= 52) return null; // wąska droga do wejścia kopalni
    const boulder = hash(Math.floor(x / 2) + 31, Math.floor(y / 2) + 17);
    if (mountainRocky(x, y)) { if (boulder > .99) return 'gold_ore'; if (boulder > .98) return 'iron_ore'; if (boulder > .94) return 'coal_ore'; return 'stone'; }
    if (hash(x * 2 + 7, y * 3 + 1) > .972) return 'tree';
    return null;
  }
  const b = biome(x, y), r = hash(x + 311, y - 97);
  if (Math.hypot(x - 108, y - 64) < 9 && (t === 'grass' || t === 'flower')) return hash(x + 5, y + 3) > .72 ? 'flower' : null; // polana Joniczki: kwiaty do zbierania
  if (Math.hypot(x - 47, y - 20) < 5) return null; // polana wokół wejścia do kopalni
  if (t === 'grass' || t === 'flower') {
    if (r > .994) return 'stone';
    if (b === 'meadow') return hash(x + 7, y + 5) > .84 ? 'flower' : (r > .97 ? 'tree' : null);
    return r > (b === 'forest' || b === 'dark_forest' ? .74 : .93) ? 'tree' : null;
  }
  if (t === 'snow') return r > .86 ? 'tree' : null;
  if (t === 'cherry') return r > .82 ? 'tree' : null;
  if (t === 'savanna') return r > .93 ? 'tree' : null;
  if (t === 'swamp') return r > .9 ? 'tree' : null;
  if (t === 'sand' && b === 'desert' && r > .985) return 'stone';
  return null;
}

export function structureAt(x, y) {
  return STRUCTS.find(s => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h) || null;
}
export const buildingDoor = b => {
  const s = STRUCTS.find(v => v.id === b.struct);
  return s ? { x: s.x + Math.floor(s.w / 2), y: s.y + s.h - 1 } : null;
};
export function buildingAt(x, y) {
  for (const b of BUILDINGS) {
    const s = STRUCTS.find(v => v.id === b.struct);
    if (s && x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h) return b;
  }
  return null;
}
export const mineDoor = () => ({ x: MINE_STRUCT.x + Math.floor(MINE_STRUCT.w / 2), y: MINE_STRUCT.y + MINE_STRUCT.h - 1 });

// Po losowym przesunięciu odsuwa obiekt z zablokowanego pola (dom, woda, drzewo, skała) na najbliższe wolne.
const nudgeFree = list => list.map(o => {
  if (o.x === undefined || o.x >= 10000) return o;
  const bad = (x, y) => ['house', 'water', 'bank', 'minewall', 'mineentry', 'farm'].includes(tileAt(x, y)) || !!resourceAt(x, y);
  if (!bad(o.x, o.y)) return o;
  for (let r = 1; r <= 5; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    if (!bad(o.x + dx, o.y + dy)) return { ...o, x: o.x + dx, y: o.y + dy };
  }
  return o;
});
export const NPCS = nudgeFree(shiftWithStructs([
  { id: 'mayor', name: 'Burmistrz Alfred', x: 11, y: 13, color: '#6b3fa0', say: 'Witaj, wędrowcze! Nasza wioska potrzebuje pomocnej ręki.' },
  { id: 'smith', name: 'Kowal Brom', x: 15, y: 13, color: '#5a4632', apron: '#1f1f1f', say: 'Dobra stal wymaga dobrego kamienia i żelaza.' },
  { id: 'miner', name: 'Górnik Gruby', x: 42, y: 19, color: '#8b5a2b', hat: 'helmet', say: 'Kopalnia na wschodzie kryje skarby. Im głębiej, tym lepsze rudy.' },
  { id: 'guard', name: 'Strażnik Mira', x: 18, y: 17, color: '#3f5a8a', hat: 'helmet', say: 'W kopalni roi się od potworów. Zabierz broń i nie daj się otoczyć.' },
  { id: 'innkeeper', name: 'Karczmarz Olek', x: 19, y: 24, color: '#8a4a2b', apron: '#d9d2c0', say: 'Odpocznij, zjedz jabłko i posłuchaj plotek z kopalni.' },
  { id: 'farmer', name: 'Gospodarz Jan', x: 17, y: 12, color: '#6b8a3a', hat: 'straw', say: 'Na moim polu rośnie pszenica i dynie. Chcesz pomóc?' },
  { id: 'fisher', name: 'Rybak Tymek', x: 21, y: 22, color: '#3f7a8a', say: 'W rzece pływają ryby, a wieczorem nad wodą tańczą świetliki.' },
  // Piaskowa Ostoja
  { id: 'desert-elder', name: 'Starzec Sahir', x: 147, y: 40, color: '#a86a2b', hat: 'straw', say: 'Piasek pamięta każdą karawanę. Rozgość się, wędrowcze.' },
  { id: 'desert-trader', name: 'Kupiec Zafira', x: 154, y: 46, color: '#b04a7a', apron: '#e8c76a', say: 'Szmaragdy, przyprawy, dywany… wszystko na sprzedaż!' },
  { id: 'desert-guard', name: 'Strażniczka Naila', x: 141, y: 40, color: '#8a5a2b', hat: 'helmet', say: 'Ruiny na północy strzegą starego skarbu. Uważaj na pułapki.' },
  // Mroźna Przystań
  { id: 'snow-hunter', name: 'Myśliwy Borys', x: 58, y: 178, color: '#5a6a8a', hat: 'helmet', say: 'Śnieg skrzypi pod butami, a wilki krążą po lesie. Bądź czujny.' },
  { id: 'snow-smith', name: 'Kowalka Inga', x: 66, y: 177, color: '#7a5a3a', apron: '#2f2f2f', say: 'Zimne żelazo kuje się najlepiej. Przynieś mi trochę rudy.' },
  // Wiśniowy Zakątek
  { id: 'cherry-artist', name: 'Artystka Hana', x: 199, y: 190, color: '#c45a8a', say: 'Maluję płatki wiśni, zanim wiatr je porwie. Zostań na chwilę.' },
  { id: 'cherry-monk', name: 'Mnich Kaito', x: 205, y: 185, color: '#8a6a9a', say: 'Spokój to najcenniejszy skarb. Medytuj przy kapliczce.' },
  // Bagienna Grota
  { id: 'swamp-witch', name: 'Wiedźma Mokra', x: 68, y: 108, color: '#4a6a3a', hat: 'straw', say: 'Bagna dają mi zioła i sekrety. Czego szukasz, robaczku?' },
  { id: 'swamp-hermit', name: 'Pustelnik Bartek', x: 61, y: 112, color: '#5a4a2b', say: 'Żaby mówią mi więcej niż ludzie. Dziś ostrzegają przed ogniem.' },
  // Samotne miejsca
  { id: 'mage', name: 'Mag Azur', x: 60, y: 222, color: '#4a3a8a', say: 'Wieża pamięta czasy, gdy gwiazdy były bliżej. Weź, co znajdziesz.' },
  { id: 'pilgrim', name: 'Pielgrzymka Ola', x: 170, y: 117, color: '#8a7a4a', say: 'Kapliczka świeci nocą. Mówią, że spełnia jedno życzenie.' },
  { id: 'joniczka', name: 'Joniczka', x: 108, y: 64, color: '#7a4a9a', skin: 'Joniczka', say: 'Cześć! Na mojej polanie rosną najlepsze kwiaty w okolicy. Pomożesz mi je zebrać?' },
]));

export const ITEMS = {
  'block-dirt': ['Ziemia', 'common'], 'block-stone': ['Kamień', 'common'], 'block-wood': ['Deski dębowe', 'uncommon'],
  stick: ['Patyk', 'common'], coal: ['Węgiel', 'common'], iron_ore: ['Ruda żelaza', 'uncommon'], gold_ore: ['Ruda złota', 'rare'],
  emerald_ore: ['Ruda szmaragdu', 'rare'],
  iron_ingot: ['Sztabka żelaza', 'uncommon'], gold_ingot: ['Sztabka złota', 'rare'], diamond: ['Diament', 'epic'],
  torch: ['Pochodnia', 'common'], crafting_table: ['Stół rzemieślniczy', 'uncommon'], bed: ['Łóżko', 'uncommon'], apple: ['Jabłko', 'common'], bread: ['Chleb', 'common'], chest: ['Skrzynia', 'uncommon'],
  wooden_pickaxe: ['Drewniany kilof', 'common'], stone_pickaxe: ['Kamienny kilof', 'uncommon'], iron_pickaxe: ['Żelazny kilof', 'rare'],
  diamond_pickaxe: ['Diamentowy kilof', 'epic'], wooden_sword: ['Drewniany miecz', 'common'], stone_sword: ['Kamienny miecz', 'uncommon'],
  iron_sword: ['Żelazny miecz', 'rare'], diamond_sword: ['Diamentowy miecz', 'epic'],
  bone: ['Kość', 'common'], string: ['Nić', 'common'], gunpowder: ['Proch strzelniczy', 'uncommon'],
  slime_ball: ['Kula szlamu', 'common'], rotten_flesh: ['Zgniłe mięso', 'common'], leather: ['Skóra', 'uncommon'],
  emerald: ['Szmaragd', 'rare'], golden_apple: ['Złote jabłko', 'epic'], arrow: ['Strzała', 'common'],
  map: ['Mapa świata', 'rare'], ender_pearl: ['Perła endermana', 'rare'], magma_cream: ['Krem magmy', 'uncommon'],
  glowstone_dust: ['Pył światła', 'uncommon'], relic: ['Relikt przodków', 'epic'], recipe_book: ['Księga receptur', 'rare'],
  flower: ['Kwiat', 'common'], alchemy_table: ['Stół alchemiczny', 'rare'], potion_heal: ['Mikstura leczenia', 'uncommon'], potion_speed: ['Mikstura szybkości', 'uncommon'],
  furnace: ['Piec', 'uncommon'], leather_helmet: ['Skórzany hełm', 'common'], leather_chestplate: ['Skórzany napierśnik', 'common'],
  leather_leggings: ['Skórzane spodnie', 'common'], leather_boots: ['Skórzane buty', 'common'],
  iron_helmet: ['Żelazny hełm', 'uncommon'], iron_chestplate: ['Żelazny napierśnik', 'uncommon'],
  iron_leggings: ['Żelazne spodnie', 'uncommon'], iron_boots: ['Żelazne buty', 'uncommon'],
  wheat_seeds: ['Nasiona pszenicy', 'common'], crypt_key: ['Klucz do krypty', 'rare'], fishing_rod: ['W\u0119dka', 'common'], cod: ['Surowy dorsz', 'common'], salmon: ['\u0141oso\u015B', 'uncommon'], tropical_fish: ['Ryba tropikalna', 'rare'],
  sand: ['Piasek', 'common'], gravel: ['Żwir', 'common'], cobblestone: ['Bruk', 'common'], wheat: ['Pszenica', 'common'],
};
// Twardość kopania w sekundach (baza jak w Minecrafcie, skala RPG).
export const HARDNESS = { grass: 0.55, flower: 0.2, path: 0.6, sand: 0.4, farm: 0.5, snow: 0.5, cave: 1.1, bank: 0.55 };
export const RESOURCE_HARDNESS = { flower: 0.2, tree: 1.4, stone: 1.1, coal_ore: 1.3, iron_ore: 1.6, gold_ore: 1.9, emerald_ore: 2.1, diamond_ore: 2.4 };
export const BLOCK_HARDNESS = { furnace: 1.4, 'block-dirt': 0.5, 'block-stone': 1.1, 'block-wood': 1.0, torch: 0.15, crafting_table: 1.0, bed: 0.35 };
export const SELL_PRICE = {
  'block-dirt': 1, 'block-stone': 1, 'block-wood': 2, cobblestone: 1, sand: 1, gravel: 1, wheat: 2, wheat_seeds: 1,
  bread: 6, apple: 2, coal: 3, stick: 1, iron_ore: 6, gold_ore: 12, diamond: 40, emerald: 35,
  iron_ingot: 10, gold_ingot: 20, bone: 2, string: 2, leather: 4, rotten_flesh: 1, gunpowder: 5,
  slime_ball: 2, arrow: 1, ender_pearl: 20, magma_cream: 8, glowstone_dust: 8, flower: 2, torch: 2,
  potion_heal: 25, potion_speed: 30, leather_helmet: 12, leather_chestplate: 18, leather_leggings: 15, leather_boots: 10,
  iron_helmet: 30, iron_chestplate: 45, iron_leggings: 38, iron_boots: 26,
};
export const RARITY_PRICE = { common: 1, uncommon: 3, rare: 8, epic: 25 };
export const CROP_GROW_MS = 30000;
export const ARMOR = {
  leather_helmet: { slot: 'helmet', points: 1 }, leather_chestplate: { slot: 'chest', points: 3 }, leather_leggings: { slot: 'legs', points: 2 }, leather_boots: { slot: 'boots', points: 1 },
  iron_helmet: { slot: 'helmet', points: 2 }, iron_chestplate: { slot: 'chest', points: 6 }, iron_leggings: { slot: 'legs', points: 5 }, iron_boots: { slot: 'boots', points: 2 },
};
export const ARMOR_SLOTS = ['helmet', 'chest', 'legs', 'boots'];
export const SKILL_MAX = 10;
export const SKILL_TREES = {
  miner: { name: 'G\u00F3rnik', desc: '+4% szybko\u015Bci kopania za poziom' },
  warrior: { name: 'Wojownik', desc: '+2 obra\u017Ce\u0144 i +2 HP za poziom' },
  farmer: { name: 'Rolnik', desc: '+5% wzrostu upraw i +2% cen sprzeda\u017Cy' },
};
export const skillEffects = s => {
  const miner = Math.min(SKILL_MAX, Math.max(0, Number(s?.miner) || 0));
  const warrior = Math.min(SKILL_MAX, Math.max(0, Number(s?.warrior) || 0));
  const farmer = Math.min(SKILL_MAX, Math.max(0, Number(s?.farmer) || 0));
  return { miner, warrior, farmer, mine: 1 + .04 * miner, dmg: 2 * warrior, hp: 2 * warrior, grow: 1 + .05 * farmer, sell: 1 + .02 * farmer };
};
export const levelStats = level => { const l = Math.max(1, Math.floor(Number(level)||1)); return { maxHp: 100 + 5*(l-1), dmg: 0.5*(l-1), mine: 1 + 0.03*(l-1) }; };
export const DURABILITY = { wooden_pickaxe: 59, stone_pickaxe: 131, iron_pickaxe: 250, diamond_pickaxe: 1561, wooden_sword: 59, stone_sword: 131, iron_sword: 250, diamond_sword: 1561 };
export const SMELT = { iron_ore: 'iron_ingot', gold_ore: 'gold_ingot', cobblestone: 'block-stone' };
export const FUEL_POWER = { coal: 4, charcoal: 4 };
export const TOOL_POWER = { wooden_pickaxe: 1.6, stone_pickaxe: 2.2, iron_pickaxe: 3, diamond_pickaxe: 4 };
// Co wypada z danego kafla terenu.
export const TILE_DROPS = { grass: ['block-dirt', 1], flower: ['block-dirt', 1], path: ['block-dirt', 1], sand: ['sand', 1], farm: ['wheat', 1], snow: ['block-dirt', 1] };
export const DROPS = { flower: ['flower', 1], tree: ['block-wood', 2], stone: ['block-stone', 1], coal_ore: ['coal', 1], iron_ore: ['iron_ore', 1], gold_ore: ['gold_ore', 1], emerald_ore: ['emerald', 1], diamond_ore: ['diamond', 1] };
export const TIERS = ['wooden_pickaxe', 'stone_pickaxe', 'iron_pickaxe', 'diamond_pickaxe'];
export const TOOL_NEED = { stone: 'wooden_pickaxe', coal_ore: 'wooden_pickaxe', iron_ore: 'stone_pickaxe', gold_ore: 'iron_pickaxe', emerald_ore: 'iron_pickaxe', diamond_ore: 'iron_pickaxe' };
export const WEAPON_DAMAGE = {
  fist: 1, wooden_pickaxe: 2, stone_pickaxe: 3, iron_pickaxe: 4, diamond_pickaxe: 5,
  wooden_sword: 3, stone_sword: 4, iron_sword: 6, diamond_sword: 8,
};
// Receptury trzeba odkryć: eksperymentuj w siatce craftingu albo zdobądź wskazówkę od mieszkańców.
export const RECIPES = [
  { key: 'stick', in: { 'block-wood': 1 }, out: ['stick', 4] },
  { key: 'wooden_pickaxe', in: { 'block-wood': 3, stick: 2 }, out: ['wooden_pickaxe', 1], table: true },
  { key: 'stone_pickaxe', in: { 'block-stone': 3, stick: 2 }, out: ['stone_pickaxe', 1], table: true },
  { key: 'torch', in: { coal: 1, stick: 1 }, out: ['torch', 4] },
  { key: 'iron_ingot', in: { iron_ore: 1, coal: 1 }, out: ['iron_ingot', 1] },
  { key: 'gold_ingot', in: { gold_ore: 1, coal: 1 }, out: ['gold_ingot', 1] },
  { key: 'iron_pickaxe', in: { iron_ingot: 3, stick: 2 }, out: ['iron_pickaxe', 1], table: true },
  { key: 'wooden_sword', in: { 'block-wood': 2, stick: 1 }, out: ['wooden_sword', 1], table: true },
  { key: 'stone_sword', in: { 'block-stone': 2, stick: 1 }, out: ['stone_sword', 1], table: true },
  { key: 'iron_sword', in: { iron_ingot: 2, stick: 1 }, out: ['iron_sword', 1], table: true },
  { key: 'diamond_sword', in: { diamond: 2, stick: 1 }, out: ['diamond_sword', 1], table: true },
  { key: 'diamond_pickaxe', in: { diamond: 3, stick: 2 }, out: ['diamond_pickaxe', 1], table: true },
  { key: 'golden_apple', in: { gold_ingot: 1, apple: 1 }, out: ['golden_apple', 1] },
  { key: 'crafting_table', in: { 'block-wood': 4 }, out: ['crafting_table', 1], shape: ['##', '##'], map: { '#': 'block-wood' }, table: false },
  { key: 'leather_helmet', in: { 'leather': 5 }, out: ['leather_helmet', 1], shape: ['###','# #'], map: { '#': 'leather' }, table: true },
  { key: 'leather_chestplate', in: { 'leather': 8 }, out: ['leather_chestplate', 1], shape: ['# #','###','###'], map: { '#': 'leather' }, table: true },
  { key: 'leather_leggings', in: { 'leather': 7 }, out: ['leather_leggings', 1], shape: ['###','# #','# #'], map: { '#': 'leather' }, table: true },
  { key: 'leather_boots', in: { 'leather': 4 }, out: ['leather_boots', 1], shape: ['# #','# #'], map: { '#': 'leather' }, table: true },
  { key: 'iron_helmet', in: { 'iron_ingot': 5 }, out: ['iron_helmet', 1], shape: ['###','# #'], map: { '#': 'iron_ingot' }, table: true },
  { key: 'iron_chestplate', in: { 'iron_ingot': 8 }, out: ['iron_chestplate', 1], shape: ['# #','###','###'], map: { '#': 'iron_ingot' }, table: true },
  { key: 'iron_leggings', in: { 'iron_ingot': 7 }, out: ['iron_leggings', 1], shape: ['###','# #','# #'], map: { '#': 'iron_ingot' }, table: true },
  { key: 'iron_boots', in: { 'iron_ingot': 4 }, out: ['iron_boots', 1], shape: ['# #','# #'], map: { '#': 'iron_ingot' }, table: true },
  { key: 'fishing_rod', in: { stick: 3, string: 2 }, out: ['fishing_rod', 1], tables: 3, table: true },
  { key: 'bread', in: { wheat: 3 }, out: ['bread', 1] },
  { key: 'furnace', in: { 'block-stone': 8 }, out: ['furnace', 1], shape: ['###', '# #', '###'], map: { '#': 'block-stone' }, table: true },
  { key: 'bed', in: { string: 3, 'block-wood': 3 }, out: ['bed', 1], shape: ['sss', '###'], map: { s: 'string', '#': 'block-wood' }, table: true },
  { key: 'wooden_pickaxe', in: { 'block-wood': 3, stick: 2 }, out: ['wooden_pickaxe', 1], shape: ['###', '.s.', '.s.'], map: { '#': 'block-wood', s: 'stick' }, table: true },
  { key: 'stone_pickaxe', in: { 'block-stone': 3, stick: 2 }, out: ['stone_pickaxe', 1], shape: ['ccc', '.s.', '.s.'], map: { c: 'block-stone', s: 'stick' }, table: true },
  { key: 'iron_pickaxe', in: { iron_ingot: 3, stick: 2 }, out: ['iron_pickaxe', 1], shape: ['iii', '.s.', '.s.'], map: { i: 'iron_ingot', s: 'stick' }, table: true },
  { key: 'diamond_pickaxe', in: { diamond: 3, stick: 2 }, out: ['diamond_pickaxe', 1], shape: ['ddd', '.s.', '.s.'], map: { d: 'diamond', s: 'stick' }, table: true },
  { key: 'wooden_sword', in: { 'block-wood': 2, stick: 1 }, out: ['wooden_sword', 1], shape: ['#', '#', 's'], map: { '#': 'block-wood', s: 'stick' }, table: true },
  { key: 'stone_sword', in: { 'block-stone': 2, stick: 1 }, out: ['stone_sword', 1], shape: ['c', 'c', 's'], map: { c: 'block-stone', s: 'stick' }, table: true },
  { key: 'iron_sword', in: { iron_ingot: 2, stick: 1 }, out: ['iron_sword', 1], shape: ['i', 'i', 's'], map: { i: 'iron_ingot', s: 'stick' }, table: true },
  { key: 'diamond_sword', in: { diamond: 2, stick: 1 }, out: ['diamond_sword', 1], shape: ['d', 'd', 's'], map: { d: 'diamond', s: 'stick' }, table: true },
  { key: 'torch', in: { coal: 1, stick: 1 }, out: ['torch', 4], shape: ['c', 's'], map: { c: 'coal', s: 'stick' }, table: false },
  { key: 'alchemy_table', in: { 'block-stone': 4, 'block-wood': 2, flower: 2 }, out: ['alchemy_table', 1] },
  { key: 'potion_heal', in: { flower: 3, apple: 1 }, out: ['potion_heal', 1] },
  { key: 'potion_speed', in: { flower: 2, slime_ball: 1 }, out: ['potion_speed', 1] },
];
// Dopasowanie kształtu w siatce 3x3 (jak w Minecrafcie); przepisy bez kształtu dopasowujemy po samych składnikach.
export const matchShape = (grid, hasTable = true) => {
  const counts = {};
  for (const v of grid) { const k = v && typeof v === 'object' ? v.k : v; const q = v && typeof v === 'object' ? (v.n || 0) : 1; if (k) counts[k] = (counts[k] || 0) + q; }
  for (const rec of RECIPES) {
    if (rec.table && !hasTable) continue;
    if (!rec.shape) {
      const a = Object.keys(rec.in), b = Object.keys(counts);
      if (a.length === b.length && a.every(k => counts[k] === rec.in[k])) return rec;
      continue;
    }
    const shape = rec.shape.map(r => r.replace(/ /g, '.'));
    for (let r0 = 0; r0 <= 3 - shape.length; r0++) for (let c0 = 0; c0 <= 3 - shape[0].length; c0++) {
      let ok = true;
      for (let r = 0; r < 3 && ok; r++) for (let c = 0; c < 3; c++) {
        const sr = r - r0, sc = c - c0;
        const ch = (sr >= 0 && sr < shape.length && sc >= 0 && sc < shape[sr].length) ? shape[sr][sc] : '.';
        const need = ch === '.' ? null : (rec.map[ch] || null);
        const cell = grid[r * 3 + c];
        const have = cell && typeof cell === 'object' ? cell.k : (cell || null);
        if (need !== have) { ok = false; break; }
      }
      if (ok) return rec;
    }
  }
  return null;
};
export const matchRecipe = ing => RECIPES.find(r => { const a = Object.keys(r.in), b = Object.keys(ing); return a.length === b.length && a.every(k => ing[k] === r.in[k]); });
export const QUESTS = [
  { key: 'm1', npc: 'mayor', title: 'Drewno na start', text: 'Zetnij drzewa i przynieś mi 4 deski. W nagrodę dostaniesz mapę okolicy.', need: { 'block-wood': 4 }, reward: { xp: 20, mcoins: 15, recipes: ['stick', 'wooden_pickaxe'], items: { map: 1 } } },
  { key: 'm2', npc: 'mayor', after: 'm1', title: 'Pierwsze narzędzie', text: 'Wytwórz drewniany kilof i pokaż mi go. W nagrodę dostaniesz księgę receptur.', need: { wooden_pickaxe: 1 }, reward: { xp: 40, mcoins: 30, recipes: ['torch'], items: { recipe_book: 1 } } },
  { key: 's1', npc: 'smith', after: 'm2', title: 'Kamień na kuźnię', text: 'Wykop w kopalni 10 kamieni.', need: { 'block-stone': 10 }, reward: { xp: 40, mcoins: 25, recipes: ['stone_pickaxe'] } },
  { key: 'g1', npc: 'miner', after: 'm2', title: 'Węgiel do latarni', text: 'Przynieś 5 sztuk węgla.', need: { coal: 5 }, reward: { xp: 50, mcoins: 40, recipes: ['iron_ingot'] } },
  { key: 'g2', npc: 'miner', after: 'g1', title: 'Żelazo!', text: 'Wytop 3 sztabki żelaza. Ruda + węgiel.', need: { iron_ingot: 3 }, reward: { xp: 80, mcoins: 60, recipes: ['iron_pickaxe', 'iron_sword'] } },
  { key: 'g3', npc: 'miner', after: 'g2', title: 'Serce kopalni', text: 'Zejdź w głąb i przynieś 1 diament oraz 2 szmaragdy.', need: { diamond: 1, emerald: 2 }, reward: { xp: 160, mcoins: 120, recipes: ['diamond_pickaxe'] } },
  { key: 's2', npc: 'smith', after: 'g2', title: 'Miecz dla straży', text: 'Potrzebuję żelaznego miecza.', need: { iron_sword: 1 }, reward: { xp: 90, mcoins: 80, recipes: [] } },
  { key: 's3', npc: 'smith', after: 's2', title: 'Diamentowa wyprawa', text: 'Przynieś 2 diamenty z głębi kopalni (żelazny kilof!).', need: { diamond: 2 }, reward: { xp: 200, mcoins: 150, recipes: ['diamond_pickaxe', 'diamond_sword'] } },
  { key: 'c1', npc: 'guard', after: 'm1', title: 'Czystka w kopalni', text: 'Pokonaj kilka potworów i przynieś 3 zgniłe mięsa oraz 2 kości.', need: { rotten_flesh: 3, bone: 2 }, reward: { xp: 70, mcoins: 55, recipes: ['stone_sword'] } },
  { key: 'c2', npc: 'guard', after: 'c1', title: 'Proch i nici', text: 'Creepy i pająki zostawiają cenne składniki. Przynieś 2 prochy i 2 nici.', need: { gunpowder: 2, string: 2 }, reward: { xp: 120, mcoins: 90, recipes: [] } },
  { key: 'c3', npc: 'guard', after: 'c2', title: 'Strażnik Głębin', text: 'Pokonaj bossa kopalni i przynieś jego relikt.', need: { relic: 1 }, reward: { xp: 260, mcoins: 220, recipes: ['diamond_sword'] } },
  { key: 't1', npc: 'innkeeper', after: 'm1', title: 'Jabłka dla gości', text: 'Moja piwnica świeci pustkami. Przynieś 3 jabłka, a zdradzę przepis na złote jabłko.', need: { apple: 3 }, reward: { xp: 35, mcoins: 30, recipes: ['golden_apple'] } },
  { key: 'f1', npc: 'farmer', after: 'm1', title: 'Plony dla wioski', text: 'Przynieś 6 desek na naprawę płotu.', need: { 'block-wood': 6 }, reward: { xp: 30, mcoins: 25, recipes: [] } },
  { key: 'd1', npc: 'desert-elder', after: 'm1', title: 'Karawana bez wody', text: 'Piaskowa Ostoja potrzebuje 8 kamieni na studnię.', need: { 'block-stone': 8 }, reward: { xp: 70, mcoins: 60, recipes: ['gold_ingot'] } },
  { key: 'd2', npc: 'desert-trader', after: 'd1', title: 'Szmaragd dla kupca', text: 'Przynieś 1 szmaragd, a dostaniesz mapę skarbów.', need: { emerald: 1 }, reward: { xp: 90, mcoins: 80, recipes: [] } },
  { key: 'n1', npc: 'snow-hunter', after: 'm1', title: 'Zapasy na zimę', text: 'Przynieś 4 sztuki zgniłego mięsa dla wilków.', need: { rotten_flesh: 4 }, reward: { xp: 70, mcoins: 55, recipes: ['iron_sword'] } },
  { key: 'n2', npc: 'snow-smith', after: 'n1', title: 'Żelazo spod lodu', text: 'Potrzebuję 2 sztabek żelaza na narzędzia.', need: { iron_ingot: 2 }, reward: { xp: 90, mcoins: 75, recipes: [] } },
  { key: 'h1', npc: 'cherry-artist', after: 'm1', title: 'Farby z natury', text: 'Przynieś 5 jabłek, zrobię z nich czerwony pigment.', need: { apple: 5 }, reward: { xp: 60, mcoins: 50, recipes: [] } },
  { key: 'h2', npc: 'cherry-monk', after: 'h1', title: 'Dar dla kapliczki', text: 'Złóż 2 szmaragdy przy kapliczce.', need: { emerald: 2 }, reward: { xp: 120, mcoins: 100, recipes: ['golden_apple'] } },
  { key: 'b1', npc: 'swamp-witch', after: 'm1', title: 'Bagno ma moc', text: 'Przynieś 3 kule szlamu i 1 proch strzelniczy.', need: { slime_ball: 3, gunpowder: 1 }, reward: { xp: 100, mcoins: 85, recipes: ['torch'] } },
  { key: 'b2', npc: 'swamp-hermit', after: 'b1', title: 'Ogniki nad wodą', text: 'Przynieś 2 kości i 2 pochodnie na ołtarz.', need: { bone: 2, torch: 2 }, reward: { xp: 80, mcoins: 70, recipes: [] } },
  { key: 'j1', npc: 'joniczka', after: 'm1', title: 'Wianek z kwiatów', text: 'Zbierz dla mnie 8 kwiatów z polany. W zamian nauczę Cię budować stół alchemiczny.', need: { flower: 8 }, reward: { xp: 30, mcoins: 20, recipes: ['alchemy_table'] } },
  { key: 'j2', npc: 'joniczka', after: 'j1', title: 'Pierwsze zioła', text: 'Przynieś 12 kwiatów i 2 jabłka, a pokażę Ci miksturę leczenia.', need: { flower: 12, apple: 2 }, reward: { xp: 50, mcoins: 35, recipes: ['potion_heal'] } },
  { key: 'j3', npc: 'joniczka', after: 'j2', title: 'Szybkie nogi', text: 'Potrzebuję 6 kwiatów i 2 kul szlamu na miksturę szybkości.', need: { flower: 6, slime_ball: 2 }, reward: { xp: 70, mcoins: 50, recipes: ['potion_speed'] } },
  { key: 'w1', npc: 'mage', after: 'g3', title: 'Wieża i gwiazdy', text: 'Mag potrzebuje 3 diamentów do soczewki.', need: { diamond: 3 }, reward: { xp: 300, mcoins: 250, recipes: [] } },

  { key: 'f2', npc: 'farmer', after: 'f1', title: 'Zbiory pszenicy', text: 'Posadź nasiona na polu i przynieś 10 pszenicy.', need: {"wheat":10}, reward: {"xp":60,"mcoins":50,"recipes":["bread"]} },
  { key: 'f3', npc: 'farmer', after: 'f2', title: 'Chleb dla wioski', text: 'Upiecz 3 chleby z pszenicy.', need: {"bread":3}, reward: {"xp":100,"mcoins":80,"recipes":[]} },
  { key: 's4', npc: 'smith', after: 's2', title: 'Skóra na pancerz', text: 'Przynieś 6 skór—uszyję Ci skórzany napierśnik.', need: {"leather":6}, reward: {"xp":90,"mcoins":70,"recipes":["leather_chestplate"]} },

  { key: 'a1', npc: 'joniczka', after: 'f2', title: 'Ryby dla Joniczki', text: 'Przynieś 3 dorsze—zrobię z nich eliksir.', need: {"cod":3}, reward: {"xp":70,"mcoins":60,"recipes":["potion_heal"]} },
  { key: 'a2', npc: 'joniczka', after: 'a1', title: 'Mikstury na zapas', text: 'Uwarz 2 mikstury leczenia i przynieś mi je.', need: {"potion_heal":2}, reward: {"xp":90,"mcoins":80,"recipes":[]} },
  { key: 'c4', npc: 'guard', after: 'c2', title: 'Nowy pancerz straży', text: 'Przynieś 2 skóry i 2 kości na naprawę zbroi.', need: {"leather":2,"bone":2}, reward: {"xp":90,"mcoins":70,"recipes":[]} },
];

/* ---------- Budynki, do których można wejść ---------- */
export const BUILDINGS = [
  {
    id: 'mayor', struct: 'mayor', name: 'Dom Burmistrza', npc: 'mayor', bg: 'wood',
    desc: 'Ciepłe drewniane wnętrze, stosy dokumentów i wielka skrzynia z zapasami dla wioski.',
    chests: ['chest-mayor'],
  },
  {
    id: 'smithy', struct: 'smithy', name: 'Kuźnia Broma', npc: 'smith', bg: 'stone',
    desc: 'Rozżarzony piec, kowadło i zapach metalu. W kącie stoi skrzynia z surowcami.',
    chests: ['chest-smithy'],
  },
  {
    id: 'tavern', struct: 'tavern', name: 'Tawerna pod Złotym Kilofem', npc: 'innkeeper', bg: 'wood',
    desc: 'Najlepsze miejsce na odpoczynek po wyprawie. Za szynkwasem kryje się stara skrzynia.',
    chests: ['chest-tavern'],
  },
  {
    id: 'desert-hall', struct: 'desert-hall', name: 'Ratusz Piaskowej Ostoi', npc: 'desert-elder', bg: 'stone',
    desc: 'Chłodne kamienne wnętrze, mozaiki i skrzynia pełna kupieckich towarów.',
    chests: ['chest-desert'],
  },
  {
    id: 'snow-lodge', struct: 'snow-lodge', name: 'Lodowa Gospoda', npc: 'snow-smith', bg: 'wood',
    desc: 'Kominek buzuje, a za skórzaną zasłoną ukryto zapasy na zimę.',
    chests: ['chest-snow'],
  },
  {
    id: 'cherry-pavilion', struct: 'cherry-pavilion', name: 'Pawilon Kwitnącej Wiśni', npc: 'cherry-artist', bg: 'wood',
    desc: 'Płatki wiśni wirują w powietrzu. W kącie stoi elegancka skrzynia artystki.',
    chests: ['chest-cherry'],
  },
  {
    id: 'swamp-hut', struct: 'swamp-hut', name: 'Chata Wiedźmy', npc: 'swamp-witch', bg: 'wood',
    desc: 'Zioła wiszą pod sufitem, w kotle bulgocze zielona mikstura, a skrzynia skrzypi złowieszczo.',
    chests: ['chest-swamp'],
  },
];

/* ---------- Skrzynki: 27 slotów, łup losowany przy pierwszym otwarciu ---------- */
export const CHESTS = nudgeFree(shiftWithStructs([
  {
    id: 'chest-mayor', name: 'Skrzynia burmistrza', mcoins: 25, xp: 10,
    loot: [
      { key: 'bread', min: 2, max: 3 }, { key: 'torch', min: 2, max: 4 },
      { key: 'emerald', min: 1, max: 1, chance: .35 }, { key: 'apple', min: 1, max: 2 },
    ],
  },
  {
    id: 'chest-smithy', name: 'Skrzynia kowala', mcoins: 15, xp: 10,
    loot: [
      { key: 'iron_ingot', min: 1, max: 2 }, { key: 'coal', min: 2, max: 4 },
      { key: 'stone_sword', min: 1, max: 1, chance: .4 }, { key: 'stick', min: 2, max: 5 },
    ],
  },
  {
    id: 'chest-tavern', name: 'Skrzynia karczmarza', mcoins: 20, xp: 10,
    loot: [
      { key: 'bread', min: 2, max: 4 }, { key: 'apple', min: 2, max: 3 },
      { key: 'golden_apple', min: 1, max: 1, chance: .15 }, { key: 'emerald', min: 1, max: 1, chance: .2 },
    ],
  },
  {
    id: 'mine-1', name: 'Stara skrzynia górnika', x: MINE_OFFSET + 24, y: MINE_OFFSET + 35, mcoins: 35, xp: 20,
    loot: [
      { key: 'coal', min: 3, max: 6 }, { key: 'torch', min: 2, max: 5 },
      { key: 'iron_ore', min: 1, max: 3 }, { key: 'emerald', min: 1, max: 1, chance: .3 },
    ],
  },
  {
    id: 'mine-2', name: 'Zapomniana skrzynia', x: MINE_OFFSET + 8, y: MINE_OFFSET + 30, mcoins: 60, xp: 35,
    loot: [
      { key: 'gold_ore', min: 1, max: 3 }, { key: 'iron_ingot', min: 1, max: 2 },
      { key: 'golden_apple', min: 1, max: 1, chance: .25 }, { key: 'diamond', min: 1, max: 1, chance: .18 },
    ],
  },
  {
    id: 'mine-3', name: 'Skrzynia w głębi', x: MINE_OFFSET + 47, y: MINE_OFFSET + 31, mcoins: 90, xp: 45,
    loot: [
      { key: 'diamond', min: 1, max: 2 }, { key: 'iron_ingot', min: 2, max: 4 },
      { key: 'emerald', min: 1, max: 2 }, { key: 'golden_apple', min: 1, max: 1, chance: .35 },
    ],
  },
  {
    id: 'mine-4', name: 'Skrzynia bossa', x: MINE_OFFSET + 33, y: MINE_OFFSET + 5, mcoins: 140, xp: 70,
    loot: [
      { key: 'diamond', min: 2, max: 3 }, { key: 'emerald', min: 2, max: 3 },
      { key: 'ender_pearl', min: 1, max: 2 }, { key: 'golden_apple', min: 1, max: 2, chance: .6 },
    ],
  },
  {
    id: 'mine-5', name: 'Skrzynia w krypcie', x: MINE_OFFSET + 51, y: MINE_OFFSET + 8, mcoins: 110, xp: 55,
    loot: [
      { key: 'glowstone_dust', min: 3, max: 6 }, { key: 'gold_ingot', min: 1, max: 3 },
      { key: 'emerald', min: 1, max: 2 }, { key: 'diamond', min: 1, max: 1, chance: .25 },
    ],
  },
  {
    id: 'chest-desert', name: 'Skrzynia karawany', mcoins: 45, xp: 25,
    loot: [
      { key: 'gold_ore', min: 2, max: 4 }, { key: 'emerald', min: 1, max: 2 },
      { key: 'bread', min: 2, max: 4 }, { key: 'golden_apple', min: 1, max: 1, chance: .3 },
    ],
  },
  {
    id: 'chest-snow', name: 'Skrzynia na zimę', mcoins: 45, xp: 25,
    loot: [
      { key: 'iron_ingot', min: 2, max: 4 }, { key: 'leather', min: 2, max: 3 },
      { key: 'bread', min: 3, max: 5 }, { key: 'iron_sword', min: 1, max: 1, chance: .25 },
    ],
  },
  {
    id: 'chest-cherry', name: 'Skrzynia artystki', mcoins: 50, xp: 30,
    loot: [
      { key: 'apple', min: 4, max: 6 }, { key: 'emerald', min: 1, max: 2 },
      { key: 'golden_apple', min: 1, max: 1, chance: .3 }, { key: 'torch', min: 3, max: 5 },
    ],
  },
  {
    id: 'chest-swamp', name: 'Bagienna skrzynia', mcoins: 55, xp: 30,
    loot: [
      { key: 'slime_ball', min: 3, max: 5 }, { key: 'gunpowder', min: 2, max: 4 },
      { key: 'emerald', min: 1, max: 2 }, { key: 'golden_apple', min: 1, max: 1, chance: .2 },
    ],
  },
  {
    id: 'chest-ruin', name: 'Skrzynia w ruinach', x: 90, y: 69, mcoins: 65, xp: 40,
    loot: [
      { key: 'relic', min: 1, max: 1 }, { key: 'gold_ore', min: 1, max: 3 },
      { key: 'emerald', min: 1, max: 1 }, { key: 'diamond', min: 1, max: 1, chance: .2 },
    ],
  },
  {
    id: 'chest-camp', name: 'Skrzynia wędrowców', x: 120, y: 148, mcoins: 30, xp: 20,
    loot: [
      { key: 'bread', min: 3, max: 5 }, { key: 'torch', min: 3, max: 6 },
      { key: 'leather', min: 1, max: 2 }, { key: 'map', min: 1, max: 1, chance: .2 },
    ],
  },
  {
    id: 'chest-shrine', name: 'Dar kapliczki', x: 170, y: 119, mcoins: 70, xp: 45,
    loot: [
      { key: 'emerald', min: 1, max: 2 }, { key: 'golden_apple', min: 1, max: 1 },
      { key: 'glowstone_dust', min: 2, max: 4 }, { key: 'diamond', min: 1, max: 1, chance: .15 },
    ],
  },
  {
    id: 'chest-tower', name: 'Skrzynia maga', x: 60, y: 219, mcoins: 90, xp: 55,
    loot: [
      { key: 'diamond', min: 1, max: 2 }, { key: 'ender_pearl', min: 1, max: 2 },
      { key: 'glowstone_dust', min: 3, max: 5 }, { key: 'emerald', min: 1, max: 2 },
    ],
  },
  {
    id: 'chest-lighthouse', name: 'Skrzynia latarnika', x: 208, y: 60, mcoins: 60, xp: 35,
    loot: [
      { key: 'torch', min: 4, max: 8 }, { key: 'iron_ingot', min: 1, max: 2 },
      { key: 'emerald', min: 1, max: 1 }, { key: 'map', min: 1, max: 1, chance: .35 },
    ],
  },
]));

/* ---------- Losowe skrzynie we wioskach (2-4 na wioskę) ---------- */
const VILLAGE_LOOT = [
  [{ key: 'bread', min: 1, max: 3 }, { key: 'apple', min: 1, max: 3 }, { key: 'torch', min: 1, max: 3, chance: .6 }],
  [{ key: 'coal', min: 2, max: 5 }, { key: 'stick', min: 2, max: 6 }, { key: 'iron_ingot', min: 1, max: 2, chance: .4 }],
  [{ key: 'leather', min: 1, max: 2 }, { key: 'bread', min: 2, max: 4 }, { key: 'emerald', min: 1, max: 1, chance: .3 }],
  [{ key: 'torch', min: 2, max: 5 }, { key: 'gold_ore', min: 1, max: 2, chance: .4 }, { key: 'golden_apple', min: 1, max: 1, chance: .1 }],
];
const villageChests = () => {
  const rnd = seeded(WORLD_SEED + 777), out = [];
  const bad = (x, y) => ['house', 'water', 'bank', 'minewall', 'mineentry', 'farm', 'path'].includes(tileAt(x, y)) || !!resourceAt(x, y) || NPCS.some(n => n.x === x && n.y === y) || CHESTS.some(c => c.x === x && c.y === y) || out.some(c => c.x === x && c.y === y);
  for (const v of VILLAGES) {
    const count = 2 + Math.floor(rnd() * 3);
    let made = 0;
    for (let tries = 0; tries < 200 && made < count; tries++) {
      const a = rnd() * Math.PI * 2, d = 3 + rnd() * (v.r - 5);
      const x = Math.round(v.x + Math.cos(a) * d), y = Math.round(v.y + Math.sin(a) * d);
      if (x < 3 || y < 3 || x > SIZE - 4 || y > SIZE - 4 || bad(x, y)) continue;
      out.push({ id: 'vc-' + v.id + '-' + made, name: 'Skrzynia w ' + v.name, x, y, mcoins: 10 + Math.floor(rnd() * 15), xp: 5 + Math.floor(rnd() * 10), loot: VILLAGE_LOOT[Math.floor(rnd() * VILLAGE_LOOT.length)] });
      made++;
    }
  }
  return out;
};
// Losowe skrzynie na świecie są wyłączone. W kopalni zostają tylko 3 skrzynie (przy wejściu, w głębi i u bossa).
{ const drop = new Set(['mine-2', 'mine-5']); for (let i = CHESTS.length - 1; i >= 0; i--) if (drop.has(CHESTS[i].id)) CHESTS.splice(i, 1); }

/* ---------- Wnętrza budynków: osobne lokacje (x >= 20000, y < 10000), każdy budynek ma własny pokój 13x9 ---------- */
export const INTERIOR_X = 20000;
export const INTERIOR_Y = 100;
export const INT_W = 13;
export const INT_H = 9;
export const isInterior = (x, y) => Number(x) >= INTERIOR_X && Number(y) < 10000;
export const interiorOrigin = b => ({ x: INTERIOR_X + BUILDINGS.indexOf(b) * 20, y: INTERIOR_Y });
export const interiorIndexAt = (x, y) => isInterior(x, y) ? Math.floor((x - INTERIOR_X + 3) / 20) : -1;
export const interiorAt = (x, y) => BUILDINGS[interiorIndexAt(x, y)] || null;
export const interiorSpawn = b => { const o = interiorOrigin(b); return { x: o.x + 6, y: o.y + 7 }; };
export const interiorExit = b => { const o = interiorOrigin(b); return { x: o.x + 6, y: o.y + 8 }; };
export const interiorNpcSpot = b => { const o = interiorOrigin(b); return { x: o.x + 3, y: o.y + 2 }; };
export const interiorTileAt = (x, y) => {
  const b = interiorAt(x, y);
  if (!b) return 'intwall';
  const o = interiorOrigin(b), lx = x - o.x, ly = y - o.y;
  if (lx < 0 || ly < 0 || lx >= INT_W || ly >= INT_H) return 'intwall';
  if (lx === 6 && ly === INT_H - 1) return 'intdoor';
  if (lx === 0 || ly === 0 || lx === INT_W - 1 || ly === INT_H - 1) return 'intwall';
  return 'intfloor';
};
// Skrzynie z budynków stoją teraz w środku, przy tylnej ścianie.
BUILDINGS.forEach(b => {
  const o = interiorOrigin(b);
  b.chests.forEach((id, i) => { const c = CHESTS.find(ch => ch.id === id); if (c) { c.x = o.x + 9 + (i % 2); c.y = o.y + 2 + Math.floor(i / 2); } });
});

/* ---------- Potwory i walka ---------- */
export const MOB_TYPES = {
  zombie: { name: 'Zombie', hp: 20, dmg: 3, speed: .012, xp: 14, color: '#4f7a3a' },
  husk: { name: 'Husk', hp: 20, dmg: 5, speed: .009, xp: 20, color: '#b09a6a' },
  skeleton: { name: 'Szkielet', hp: 20, dmg: 4, speed: .010, xp: 16, color: '#d8d4c4', ranged: true },
  spider: { name: 'Pająk', hp: 16, dmg: 2, speed: .022, xp: 12, color: '#2d2d33' },
  cave_spider: { name: 'Jaskiniowy pająk', hp: 9, dmg: 4, speed: .026, xp: 14, color: '#3a2a44' },
  slime: { name: 'Slime', hp: 8, dmg: 2, speed: .009, xp: 8, color: '#5fbf4a' },
  creeper: { name: 'Creeper', hp: 20, dmg: 8, speed: .011, xp: 18, color: '#4caf50' },
  enderman: { name: 'Enderman', hp: 18, dmg: 7, speed: .017, xp: 26, color: '#16121e' },
  witch: { name: 'Wiedźma', hp: 14, dmg: 6, speed: .008, xp: 24, color: '#4a2a5a', ranged: true },
  magma_cube: { name: 'Magmowy sześcian', hp: 22, dmg: 6, speed: .007, xp: 26, color: '#c45a1a' },
  guardian: { name: 'Strażnik Głębin', hp: 90, dmg: 10, speed: .008, xp: 120, color: '#3f8a8a', boss: true },
};
export const MOB_SPAWNS = [
  // Kopalnia: każda komora ma własnych lokatorów.
  { id: 'm-z1', type: 'zombie', x: MINE_OFFSET + 18, y: MINE_OFFSET + 22 },
  { id: 'm-z2', type: 'zombie', x: MINE_OFFSET + 33, y: MINE_OFFSET + 22 },
  { id: 'm-z3', type: 'zombie', x: MINE_OFFSET + 27, y: MINE_OFFSET + 38 },
  { id: 'm-s1', type: 'skeleton', x: MINE_OFFSET + 24, y: MINE_OFFSET + 8 },
  { id: 'm-s2', type: 'skeleton', x: MINE_OFFSET + 31, y: MINE_OFFSET + 6 },
  { id: 'm-s3', type: 'skeleton', x: MINE_OFFSET + 44, y: MINE_OFFSET + 17 },
  { id: 'm-p1', type: 'spider', x: MINE_OFFSET + 8, y: MINE_OFFSET + 17 },
  { id: 'm-p2', type: 'spider', x: MINE_OFFSET + 44, y: MINE_OFFSET + 18 },
  { id: 'm-p3', type: 'spider', x: MINE_OFFSET + 12, y: MINE_OFFSET + 30 },
  { id: 'm-cs1', type: 'cave_spider', x: MINE_OFFSET + 10, y: MINE_OFFSET + 33 },
  { id: 'm-cs2', type: 'cave_spider', x: MINE_OFFSET + 45, y: MINE_OFFSET + 30 },
  { id: 'm-c1', type: 'creeper', x: MINE_OFFSET + 20, y: MINE_OFFSET + 7 },
  { id: 'm-c2', type: 'creeper', x: MINE_OFFSET + 46, y: MINE_OFFSET + 32 },
  { id: 'm-sl1', type: 'slime', x: MINE_OFFSET + 28, y: MINE_OFFSET + 10 },
  { id: 'm-sl2', type: 'slime', x: MINE_OFFSET + 16, y: MINE_OFFSET + 19 },
  { id: 'm-h1', type: 'husk', x: MINE_OFFSET + 21, y: MINE_OFFSET + 18 },
  { id: 'm-e1', type: 'enderman', x: MINE_OFFSET + 6, y: MINE_OFFSET + 7 },
  { id: 'm-w1', type: 'witch', x: MINE_OFFSET + 50, y: MINE_OFFSET + 8 },
  { id: 'm-m1', type: 'magma_cube', x: MINE_OFFSET + 24, y: MINE_OFFSET + 18 },
  { id: 'm-boss', type: 'guardian', x: MINE_OFFSET + 28, y: MINE_OFFSET + 5 },
  // Powierzchnia: nocne stworzenia w mrocznych zakątkach.
  { id: 'w-z1', type: 'zombie', x: 34, y: 108 },
  { id: 'w-s1', type: 'skeleton', x: 98, y: 128 },
  { id: 'w-p1', type: 'spider', x: 78, y: 96 },
  { id: 'w-sl1', type: 'slime', x: 118, y: 152 },
  { id: 'w-e1', type: 'enderman', x: 182, y: 176 },
  { id: 'w-c1', type: 'creeper', x: 32, y: 58 },
];
export const LOOT_TABLES = {
  zombie: [
    { key: 'rotten_flesh', min: 1, max: 2, chance: 1 }, { key: 'bone', min: 1, max: 1, chance: .35 },
    { key: 'iron_ingot', min: 1, max: 1, chance: .08 },
  ],
  husk: [
    { key: 'rotten_flesh', min: 1, max: 3, chance: 1 }, { key: 'leather', min: 1, max: 1, chance: .25 },
    { key: 'gold_ingot', min: 1, max: 1, chance: .08 },
  ],
  skeleton: [
    { key: 'bone', min: 1, max: 2, chance: 1 }, { key: 'arrow', min: 1, max: 3, chance: .55 },
    { key: 'string', min: 1, max: 1, chance: .2 },
  ],
  spider: [
    { key: 'string', min: 1, max: 2, chance: 1 }, { key: 'slime_ball', min: 1, max: 1, chance: .15 },
  ],
  cave_spider: [
    { key: 'string', min: 1, max: 3, chance: 1 }, { key: 'slime_ball', min: 1, max: 1, chance: .22 },
  ],
  slime: [
    { key: 'slime_ball', min: 1, max: 2, chance: 1 }, { key: 'emerald', min: 1, max: 1, chance: .05 },
  ],
  creeper: [
    { key: 'gunpowder', min: 1, max: 2, chance: 1 }, { key: 'coal', min: 1, max: 2, chance: .3 },
    { key: 'emerald', min: 1, max: 1, chance: .04 },
  ],
  enderman: [
    { key: 'ender_pearl', min: 1, max: 1, chance: 1 }, { key: 'emerald', min: 1, max: 1, chance: .12 },
  ],
  witch: [
    { key: 'crypt_key', min: 1, max: 1, chance: .35 },
    { key: 'glowstone_dust', min: 1, max: 2, chance: 1 }, { key: 'gunpowder', min: 1, max: 2, chance: .4 },
    { key: 'golden_apple', min: 1, max: 1, chance: .06 },
  ],
  magma_cube: [
    { key: 'magma_cream', min: 1, max: 2, chance: 1 }, { key: 'coal', min: 1, max: 2, chance: .4 },
  ],
  guardian: [
    { key: 'relic', min: 1, max: 1, chance: 1 }, { key: 'diamond', min: 2, max: 4, chance: 1 },
    { key: 'emerald', min: 2, max: 4, chance: 1 }, { key: 'golden_apple', min: 1, max: 2, chance: .6 },
    { key: 'ender_pearl', min: 1, max: 2, chance: .4 },
  ],
};
