// Wspólne dane i generator świata (używane przez frontend i backend).
export const SIZE = 250;
export const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
export function biome(x, y) {
  const d = Math.hypot(x - 12, y - 12), v = Math.sin(x * .05 + 1) + Math.cos(y * .045 - .5) + Math.sin((x - y) * .03);
  if (d > 70 && v > .9) return 'desert';
  if (d > 20 && v < -.2) return 'forest';
  return 'plains';
}
const inMount = (x, y) => x >= 44 && x <= 90 && y >= 6 && y <= 50;
export const STRUCTS = [
  { t: 'house', x: 10, y: 8, w: 4, h: 4 }, { t: 'house', x: 20, y: 25, w: 3, h: 3 },
  { t: 'stall', x: 8, y: 10, w: 2, h: 2 }, { t: 'stall', x: 14, y: 9, w: 2, h: 2 },
  { t: 'torch', x: 10, y: 12, w: 1, h: 1 }, { t: 'torch', x: 13, y: 12, w: 1, h: 1 },
  { t: 'farm', x: 17, y: 9, w: 3, h: 3 },
  { t: 'hay', x: 20, y: 10, w: 1, h: 1 }, { t: 'hay', x: 20, y: 11, w: 1, h: 1 }, // dekoracja przy farmie
];
export const isRiver = (x, y) => Math.abs(x - (24 + Math.round(Math.sin(y * .12) * 3))) <= 2;
export function tileAt(x, y) {
  if (Math.abs(y - 19) < 1 && x > 10 && x < 44) return 'path'; // droga + most do kopalni
  const rx = 24 + Math.round(Math.sin(y * .12) * 3);
  if (Math.abs(x - rx) < 2) return 'water';
  if (Math.abs(x - rx) === 2) return 'bank';
  for (const s of STRUCTS) if (x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h) return s.t === 'farm' ? 'farm' : 'house';
  if (x > 7 && x < 17 && y > 7 && y < 15) return 'path';
  if (inMount(x, y)) return 'cave';
  if (biome(x, y) === 'desert') return 'sand';
  return hash(x, y) > .965 ? 'flower' : 'grass';
}
// Surowiec do wykopania na polu (null = puste). Głębiej w kopalni lepsze rudy.
export function resourceAt(x, y) {
  const t = tileAt(x, y);
  if (t === 'cave') {
    if (y % 9 < 2 || (x - 44) % 14 < 2) return null; // tunele
    const d = x - 44, r = hash(x + 9, y + 7);
    if (r > .97 && d > 30) return 'diamond_ore';
    if (r > .93 && d > 18) return 'gold_ore';
    if (r > .86 && d > 8) return 'iron_ore';
    if (r > .78) return 'coal_ore';
    return 'stone';
  }
  if (t === 'grass' || t === 'flower') return hash(x + 311, y - 97) > (biome(x, y) === 'forest' ? .78 : .93) ? 'tree' : null;
  return null;
}
export const NPCS = [
  { id: 'mayor', name: 'Burmistrz Alfred', x: 11, y: 13, color: '#6b3fa0', say: 'Witaj, wędrowcze! Nasza wioska potrzebuje pomocnej ręki.' },
  { id: 'smith', name: 'Kowal Brom', x: 15, y: 13, color: '#5a4632', apron: '#1f1f1f', say: 'Dobra stal wymaga dobrego kamienia i żelaza.' },
  { id: 'miner', name: 'Górnik Gruby', x: 42, y: 19, color: '#8b5a2b', hat: 'helmet', say: 'Kopalnia na wschodzie kryje skarby. Im głębiej, tym lepsze rudy.' },
];
export const ITEMS = {
  'block-dirt': ['Ziemia', 'common'], 'block-stone': ['Kamień', 'common'], 'block-wood': ['Deski dębowe', 'uncommon'],
  stick: ['Patyk', 'common'], coal: ['Węgiel', 'common'], iron_ore: ['Ruda żelaza', 'uncommon'], gold_ore: ['Ruda złota', 'rare'],
  iron_ingot: ['Sztabka żelaza', 'uncommon'], diamond: ['Diament', 'epic'], torch: ['Pochodnia', 'common'], apple: ['Jabłko', 'common'],
  wooden_pickaxe: ['Drewniany kilof', 'common'], stone_pickaxe: ['Kamienny kilof', 'uncommon'], iron_pickaxe: ['Żelazny kilof', 'rare'],
  diamond_pickaxe: ['Diamentowy kilof', 'epic'], iron_sword: ['Żelazny miecz', 'rare'],
};
export const DROPS = { tree: ['block-wood', 2], stone: ['block-stone', 1], coal_ore: ['coal', 1], iron_ore: ['iron_ore', 1], gold_ore: ['gold_ore', 1], diamond_ore: ['diamond', 1] };
export const TIERS = ['wooden_pickaxe', 'stone_pickaxe', 'iron_pickaxe', 'diamond_pickaxe'];
export const TOOL_NEED = { stone: 'wooden_pickaxe', coal_ore: 'wooden_pickaxe', iron_ore: 'stone_pickaxe', gold_ore: 'iron_pickaxe', diamond_ore: 'iron_pickaxe' };
// Receptury trzeba odkryć: eksperymentuj w siatce craftingu albo zdobądź wskazówkę od mieszkańców.
export const RECIPES = [
  { key: 'stick', in: { 'block-wood': 1 }, out: ['stick', 4] },
  { key: 'wooden_pickaxe', in: { 'block-wood': 3, stick: 2 }, out: ['wooden_pickaxe', 1] },
  { key: 'stone_pickaxe', in: { 'block-stone': 3, stick: 2 }, out: ['stone_pickaxe', 1] },
  { key: 'torch', in: { coal: 1, stick: 1 }, out: ['torch', 4] },
  { key: 'iron_ingot', in: { iron_ore: 1, coal: 1 }, out: ['iron_ingot', 1] },
  { key: 'iron_pickaxe', in: { iron_ingot: 3, stick: 2 }, out: ['iron_pickaxe', 1] },
  { key: 'iron_sword', in: { iron_ingot: 2, stick: 1 }, out: ['iron_sword', 1] },
  { key: 'diamond_pickaxe', in: { diamond: 3, stick: 2 }, out: ['diamond_pickaxe', 1] },
];
export const matchRecipe = ing => RECIPES.find(r => { const a = Object.keys(r.in), b = Object.keys(ing); return a.length === b.length && a.every(k => ing[k] === r.in[k]); });
export const QUESTS = [
  { key: 'm1', npc: 'mayor', title: 'Drewno na start', text: 'Zetnij drzewa i przynieś mi 4 deski. Pokażę Ci, jak zrobić kilof.', need: { 'block-wood': 4 }, reward: { xp: 20, mcoins: 15, recipes: ['stick', 'wooden_pickaxe'] } },
  { key: 'm2', npc: 'mayor', after: 'm1', title: 'Pierwsze narzędzie', text: 'Wytwórz drewniany kilof i pokaż mi go.', need: { wooden_pickaxe: 1 }, reward: { xp: 40, mcoins: 30, recipes: ['torch'] } },
  { key: 's1', npc: 'smith', after: 'm2', title: 'Kamień na kuźnię', text: 'Wykop w kopalni 10 kamieni.', need: { 'block-stone': 10 }, reward: { xp: 40, mcoins: 25, recipes: ['stone_pickaxe'] } },
  { key: 'g1', npc: 'miner', after: 'm2', title: 'Węgiel do latarni', text: 'Przynieś 5 sztuk węgla.', need: { coal: 5 }, reward: { xp: 50, mcoins: 40, recipes: ['iron_ingot'] } },
  { key: 'g2', npc: 'miner', after: 'g1', title: 'Żelazo!', text: 'Wytop 3 sztabki żelaza. Ruda + węgiel.', need: { iron_ingot: 3 }, reward: { xp: 80, mcoins: 60, recipes: ['iron_pickaxe', 'iron_sword'] } },
  { key: 's2', npc: 'smith', after: 'g2', title: 'Miecz dla straży', text: 'Potrzebuję żelaznego miecza.', need: { iron_sword: 1 }, reward: { xp: 90, mcoins: 80, recipes: [] } },
  { key: 's3', npc: 'smith', after: 's2', title: 'Diamentowa wyprawa', text: 'Przynieś 2 diamenty z głębi kopalni (żelazny kilof!).', need: { diamond: 2 }, reward: { xp: 200, mcoins: 150, recipes: ['diamond_pickaxe'] } },
];
