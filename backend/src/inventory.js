import { ITEMS, MAX_STACK, DURABILITY, ARMOR } from '../../src/shared/game.js';

export const SLOT_COUNT = 36;

export const emptySlots = () => Array.from({ length: SLOT_COUNT }, () => null);

// Przyjmuje cokolwiek z pliku JSON i zwraca bezpieczną tablicę 36 slotów.
export const normSlots = value => {
  const out = emptySlots();
  if (!Array.isArray(value)) return out;
  for (let i = 0; i < SLOT_COUNT; i++) {
    const s = value[i];
    if (!s || typeof s !== 'object') continue;
    const k = String(s.k ?? s.itemKey ?? '');
    const n = Math.floor(Number(s.n ?? s.quantity));
    if (!k || !ITEMS[k] || !Number.isFinite(n) || n < 1) continue;
    const max = DURABILITY[k];
    if (max || ARMOR[k]) {
      const d = Math.floor(Number(s.d));
      // Zaklęcia trzymamy na slocie: {sharp,eff,prot} 0..3. Nieznane klucze odpadają.
      const e = {};
      if (s.e && typeof s.e === 'object') for (const key of ['sharp', 'eff', 'prot']) {
        const lvl = Math.floor(Number(s.e[key]));
        if (Number.isFinite(lvl) && lvl > 0) e[key] = Math.min(3, lvl);
      }
      const u = Math.max(0, Math.min(3, Math.floor(Number(s.u) || 0)));
      // Nazwa z kowadła (pole `nm`): max 24 znaki, tylko sensowne znaki.
      const nm = typeof s.nm === 'string' ? s.nm.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
      out[i] = { k, n: 1, ...(max ? { d: Number.isFinite(d) && d > 0 ? Math.min(max, d) : max } : {}), ...(u ? { u } : {}), ...(Object.keys(e).length ? { e } : {}), ...(nm ? { nm } : {}) };
    } else {
      const nm = typeof s.nm === 'string' ? s.nm.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
      out[i] = { k, n: Math.min(MAX_STACK, n), ...(nm ? { nm } : {}) };
    }
  }
  return out;
};

export const slotTotal = (slots, key) =>
  Array.isArray(slots) ? slots.reduce((a, s) => a + (s && s.k === key ? s.n : 0), 0) : 0;

// Dokłada do istniejących stosów, potem wypełnia puste sloty. Zwraca ile nie zmieściło się.
export const slotAdd = (slots, key, qty) => {
  if (!ITEMS[key]) return Math.max(0, Math.floor(Number(qty) || 0));
  const dur = DURABILITY[key];
  let left = Math.max(0, Math.floor(Number(qty) || 0));
  if (!dur) for (const s of slots) {
    if (left <= 0) break;
    if (s && s.k === key && s.n < MAX_STACK) {
      const add = Math.min(MAX_STACK - s.n, left);
      s.n += add;
      left -= add;
    }
  }
  while (left > 0) {
    const free = slots.findIndex(s => !s);
    if (free < 0) break;
    const take = dur ? 1 : Math.min(MAX_STACK, left);
    slots[free] = dur ? { k: key, n: 1, d: dur } : { k: key, n: take };
    left -= take;
  }
  return left;
};

// Zabiera tylko wtedy, gdy łącznie jest dość sztuk (atomowo, bez częściowych ubytków).
export const slotTake = (slots, key, qty) => {
  let left = Math.max(0, Math.floor(Number(qty) || 0));
  if (!left) return true;
  if (slotTotal(slots, key) < left) return false;
  for (let i = 0; i < slots.length && left > 0; i++) {
    const s = slots[i];
    if (!s || s.k !== key) continue;
    const take = Math.min(s.n, left);
    s.n -= take;
    left -= take;
    if (s.n <= 0) slots[i] = null;
  }
  return true;
};

// Widok dla /overview: suma sztuk per itemKey, w kolejności pierwszego wystąpienia.
export const slotsToInventory = slots => {
  const map = new Map();
  for (const s of slots || []) {
    if (!s) continue;
    const meta = ITEMS[s.k] || [s.k, 'common'];
    const row = map.get(s.k) || { itemKey: s.k, itemName: meta[0], rarity: meta[1], quantity: 0 };
    row.quantity += s.n;
    map.set(s.k, row);
  }
  return [...map.values()];
};
