import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOT_COUNT, emptySlots, normSlots, slotTotal, slotAdd, slotTake, slotsToInventory } from '../src/inventory.js';

test('emptySlots ma 36 pustych slotów', () => {
  const s = emptySlots();
  assert.equal(s.length, SLOT_COUNT);
  assert.equal(s.filter(Boolean).length, 0);
});

test('normSlots: nie-array daje puste sloty', () => {
  for (const bad of [null, undefined, 42, 'x', {}, []]) {
    assert.equal(normSlots(bad).length, SLOT_COUNT);
  }
});

test('normSlots: odrzuca nieznane klucze, złe ilości i przycina do 64', () => {
  const out = normSlots([
    { k: 'block-dirt', n: 999 },
    { k: 'nie_ma_takiego', n: 5 },
    { k: 'stone', n: 0 },
    { k: 'stick', n: -3 },
    { k: 'coal', n: 'x' },
    null,
    { k: 'apple', n: 3 },
  ]);
  assert.deepEqual(out[0], { k: 'block-dirt', n: 64 });
  assert.equal(out.filter(Boolean).length, 2);
  assert.deepEqual(out[6], { k: 'apple', n: 3 });
});

test('normSlots akceptuje stary format itemKey/quantity', () => {
  const out = normSlots([{ itemKey: 'apple', quantity: 4 }]);
  assert.deepEqual(out[0], { k: 'apple', n: 4 });
});

test('slotAdd: dokłada do istniejącego stosu, potem tworzy nowe', () => {
  const s = emptySlots();
  assert.equal(slotAdd(s, 'block-dirt', 24), 0);
  assert.deepEqual(s[0], { k: 'block-dirt', n: 24 });
  slotAdd(s, 'block-dirt', 100);
  assert.deepEqual(s[0], { k: 'block-dirt', n: 64 });
  assert.deepEqual(s[1], { k: 'block-dirt', n: 60 });
  assert.equal(slotTotal(s, 'block-dirt'), 124);
});

test('slotAdd: nie przekracza 36 slotów i zwraca resztę', () => {
  const s = emptySlots();
  const left = slotAdd(s, 'block-stone', 64 * 37);
  assert.equal(slotTotal(s, 'block-stone'), 64 * 36);
  assert.equal(left, 64);
});

test('slotAdd: nieznany przedmiot nic nie robi', () => {
  const s = emptySlots();
  assert.equal(slotAdd(s, 'nie_ma', 5), 5);
  assert.equal(s.filter(Boolean).length, 0);
});

test('slotTake: za dużo -> false i zero zmian', () => {
  const s = normSlots([{ k: 'block-wood', n: 10 }]);
  assert.equal(slotTake(s, 'block-wood', 11), false);
  assert.deepEqual(s[0], { k: 'block-wood', n: 10 });
});

test('slotTake: zbiera z kilku stosów i czyści puste', () => {
  const s = normSlots([{ k: 'coal', n: 64 }, { k: 'coal', n: 10 }]);
  assert.equal(slotTake(s, 'coal', 70), true);
  assert.equal(s[0], null);
  assert.deepEqual(s[1], { k: 'coal', n: 4 });
});

test('slotTake: zero to sukces bez zmian', () => {
  const s = normSlots([{ k: 'coal', n: 2 }]);
  assert.equal(slotTake(s, 'coal', 0), true);
  assert.deepEqual(s[0], { k: 'coal', n: 2 });
});

test('slotsToInventory sumuje i zachowuje nazwy oraz kolejność', () => {
  const s = normSlots([{ k: 'block-dirt', n: 64 }, { k: 'apple', n: 2 }, { k: 'block-dirt', n: 5 }]);
  const inv = slotsToInventory(s);
  assert.equal(inv.length, 2);
  assert.deepEqual(inv[0], { itemKey: 'block-dirt', itemName: 'Ziemia', rarity: 'common', quantity: 69 });
  assert.equal(inv[1].itemKey, 'apple');
});

test('normSlots: zachowuje zaklęcia i odrzuca nieznane klucze', () => {
  const out = normSlots([{ k: 'iron_sword', n: 1, d: 100, e: { sharp: 2, prot: 9, bogus: 3 } }]);
  assert.deepEqual(out[0].e, { sharp: 2, prot: 3 });
  const clean = normSlots([{ k: 'iron_sword', n: 1, d: 100, e: {} }]);
  assert.equal(clean[0].e, undefined);
});

test('normSlots: zachowuje ulepszenie u (0..3)', () => {
  const a = normSlots([{ k: 'iron_sword', n: 1, d: 100, u: 2 }]);
  assert.equal(a[0].u, 2);
  const b = normSlots([{ k: 'iron_sword', n: 1, d: 100, u: 9 }]);
  assert.equal(b[0].u, 3);
  const c = normSlots([{ k: 'iron_sword', n: 1, d: 100 }]);
  assert.equal(c[0].u, undefined);
});
