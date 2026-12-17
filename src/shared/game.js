// Wspólne dane i generator świata (używane przez frontend i backend).
export const SIZE = 250;
export const MAX_STACK = 64;
export const CHEST_SLOTS = 27;
export const WORLD_SEED = 20260607;
// Deterministyczny generator losowy (mulberry32): ten sam seed daje ten sam świat na froncie i backendzie.
export const seeded = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

export const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
/* ---------- Szum świata (deterministyczny, bezstanowy) ---------- */
const h2 = (ix, iy, seed) => {
  let n = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 2246822519)) | 0;
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
};
const smooth = t => t * t * (3 - 2 * t);
const noise2 = (x, y, seed = 0) => {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
  const a = h2(xi, yi, seed), b = h2(xi + 1, yi, seed), c = h2(xi, yi + 1, seed), d = h2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
// Wielooktawowy szum (fBm) w stylu terenu Minecrafta; wynik 0..1.
export const fbm = (x, y, oct = 4, seed = 0) => {
  let amp = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) { sum += noise2(x, y, seed + i * 131) * amp; norm += amp; amp *= .5; x *= 2.03; y *= 2.03; }
  return sum / norm;
};
const SEED_T = (WORLD_SEED % 100003) + 11, SEED_M = SEED_T + 7919, SEED_H = SEED_T + 15551, SEED_R = SEED_T + 31193;

// Góry: nieregularne masywy z poszarpanym brzegiem (szum + kotwice pasm), z dala od wsi i budowli.
const MOUNTAIN_ANCHORS = [[64, 20, 17], [198, 76, 21], [152, 198, 17]];
const inFlatZone = (x, y) => {
  if (x >= 40 && x <= 54 && y >= 13 && y <= 25) return true; // plac kopalni
  for (const v of VILLAGES) if (Math.hypot(x - v.x, y - v.y) < v.r + 7) return true;
  for (const s of BASE_STRUCTS) if (x >= s.x - 6 && x < s.x + s.w + 6 && y >= s.y - 6 && y < s.y + s.h + 6) return true;
  return false;
};
const mountainRaw = (x, y) => {
  let best = 0;
  for (const [cx, cy, r] of MOUNTAIN_ANCHORS) {
    const warp = (fbm(x * .07 + 3.1, y * .07 - 1.7, 3, SEED_H) - .5) * .45;
    const d = Math.hypot((x - cx) / r, (y - cy) / (r * .82)) + warp;
    if (1 - d > best) best = 1 - d;
  }
  return Math.max(best, (fbm(x * .032, y * .032, 4, SEED_H + 17) - .65) * 3);
};
// Tani test zasięgu pasm — odrzuca większość pól bez liczenia szumu.
const nearMount = (x, y) => MOUNTAIN_ANCHORS.some(([cx, cy, r]) => Math.abs(x - cx) < r * 1.5 && Math.abs(y - cy) < r * 1.5);
const inMount = (x, y) => nearMount(x, y) && !inFlatZone(x, y) && mountainRaw(x, y) > .06;

/* ---------- Biomy ---------- */
// Regiony z szumowo poszarpanymi granicami; wynik dodatni = wnętrze krainy.
const blob = (x, y, cx, cy, rx, ry, seed) =>
  Math.hypot((x - cx) / rx, (y - cy) / ry) + (fbm(x * .055 + 1.3, y * .055 + 4.1, 3, seed) - .5) * .38;
// Klimat liczony z szumu: temperatura i wilgotność jak w Minecraftcie.
export function climate(x, y) {
  const warp = (fbm(x * .02 + 9.2, y * .02 - 3.4, 2, SEED_R) - .5) * 10;
  const temp = fbm((x + warp) * .015 + 13.1, (y - warp) * .015 - 4.2, 3, SEED_T) * 2 - 1;
  const moist = fbm((x - warp) * .015 - 7.7, (y + warp) * .015 + 9.3, 3, SEED_M) * 2 - 1;
  return { temp, moist };
}
// Rzeka: naturalnie meandrująca wstęga z szumu (przecina drogę do kopalni na y≈19).
export const riverX = y => Math.round(25 + Math.sin(y * .045) * 4 + Math.sin(y * .021) * 3 + (fbm(y * .045 + 1.7, 2.3, 3, SEED_R + 9) - .5) * 10);
// Czysty test "czy to woda powierzchniowa" (rzeka + ocean) — używany przy rozstawianiu budynków,
// zanim istnieje cache kafli. Trzymać zsynchronizowane z computeTileAt.
export const riverMask = (x, y) => x <= 5 || (y > 140 && x <= 8) || Math.abs(x - riverX(y)) < 2;
/* ---------- Jeziora śródlądowe ---------- */
// Zagłębienia szumu tworzą jeziora (jak w MC). Wykluczone wokół wiosek, budowli i miejsc fabularnych,
// żeby nie zalewały NPC, skrzyń ani wejść.
const LAKE_SEED = SEED_R + 61;
const lakeScore = (x, y) => fbm(x * .042 + 7.3, y * .042 - 2.9, 4, LAKE_SEED);
const nearLandmark = (x, y) => {
  for (const v of VILLAGES) if (Math.hypot(x - v.x, y - v.y) < v.r + 10) return true;
  for (const s of BASE_STRUCTS) if (x >= s.x - 5 && x < s.x + s.w + 5 && y >= s.y - 5 && y < s.y + s.h + 5) return true;
  for (const p of LANDMARK_POINTS) if (Math.hypot(x - p[0], y - p[1]) < 9) return true;
  return false;
};
// Punkty fabularne zdefiniowane niżej w pliku — lista współrzędnych użyta tylko do wykluczeń jezior.
const LANDMARK_POINTS = [[108, 64], [12, 14], [47, 19], [86, 66], [118, 147], [206, 57], [168, 118], [58, 218], [62, 48]];
export const lakeAt = (x, y) => {
  if (x <= 12 || Math.abs(x - riverX(y)) <= 6) return false;
  if (lakeScore(x, y) <= .715) return false;
  if (nearLandmark(x, y)) return false;
  if (inMount(x, y)) return false;
  return true;
};
// Piaszczysty brzeg wokół jezior — jak plaże w Minecraftcie.
export const lakeShoreAt = (x, y) => {
  if (x <= 12 || Math.abs(x - riverX(y)) <= 6) return false;
  if (lakeScore(x, y) <= .675) return false;
  if (nearLandmark(x, y)) return false;
  if (inMount(x, y)) return false;
  return true;
};
export function biome(x, y) {
  // Krainy fabularne (wioski, świątynie, arena) mają stałe regiony z poszarpaną granicą.
  if (blob(x, y, 147, 183, 32, 35, SEED_R + 1) < 1) return 'jungle';
  if (blob(x, y, 206, 122, 26, 28, SEED_R + 2) < 1) return 'savanna';
  if (blob(x, y, 204, 190, 24, 28, SEED_R + 3) < 1) return 'cherry';
  if (x < 93 + (fbm(y * .05 + .7, 5.5, 3, SEED_R + 4) - .5) * 16 && y > 149 + (fbm(x * .05 + 2.9, 8.1, 3, SEED_R + 5) - .5) * 14) return 'snowy';
  if (blob(x, y, 48, 54, 28, 26, SEED_R + 6) < 1) return 'badlands';
  if (blob(x, y, 160, 40, 31, 29, SEED_R + 7) < 1) return 'desert';
  if (blob(x, y, 68, 110, 24, 22, SEED_R + 8) < 1) return 'swamp';
  if (x <= 11 || Math.abs(x - riverX(y)) <= 5) return 'beach';
  if (inMount(x, y)) return 'mountains';
  const { temp: t, moist: m } = climate(x, y);
  if (t > .34 && m < -.08) return 'desert';
  if (t > .34) return m > .28 ? 'jungle' : 'savanna';
  if (t > .2) return m > .25 ? 'jungle' : 'savanna';
  if (t < -.34) return m > .18 ? 'snowy' : 'forest';
  if (m > .3) return t > .05 ? 'swamp' : 'dark_forest';
  if (m > .08) return t < -.1 ? 'forest' : 'meadow';
  if (t < -.05) return 'forest';
  if (m > -.04) return 'meadow';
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
  { id: 'savanna', name: 'Złota Akacja', subtitle: 'Wioska na sawannie', x: 205, y: 120, r: 22, color: '#e8c860' },
  { id: 'jungle', name: 'Oaza Zaginiona', subtitle: 'Wioska w dżungli', x: 150, y: 180, r: 20, color: '#4ac86a' },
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
  if (isInterior(Number(x), Number(y))) { const b = interiorAt(Number(x), Number(y)); if (b) return { name: b.name.toUpperCase(), subtitle: 'WNĘTRZE BUDYNKU', color: '#e8c76a' }; }
  const ar = arenaAt(Number(x), Number(y));
  if (ar) return { name: ar.name.toUpperCase(), subtitle: 'ARENA WALK I POJEDYNKÓW', color: '#e8b070', arena: true };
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
  // Złota Akacja (sawanna)
  { t: 'house', id: 'savanna-hall', x: 199, y: 113, w: 6, h: 5 },
  { t: 'house', id: 'savanna-house', x: 210, y: 122, w: 4, h: 4 },
  { t: 'stall', x: 197, y: 118, w: 2, h: 2 },
  { t: 'torch', x: 205, y: 117, w: 1, h: 1 },
  { t: 'hay', x: 208, y: 128, w: 1, h: 1 },
  // Oaza Zaginiona (dżungla)
  { t: 'house', id: 'jungle-hall', x: 144, y: 173, w: 6, h: 5 },
  { t: 'house', id: 'jungle-house', x: 155, y: 182, w: 4, h: 4 },
  { t: 'stall', x: 142, y: 180, w: 2, h: 2 },
  { t: 'torch', x: 150, y: 178, w: 1, h: 1 },
  { t: 'farm', x: 158, y: 176, w: 3, h: 3 },
  // Samotne miejsca
  { t: 'ruin', id: 'ruin-1', x: 86, y: 66, w: 5, h: 4 },
  { t: 'tent', id: 'camp-1', x: 118, y: 147, w: 4, h: 3 },
  { t: 'lighthouse', id: 'light-1', x: 206, y: 57, w: 3, h: 6 },
  { t: 'shrine', id: 'shrine-1', x: 168, y: 118, w: 4, h: 4 },
  { t: 'tower', id: 'tower-1', x: 58, y: 218, w: 4, h: 4 },
  // Świątynie: pustynna, dżunglowa i śnieżna — pułapki kolcowe, strażnicy i relikty.
  { t: 'temple', id: 'temple-desert', x: 166, y: 52, w: 7, h: 6 },
  { t: 'temple', id: 'temple-jungle', x: 132, y: 204, w: 7, h: 6 },
  { t: 'temple', id: 'temple-snow', x: 34, y: 212, w: 7, h: 6 },
  // Arena Koloseum: otwarta arena na badlandach, poza kopalnią — bossowie i pojedynki.
  { t: 'arena', id: 'arena-1', x: 56, y: 44, w: 13, h: 11 },
];
export const TEMPLES = [
  { id: 'temple-desert', name: 'Świątynia Piasków', biome: 'desert', x: 166, y: 52, w: 7, h: 6, door: { x: 169, y: 57 }, chest: { x: 169, y: 54 }, traps: [{ x: 168, y: 55 }, { x: 170, y: 55 }], relic: 'desert_relic', mobs: [{ id: 't-desert-1', type: 'husk' }, { id: 't-desert-2', type: 'skeleton' }] },
  { id: 'temple-jungle', name: 'Świątynia Dżungli', biome: 'jungle', x: 132, y: 204, w: 7, h: 6, door: { x: 135, y: 209 }, chest: { x: 134, y: 206 }, traps: [{ x: 133, y: 208 }, { x: 135, y: 208 }], relic: 'jungle_relic', mobs: [{ id: 't-jungle-1', type: 'spider' }, { id: 't-jungle-2', type: 'witch' }] },
  { id: 'temple-snow', name: 'Świątynia Mrozu', biome: 'snowy', x: 34, y: 212, w: 7, h: 6, door: { x: 37, y: 217 }, chest: { x: 36, y: 214 }, traps: [{ x: 35, y: 216 }, { x: 37, y: 216 }], relic: 'snow_relic', mobs: [{ id: 't-snow-1', type: 'skeleton' }, { id: 't-snow-2', type: 'zombie' }] },
];
export const TEMPLE_TRAPS = new Set(TEMPLES.flatMap(t => t.traps.map(p => p.x + ',' + p.y)));
export const templeAt = (x, y) => TEMPLES.find(t => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h) || null;
/* ---------- Arena (Koloseum Piasków): walki z bossami i pojedynki poza kopalnią ---------- */
// Arena to otwarta budowla na badlandach: mury, brama od południa i czysty piasek wewnątrz.
// Fale bossów startuje serwer (per gracz), a PvP przenosi walczących na środek areny.
export const ARENAS = [
  { id: 'arena-1', name: 'Koloseum Piasków', x: 56, y: 44, w: 13, h: 11, door: { x: 62, y: 54 }, center: { x: 62, y: 48 }, spawn: { x: 62, y: 51 } },
];
export const arenaAt = (x, y) => ARENAS.find(a => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h) || null;
export const ARENA = ARENAS[0];
export const ARENA_GATE = ARENA.door;
export const ARENA_CENTER = ARENA.center;
export const ARENA_SPAWN = ARENA.spawn;
export const ARENA_EXIT = { x: ARENA.door.x, y: ARENA.door.y + 2 };
export const ARENA_ENTER_RADIUS = 4;
export const ARENA_ROUND_MS = 8 * 60_000;
export const ARENA_COOLDOWN_MS = 4 * 60_000;
export const ARENA_WAVES = [
  { types: ['husk', 'husk', 'skeleton'] },
  { types: ['ravager'] },
  { types: ['arena_champion'] },
];
export const ARENA_REWARD = { mcoins: 12, xp: 120 };
export const ARENA_CLEAR_ITEMS = { champion_token: 1 };
export const isArenaTile = t => typeof t === 'string' && t.startsWith('arena');
export const arenaSpawnPoint = (i, n) => {
  const ang = (Math.PI * 2 * i) / Math.max(1, n) + .6;
  return { x: ARENA_CENTER.x + Math.round(Math.cos(ang) * 3), y: ARENA_CENTER.y + Math.round(Math.sin(ang) * 2) };
};
// Walka na arenie: każda fala ma własną nazwę i mnożnik nagrody; trzecia fala to mistrz koloseum.
export const ARENA_WAVE_NAMES = ['Fala I · Piaskowe cienie', 'Fala II · Rozjuszony ravager', 'Fala III · Mistrz Koloseum'];
export const ARENA_WAVE_BONUS = [0, 4, 8];
export const arenaWaveTypes = round => {
  const idx = Math.max(0, Math.min(ARENA_WAVES.length - 1, Math.floor(Number(round) || 1) - 1));
  return (ARENA_WAVES[idx] || ARENA_WAVES[0]).types;
};
export const arenaMobId = (uid, round, i) => 'arena-' + String(uid === undefined || uid === null ? 'x' : uid).slice(0, 8) + '-' + (Number(round) || 1) + '-' + (Number(i) || 0);
export const isArenaMobId = id => typeof id === 'string' && id.startsWith('arena-');
export const arenaMobOwner = id => isArenaMobId(id) ? String(id).slice(6).split('-')[0] : null;
/* Wyspy zachodniego oceanu — cel wypraw łódką. */
export const ISLANDS = [
  { x: 3, y: 80, r: 1 }, { x: 3, y: 120, r: 2 }, { x: 5, y: 165, r: 2 }, { x: 6, y: 190, r: 3 },
];
export const islandAt = (x, y) => {
  for (const i of ISLANDS) { const d = Math.hypot(x - i.x, y - i.y); if (d <= i.r) return d >= i.r - .6 ? 'sand' : 'grass'; }
  return null;
};
export const isWaterTile = (x, y) => tileAt(x, y) === 'water';
// Losowe (ale deterministyczne wg WORLD_SEED) przesunięcie budynków w obrębie wsi; domy nie nakładają się na siebie,
// nie stoją w wodzie i nie wchodzą na zarezerwowane pola.
const jitterStructs = () => {
  const rnd = seeded(WORLD_SEED), placed = [];
  const overlaps = (a, b, pad = 2) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
  const reserved = s => s.t === 'mine' || s.t === 'farm' || !['house', 'stall', 'torch', 'hay'].includes(s.t) || s.id === 'mayor';
  // Budynek nie może stać w rzece/oceanie ani na ich brzegach.
  const wetBox = c => {
    for (let y = c.y - 1; y <= c.y + c.h; y++) for (let x = c.x - 1; x <= c.x + c.w; x++) if (riverMask(x, y)) return true;
    return false;
  };
  return BASE_STRUCTS.map(s => {
    if (reserved(s)) { placed.push(s); return s; }
    let best = s;
    for (let i = 0; i < 24; i++) {
      const c = { ...s, x: s.x + Math.round((rnd() - .5) * 10), y: s.y + Math.round((rnd() - .5) * 8) };
      if (c.x < 30 && c.x > 5 && c.y > 17 && c.y < 22) continue;
      if (wetBox(c)) continue;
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
// Wysokość gór: gładki szum + odległość od kotwic pasm. Wyżej = ciemniejsze piętro.
export const mountainLevel = (x, y) => {
  if (!inMount(x, y)) return 0;
  if (x >= 42 && x <= 52 && y >= 15 && y <= 23) return 1; // równy plac u stóp klifu
  const h = mountainRaw(x, y) * .72 + fbm(x * .06 + 5.5, y * .06 + 2.2, 4, SEED_H + 41) * .42;
  return h < .38 ? 1 : h < .5 ? 2 : h < .62 ? 3 : 4;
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
export const isRiver = (x, y) => Math.abs(x - riverX(y)) <= 2;

export const PLACES = shiftWithStructs([
  { id: 'mine', name: 'Kopalnia Głębin', x: 46, y: 19, kind: 'mine', color: '#ffcf7a' },
  { id: 'ruin-1', name: 'Stare Ruiny', x: 88, y: 68, kind: 'ruin', color: '#b8b8c0' },
  { id: 'camp-1', name: 'Obóz Wędrowców', x: 120, y: 149, kind: 'camp', color: '#e8b070' },
  { id: 'light-1', name: 'Latarnia Morska', x: 207, y: 60, kind: 'lighthouse', color: '#ffe08a' },
  { id: 'shrine-1', name: 'Kapliczka Świtu', x: 170, y: 120, kind: 'shrine', color: '#b7e8ff' },
  { id: 'tower-1', name: 'Wieża Maga Azura', x: 60, y: 220, kind: 'tower', color: '#c9a0ff' },
  { id: 'glade', name: 'Polana Joniczki', x: 108, y: 64, kind: 'glade', color: '#ffb7e8' },
  { id: 'arena-1', name: 'Koloseum Piasków', x: 62, y: 54, kind: 'arena', color: '#e8b070' },
]);

/* ---------- Kopalnia: osobny, proceduralny poziom pod ziemią ---------- */
// Współrzędne kopalni są przesunięte o MINE_OFFSET, dzięki czemu cały świat
// (frontend i backend) może dalej używać jednego układu x,y.
export const MINE_OFFSET = 10000;
export const CRYPT_GATE = { x: MINE_OFFSET + 28, y: MINE_OFFSET + 13 };
// Druga brama: wejście do komnaty bossa, otwierana kluczem (po krypcie).
export const BOSS_GATE = { x: MINE_OFFSET + 28, y: MINE_OFFSET + 12 };
export const isBossGate = (x, y) => Number(x) === BOSS_GATE.x && Number(y) === BOSS_GATE.y;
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
const tileCache = new Map();
export function tileAt(x, y) {
  const k = x + ',' + y;
  const hit = tileCache.get(k);
  if (hit !== undefined) return hit;
  const v = computeTileAt(x, y);
  if (tileCache.size > 120000) tileCache.clear();
  tileCache.set(k, v);
  return v;
}
function computeTileAt(x, y) {
  if (Number(x) >= 20000 && Number(y) < 10000) return interiorTileAt(x, y);
  if (isMine(x, y)) return mineTileAt(x, y);
  if (Math.abs(y - 19) < 1 && x > 10 && x < 44) return 'path'; // droga + most do kopalni
  // Ścieżki w wioskach (krzyż na środku) — nad rzeką tworzą mosty, ale nie wchodzą w ocean.
  for (const v of VILLAGES) {
    const dx = Math.abs(x - v.x), dy = Math.abs(y - v.y);
    if (dx <= v.r && dy <= v.r && (dx <= 1 || dy <= 1) && x >= 10) return 'path';
  }
  const rx = riverX(y);
  if (Math.abs(x - rx) < 2) return 'water';
  if (Math.abs(x - rx) === 2) return 'bank';
  if (lakeAt(x, y)) return 'water';
  if (lakeShoreAt(x, y)) return 'sand';
  const isl = islandAt(x, y);
  if (isl) return isl;
  // Zachodnie wybrzeże: ocean (na południu szerszy — trasa łódką do wysp)
  if (x <= 5 || (y > 140 && x <= 8)) return 'water';
  if (x <= 7 || (y > 140 && x <= 10)) return 'sand';
  const s = STRUCTS.find(s => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
  if (s && s.t === 'temple') {
    const lx = x - s.x, ly = y - s.y;
    if (lx === Math.floor(s.w / 2) && ly === s.h - 1) return 'templedoor';
    if (lx === 0 || ly === 0 || lx === s.w - 1 || ly === s.h - 1) return 'templewall';
    if (TEMPLE_TRAPS.has(x + ',' + y)) return 'templetrap';
    return 'templefloor';
  }
  if (s && ['house', 'farm', 'mine'].includes(s.t)) return s.t === 'farm' ? 'farm' : s.t === 'mine' ? 'mineentry' : 'house';
  if (s && s.t === 'arena') {
    const lx = x - s.x, ly = y - s.y;
    if (lx === 0 || ly === 0 || lx === s.w - 1 || ly === s.h - 1) {
      const isDoor = lx === Math.floor(s.w / 2) && ly === s.h - 1;
      return isDoor ? 'arenadoor' : 'arenawall';
    }
    return 'arenafloor';
  }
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
const resCache = new Map();
export function resourceAt(x, y) {
  const k = x + ',' + y;
  const hit = resCache.get(k);
  if (hit !== undefined) return hit;
  const v = computeResourceAt(x, y);
  if (resCache.size > 60000) resCache.clear();
  resCache.set(k, v);
  return v;
}
function computeResourceAt(x, y) {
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
    return r > (b === 'forest' || b === 'dark_forest' ? .86 : .94) ? 'tree' : null;
  }
  if (t === 'snow') return r > .86 ? 'tree' : null;
  if (t === 'cherry') return r > .82 ? 'tree' : null;
  if (t === 'savanna') return r > .93 ? 'tree' : null;
  if (t === 'swamp') return r > .9 ? 'tree' : null;
  if (t === 'sand' && b === 'desert' && r > .985) return 'cactus';
  if (b === 'desert' && (t === 'sand') && r > .96) return 'cactus';
  if ((t === 'bank') && r > .9) return 'sugar_cane';
  if (t === 'water') return r > .55 ? 'lily' : null;
  if (b === 'swamp' && r > .93) return 'lily';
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
  const bad = (x, y) => ['house', 'water', 'bank', 'minewall', 'mineentry', 'farm', 'arenawall', 'arenadoor', 'arenafloor', 'templewall', 'templedoor', 'templefloor'].includes(tileAt(x, y)) || !!resourceAt(x, y);
  if (!bad(o.x, o.y)) return o;
  for (let r = 1; r <= 5; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    if (!bad(o.x + dx, o.y + dy)) return { ...o, x: o.x + dx, y: o.y + dy };
  }
  return o;
});
export const NPCS = nudgeFree(shiftWithStructs([
  { id: 'mayor', name: 'Burmistrz Alfred', x: 11, y: 13, color: '#6b3fa0', say: 'Witaj, wędrowcze! Nasza wioska potrzebuje pomocnej ręki.', trader: true },
  { id: 'smith', name: 'Kowal Brom', x: 15, y: 13, color: '#5a4632', apron: '#1f1f1f', say: 'Dobra stal wymaga dobrego kamienia i żelaza.', trader: true },
  { id: 'miner', name: 'Górnik Gruby', x: 42, y: 19, color: '#8b5a2b', hat: 'helmet', say: 'Kopalnia na wschodzie kryje skarby. Im głębiej, tym lepsze rudy.' },
  { id: 'guard', name: 'Strażnik Mira', x: 18, y: 17, color: '#3f5a8a', hat: 'helmet', say: 'W kopalni roi się od potworów. Zabierz broń i nie daj się otoczyć.' },
  { id: 'innkeeper', name: 'Karczmarz Olek', x: 19, y: 24, color: '#8a4a2b', apron: '#d9d2c0', say: 'Odpocznij, zjedz jabłko i posłuchaj plotek z kopalni.' },
  { id: 'farmer', name: 'Gospodarz Jan', x: 17, y: 12, color: '#6b8a3a', hat: 'straw', say: 'Na moim polu rośnie pszenica i dynie. Chcesz pomóc?' },
  { id: 'fisher', name: 'Rybak Tymek', x: 21, y: 22, color: '#3f7a8a', say: 'W rzece pływają ryby, a wieczorem nad wodą tańczą świetliki.' },
  // Piaskowa Ostoja
  { id: 'desert-elder', name: 'Starzec Sahir', x: 147, y: 40, color: '#a86a2b', hat: 'straw', say: 'Piasek pamięta każdą karawanę. Rozgość się, wędrowcze.' },
  { id: 'desert-trader', name: 'Kupiec Zafira', x: 154, y: 46, color: '#b04a7a', apron: '#e8c76a', say: 'Szmaragdy, przyprawy, dywany… wszystko na sprzedaż!', trader: true },
  { id: 'desert-guard', name: 'Strażniczka Naila', x: 141, y: 40, color: '#8a5a2b', hat: 'helmet', say: 'Ruiny na północy strzegą starego skarbu. Uważaj na pułapki.' },
  // Mroźna Przystań
  { id: 'snow-hunter', name: 'Myśliwy Borys', x: 58, y: 178, color: '#5a6a8a', hat: 'helmet', say: 'Śnieg skrzypi pod butami, a wilki krążą po lesie. Bądź czujny.', trader: true },
  { id: 'snow-smith', name: 'Kowalka Inga', x: 66, y: 177, color: '#7a5a3a', apron: '#2f2f2f', say: 'Zimne żelazo kuje się najlepiej. Przynieś mi trochę rudy.', trader: true },
  // Wiśniowy Zakątek
  { id: 'cherry-artist', name: 'Artystka Hana', x: 199, y: 190, color: '#c45a8a', say: 'Maluję płatki wiśni, zanim wiatr je porwie. Zostań na chwilę.', trader: true },
  { id: 'cherry-monk', name: 'Mnich Kaito', x: 205, y: 185, color: '#8a6a9a', say: 'Spokój to najcenniejszy skarb. Medytuj przy kapliczce.' },
  // Bagienna Grota
  { id: 'swamp-witch', name: 'Wiedźma Mokra', x: 68, y: 108, color: '#4a6a3a', hat: 'straw', say: 'Bagna dają mi zioła i sekrety. Czego szukasz, robaczku?', trader: true },
  { id: 'swamp-hermit', name: 'Pustelnik Bartek', x: 61, y: 112, color: '#5a4a2b', say: 'Żaby mówią mi więcej niż ludzie. Dziś ostrzegają przed ogniem.' },
  // Samotne miejsca
  { id: 'mage', name: 'Mag Azur', x: 60, y: 222, color: '#4a3a8a', say: 'Wieża pamięta czasy, gdy gwiazdy były bliżej. Weź, co znajdziesz.' },
  { id: 'pilgrim', name: 'Pielgrzymka Ola', x: 170, y: 117, color: '#8a7a4a', say: 'Kapliczka świeci nocą. Mówią, że spełnia jedno życzenie.' },
  { id: 'joniczka', name: 'Joniczka', x: 108, y: 64, color: '#7a4a9a', skin: 'Joniczka', say: 'Cześć! Na mojej polanie rosną najlepsze kwiaty w okolicy. Pomożesz mi je zebrać?' },
  // Arena Koloseum: mistrz areny stoi przed bramą i pilnuje walk.
  { id: 'arena-master', name: 'Mistrz Kirus', x: 62, y: 57, color: '#8a3a2a', apron: '#e8c76a', say: 'Koloseum Piasków czeka. Fale potworów, mistrz areny i pojedynki — wchodzisz?' },
  // Złota Akacja
  { id: 'savanna-elder', name: 'Starszy Juma', x: 203, y: 119, color: '#8a6a2b', hat: 'straw', say: 'Sawanna jest sucha, ale akacja daje cień i drewno. Witaj!' },
  { id: 'savanna-trader', name: 'Kupiec Amina', x: 209, y: 124, color: '#c45a3a', apron: '#e8c76a', say: 'Trzcina, dynie, miód — wszystko co sawanna ma najlepszego.', trader: true },
  // Oaza Zaginiona
  { id: 'jungle-elder', name: 'Mądra Liana', x: 148, y: 177, color: '#2f7a4a', say: 'Dżungla jest gęsta i wilgotna, ale oaza jest spokojna.' },
  { id: 'jungle-trader', name: 'Zielarz Kuba', x: 154, y: 184, color: '#4a8a3a', hat: 'straw', say: 'Arbuzy, lilie, trzcina. Dżungla rośnie szybko, jeśli umiesz słuchać.', trader: true },
]));

export const ITEMS = {
  'block-dirt': ['Ziemia', 'common'], 'block-stone': ['Kamień', 'common'], 'block-wood': ['Deski dębowe', 'uncommon'],
  stick: ['Patyk', 'common'], coal: ['Węgiel', 'common'], iron_ore: ['Ruda żelaza', 'uncommon'], gold_ore: ['Ruda złota', 'rare'],
  emerald_ore: ['Ruda szmaragdu', 'rare'],
  iron_ingot: ['Sztabka żelaza', 'uncommon'], gold_ingot: ['Sztabka złota', 'rare'], diamond: ['Diament', 'epic'],
  torch: ['Pochodnia', 'common'], crafting_table: ['Stół rzemieślniczy', 'uncommon'], bed: ['Łóżko', 'uncommon'], apple: ['Jabłko', 'common'], bread: ['Chleb', 'common'], chest: ['Skrzynia', 'uncommon'], water: ['Woda', 'common'],
  wooden_pickaxe: ['Drewniany kilof', 'common'], stone_pickaxe: ['Kamienny kilof', 'uncommon'], iron_pickaxe: ['Żelazny kilof', 'rare'],
  diamond_pickaxe: ['Diamentowy kilof', 'epic'], wooden_sword: ['Drewniany miecz', 'common'], stone_sword: ['Kamienny miecz', 'uncommon'],
  iron_sword: ['Żelazny miecz', 'rare'], diamond_sword: ['Diamentowy miecz', 'epic'],
  bow: ['Łuk', 'rare'], shield: ['Tarcza', 'uncommon'],
  mithril_pickaxe: ['Mithrilowy kilof', 'epic'], mithril_sword: ['Mithrilowy miecz', 'epic'],
  mithril_helmet: ['Mithrilowy hełm', 'epic'], mithril_chestplate: ['Mithrilowy napierśnik', 'epic'],
  mithril_leggings: ['Mithrilowe spodnie', 'epic'], mithril_boots: ['Mithrilowe buty', 'epic'],
  frost_shard: ['Odłamek mrozu', 'epic'],
  bone: ['Kość', 'common'], string: ['Nić', 'common'], gunpowder: ['Proch strzelniczy', 'uncommon'],
  slime_ball: ['Kula szlamu', 'common'], rotten_flesh: ['Zgniłe mięso', 'common'], leather: ['Skóra', 'uncommon'],
  emerald: ['Szmaragd', 'rare'], golden_apple: ['Złote jabłko', 'epic'], arrow: ['Strzała', 'common'],
  map: ['Mapa świata', 'rare'], ender_pearl: ['Perła endermana', 'rare'], magma_cream: ['Krem magmy', 'uncommon'],
  glowstone_dust: ['Pył światła', 'uncommon'], relic: ['Relikt przodków', 'epic'], recipe_book: ['Księga receptur', 'rare'],
  flower: ['Kwiat', 'common'], alchemy_table: ['Stół alchemiczny', 'rare'], potion_heal: ['Mikstura leczenia', 'uncommon'], potion_speed: ['Mikstura szybkości', 'uncommon'],
  furnace: ['Piec', 'uncommon'], anvil: ['Kowadło', 'rare'], enchanting_table: ['Stół zaklęć', 'epic'], leather_helmet: ['Skórzany hełm', 'common'], leather_chestplate: ['Skórzany napierśnik', 'common'],
  leather_leggings: ['Skórzane spodnie', 'common'], leather_boots: ['Skórzane buty', 'common'],
  iron_helmet: ['Żelazny hełm', 'uncommon'], iron_chestplate: ['Żelazny napierśnik', 'uncommon'],
  iron_leggings: ['Żelazne spodnie', 'uncommon'], iron_boots: ['Żelazne buty', 'uncommon'],
  wheat_seeds: ['Nasiona pszenicy', 'common'], crypt_key: ['Klucz do krypty', 'rare'], boss_key: ['Klucz do komnaty bossa', 'epic'], fishing_rod: ['W\u0119dka', 'common'], cod: ['Surowy dorsz', 'common'], salmon: ['\u0141oso\u015B', 'uncommon'], tropical_fish: ['Ryba tropikalna', 'rare'],
  sand: ['Piasek', 'common'], gravel: ['Żwir', 'common'], cobblestone: ['Bruk', 'common'], wheat: ['Pszenica', 'common'],
  charcoal: ['Jak w Minecraft — węgiel drzewny', 'common'], sugar: ['Cukier', 'common'], sugar_cane: ['Trzcina cukrowa', 'common'], cactus: ['Kaktus', 'uncommon'], lily: ['Lilia wodna', 'common'],
  pumpkin: ['Dynia', 'common'], melon: ['Arbuz', 'common'], carrot: ['Marchewka', 'common'], potato: ['Ziemniak', 'common'], beetroot: ['Burak', 'common'],
  egg: ['Jajko', 'common'], feather: ['Pióro', 'common'], honeycomb: ['Plaster miodu', 'rare'],
  cooked_cod: ['Pieczony dorsz', 'common'], cooked_salmon: ['Pieczony łosoś', 'uncommon'],
  paper: ['Papier', 'common'], book: ['Książka', 'uncommon'], cake: ['Tort', 'rare'], cookie: ['Ciastko', 'common'],
  snowball: ['Śnieżka', 'common'], slime_block: ['Blok szlamu', 'rare'], target_block: ['Blok tarczy', 'rare'],
  experience_bottle: ['Butelka doświadczenia', 'rare'],
  raw_beef: ['Surowa wołowina', 'common'], cooked_beef: ['Pieczona wołowina', 'uncommon'], raw_pork: ['Surowa wieprzowina', 'common'], cooked_pork: ['Pieczona wieprzowina', 'uncommon'],
  raw_chicken: ['Surowe mięso z kurczaka', 'common'], cooked_chicken: ['Pieczony kurczak', 'uncommon'], mutton: ['Surowa baranina', 'common'], cooked_mutton: ['Pieczona baranina', 'uncommon'],
  wool: ['Wełna', 'common'], milk_bucket: ['Wiadro mleka', 'uncommon'], bucket: ['Wiadro', 'common'], water_bucket: ['Wiadro wody', 'common'], lava_bucket: ['Wiadro lawy', 'common'],
  honey_bottle: ['Miód', 'common'], bone_meal: ['Mączka kostna', 'common'], composter: ['Kompostownik', 'uncommon'],
  saddle: ['Siodło', 'uncommon'], boat: ['Łódka', 'common'], oak_sign: ['Dębowa tablica', 'uncommon'], label: ['Kartka z nazwą', 'uncommon'], item_frame: ['Ramka na przedmiot', 'uncommon'],
  carrot_seeds: ['Nasiona marchwi', 'common'], potato_seeds: ['Sadzeniak ziemniaka', 'common'], beetroot_seeds: ['Nasiona buraka', 'common'], melon_seeds: ['Pestki arbuza', 'common'], pumpkin_seeds: ['Pestki dyni', 'common'],
  temple_key: ['Klucz świątyni', 'epic'], desert_relic: ['Relikt Piasków', 'epic'], jungle_relic: ['Relikt Dżungli', 'epic'], snow_relic: ['Relikt Mrozu', 'epic'], wolf_collar: ['Obroża wilka', 'rare'], dog_tag: ['Obroża', 'rare'], champion_token: ['Żeton Mistrza', 'epic'],
};
// Twardość kopania w sekundach (baza jak w Minecrafcie, skala RPG).
export const HARDNESS = { grass: 0.55, flower: 0.2, path: 0.6, sand: 0.4, farm: 0.5, snow: 0.5, cave: 1.1, bank: 0.55 };
export const RESOURCE_HARDNESS = { flower: 0.2, tree: 1.4, stone: 1.1, coal_ore: 1.3, iron_ore: 1.6, gold_ore: 1.9, emerald_ore: 2.1, diamond_ore: 2.4, sugar_cane: 0.2, cactus: 0.5, lily: 0.2, pumpkin: 0.7, melon: 0.7, carrot: 0.3, potato: 0.3, beetroot: 0.3 };
export const BLOCK_HARDNESS = { furnace: 1.4, 'block-dirt': 0.5, 'block-stone': 1.1, 'block-wood': 1.0, torch: 0.15, crafting_table: 1.0, bed: 0.35, anvil: 2.2, enchanting_table: 2.0, alchemy_table: 1.0, chest: 0.8, composter: 0.8 };
// MCOIN to rzadka waluta premium: skup u handlarzy płaci grosze, a większe
// sumy daje tylko kopalnia (głębokie rudy) i zadania fabularne.
export const SELL_PRICE = {
  'block-dirt': 1, 'block-stone': 1, 'block-wood': 1, cobblestone: 1, sand: 1, gravel: 1, wheat: 1, wheat_seeds: 1,
  bread: 2, apple: 1, coal: 1, stick: 1, iron_ore: 4, gold_ore: 9, diamond: 30, emerald: 26,
  iron_ingot: 7, gold_ingot: 14, bone: 1, string: 1, leather: 3, rotten_flesh: 1, gunpowder: 3,
  slime_ball: 1, arrow: 1, ender_pearl: 14, magma_cream: 6, glowstone_dust: 6, flower: 1, torch: 1,
  potion_heal: 16, potion_speed: 20, leather_helmet: 8, leather_chestplate: 12, leather_leggings: 10, leather_boots: 7,
  iron_helmet: 20, iron_chestplate: 30, iron_leggings: 25, iron_boots: 17,
  bow: 20, shield: 16, anvil: 30, enchanting_table: 80, mithril_pickaxe: 120, mithril_sword: 140, mithril_helmet: 90, mithril_chestplate: 160, mithril_leggings: 140, mithril_boots: 80, frost_shard: 70,
  emerald_ore: 20, chest: 12, cod: 2, salmon: 3, tropical_fish: 5, charcoal: 1, sugar: 2, sugar_cane: 1, cactus: 2, lily: 1,
  pumpkin: 3, melon: 3, carrot: 2, potato: 2, beetroot: 2,
  egg: 2, feather: 2, honeycomb: 12, cooked_cod: 5, cooked_salmon: 7, paper: 1, book: 4, cake: 25, cookie: 3, snowball: 1, slime_block: 14, target_block: 10, experience_bottle: 15,
  raw_beef: 2, cooked_beef: 6, raw_pork: 2, cooked_pork: 6, raw_chicken: 2, cooked_chicken: 6, mutton: 2, cooked_mutton: 6, wool: 1, milk_bucket: 4, bucket: 4, water_bucket: 5, lava_bucket: 7,
  boat: 10, oak_sign: 3, label: 4, item_frame: 3, carrot_seeds: 1, potato_seeds: 1, beetroot_seeds: 1, melon_seeds: 1, pumpkin_seeds: 1,
  honey_bottle: 3, bone_meal: 2, composter: 6,
  temple_key: 20, desert_relic: 90, jungle_relic: 90, snow_relic: 90, wolf_collar: 10, dog_tag: 10, champion_token: 60,
};
export const RARITY_PRICE = { common: 1, uncommon: 2, rare: 6, epic: 18 };
export const CROP_GROW_MS = 30000;
export const CROPS = {
  wheat: { seed: 'wheat_seeds', grow: CROP_GROW_MS, out: { wheat: 2, wheat_seeds: 1 } },
  carrot: { seed: 'carrot_seeds', grow: 36000, out: { carrot: 2, carrot_seeds: 1 } },
  potato: { seed: 'potato_seeds', grow: 36000, out: { potato: 2, potato_seeds: 1 } },
  beetroot: { seed: 'beetroot_seeds', grow: 42000, out: { beetroot: 2, beetroot_seeds: 1 } },
  pumpkin: { seed: 'pumpkin_seeds', grow: 60000, out: { pumpkin: 2 } },
  melon: { seed: 'melon_seeds', grow: 60000, out: { melon: 2 } },
};
export const cropDef = k => CROPS[k] || CROPS.wheat;
/* Podlewanie: mokra gleba (wiadro wody lub deszcz/śnieg) przyspiesza wzrost, a przy bezdeszczowej
   pogodzie ziemia wysycha po CROP_WET_MS. Stałe wspólne dla serwera i klienta. */
export const CROP_WET_MULT = .65;
export const CROP_WET_MS = 180000;
export const cropWetUntil = (weatherKind, now = Date.now()) => now + (weatherKind === 'rain' || weatherKind === 'snow' ? CROP_WET_MS * 2 : CROP_WET_MS);
export const cropIsWet = (c, now = Date.now()) => !!(c && c.wetUntil && c.wetUntil > now);
export const cropEffectiveGrow = (c, now = Date.now(), skills = null, weatherKind = 'clear') => {
  const def = cropDef(c && c.crop);
  let g = def.grow / Math.max(.5, skillEffects(skills).grow);
  const wet = cropIsWet(c, now) || !!(c && c.wateredAt) || weatherKind === 'rain' || weatherKind === 'snow';
  if (wet) g *= CROP_WET_MULT;
  return g;
};
export const cropIsRipe = (c, now = Date.now(), skills = null, weatherKind = 'clear') =>
  !!c && (now - (c.t || 0)) >= cropEffectiveGrow(c, now, skills, weatherKind);
export const BONE_MEAL_BOOST = .35;
/* Jeden zegar świata i pogoda — deterministyczne z czasu serwera, wspólne dla wszystkich. */
export const DAY_MS = 1440000;
let worldSkewMs = 0;
export const setWorldSkew = v => { worldSkewMs = Number.isFinite(Number(v)) ? Number(v) : 0; };
export const getWorldSkew = () => worldSkewMs;
export const worldClock = (now = Date.now()) => { const ms = (Number(now) || 0) + worldSkewMs; const t = ms / DAY_MS % 1; return { t: t < 0 ? t + 1 : t, day: Math.floor(ms / DAY_MS) }; };
export const isNightAt = (now = Date.now()) => { const t = worldClock(now).t; return t > .26 && t < .74; };
export const weatherAt = (now = Date.now()) => {
  const seed = Math.floor((Number(now) || 0) / 240000);
  const r = hash(seed * 31 + 7, seed * 17 + 3);
  const k = r < .5 ? 'clear' : r < .78 ? 'rain' : 'snow';
  return { kind: k, until: (seed + 1) * 240000, intensity: k === 'clear' ? 0 : 1 };
};
export const ARMOR = {
  leather_helmet: { slot: 'helmet', points: 1 }, leather_chestplate: { slot: 'chest', points: 3 }, leather_leggings: { slot: 'legs', points: 2 }, leather_boots: { slot: 'boots', points: 1 },
  iron_helmet: { slot: 'helmet', points: 2 }, iron_chestplate: { slot: 'chest', points: 6 }, iron_leggings: { slot: 'legs', points: 5 }, iron_boots: { slot: 'boots', points: 2 },
  mithril_helmet: { slot: 'helmet', points: 4 }, mithril_chestplate: { slot: 'chest', points: 9 }, mithril_leggings: { slot: 'legs', points: 8 }, mithril_boots: { slot: 'boots', points: 4 },
};
export const ARMOR_SLOTS = ['helmet', 'chest', 'legs', 'boots'];
export const SKILL_MAX = 20;
export const SKILL_TREES = {
  miner: { name: 'G\u00F3rnik', desc: '+3% szybko\u015Bci kopania za poziom' },
  warrior: { name: 'Wojownik', desc: '+1 obra\u017Ce\u0144 i +2 HP za poziom' },
  farmer: { name: 'Rolnik', desc: '+3% wzrostu upraw i +2% cen sprzeda\u017Cy' },
};
export const skillEffects = s => {
  const miner = Math.min(SKILL_MAX, Math.max(0, Number(s?.miner) || 0));
  const warrior = Math.min(SKILL_MAX, Math.max(0, Number(s?.warrior) || 0));
  const farmer = Math.min(SKILL_MAX, Math.max(0, Number(s?.farmer) || 0));
  return { miner, warrior, farmer, mine: 1 + .03 * miner, dmg: warrior, hp: 2 * warrior, grow: 1 + .03 * farmer, sell: 1 + .02 * farmer };
};
// Krzywa XP: łączne XP potrzebne na poziom L rośnie kwadratowo; kolejny poziom to 100 + 40·(L-1) XP.
export const MAX_LEVEL = 60;
export const xpForLevel = level => {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(level) || 1)));
  const n = l - 1;
  return 80 * n + 20 * n * n;
};
export const levelFromXp = xp => {
  const x = Math.max(0, Math.floor(Number(xp) || 0));
  let l = 1;
  while (l < MAX_LEVEL && x >= xpForLevel(l + 1)) l++;
  return l;
};
export const xpProgress = xp => {
  const level = levelFromXp(xp);
  const base = xpForLevel(level), next = xpForLevel(level + 1);
  return { level, into: Math.max(0, Math.floor(Number(xp) || 0) - base), need: Math.max(1, next - base), max: level >= MAX_LEVEL };
};
export const levelStats = level => {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(level) || 1)));
  return { maxHp: 100 + 5 * (l - 1), dmg: Math.min(15, .5 * (l - 1)), mine: 1 + .03 * (l - 1) };
};
/* Serwerowa kontrola gracza: maks. prędkość (kratki/s, z luzem na lag/mikstury),
   przeskok między strefami (łóżko/kopalnia/wnętrze) traktowany jako teleport. */
export const PLAYER_SPEED_MAX = 16;
export const PLAYER_TELEPORT_TILES = 250;
export const playerMaxHp = (level, skills) => levelStats(level).maxHp + skillEffects(skills).hp;
export const DURABILITY = { wooden_pickaxe: 59, stone_pickaxe: 131, iron_pickaxe: 250, diamond_pickaxe: 1561, wooden_sword: 59, stone_sword: 131, iron_sword: 250, diamond_sword: 1561, mithril_pickaxe: 2200, mithril_sword: 2200, bow: 384, shield: 336 };
export const SMELT = { iron_ore: 'iron_ingot', gold_ore: 'gold_ingot', cobblestone: 'block-stone', cod: 'cooked_cod', salmon: 'cooked_salmon', 'block-wood': 'charcoal', raw_beef: 'cooked_beef', raw_pork: 'cooked_pork', raw_chicken: 'cooked_chicken', mutton: 'cooked_mutton' };
export const SMELT_MS = 3000;
export const BREW_MS = 5000;
export const FUEL_POWER = { coal: 4, charcoal: 4 };
export const TOOL_POWER = { wooden_pickaxe: 1.6, stone_pickaxe: 2.2, iron_pickaxe: 3, diamond_pickaxe: 4, mithril_pickaxe: 5 };
// Co wypada z danego kafla terenu.
export const TILE_DROPS = { grass: ['block-dirt', 1], flower: ['block-dirt', 1], path: ['block-dirt', 1], sand: ['sand', 1], farm: ['wheat', 1], snow: ['block-dirt', 1], swamp: ['block-dirt', 1], savanna: ['block-dirt', 1] };
export const SEED_FINDS = [['carrot_seeds', .06], ['potato_seeds', .06], ['beetroot_seeds', .04]];
export const DROPS = { flower: ['flower', 1], tree: ['block-wood', 2], stone: ['block-stone', 1], coal_ore: ['coal', 1], iron_ore: ['iron_ore', 1], gold_ore: ['gold_ore', 1], emerald_ore: ['emerald', 1], diamond_ore: ['diamond', 1], sugar_cane: ['sugar_cane', 1], cactus: ['cactus', 1], lily: ['lily', 1], pumpkin: ['pumpkin', 1], melon: ['melon', 1], carrot: ['carrot', 1], potato: ['potato', 1], beetroot: ['beetroot', 1] };
export const TIERS = ['wooden_pickaxe', 'stone_pickaxe', 'iron_pickaxe', 'diamond_pickaxe', 'mithril_pickaxe'];
export const TOOL_NEED = { stone: 'wooden_pickaxe', coal_ore: 'wooden_pickaxe', iron_ore: 'stone_pickaxe', gold_ore: 'iron_pickaxe', emerald_ore: 'iron_pickaxe', diamond_ore: 'iron_pickaxe', cactus: 'wooden_pickaxe' };
// Najlepsze narzędzie w plecaku spełniające wymaganie (serwer zużywa pierwsze znalezione).
export const bestTool = (slots, need) => {
  const ok = TIERS.slice(Math.max(0, TIERS.indexOf(need)));
  return ok.find(k => (slots || []).some(s => s && s.k === k)) || null;
};
export const mineSpeed = (level, skills) => levelStats(level).mine * skillEffects(skills).mine;
// Czas kopania w ms — jedno źródło prawdy dla klienta (pasek) i serwera (limit tempa).
export const mineDurationMs = ({ resource, tile, blockKey, slots, level, skills }) => {
  let base = 1, need = null;
  if (blockKey) { base = BLOCK_HARDNESS[blockKey] || 1; need = 'wooden_pickaxe'; }
  else if (resource) { base = RESOURCE_HARDNESS[resource] || 1; need = TOOL_NEED[resource] || null; }
  else base = HARDNESS[tile] || .6;
  const tool = need ? bestTool(slots, need) : null;
  const power = tool ? (TOOL_POWER[tool] || 1) : 1;
  const stack = tool ? (slots || []).find(s => s && s.k === tool) : null;
  const eff = enchantLevel(stack, 'eff');
  const upg = upgradeLevel(stack);
  return Math.max(120, Math.round(base * 1000 / power / (1 + .1 * eff + .05 * upg) / mineSpeed(level, skills)));
};
export const WEAPON_DAMAGE = {
  fist: 1, wooden_pickaxe: 2, stone_pickaxe: 3, iron_pickaxe: 4, diamond_pickaxe: 5,
  wooden_sword: 3, stone_sword: 4, iron_sword: 6, diamond_sword: 8, mithril_sword: 10, mithril_pickaxe: 6, bow: 6, shield: 2,
};
// Zasięg broni w kratkach (manhattan). Łuk strzela z dystansu, reszta tylko z bliska.
export const WEAPON_RANGE = { bow: 9 };
export const BOW_AMMO = 'arrow';
// Receptury trzeba odkryć: eksperymentuj w siatce craftingu albo zdobądź wskazówkę od mieszkańców.
export const RECIPES = [
  { key: 'stick', in: { 'block-wood': 1 }, out: ['stick', 4] },
  { key: 'iron_ingot', in: { iron_ore: 1, coal: 1 }, out: ['iron_ingot', 1] },
  { key: 'gold_ingot', in: { gold_ore: 1, coal: 1 }, out: ['gold_ingot', 1] },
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
  { key: 'fishing_rod', in: { stick: 3, string: 2 }, out: ['fishing_rod', 1], table: true },
  { key: 'bow', in: { stick: 3, string: 3 }, out: ['bow', 1], table: true },
  { key: 'arrow', in: { stick: 1, string: 1 }, out: ['arrow', 4] },
  { key: 'shield', in: { 'block-wood': 6, iron_ingot: 1 }, out: ['shield', 1], table: true },
  { key: 'bread', in: { wheat: 3 }, out: ['bread', 1] },
  { key: 'furnace', in: { 'block-stone': 8 }, out: ['furnace', 1], shape: ['###', '# #', '###'], map: { '#': 'block-stone' }, table: true },
  { key: 'anvil', in: { iron_ingot: 3, 'block-wood': 4 }, out: ['anvil', 1], table: true },
  { key: 'boss_key', in: { emerald: 2, iron_ingot: 2, diamond: 1 }, out: ['boss_key', 1], table: true },
  { key: 'mithril_sword', in: { frost_shard: 1, diamond: 2, stick: 1 }, out: ['mithril_sword', 1], table: true },
  { key: 'mithril_pickaxe', in: { frost_shard: 1, diamond: 3, stick: 2 }, out: ['mithril_pickaxe', 1], table: true },
  { key: 'mithril_helmet', in: { frost_shard: 1, diamond: 3 }, out: ['mithril_helmet', 1], table: true },
  { key: 'mithril_chestplate', in: { frost_shard: 1, diamond: 5 }, out: ['mithril_chestplate', 1], table: true },
  { key: 'mithril_leggings', in: { frost_shard: 1, diamond: 4 }, out: ['mithril_leggings', 1], table: true },
  { key: 'mithril_boots', in: { frost_shard: 1, diamond: 2 }, out: ['mithril_boots', 1], table: true },
  { key: 'enchanting_table', in: { diamond: 2, 'block-stone': 4, glowstone_dust: 2 }, out: ['enchanting_table', 1], table: true },
  { key: 'bed', in: { wool: 3, 'block-wood': 3 }, out: ['bed', 1], shape: ['www', '###'], map: { w: 'wool', '#': 'block-wood' }, table: true },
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
  { key: 'paper', in: { sugar_cane: 3 }, out: ['paper', 3], shape: ['###'], map: { '#': 'sugar_cane' } },
  { key: 'book', in: { paper: 3, leather: 1 }, out: ['book', 1], shape: ['PPP', 'PLP', 'PPP'], map: { P: 'paper', L: 'leather' }, table: true },
  { key: 'sugar', in: { sugar_cane: 1 }, out: ['sugar', 1] },
  { key: 'cake', in: { wheat: 3, sugar: 2, egg: 1 }, out: ['cake', 1], shape: ['www', 'ses', 'eee'], map: { w: 'wheat', s: 'sugar', e: 'egg' }, table: true },
  { key: 'cookie', in: { wheat: 1, sugar: 1 }, out: ['cookie', 2] },
  { key: 'target_block', in: { 'block-wood': 4, string: 2 }, out: ['target_block', 1], shape: ['ccc', 's.s', 'ccc'], map: { c: 'block-wood', s: 'string' } },
  { key: 'slime_block', in: { slime_ball: 9 }, out: ['slime_block', 1], shape: ['###', '###', '###'], map: { '#': 'slime_ball' }, table: true },
  { key: 'experience_bottle', in: { glowstone_dust: 2, sand: 1 }, out: ['experience_bottle', 1], shape: ['sss', 'sgs', 'sss'], map: { s: 'sand', g: 'glowstone_dust' }, table: true },
  { key: 'charcoal', in: { 'block-wood': 1 }, out: ['charcoal', 1] },
  { key: 'chest', in: { 'block-wood': 8 }, out: ['chest', 1], shape: ['###', '# #', '###'], map: { '#': 'block-wood' }, table: true },
  { key: 'bucket', in: { iron_ingot: 3 }, out: ['bucket', 1], shape: ['# #', '#.#', '###'], map: { '#': 'iron_ingot' }, table: true },
  { key: 'boat', in: { 'block-wood': 5 }, out: ['boat', 1], shape: ['# #', '###', '###'], map: { '#': 'block-wood' }, table: true },
  { key: 'saddle', in: { leather: 5, iron_ingot: 1 }, out: ['saddle', 1], shape: ['LIL', 'LLL'], map: { L: 'leather', I: 'iron_ingot' }, table: true },
  { key: 'melon_seeds', in: { melon: 1 }, out: ['melon_seeds', 1] },
  { key: 'pumpkin_seeds', in: { pumpkin: 1 }, out: ['pumpkin_seeds', 1] },
  { key: 'oak_sign', in: { 'block-wood': 6, stick: 1 }, out: ['oak_sign', 1], table: true },
  { key: 'item_frame', in: { stick: 4, leather: 1 }, out: ['item_frame', 1], table: true },
  { key: 'label', in: { paper: 1, string: 1 }, out: ['label', 1] },
  { key: 'string_from_wool', in: { wool: 1 }, out: ['string', 4] },
  { key: 'wool', in: { string: 4 }, out: ['wool', 1] },
  { key: 'carrot_seeds', in: { carrot: 1 }, out: ['carrot_seeds', 2] },
  { key: 'potato_seeds', in: { potato: 1 }, out: ['potato_seeds', 2] },
  { key: 'beetroot_seeds', in: { beetroot: 1 }, out: ['beetroot_seeds', 2] },
  { key: 'composter', in: { 'block-wood': 7 }, out: ['composter', 1], shape: ['# #', '# #', '###'], map: { '#': 'block-wood' }, table: true },
  { key: 'bone_meal', in: { bone: 1 }, out: ['bone_meal', 3] },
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
  { key: 'm1', npc: 'mayor', title: 'Drewno na start', text: 'Zetnij drzewa i przynieś mi 4 deski. W nagrodę dostaniesz mapę okolicy.', need: { 'block-wood': 4 }, reward: { xp: 20, mcoins: 5, recipes: ['stick', 'wooden_pickaxe'], items: { map: 1 } } },
  { key: 'm2', npc: 'mayor', after: 'm1', title: 'Pierwsze narzędzie', text: 'Wytwórz drewniany kilof i pokaż mi go. W nagrodę dostaniesz księgę receptur.', need: { wooden_pickaxe: 1 }, reward: { xp: 40, mcoins: 8, recipes: ['torch'], items: { recipe_book: 1 } } },
  { key: 's1', npc: 'smith', after: 'm2', title: 'Kamień na kuźnię', text: 'Wykop w kopalni 10 kamieni.', need: { 'block-stone': 10 }, reward: { xp: 40, mcoins: 8, recipes: ['stone_pickaxe'] } },
  { key: 'g1', npc: 'miner', after: 'm2', title: 'Węgiel do latarni', text: 'Przynieś 5 sztuk węgla.', need: { coal: 5 }, reward: { xp: 50, mcoins: 12, recipes: ['iron_ingot'] } },
  { key: 'g2', npc: 'miner', after: 'g1', title: 'Żelazo!', text: 'Wytop 3 sztabki żelaza. Ruda + węgiel.', need: { iron_ingot: 3 }, reward: { xp: 80, mcoins: 18, recipes: ['iron_pickaxe', 'iron_sword'] } },
  { key: 'g3', npc: 'miner', after: 'g2', title: 'Serce kopalni', text: 'Zejdź w głąb i przynieś 1 diament oraz 2 szmaragdy.', need: { diamond: 1, emerald: 2 }, reward: { xp: 160, mcoins: 35, recipes: ['diamond_pickaxe'] } },
  { key: 's2', npc: 'smith', after: 'g2', title: 'Miecz dla straży', text: 'Potrzebuję żelaznego miecza.', need: { iron_sword: 1 }, reward: { xp: 90, mcoins: 25, recipes: [] } },
  { key: 's3', npc: 'smith', after: 's2', title: 'Diamentowa wyprawa', text: 'Przynieś 2 diamenty z głębi kopalni (żelazny kilof!).', need: { diamond: 2 }, reward: { xp: 200, mcoins: 45, recipes: ['diamond_pickaxe', 'diamond_sword'] } },
  { key: 'c1', npc: 'guard', after: 'm1', title: 'Czystka w kopalni', text: 'Pokonaj kilka potworów i przynieś 3 zgniłe mięsa oraz 2 kości.', need: { rotten_flesh: 3, bone: 2 }, reward: { xp: 70, mcoins: 18, recipes: ['stone_sword'] } },
  { key: 'c2', npc: 'guard', after: 'c1', title: 'Proch i nici', text: 'Creepy i pająki zostawiają cenne składniki. Przynieś 2 prochy i 2 nici.', need: { gunpowder: 2, string: 2 }, reward: { xp: 120, mcoins: 28, recipes: [] } },
  { key: 'c3', npc: 'guard', after: 'c2', title: 'Strażnik Głębin', text: 'Pokonaj bossa kopalni i przynieś jego relikt.', need: { relic: 1 }, reward: { xp: 260, mcoins: 60, recipes: ['diamond_sword'] } },
  { key: 't1', npc: 'innkeeper', after: 'm1', title: 'Jabłka dla gości', text: 'Moja piwnica świeci pustkami. Przynieś 3 jabłka, a zdradzę przepis na złote jabłko.', need: { apple: 3 }, reward: { xp: 35, mcoins: 10, recipes: ['golden_apple'] } },
  { key: 'f1', npc: 'farmer', after: 'm1', title: 'Plony dla wioski', text: 'Przynieś 6 desek na naprawę płotu.', need: { 'block-wood': 6 }, reward: { xp: 30, mcoins: 8, recipes: [] } },
  { key: 'd1', npc: 'desert-elder', after: 'm1', title: 'Karawana bez wody', text: 'Piaskowa Ostoja potrzebuje 8 kamieni na studnię.', need: { 'block-stone': 8 }, reward: { xp: 70, mcoins: 18, recipes: ['gold_ingot'] } },
  { key: 'd2', npc: 'desert-trader', after: 'd1', title: 'Szmaragd dla kupca', text: 'Przynieś 1 szmaragd, a dostaniesz mapę skarbów.', need: { emerald: 1 }, reward: { xp: 90, mcoins: 25, recipes: [] } },
  { key: 'n1', npc: 'snow-hunter', after: 'm1', title: 'Zapasy na zimę', text: 'Przynieś 4 sztuki zgniłego mięsa dla wilków.', need: { rotten_flesh: 4 }, reward: { xp: 70, mcoins: 18, recipes: ['iron_sword'] } },
  { key: 'n2', npc: 'snow-smith', after: 'n1', title: 'Żelazo spod lodu', text: 'Potrzebuję 2 sztabek żelaza na narzędzia.', need: { iron_ingot: 2 }, reward: { xp: 90, mcoins: 22, recipes: [] } },
  { key: 'h1', npc: 'cherry-artist', after: 'm1', title: 'Farby z natury', text: 'Przynieś 5 jabłek, zrobię z nich czerwony pigment.', need: { apple: 5 }, reward: { xp: 60, mcoins: 15, recipes: [] } },
  { key: 'h2', npc: 'cherry-monk', after: 'h1', title: 'Dar dla kapliczki', text: 'Złóż 2 szmaragdy przy kapliczce.', need: { emerald: 2 }, reward: { xp: 120, mcoins: 30, recipes: ['golden_apple'] } },
  { key: 'b1', npc: 'swamp-witch', after: 'm1', title: 'Bagno ma moc', text: 'Przynieś 3 kule szlamu i 1 proch strzelniczy.', need: { slime_ball: 3, gunpowder: 1 }, reward: { xp: 100, mcoins: 25, recipes: ['torch'] } },
  { key: 'b2', npc: 'swamp-hermit', after: 'b1', title: 'Ogniki nad wodą', text: 'Przynieś 2 kości i 2 pochodnie na ołtarz.', need: { bone: 2, torch: 2 }, reward: { xp: 80, mcoins: 22, recipes: [] } },
  { key: 'j1', npc: 'joniczka', after: 'm1', title: 'Wianek z kwiatów', text: 'Zbierz dla mnie 8 kwiatów z polany. W zamian nauczę Cię budować stół alchemiczny.', need: { flower: 8 }, reward: { xp: 30, mcoins: 6, recipes: ['alchemy_table'] } },
  { key: 'j2', npc: 'joniczka', after: 'j1', title: 'Pierwsze zioła', text: 'Przynieś 12 kwiatów i 2 jabłka, a pokażę Ci miksturę leczenia.', need: { flower: 12, apple: 2 }, reward: { xp: 50, mcoins: 10, recipes: ['potion_heal'] } },
  { key: 'j3', npc: 'joniczka', after: 'j2', title: 'Szybkie nogi', text: 'Potrzebuję 6 kwiatów i 2 kul szlamu na miksturę szybkości.', need: { flower: 6, slime_ball: 2 }, reward: { xp: 70, mcoins: 15, recipes: ['potion_speed'] } },
  { key: 'w1', npc: 'mage', after: 'g3', title: 'Wieża i gwiazdy', text: 'Mag potrzebuje 3 diamentów do soczewki.', need: { diamond: 3 }, reward: { xp: 300, mcoins: 75, recipes: [] } },

  { key: 'f2', npc: 'farmer', after: 'f1', title: 'Zbiory pszenicy', text: 'Posadź nasiona na polu i przynieś 10 pszenicy.', need: {"wheat":10}, reward: {"xp":60,"mcoins":15,"recipes":["bread"]} },
  { key: 'f3', npc: 'farmer', after: 'f2', title: 'Chleb dla wioski', text: 'Upiecz 3 chleby z pszenicy.', need: {"bread":3}, reward: {"xp":100,"mcoins":25,"recipes":[]} },
  { key: 's4', npc: 'smith', after: 's2', title: 'Skóra na pancerz', text: 'Przynieś 6 skór—uszyję Ci skórzany napierśnik.', need: {"leather":6}, reward: {"xp":90,"mcoins":22,"recipes":["leather_chestplate"]} },

  { key: 'a1', npc: 'joniczka', after: 'f2', title: 'Ryby dla Joniczki', text: 'Przynieś 3 dorsze—zrobię z nich eliksir.', need: {"cod":3}, reward: {"xp":70,"mcoins":18,"recipes":["potion_heal"]} },
  { key: 'a2', npc: 'joniczka', after: 'a1', title: 'Mikstury na zapas', text: 'Uwarz 2 mikstury leczenia i przynieś mi je.', need: {"potion_heal":2}, reward: {"xp":90,"mcoins":25,"recipes":[]} },
  { key: 'c4', npc: 'guard', after: 'c2', title: 'Nowy pancerz straży', text: 'Przynieś 2 skóry i 2 kości na naprawę zbroi.', need: {"leather":2,"bone":2}, reward: {"xp":90,"mcoins":22,"recipes":[]} },
  { key: 'sv1', npc: 'savanna-elder', after: 'm1', title: 'Złoto sawanny', text: 'Przynieś 2 dynie i 1 plaster miodu z sawanny.', need: { pumpkin: 2, honeycomb: 1 }, reward: { xp: 80, mcoins: 20, recipes: ['cake'] } },
  { key: 'sv2', npc: 'savanna-trader', after: 'sv1', title: 'Arbuzy i trzcina', text: 'Przynieś 3 arbuzy i 4 trzciny cukrowej.', need: { melon: 3, sugar_cane: 4 }, reward: { xp: 100, mcoins: 25, recipes: ['paper'] } },
  { key: 'ju1', npc: 'jungle-elder', after: 'm1', title: 'Oaza dżungli', text: 'Przynieś 2 arbuzy i 2 lilie wodne z oazy.', need: { melon: 2, lily: 2 }, reward: { xp: 80, mcoins: 20, recipes: ['cookie'] } },
  { key: 'ju2', npc: 'jungle-trader', after: 'ju1', title: 'Ryby z rzeki', text: 'Przynieś 3 dorsze złowione wędką przy rzece.', need: { cod: 3 }, reward: { xp: 100, mcoins: 25, recipes: ['book'] } },
  { key: 'fi1', npc: 'fisher', after: 'm1', title: 'Połowy przy rzece', text: 'Złów 2 łososie wędką i przynieś je rybakowi.', need: { salmon: 2 }, reward: { xp: 70, mcoins: 16, recipes: [] } },
  { key: 'fi2', npc: 'fisher', after: 'fi1', title: 'Tropikalne ryby', text: 'Przynieś 1 rybę tropikalną z połowów.', need: { tropical_fish: 1 }, reward: { xp: 100, mcoins: 24, recipes: [] } },

  /* --- Nowe systemy: wierzchowce, kompost, śnieżki, świątynie, arena, wyspy, pszczoły, uprawy, wilk, rajd, głębiny --- */
  { key: 'mo1', npc: 'snow-hunter', after: 'n1', title: 'Siodło dla wierzchowca', text: 'Uszyj siodło ze skóry i żelaza — bez niego koń nie da się osiodłać.', need: { saddle: 1 }, reward: { xp: 90, mcoins: 22, recipes: [] } },
  { key: 'mo2', npc: 'snow-smith', after: 'mo1', title: 'Pierwsza jazda', text: 'Osiodłaj konia lub osła i wróć do mnie z siodłem w ręku.', need: { leather: 3 }, reward: { xp: 120, mcoins: 26, recipes: [] } },
  { key: 'cp1', npc: 'farmer', after: 'f2', title: 'Kompostownik', text: 'Zbuduj kompostownik i przerób odpady na mączkę kostną.', need: { composter: 1 }, reward: { xp: 70, mcoins: 16, recipes: ['bone_meal'] } },
  { key: 'cp2', npc: 'farmer', after: 'cp1', title: 'Mączka na grządki', text: 'Przynieś 6 mączki kostnej—przyspieszę wzrost upraw.', need: { bone_meal: 6 }, reward: { xp: 90, mcoins: 20, recipes: [] } },
  { key: 'sb1', npc: 'guard', after: 'c1', title: 'Śnieżna salwa', text: 'Ulep 8 śnieżek i przynieś je straży—ogłuszają potwory.', need: { snowball: 8 }, reward: { xp: 70, mcoins: 18, recipes: [] } },
  { key: 'tp1', npc: 'pilgrim', after: 'm1', title: 'Relikt Piasków', text: 'Otwórz pustynną świątynię kluczem i przynieś jej relikt.', need: { desert_relic: 1 }, reward: { xp: 220, mcoins: 55, recipes: [] } },
  { key: 'tp2', npc: 'pilgrim', after: 'tp1', title: 'Trzy światła', text: 'Zbierz relikty Piasków, Dżungli i Mrozu—kapliczka czeka.', need: { jungle_relic: 1, snow_relic: 1 }, reward: { xp: 300, mcoins: 70, recipes: ['enchanting_table'] } },
  { key: 'ar1', npc: 'arena-master', after: 'c1', title: 'Pierwsza fala', text: 'Przetrwaj fale Koloseum Piasków i przynieś Żeton Mistrza.', need: { champion_token: 1 }, reward: { xp: 240, mcoins: 60, recipes: [] } },
  { key: 'ar2', npc: 'arena-master', after: 'ar1', title: 'Mistrz areny', text: 'Pokonaj Mistrza Koloseum trzykrotnie—przynieś 3 żetony.', need: { champion_token: 3 }, reward: { xp: 400, mcoins: 75, recipes: [] } },
  { key: 'is1', npc: 'fisher', after: 'fi1', title: 'Łódką na wyspy', text: 'Zbuduj łódkę i dopłyń do zachodnich wysp.', need: { boat: 1 }, reward: { xp: 110, mcoins: 26, recipes: [] } },
  { key: 'bh1', npc: 'savanna-elder', after: 'sv1', title: 'Miód z ula', text: 'Zbierz 2 butelki miodu od pszczół sawanny.', need: { honey_bottle: 2 }, reward: { xp: 90, mcoins: 20, recipes: [] } },
  { key: 'cr1', npc: 'jungle-trader', after: 'ju1', title: 'Nowe uprawy', text: 'Przynieś marchew, ziemniaka i buraka—posadzimy je w oazie.', need: { carrot: 2, potato: 2, beetroot: 2 }, reward: { xp: 100, mcoins: 24, recipes: ['carrot_seeds', 'potato_seeds', 'beetroot_seeds'] } },
  { key: 'wl1', npc: 'snow-hunter', after: 'n1', title: 'Obroża dla wilka', text: 'Oswoj wilka i załóż mu obrożę.', need: { dog_tag: 1 }, reward: { xp: 120, mcoins: 26, recipes: [] } },
  { key: 'rd1', npc: 'mayor', after: 'c2', title: 'Obrona wioski', text: 'Odeprzyj nocny rajd i przynieś 4 trofea z pola walki.', need: { rotten_flesh: 4, bone: 2 }, reward: { xp: 150, mcoins: 35, recipes: [] } },
  { key: 'df1', npc: 'fisher', after: 'fi2', title: 'Głębinowe połowy', text: 'Złów i upiecz 2 łososie—rybak zdradzi sekret głębin.', need: { cooked_salmon: 2 }, reward: { xp: 130, mcoins: 30, recipes: [] } },
  { key: 'mi1', npc: 'miner', after: 'g3', title: 'Odłamek mrozu', text: 'Pokonaj Strażnika Mrozu w głębi kopalni i przynieś odłamek.', need: { frost_shard: 1 }, reward: { xp: 280, mcoins: 65, recipes: ['mithril_sword'] } },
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
  {
    id: 'savanna-hall', struct: 'savanna-hall', name: 'Sala Akacji', npc: 'savanna-elder', bg: 'wood',
    desc: 'Słomiany dach, otwarte okna i skrzynia z zapasami sawanny.',
    chests: ['chest-savanna'],
  },
  {
    id: 'jungle-hall', struct: 'jungle-hall', name: 'Chata Oazy', npc: 'jungle-elder', bg: 'wood',
    desc: 'Liściaste ściany, wilgotne powietrze i skrzynia zielarza.',
    chests: ['chest-jungle'],
  },
];

/* ---------- Skrzynki: 27 slotów, łup losowany przy pierwszym otwarciu ---------- */
/* Zestawy łupu dla nowych miejsc (świątynie, wyspy oceanu). Relikt w świątyni jest gwarantowany. */
export const ChestKit = {
  temple: relic => [
    { key: relic, min: 1, max: 1, chance: 1 },
    { key: 'diamond', min: 1, max: 2 }, { key: 'emerald', min: 1, max: 2 },
    { key: 'golden_apple', min: 1, max: 1, chance: .5 }, { key: 'temple_key', min: 1, max: 1, chance: .35 },
  ],
  island: () => [
    { key: 'bread', min: 2, max: 4 }, { key: 'torch', min: 2, max: 4 },
    { key: 'emerald', min: 1, max: 2, chance: .5 }, { key: 'diamond', min: 1, max: 1, chance: .25 },
    { key: 'boat', min: 1, max: 1, chance: .3 },
  ],
};
export const CHESTS = nudgeFree(shiftWithStructs([
  {
    id: 'chest-mayor', name: 'Skrzynia burmistrza', mcoins: 8, xp: 10,
    loot: [
      { key: 'bread', min: 2, max: 3 }, { key: 'torch', min: 2, max: 4 },
      { key: 'emerald', min: 1, max: 1, chance: .35 }, { key: 'apple', min: 1, max: 2 },
    ],
  },
  {
    id: 'chest-smithy', name: 'Skrzynia kowala', mcoins: 6, xp: 10,
    loot: [
      { key: 'iron_ingot', min: 1, max: 2 }, { key: 'coal', min: 2, max: 4 },
      { key: 'stone_sword', min: 1, max: 1, chance: .4 }, { key: 'stick', min: 2, max: 5 },
    ],
  },
  {
    id: 'chest-tavern', name: 'Skrzynia karczmarza', mcoins: 8, xp: 10,
    loot: [
      { key: 'bread', min: 2, max: 4 }, { key: 'apple', min: 2, max: 3 },
      { key: 'golden_apple', min: 1, max: 1, chance: .15 }, { key: 'emerald', min: 1, max: 1, chance: .2 },
    ],
  },
  {
    id: 'mine-1', name: 'Stara skrzynia górnika', x: MINE_OFFSET + 24, y: MINE_OFFSET + 35, mcoins: 12, xp: 20,
    loot: [
      { key: 'coal', min: 3, max: 6 }, { key: 'torch', min: 2, max: 5 },
      { key: 'iron_ore', min: 1, max: 3 }, { key: 'emerald', min: 1, max: 1, chance: .3 },
    ],
  },
  {
    id: 'mine-2', name: 'Zapomniana skrzynia', x: MINE_OFFSET + 8, y: MINE_OFFSET + 30, mcoins: 20, xp: 35,
    loot: [
      { key: 'gold_ore', min: 1, max: 3 }, { key: 'iron_ingot', min: 1, max: 2 },
      { key: 'golden_apple', min: 1, max: 1, chance: .25 }, { key: 'diamond', min: 1, max: 1, chance: .18 },
    ],
  },
  {
    id: 'mine-3', name: 'Skrzynia w głębi', x: MINE_OFFSET + 47, y: MINE_OFFSET + 31, mcoins: 32, xp: 45,
    loot: [
      { key: 'diamond', min: 1, max: 2 }, { key: 'iron_ingot', min: 2, max: 4 },
      { key: 'emerald', min: 1, max: 2 }, { key: 'golden_apple', min: 1, max: 1, chance: .35 },
    ],
  },
  {
    id: 'mine-4', name: 'Skrzynia bossa', x: MINE_OFFSET + 33, y: MINE_OFFSET + 5, mcoins: 50, xp: 70,
    loot: [
      { key: 'diamond', min: 2, max: 3 }, { key: 'emerald', min: 2, max: 3 },
      { key: 'ender_pearl', min: 1, max: 2 }, { key: 'golden_apple', min: 1, max: 2, chance: .6 },
    ],
  },
  {
    id: 'mine-5', name: 'Skrzynia w krypcie', x: MINE_OFFSET + 51, y: MINE_OFFSET + 8, mcoins: 40, xp: 55,
    loot: [
      { key: 'glowstone_dust', min: 3, max: 6 }, { key: 'gold_ingot', min: 1, max: 3 },
      { key: 'emerald', min: 1, max: 2 }, { key: 'diamond', min: 1, max: 1, chance: .25 },
    ],
  },
  {
    id: 'chest-desert', name: 'Skrzynia karawany', mcoins: 15, xp: 25,
    loot: [
      { key: 'gold_ore', min: 2, max: 4 }, { key: 'emerald', min: 1, max: 2 },
      { key: 'bread', min: 2, max: 4 }, { key: 'golden_apple', min: 1, max: 1, chance: .3 },
    ],
  },
  {
    id: 'chest-snow', name: 'Skrzynia na zimę', mcoins: 15, xp: 25,
    loot: [
      { key: 'iron_ingot', min: 2, max: 4 }, { key: 'leather', min: 2, max: 3 },
      { key: 'bread', min: 3, max: 5 }, { key: 'iron_sword', min: 1, max: 1, chance: .25 },
    ],
  },
  {
    id: 'chest-cherry', name: 'Skrzynia artystki', mcoins: 16, xp: 30,
    loot: [
      { key: 'apple', min: 4, max: 6 }, { key: 'emerald', min: 1, max: 2 },
      { key: 'golden_apple', min: 1, max: 1, chance: .3 }, { key: 'torch', min: 3, max: 5 },
    ],
  },
  {
    id: 'chest-swamp', name: 'Bagienna skrzynia', mcoins: 18, xp: 30,
    loot: [
      { key: 'slime_ball', min: 3, max: 5 }, { key: 'gunpowder', min: 2, max: 4 },
      { key: 'emerald', min: 1, max: 2 }, { key: 'golden_apple', min: 1, max: 1, chance: .2 },
    ],
  },
  {
    id: 'chest-savanna', name: 'Skrzynia sawanny', mcoins: 14, xp: 25,
    loot: [
      { key: 'pumpkin', min: 1, max: 2 }, { key: 'melon', min: 1, max: 2 },
      { key: 'sugar_cane', min: 2, max: 3 }, { key: 'honeycomb', min: 1, max: 1, chance: .35 },
      { key: 'egg', min: 2, max: 3, chance: .5 },
    ],
  },
  {
    id: 'chest-jungle', name: 'Skrzynia oazy', mcoins: 16, xp: 30,
    loot: [
      { key: 'melon', min: 2, max: 3 }, { key: 'lily', min: 1, max: 2 },
      { key: 'sugar_cane', min: 2, max: 4 }, { key: 'cod', min: 1, max: 2, chance: .4 },
      { key: 'paper', min: 2, max: 3, chance: .4 },
    ],
  },
  {
    id: 'chest-ruin', name: 'Skrzynia w ruinach', x: 90, y: 69, mcoins: 22, xp: 40,
    loot: [
      { key: 'relic', min: 1, max: 1 }, { key: 'gold_ore', min: 1, max: 3 },
      { key: 'emerald', min: 1, max: 1 }, { key: 'diamond', min: 1, max: 1, chance: .2 },
    ],
  },
  {
    id: 'chest-camp', name: 'Skrzynia wędrowców', x: 120, y: 148, mcoins: 10, xp: 20,
    loot: [
      { key: 'bread', min: 3, max: 5 }, { key: 'torch', min: 3, max: 6 },
      { key: 'leather', min: 1, max: 2 }, { key: 'map', min: 1, max: 1, chance: .2 },
    ],
  },
  {
    id: 'chest-shrine', name: 'Dar kapliczki', x: 170, y: 119, mcoins: 24, xp: 45,
    loot: [
      { key: 'emerald', min: 1, max: 2 }, { key: 'golden_apple', min: 1, max: 1 },
      { key: 'glowstone_dust', min: 2, max: 4 }, { key: 'diamond', min: 1, max: 1, chance: .15 },
    ],
  },
  {
    id: 'chest-tower', name: 'Skrzynia maga', x: 60, y: 219, mcoins: 32, xp: 55,
    loot: [
      { key: 'diamond', min: 1, max: 2 }, { key: 'ender_pearl', min: 1, max: 2 },
      { key: 'glowstone_dust', min: 3, max: 5 }, { key: 'emerald', min: 1, max: 2 },
    ],
  },
  {
    id: 'chest-lighthouse', name: 'Skrzynia latarnika', x: 208, y: 60, mcoins: 20, xp: 35,
    loot: [
      { key: 'torch', min: 4, max: 8 }, { key: 'iron_ingot', min: 1, max: 2 },
      { key: 'emerald', min: 1, max: 1 }, { key: 'map', min: 1, max: 1, chance: .35 },
    ],
  },
  // Świątynie (brama = templedoor, skrzynia w głębi za pułapkami).
  ...TEMPLES.map(t => ({
    id: 'chest-' + t.id, name: 'Relikt świątyni: ' + t.name,
    x: t.chest.x, y: t.chest.y, mcoins: 40, xp: 80, temple: t.id,
    loot: ChestKit.temple(t.relic),
  })),
  // Skarby na wyspach zachodniego oceanu.
  ...ISLANDS.map((s, i) => ({
    id: 'chest-island-' + (i + 1), name: 'Skarb wyspy #' + (i + 1),
    x: s.x, y: s.y, mcoins: 15 + 10 * i, xp: 30 + 15 * i,
    loot: ChestKit.island(),
  })),
]));

/* ---------- Losowe skrzynie we wioskach (2-4 na wioskę) ---------- */
const VILLAGE_LOOT = [
  [{ key: 'bread', min: 1, max: 3 }, { key: 'apple', min: 1, max: 3 }, { key: 'torch', min: 1, max: 3, chance: .6 }],
  [{ key: 'coal', min: 2, max: 5 }, { key: 'stick', min: 2, max: 6 }, { key: 'iron_ingot', min: 1, max: 2, chance: .4 }],
  [{ key: 'leather', min: 1, max: 2 }, { key: 'bread', min: 2, max: 4 }, { key: 'emerald', min: 1, max: 1, chance: .3 }],
  [{ key: 'torch', min: 2, max: 5 }, { key: 'gold_ore', min: 1, max: 2, chance: .4 }, { key: 'golden_apple', min: 1, max: 1, chance: .1 }],
  [{ key: 'cod', min: 1, max: 2 }, { key: 'salmon', min: 1, max: 1, chance: .5 }, { key: 'egg', min: 1, max: 3, chance: .4 }],
  [{ key: 'feather', min: 1, max: 3 }, { key: 'paper', min: 2, max: 4, chance: .5 }, { key: 'book', min: 1, max: 1, chance: .2 }],
  [{ key: 'melon', min: 1, max: 2 }, { key: 'pumpkin', min: 1, max: 1, chance: .4 }, { key: 'sugar', min: 1, max: 2, chance: .3 }],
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
      out.push({ id: 'vc-' + v.id + '-' + made, name: 'Skrzynia w ' + v.name, x, y, mcoins: 3 + Math.floor(rnd() * 6), xp: 5 + Math.floor(rnd() * 10), loot: VILLAGE_LOOT[Math.floor(rnd() * VILLAGE_LOOT.length)] });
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
  // Meble i stałe elementy zależne od rodzaju budynku.
  if (b.bg === 'stone') { // kuźnia / ratusz: piec, kowadło, stół
    if (lx === 2 && ly === 2) return 'intfurnace';
    if (lx === 3 && ly === 2) return 'intfurnace';
    if (lx === 4 && ly === 3) return 'intanvil';
    if (lx === 9 && ly === 6) return 'inttable';
    if (lx === 2 && ly === 6) return 'intbed';
    if (lx === 5 && ly === 6) return 'intbed';
    if (lx === 10 && ly === 6) return 'intbed';
  } else if (b.id === 'tavern') { // tawerna: szynkwas, stoły, beczki i izba sypialna za szynkwasem
    if (ly >= 3 && ly <= 4 && lx >= 1 && lx <= 5) return 'intbar';
    if (lx === 8 && ly === 4) return 'inttable';
    if (lx === 10 && ly === 4) return 'inttable';
    if (lx === 1 && ly === 7) return 'intbarrel';
    if (lx === 11 && ly === 7) return 'intbarrel';
    if (ly === 2 && (lx === 2 || lx === 4 || lx === 8 || lx === 10)) return 'intbed';
  } else if (b.id === 'snow-lodge') { // lodowa gospoda: kominek i łóżka
    if (lx === 6 && ly === 1) return 'intfireplace';
    if (lx === 2 && ly === 5) return 'intbed';
    if (lx === 10 && ly === 5) return 'intbed';
    if (lx === 6 && ly === 6) return 'inttable';
  } else if (b.id === 'swamp-hut') { // chata wiedźmy: kocioł, stół alchemiczny
    if (lx === 6 && ly === 2) return 'intcauldron';
    if (lx === 2 && ly === 6) return 'inttable';
    if (lx === 10 && ly === 6) return 'intbed';
    if (lx === 2 && ly === 2) return 'intbed';
  } else if (b.id === 'cherry-pavilion') { // pawilon: parawan i stolik
    if (lx === 2 && ly === 3) return 'inttable';
    if (lx === 10 && ly === 3) return 'intbed';
    if (lx === 6 && ly === 5) return 'inttable';
    if (lx === 10 && ly === 6) return 'intbed';
  } else if (b.id === 'savanna-hall') { // sawanna: stół, stołki, skrzynia
    if (lx === 6 && ly === 2) return 'inttable';
    if (lx === 6 && ly === 4) return 'inttable';
    if (lx === 2 && ly === 6) return 'intbed';
    if (lx === 10 && ly === 6) return 'intbed';
  } else if (b.id === 'jungle-hall') { // dżungla: stół, doniczki, łóżko
    if (lx === 3 && ly === 3) return 'inttable';
    if (lx === 9 && ly === 3) return 'inttable';
    if (lx === 10 && ly === 6) return 'intbed';
    if (lx === 2 && ly === 6) return 'intbed';
  } else { // domy mieszkalne: łóżko, stół, skrzynie przy ścianie
    if (lx === 2 && ly === 2) return 'intbed';
    if (lx === 6 && ly === 4) return 'inttable';
    if (lx === 10 && ly === 2) return 'intbed';
  }
  return 'intfloor';
};
// Skrzynie z budynków stoją teraz w środku, przy tylnej ścianie.
BUILDINGS.forEach(b => {
  const o = interiorOrigin(b);
  b.chests.forEach((id, i) => { const c = CHESTS.find(ch => ch.id === id); if (c) { c.x = o.x + 9 + (i % 2); c.y = o.y + 2 + Math.floor(i / 2); } });
});

/* ---------- Harmonogram NPC (jeden serwerowy zegar świata) ---------- */
// Dzień: praca/handel na posterunku. Wieczór: powrót do budynku. Noc: sen w łóżku. Rano: pobudka.
export const NPC_WORK_FROM = .78, NPC_EVENING_FROM = .20, NPC_SLEEP_FROM = .26, NPC_WAKE_FROM = .74, NPC_WORK_START = .78;
export const NPC_HOME = {
  mayor: 'mayor', smith: 'smithy', miner: 'tavern', guard: 'mayor', innkeeper: 'tavern', farmer: 'tavern', fisher: 'tavern',
  'desert-elder': 'desert-hall', 'desert-trader': 'desert-hall', 'desert-guard': 'desert-hall',
  'snow-hunter': 'snow-lodge', 'snow-smith': 'snow-lodge',
  'cherry-artist': 'cherry-pavilion', 'cherry-monk': 'cherry-pavilion',
  'swamp-witch': 'swamp-hut', 'swamp-hermit': 'swamp-hut',
  'savanna-elder': 'savanna-hall', 'savanna-trader': 'savanna-hall',
  'jungle-elder': 'jungle-hall', 'jungle-trader': 'jungle-hall',
  mage: null, pilgrim: null, joniczka: null, 'arena-master': null,
};
export const clockPhase = (now = Date.now()) => {
  const t = worldClock(now).t;
  if (t >= NPC_SLEEP_FROM && t < NPC_WAKE_FROM) return 'sleep';
  if (t >= NPC_EVENING_FROM && t < NPC_SLEEP_FROM) return 'evening';
  if (t >= NPC_WAKE_FROM && t < NPC_WORK_START) return 'morning';
  return 'work';
};
export const npcPhaseLabel = ph => ph === 'sleep' ? 'sen' : ph === 'evening' ? 'powrót do domu' : ph === 'morning' ? 'pobudka' : 'praca';
const _bedCache = new Map();
export const interiorBedSpots = b => {
  if (_bedCache.has(b.id)) return _bedCache.get(b.id);
  const o = interiorOrigin(b), out = [];
  for (let ly = 1; ly < INT_H - 1; ly++) for (let lx = 1; lx < INT_W - 1; lx++) if (interiorTileAt(o.x + lx, o.y + ly) === 'intbed') out.push({ x: o.x + lx, y: o.y + ly });
  _bedCache.set(b.id, out);
  return out;
};
const _floorCache = new Map();
export const interiorFloorSpots = b => {
  if (_floorCache.has(b.id)) return _floorCache.get(b.id);
  const o = interiorOrigin(b), out = [];
  for (let ly = 1; ly < INT_H - 1; ly++) for (let lx = 1; lx < INT_W - 1; lx++) if (interiorTileAt(o.x + lx, o.y + ly) === 'intfloor') out.push({ x: o.x + lx, y: o.y + ly });
  out.sort((a, b2) => (Math.abs(a.x - o.x - 6) + Math.abs(a.y - o.y - 4)) - (Math.abs(b2.x - o.x - 6) + Math.abs(b2.y - o.y - 4)));
  _floorCache.set(b.id, out);
  return out;
};
const _npcPosCache = new Map();
// Pozycja NPC o danej godzinie: posterunek (dzień), wnętrze (wieczór/rano), łóżko (noc).
export const npcPosAt = (npc, now = Date.now()) => {
  const wc = worldClock(now), phase = clockPhase(now);
  const key = npc.id + ':' + wc.day + ':' + phase;
  const hit = _npcPosCache.get(key);
  if (hit) return hit;
  let res;
  if (phase === 'work') res = { x: npc.x, y: npc.y, phase, indoors: false, sleeping: false, building: null };
  else {
    const homeId = NPC_HOME[npc.id], home = homeId ? BUILDINGS.find(b => b.id === homeId) : null;
    if (!home) res = { x: npc.x, y: npc.y, phase, indoors: false, sleeping: false, building: null }; // wędrowcy nocują na posterunku
    else {
      const residents = NPCS.filter(n => NPC_HOME[n.id] === home.id);
      const idx = Math.max(0, residents.findIndex(n => n.id === npc.id));
      if (phase === 'sleep') {
        const beds = interiorBedSpots(home);
        const sp = beds.length ? beds[idx % beds.length] : interiorNpcSpot(home);
        res = { x: sp.x, y: sp.y, phase, indoors: true, sleeping: true, building: home.id };
      } else {
        const floors = interiorFloorSpots(home);
        const sp = idx === 0 ? interiorNpcSpot(home) : (floors[(idx - 1) % Math.max(1, floors.length)] || interiorNpcSpot(home));
        res = { x: sp.x, y: sp.y, phase, indoors: true, sleeping: false, building: home.id };
      }
    }
  }
  if (_npcPosCache.size > 400) _npcPosCache.clear();
  _npcPosCache.set(key, res);
  return res;
};

/* ---------- Potwory i walka ---------- */
export const MOB_TYPES = {
  zombie: { name: 'Zombie', hp: 18, dmg: 2, speed: .011, xp: 14, color: '#4f7a3a' },
  husk: { name: 'Husk', hp: 18, dmg: 4, speed: .008, xp: 20, color: '#b09a6a' },
  skeleton: { name: 'Szkielet', hp: 18, dmg: 3, speed: .009, xp: 16, color: '#d8d4c4', ranged: true },
  spider: { name: 'Pająk', hp: 14, dmg: 2, speed: .020, xp: 12, color: '#2d2d33' },
  cave_spider: { name: 'Jaskiniowy pająk', hp: 8, dmg: 3, speed: .024, xp: 14, color: '#3a2a44' },
  slime: { name: 'Slime', hp: 8, dmg: 2, speed: .009, xp: 8, color: '#5fbf4a' },
  creeper: { name: 'Creeper', hp: 18, dmg: 6, speed: .010, xp: 18, color: '#4caf50' },
  enderman: { name: 'Enderman', hp: 16, dmg: 6, speed: .016, xp: 26, color: '#16121e' },
  witch: { name: 'Wiedźma', hp: 14, dmg: 5, speed: .008, xp: 24, color: '#4a2a5a', ranged: true },
  magma_cube: { name: 'Magmowy sześcian', hp: 20, dmg: 5, speed: .007, xp: 26, color: '#c45a1a' },
  guardian: { name: 'Strażnik Głębin', hp: 90, dmg: 10, speed: .008, xp: 120, color: '#3f8a8a', boss: true },
  frost_guardian: { name: 'Strażnik Mrozu', hp: 55, dmg: 7, speed: .009, xp: 90, color: '#7ac8e8', boss: true },
  // Arena Koloseum: fale areny i mistrz — boss areny poza kopalnią.
  ravager: { name: 'Ravager Areny', hp: 60, dmg: 9, speed: .010, xp: 70, color: '#6a5a4a' },
  arena_champion: { name: 'Mistrz Koloseum', hp: 140, dmg: 12, speed: .009, xp: 180, color: '#c8a04a', boss: true },
};
export const MOB_SPAWNS = nudgeFree([
  // Kopalnia: każda komora ma własnych lokatorów (rzadziej niż dawniej — jaskinie mają być przejściowe).
  { id: 'm-z1', type: 'zombie', x: MINE_OFFSET + 18, y: MINE_OFFSET + 22 },
  { id: 'm-z2', type: 'zombie', x: MINE_OFFSET + 33, y: MINE_OFFSET + 22 },
  { id: 'm-s1', type: 'skeleton', x: MINE_OFFSET + 24, y: MINE_OFFSET + 8 },
  { id: 'm-s3', type: 'skeleton', x: MINE_OFFSET + 44, y: MINE_OFFSET + 17 },
  { id: 'm-p1', type: 'spider', x: MINE_OFFSET + 8, y: MINE_OFFSET + 17 },
  { id: 'm-p2', type: 'spider', x: MINE_OFFSET + 44, y: MINE_OFFSET + 16 },
  { id: 'm-cs1', type: 'cave_spider', x: MINE_OFFSET + 10, y: MINE_OFFSET + 33 },
  { id: 'm-c1', type: 'creeper', x: MINE_OFFSET + 20, y: MINE_OFFSET + 7 },
  { id: 'm-c2', type: 'creeper', x: MINE_OFFSET + 46, y: MINE_OFFSET + 32 },
  { id: 'm-sl1', type: 'slime', x: MINE_OFFSET + 28, y: MINE_OFFSET + 10 },
  { id: 'm-h1', type: 'husk', x: MINE_OFFSET + 21, y: MINE_OFFSET + 18 },
  { id: 'm-e1', type: 'enderman', x: MINE_OFFSET + 6, y: MINE_OFFSET + 7 },
  { id: 'm-m1', type: 'magma_cube', x: MINE_OFFSET + 24, y: MINE_OFFSET + 18 },
  { id: 'm-boss', type: 'guardian', x: MINE_OFFSET + 28, y: MINE_OFFSET + 5 },
  // Mroźna jaskinia w głębi kopalni — źródło odłamków mrozu (mithril).
  { id: 'm-frost', type: 'frost_guardian', x: MINE_OFFSET + 8, y: MINE_OFFSET + 8 },
  // Powierzchnia: nocne stworzenia w mrocznych zakątkach.
  { id: 'w-z1', type: 'zombie', x: 34, y: 108 },
  { id: 'w-s1', type: 'skeleton', x: 98, y: 128 },
  { id: 'w-p1', type: 'spider', x: 78, y: 96 },
  { id: 'w-sl1', type: 'slime', x: 118, y: 152 },
  { id: 'w-e1', type: 'enderman', x: 182, y: 176 },
  { id: 'w-c1', type: 'creeper', x: 32, y: 58 },
]);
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
    { key: 'ender_pearl', min: 1, max: 2, chance: .4 }, { key: 'frost_shard', min: 1, max: 1, chance: .8 },
  ],
  frost_guardian: [
    { key: 'frost_shard', min: 1, max: 2, chance: 1 }, { key: 'diamond', min: 1, max: 2, chance: .8 },
    { key: 'emerald', min: 1, max: 2, chance: .6 }, { key: 'glowstone_dust', min: 2, max: 4, chance: .8 },
  ],
  ravager: [
    { key: 'leather', min: 1, max: 3, chance: 1 }, { key: 'bone', min: 1, max: 2, chance: .5 },
    { key: 'iron_ingot', min: 1, max: 1, chance: .25 },
  ],
  arena_champion: [
    { key: 'gold_ingot', min: 2, max: 4, chance: 1 }, { key: 'emerald', min: 1, max: 3, chance: 1 },
    { key: 'golden_apple', min: 1, max: 1, chance: .5 }, { key: 'champion_token', min: 1, max: 1, chance: 1 },
  ],
};

/* ---------- Serwerowe moby (AI w shared, wykonywane na serwerze) ---------- */
export const MOB_RESPAWN_MS = 15000;
export const MOB_AGGRO = 9; // maks. dystans ścigania (manhattan)
export const MOB_LEASH = 16; // maks. oddalenie od legowiska
/* Światło: pochodnie (postawione i wbudowane w struktury), piece i kominki oświetlają okolicę.
   Gracz w świetle jest trudniej zauważalny (mniejszy zasięg aggro), a nocne potwory nie spawnują się
   w oświetlonych miejscach. Bossy ignorują światło. */
export const TORCH_LIGHT_RADIUS = 6;
export const FURNACE_LIGHT_RADIUS = 4;
export const FIREPLACE_LIGHT_RADIUS = 7;
export const LIGHT_AGGRO_MULT = .45;
const LIGHT_RADIUS_BY_KEY = { torch: TORCH_LIGHT_RADIUS, furnace: FURNACE_LIGHT_RADIUS, intfireplace: FIREPLACE_LIGHT_RADIUS };
let staticLightCache = null;
// Stałe źródła światła w świecie: pochodnie struktur i kominki we wnętrzach budynków.
export const staticLightSources = () => {
  if (staticLightCache) return staticLightCache;
  const out = [];
  for (const s of STRUCTS) if (s.t === 'torch') out.push({ x: s.x, y: s.y, r: TORCH_LIGHT_RADIUS });
  for (const b of BUILDINGS) {
    const o = interiorOrigin(b);
    for (let ly = 0; ly < INT_H; ly++) for (let lx = 0; lx < INT_W; lx++) {
      if (interiorTileAt(o.x + lx, o.y + ly) === 'intfireplace') out.push({ x: o.x + lx, y: o.y + ly, r: FIREPLACE_LIGHT_RADIUS });
    }
  }
  staticLightCache = out;
  return out;
};
// Czy pole (x,y) jest oświetlone: stałe światła struktur/wnętrz lub bloki z listy (postawione pochodnie, piece itp.).
export const isLitAt = (x, y, blocks = [], extra = 0) => {
  if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return false;
  const px = Number(x), py = Number(y);
  for (const s of staticLightSources()) if (Math.abs(s.x - px) + Math.abs(s.y - py) <= s.r + extra) return true;
  if (Array.isArray(blocks)) for (const b of blocks) {
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
    const r = LIGHT_RADIUS_BY_KEY[b.blockKey] || 0;
    if (r && Math.abs(b.x - px) + Math.abs(b.y - py) <= r + extra) return true;
  }
  return false;
};
// Zasięg aggro potwora wobec gracza: bossy ignorują światło, pozostałe widzą w świetle znacznie bliżej.
export const mobAggroRange = (type, lit = false) => {
  const def = MOB_TYPES[type] || {};
  if (def.boss) return MOB_AGGRO;
  return lit ? MOB_AGGRO * LIGHT_AGGRO_MULT : MOB_AGGRO;
};
export const MOB_SPEED = { zombie: .75, husk: .6, skeleton: .68, spider: 1.45, cave_spider: 1.7, slime: .65, creeper: .75, enderman: 1.15, witch: .6, magma_cube: .55, guardian: .6, frost_guardian: .65, ravager: .8, arena_champion: .7 };
export const CRYPT_MOB_TYPES = ['zombie', 'skeleton', 'creeper', 'spider'];
export const CRYPT_MOB_SPOTS = CRYPT_MOB_TYPES.map((type, i) => ({ type, x: CRYPT_GATE.x + (i % 2), y: (CRYPT_GATE.y - 5) + Math.floor(i / 2) }));
export const MOB_AREAS = [
  'm-c1', 'm-c2', 'm-sl1', 'm-h1', 'm-e1', 'm-m1', 'm-boss', 'm-frost',
  'w-z1', 'w-s1', 'w-p1', 'w-sl1', 'w-e1', 'w-c1',
];
/* Punkt respawnu z kolumny spawnu (dane świata użytkownika), zanim konto ma własną kolumnę. */
export const SPAWN_POINT = { x: 12, y: 14 };

/* ---------- Zwierzęta i wilk (serwerowe; shared = definicje + AI pomocnicze) ---------- */
export const ANIMAL_TYPES = {
  cow: { name: 'Krowa', hp: 10, color: '#8a6a4a', speed: .3, breedFood: 'wheat', drops: [{ key: 'raw_beef', min: 1, max: 3, chance: 1 }, { key: 'leather', min: 0, max: 2, chance: .5 }] },
  pig: { name: 'Świnia', hp: 10, color: '#e89aa8', speed: .35, breedFood: 'carrot', drops: [{ key: 'raw_pork', min: 1, max: 3, chance: 1 }] },
  chicken: { name: 'Kurczak', hp: 4, color: '#f2f2f2', speed: .5, breedFood: 'wheat_seeds', drops: [{ key: 'raw_chicken', min: 1, max: 2, chance: 1 }, { key: 'feather', min: 0, max: 2, chance: .5 }] },
  sheep: { name: 'Owca', hp: 8, color: '#d8d8d8', speed: .35, breedFood: 'wheat', drops: [{ key: 'mutton', min: 1, max: 2, chance: 1 }, { key: 'wool', min: 1, max: 2, chance: .7 }] },
  wolf: { name: 'Wilk', hp: 20, color: '#9aa0a8', speed: .8, breedFood: 'bone', tameFood: 'bone', drops: [{ key: 'bone', min: 0, max: 2, chance: .35 }] },
  horse: { name: 'Koń', hp: 18, color: '#8a5a3a', speed: .7, breedFood: 'apple', drops: [{ key: 'leather', min: 1, max: 3, chance: 1 }] },
  donkey: { name: 'Osioł', hp: 16, color: '#9a9088', speed: .55, breedFood: 'apple', drops: [{ key: 'leather', min: 1, max: 2, chance: 1 }] },
  bee: { name: 'Pszczoła', hp: 6, color: '#f0c21e', speed: .6, breedFood: 'flower', drops: [{ key: 'honeycomb', min: 1, max: 1, chance: .6 }] },
};
export const ANIMAL_SPAWNS = nudgeFree([
  { id: 'a-cow1', type: 'cow', x: 30, y: 34 }, { id: 'a-cow2', type: 'cow', x: 33, y: 36 },
  { id: 'a-pig1', type: 'pig', x: 14, y: 22 }, { id: 'a-pig2', type: 'pig', x: 16, y: 24 },
  { id: 'a-chicken1', type: 'chicken', x: 9, y: 18 }, { id: 'a-chicken2', type: 'chicken', x: 11, y: 20 },
  { id: 'a-sheep1', type: 'sheep', x: 206, y: 122 }, { id: 'a-sheep2', type: 'sheep', x: 209, y: 124 },
  { id: 'a-wolf1', type: 'wolf', x: 58, y: 165 }, { id: 'a-wolf2', type: 'wolf', x: 61, y: 167 },
  { id: 'a-horse1', type: 'horse', x: 200, y: 124 }, { id: 'a-horse2', type: 'horse', x: 203, y: 126 },
  { id: 'a-donkey1', type: 'donkey', x: 152, y: 44 }, { id: 'a-donkey2', type: 'donkey', x: 155, y: 42 },
  { id: 'a-bee1', type: 'bee', x: 206, y: 118 }, { id: 'a-bee2', type: 'bee', x: 209, y: 190 },
]);
export const ANIMAL_SPEED = { cow: .25, pig: .3, chicken: .45, sheep: .3, wolf: .9, horse: .8, donkey: .6, bee: .7 };
export const ANIMAL_BREED_MS = 60000;
export const ANIMAL_EGG_MS = 120000;
export const BEE_HONEY_MS = 180000;
/* Świątynne moby dokładane do serwerowych legowisk po starcie serwera. */
export const TEMPLE_MOB_SPOTS = TEMPLES.flatMap(t => t.mobs.map((m, i) => ({
  id: m.id, type: m.type, x: t.x + 2 + i * 2, y: t.y + 2,
})));

/* Rajd nocny: fala mobów atakuje wioskę, dzwon na wieży ostrzega mieszkańców. */
export const RAID_WAVE = [
  ['zombie', 'zombie', 'spider'], ['zombie', 'skeleton', 'spider', 'creeper'], ['husk', 'zombie', 'skeleton', 'witch', 'spider'],
];
export const RAID_REWARD = { mcoins: 6, xp: 40 };
/* Butelka doświadczenia i śnieżka: wspólne wartości dla serwera i klienta. */
export const XP_BOTTLE_XP = 35;
export const SNOWBALL_DMG = 2;
export const SNOWBALL_RANGE = 6;
export const SNOWBALL_STUN_MS = 1500;
/* Kompostownik: lista odpadów organicznych i liczba poziomów. */
export const COMPOST_ITEMS = ['wheat_seeds', 'carrot_seeds', 'potato_seeds', 'beetroot_seeds', 'melon_seeds', 'pumpkin_seeds', 'wheat', 'carrot', 'potato', 'beetroot', 'apple', 'bread', 'flower', 'lily', 'cactus', 'sugar_cane', 'melon', 'pumpkin', 'wool', 'egg', 'feather', 'bone', 'rotten_flesh', 'leather'];
export const COMPOST_LEVELS = 7;
export const COMPOST_OUT = 3;
/* Dzwony wioskowe: wizualny alarm w czasie rajdu (pozycja liczona z centrum wioski). */
export const bellPosAt = v => ({ x: Math.round(v.x), y: Math.round(v.y) });
export const ANIMAL_RESPAWN_MS = 60000;
export const WOLF_TAME_CHANCE = .4;
export const ANIMAL_BABY_SCALE = .6;
/* Pływanie i łódka: w wodzie gracz pływa wolniej; łódka daje szybkość na oceanie. */
export const SWIM_SPEED_MULT = .55;
export const BOAT_SPEED_MULT = 1.8;
/* Jazda konna: siodło zakładane na konia/osła (raz zużyte zostaje na zwierzęciu).
   Prędkość zależy od wierzchowca; koń szybszy od osła. */
export const MOUNT_TYPES = ['horse', 'donkey'];
export const MOUNT_SPEED = { horse: 1.85, donkey: 1.55 };
export const isMountType = type => MOUNT_TYPES.includes(type);
export const mountSpeedMult = type => MOUNT_SPEED[type] || 1;
/* Pathfinding mobów: prosty BFS po siatce omijający wodę i ściany (max. węzłów bounded). */
export const mobWalkable = (x, y) => {
  if (isMine(x, y)) { const t = tileAt(x, y); return t !== 'minewall'; }
  const t = tileAt(x, y);
  if (t === 'water' || t === 'bank') return false;
  if (['house', 'mineentry', 'mineexit', 'templewall', 'intwall', 'minewall', 'arenawall'].includes(t)) return false;
  if (typeof t === 'string' && t.startsWith('int')) return false;
  if (resourceAt(x, y) === 'tree') return false;
  return true;
};
export const findPathStep = (sx, sy, tx, ty, maxNodes = 400) => {
  const s = { x: Math.round(sx), y: Math.round(sy) }, g = { x: Math.round(tx), y: Math.round(ty) };
  if (s.x === g.x && s.y === g.y) return null;
  if (Math.abs(g.x - s.x) + Math.abs(g.y - s.y) > 14) return null;
  const keyOf = (x, y) => x + ',' + y;
  const came = new Map([[keyOf(s.x, s.y), null]]);
  const q = [s]; let head = 0, found = false, expanded = 0;
  while (head < q.length && expanded < maxNodes) {
    const cur = q[head++]; expanded++;
    if (cur.x === g.x && cur.y === g.y) { found = true; break; }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy, k = keyOf(nx, ny);
      if (came.has(k)) continue;
      if (!(nx === g.x && ny === g.y) && !mobWalkable(nx, ny)) continue;
      came.set(k, cur); q.push({ x: nx, y: ny });
    }
  }
  if (!found) return null;
  let node = g, prev = null;
  while (node && !(node.x === s.x && node.y === s.y)) { prev = node; node = came.get(keyOf(node.x, node.y)); }
  return prev;
};
/* ---------- Dzienne oferty sklepu (legacy: tylko traderzy, patrz npcOffers) ---------- */
// Oferty są deterministyczne dla daty (UTC), więc klient i serwer widzą to samo bez tabel w bazie.
export const dailyKey = (d = new Date()) => new Date(d).toISOString().slice(0, 10);
const dateSeed = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);
export const DAILY_POOL = ['bread', 'torch', 'arrow', 'iron_ingot', 'coal', 'apple', 'potion_heal', 'potion_speed', 'golden_apple', 'diamond', 'emerald', 'leather', 'map', 'paper', 'book', 'cake', 'pumpkin', 'melon', 'cod', 'salmon', 'egg', 'feather', 'honeycomb', 'sugar', 'sugar_cane', 'charcoal', 'lily', 'cactus'];
const npcSeed = s => [...String(s)].reduce((a, c) => (a * 37 + c.charCodeAt(0)) | 0, 11);
export const npcOffers = (npcId, key) => {
  const rnd = seeded(npcSeed(npcId + ':' + key)), pool = [...DAILY_POOL], out = [];
  const minReps = [0, 0, REP_LEVELS[1] ? REP_LEVELS[1].min : 30, REP_LEVELS[2] ? REP_LEVELS[2].min : 80];
  while (out.length < 4 && pool.length) {
    const k = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    const base = ((SELL_PRICE[k] ?? RARITY_PRICE[ITEMS[k]?.[1]] ?? 3) * 2);
    const disc = .15 + .25 * rnd();
    out.push({ id: out.length, key: k, qty: k === 'arrow' ? 8 : 1, price: Math.max(1, Math.round(base * (1 - disc))), discount: Math.round(disc * 100), minRep: minReps[out.length] || 0 });
  }
  return out;
};
/* Poziomy reputacji u handlarzy: zniżka przy kupnie i odblokowane oferty dnia. */
export const REP_LEVELS = [
  { min: 0, name: 'Nieznajomy', discount: 0, unlock: 0 },
  { min: 30, name: 'Znajomy', discount: .05, unlock: 1 },
  { min: 80, name: 'Zaufany', discount: .1, unlock: 2 },
  { min: 160, name: 'Przyjaciel', discount: .18, unlock: 3 },
];
export const repLevelIndex = (rep = 0) => { const v = Math.max(0, Number(rep) || 0); let i = 0; while (i + 1 < REP_LEVELS.length && v >= REP_LEVELS[i + 1].min) i++; return i; };
export const repLevel = (rep = 0) => REP_LEVELS[repLevelIndex(rep)];
export const repDiscount = (rep = 0) => Math.min(.25, repLevel(rep).discount + Math.min(.07, Math.max(0, Number(rep) || 0) / 2000));
export const repUnlock = (rep = 0) => repLevel(rep).unlock;
export const NPC_SHOP_ITEMS = {
  mayor: ['bread', 'torch', 'map', 'paper'],
  smith: ['iron_ingot', 'coal', 'arrow', 'shield'],
  'desert-trader': ['emerald', 'sugar', 'cactus', 'gold_ingot'],
  'snow-hunter': ['bread', 'leather', 'salmon', 'snowball'],
  'snow-smith': ['coal', 'iron_ingot', 'iron_ore', 'torch'],
  'cherry-artist': ['paper', 'book', 'apple', 'flower'],
  'swamp-witch': ['potion_heal', 'potion_speed', 'sugar', 'glowstone_dust'],
  'savanna-trader': ['pumpkin', 'melon', 'carrot_seeds', 'potato_seeds', 'beetroot_seeds', 'pumpkin_seeds'],
  'jungle-trader': ['melon', 'melon_seeds', 'carrot_seeds', 'lily', 'sugar_cane'],
  joniczka: ['potion_heal', 'potion_speed'],
};
export const dailyOffers = key => {
  const rnd = seeded(dateSeed(key)), pool = [...DAILY_POOL], out = [];
  while (out.length < 3 && pool.length) {
    const k = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    const base = ((SELL_PRICE[k] ?? RARITY_PRICE[ITEMS[k]?.[1]] ?? 3) * 2);
    const disc = .2 + .2 * rnd();
    out.push({ id: out.length, key: k, qty: k === 'arrow' ? 8 : 1, price: Math.max(1, Math.round(base * (1 - disc))), discount: Math.round(disc * 100) });
  }
  return out;
};

/* ---------- Zaklinanie i naprawa ---------- */
export const ENCHANTS = {
  sharp: { name: 'Ostrze', max: 3, desc: '+1 obrażeń za poziom', kind: 'weapon' },
  eff: { name: 'Wydajność', max: 3, desc: '+10% szybkości kopania', kind: 'pickaxe' },
  prot: { name: 'Ochrona', max: 3, desc: '+1 pancerza', kind: 'armor' },
};
const isSword = k => /_sword$/.test(String(k));
const isPickaxe = k => /_pickaxe$/.test(String(k));
export const canEnchant = (itemKey, enchant) => {
  if (!ENCHANTS[enchant]) return false;
  if (enchant === 'sharp') return isSword(itemKey);
  if (enchant === 'eff') return isPickaxe(itemKey);
  return !!ARMOR[itemKey];
};
export const enchantLevel = (slot, key) => Math.max(0, Math.min(ENCHANTS[key]?.max || 0, Math.floor(Number(slot?.e?.[key]) || 0)));
// Koszt zaklęcia (w diamentach) rośnie z poziomem: 2, 4, 6.
export const enchantCost = (key, level) => 2 + 2 * Math.max(0, Math.min(2, Math.floor(Number(level) || 0)));
export const repairCost = slot => {
  const max = DURABILITY[slot?.k];
  if (!max) return null;
  const d = Math.max(0, Math.min(max, Number.isFinite(Number(slot.d)) ? Number(slot.d) : max));
  const missing = max - d;
  if (missing <= 0) return { missing: 0, iron: 0, mcoins: 0 };
  return { missing, iron: Math.max(1, Math.ceil(missing / 200)), mcoins: Math.max(3, Math.ceil(missing * .2)) };
};

/* ---------- Osiągnięcia ---------- */// test() liczy się na serwerze z danych konta; klient dostaje gotową listę.
export const ACHIEVEMENTS = [
  { key: 'lvl5', name: 'Wędrowiec', desc: 'Osiągnij poziom 5', test: s => s.level >= 5 },
  { key: 'lvl15', name: 'Doświadczony', desc: 'Osiągnij poziom 15', test: s => s.level >= 15 },
  { key: 'lvl30', name: 'Weteran', desc: 'Osiągnij poziom 30', test: s => s.level >= 30 },
  { key: 'quest5', name: 'Pomocna dłoń', desc: 'Ukończ 5 zadań', test: s => s.quests >= 5 },
  { key: 'quest15', name: 'Bohater wioski', desc: 'Ukończ 15 zadań', test: s => s.quests >= 15 },
  { key: 'chest5', name: 'Poszukiwacz', desc: 'Otwórz 5 skrzyń', test: s => s.chests >= 5 },
  { key: 'crypt', name: 'Za zamkniętymi drzwiami', desc: 'Otwórz kryptę', test: s => s.crypt },
  { key: 'rich', name: 'Bogacz', desc: 'Zbierz 1 000 MCOIN', test: s => s.wealth >= 1000 },
  { key: 'cape', name: 'Modniś', desc: 'Zdobądź pelerynę', test: s => s.cape },
  { key: 'collector', name: 'Kolekcjoner', desc: 'Zbierz 1000 przedmiotów', test: s => s.items >= 1000 },
  { key: 'arena', name: 'Mistrz Koloseum', desc: 'Ukończ wszystkie fale Koloseum Piasków', test: s => s.arena },
  { key: 'relics', name: 'Pielgrzym', desc: 'Zdobądź trzy relikty świątyń', test: s => s.relics >= 3 },
  { key: 'rider', name: 'Jeździec', desc: 'Osiodłaj wierzchowca', test: s => s.mount },
];

/* ---------- Dialogi z wyborami ---------- */
// Tematy są tylko dla klimatu — zadania i handel zostają niżej w oknie rozmowy.
export const DIALOGUE = {
  mayor: { topics: [
    { q: 'O wiosce', a: 'Zielone Doliny rosną od trzech pokoleń. Rzeka daje nam wodę, las drewno, a kopalnia—nadzieję i strach.' },
    { q: 'O kopalni', a: 'Górnicy mówią o światłach w głębi. Jeśli zejdziesz nisko, weź pochodnie i nie ufaj ciszy.' },
  ] },
  smith: { topics: [
    { q: 'O fachu', a: 'Dobre ostrze to nie siła, a cierpliwość. Trzy uderzenia, oddech, trzy uderzenia.' },
    { q: 'O metalu', a: 'Żelazo z gór jest twarde. Diament—nieugięty. Kiedyś nauczę Cię hartować stal.' },
  ] },
  miner: { topics: [
    { q: 'O głębinach', a: 'Na drugim piętrze jest zimno, na trzecim—cicho. To ta cisza jest najgorsza.' },
    { q: 'O rudach', a: 'Szmaragd trzyma się szczelin, diament lubi ciemne żyły. Szukaj tam, gdzie ściana błyszczy.' },
  ] },
  guard: { topics: [
    { q: 'O potworach', a: 'Zombie idą prosto, pająk zajdzie z boku, a creeper... creeper nie idzie. Czeka.' },
    { q: 'O radach', a: 'Nigdy nie walcz plecami do ciemnego korytarza. I zawsze miej gdzie uciec.' },
  ] },
  innkeeper: { topics: [
    { q: 'O gościach', a: 'Każdy wraca z kopalni inny. Jedni z diamentem, inni z blizną. Siadaj, opowiedz swoją.' },
    { q: 'O plotkach', a: 'Mówią, że Strażnik Głębin budzi się raz na dziesięć minut. Kto pierwszy, ten bogatszy.' },
  ] },
  mage: { topics: [
    { q: 'O wieży', a: 'Te kamienie pamiętają gwiazdy sprzed tysiąca lat. Ja tylko nasłuchuję.' },
    { q: 'O zaklęciach', a: 'Stół zaklęć zamienia diamenty w moc. Ostrze, wydajność, ochrona—wybieraj mądrze.' },
  ] },
  joniczka: { topics: [
    { q: 'O kwiatach', a: 'Każdy kwiat na polanie ma inne światło. Zbieraj tylko te, które świecą najmocniej.' },
    { q: 'O miksturach', a: 'Leczenie z jabłka i kwiatów, szybkość z kuli szlamu. Proste, prawda?' },
  ] },
  'desert-elder': { topics: [
    { q: 'O karawanach', a: 'Piasek zasypał trzy drogi, ale czwarta wciąż prowadzi do ruin na północy.' },
    { q: 'O wodzie', a: 'Studnia to życie. Dlatego proszę Cię o kamień, nie o złoto.' },
  ] },
  'snow-hunter': { topics: [
    { q: 'O wilkach', a: 'Wilki nie atakują bez powodu. Głód—tak, to powód. Zostaw im mięso.' },
    { q: 'O zimnie', a: 'Śnieg skrzypi inaczej, gdy ktoś idzie za Tobą. Słuchaj.' },
  ] },
  'cherry-monk': { topics: [
    { q: 'O spokoju', a: 'Płatki spadają, choć nikt ich nie prosi. Ty też możesz po prostu być.' },
    { q: 'O kapliczce', a: 'Zostaw dar, a światło odpowie. Nie zawsze tak, jak chcesz.' },
  ] },
  'savanna-elder': { topics: [
    { q: 'O sawannie', a: 'Akacja daje cień, a sawanna—miód i dynie. Trzeba tylko znać porę deszczową.' },
    { q: 'O handlu', a: 'Mój kupiec Amina ma trzcinę i miód. Powiedz jej, że zjednałem Ci zaufanie.' },
  ] },
  'jungle-elder': { topics: [
    { q: 'O dżungli', a: 'Dżungla rośnie szybciej niż ścieżki. Zostań na ścieżce, a dojdziesz do oazy.' },
    { q: 'O oazie', a: 'Woda jest czysta, arbuzy słodkie, a lilie kwitną o świcie.' },
  ] },
  'swamp-witch': { topics: [
    { q: 'O bagnie', a: 'Bagno nie zabija. Bagno tylko nie oddaje tego, co wzięło.' },
    { q: 'O ziołach', a: 'Zielone listki, czerwony kwiat, odrobina ognia. Reszta to cierpliwość.' },
  ] },
  'arena-master': { topics: [
    { q: 'O koloseum', a: 'Piasek pamięta każdą walkę. Trzy fale, a potem ja — Mistrz Koloseum. Wytrzymasz?' },
    { q: 'O żetonie', a: 'Żeton Mistrza nosi tylko ten, kto przetrwał wszystkie fale. Handlarze zapłacą za niego dobrze.' },
    { q: 'O pojedynkach', a: 'Dwóch wchodzi, jeden wychodzi. Stawkę ustalacie sami, a arena pilnuje, by nikt nie uciekł.' },
  ] },
};

/* ---------- Sezon ---------- */
export const seasonInfo = (d = new Date()) => {
  const m = new Date(d).getUTCMonth();
  if (m === 11 || m <= 1) return { name: 'Zima', icon: '❄' };
  if (m <= 4) return { name: 'Wiosna', icon: '✿' };
  if (m <= 7) return { name: 'Lato', icon: '☀' };
  return { name: 'Jesień', icon: '🍂' };
};

// Instancja kopalni jest per gracz: świat zwraca swoje bloki + prywatne zmiany w kopalni.
export const mergeWorldState = (world, mine) => ({
  blocks: [...(world?.blocks || []), ...(mine?.blocks || [])],
  removed: [...(world?.removed || []), ...(mine?.removed || [])],
  fills: [...(world?.fills || []), ...(mine?.fills || [])],
  crops: [...(world?.crops || [])],
});
export const duelMaxHp = (level, skills, armorPts) => levelStats(level).maxHp + skillEffects(skills).hp + Math.max(0, Number(armorPts) || 0) * 4;
/* ---------- Partie i gildie ---------- */
export const PARTY_MAX = 5, GUILD_MAX = 20;
export const validGuildTag = tag => /^[A-Z0-9]{2,5}$/.test(String(tag || ''));
export const validGuildName = name => {
  const s = String(name || '').trim();
  return s.length >= 3 && s.length <= 24 && /^[\p{L}0-9 _.-]+$/u.test(s);
};
export const cleanGuildName = name => String(name || '').trim().replace(/\s+/g, ' ');

/* ---------- Zadania dnia, tygodnia i seria ---------- */
export const DAILY_QUEST_POOL = [
  { key: 'mine_stone', name: 'Kamienny dzień', desc: 'Wykop 30 bloków', goal: 30, counter: 'mine', reward: { mcoins: 12, xp: 20 } },
  { key: 'kill_mobs', name: 'Czystka', desc: 'Pokonaj 6 potworów', goal: 6, counter: 'kill', reward: { mcoins: 16, xp: 25 } },
  { key: 'sell_items', name: 'Handel', desc: 'Sprzedaj 10 przedmiotów', goal: 10, counter: 'sell', reward: { mcoins: 10, xp: 15 } },
  { key: 'open_chests', name: 'Skarbiec', desc: 'Otwórz 2 skrzynie', goal: 2, counter: 'chest', reward: { mcoins: 10, xp: 20 } },
  { key: 'craft_items', name: 'Rzemiosło', desc: 'Wytwórz 5 przedmiotów', goal: 5, counter: 'craft', reward: { mcoins: 10, xp: 20 } },
  { key: 'fish', name: 'Wędkarz', desc: 'Złap 3 ryby', goal: 3, counter: 'fish', reward: { mcoins: 10, xp: 15 } },
  { key: 'brew', name: 'Alchemik', desc: 'Uwarz 2 mikstury', goal: 2, counter: 'brew', reward: { mcoins: 12, xp: 20 } },
  { key: 'quests', name: 'Pomocnik', desc: 'Oddaj 1 zadanie mieszkańcowi', goal: 1, counter: 'quest', reward: { mcoins: 14, xp: 25 } },
];
export const weekKey = (d = new Date()) => {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((t - y0) / 86400000) + 1) / 7);
  return t.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
};
const seededPick = (key, count) => {
  const rnd = seeded(dateSeed(key)), pool = [...DAILY_QUEST_POOL], out = [];
  while (out.length < count && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
};
export const dailyQuests = key => seededPick(key, 3);
export const weeklyQuest = key => {
  const q = seededPick(key, 1)[0];
  return { ...q, name: 'Tydzień: ' + q.name, goal: q.goal * 5, reward: { mcoins: q.reward.mcoins * 5, xp: q.reward.xp * 5 } };
};
export const streakBonus = count => 4 + 2 * Math.min(7, Math.max(0, count));

/* ---------- Ulepszanie sprzętu u kowadła ---------- */
export const UPGRADE_MAX = 3;
export const upgradeLevel = slot => Math.max(0, Math.min(UPGRADE_MAX, Math.floor(Number(slot?.u) || 0)));
export const upgradeCost = slot => {
  const lvl = upgradeLevel(slot);
  if (!(DURABILITY[slot?.k] || ARMOR[slot?.k]) || lvl >= UPGRADE_MAX) return null;
  return { level: lvl + 1, iron: 2 * (lvl + 1), mcoins: 60 * (lvl + 1) };
};

/* ---------- Znajomi ---------- */
export const FRIENDS_MAX = 30;
