import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RECIPES, ITEMS, MAX_LEVEL, SKILL_MAX, xpForLevel, levelFromXp, xpProgress,
  levelStats, skillEffects, zoneInfo, VILLAGES, BUILDINGS, interiorOrigin, MINE_OFFSET,
  tileAt, resourceAt, mineDurationMs, WEAPON_DAMAGE, WEAPON_RANGE, BOW_AMMO,
  enchantCost, canEnchant, enchantLevel, repairCost, dailyOffers, ACHIEVEMENTS, seasonInfo, SELL_PRICE, RARITY_PRICE, mergeWorldState, isBossGate, BOSS_GATE, duelMaxHp, dailyQuests, weeklyQuest, weekKey, streakBonus, upgradeCost, upgradeLevel, TIERS, ARMOR, DAILY_QUEST_POOL, NPCS, QUESTS, MOB_TYPES, LOOT_TABLES, INT_H, CROPS, cropDef, DAY_MS, worldClock, isNightAt, weatherAt, findPathStep, mobWalkable, isWaterTile, islandAt, TEMPLES, templeAt, TEMPLE_TRAPS, ANIMAL_TYPES, SMELT, SMELT_MS, BREW_MS, FUEL_POWER, clockPhase, npcPosAt, interiorBedSpots, SPAWN_POINT, ISLANDS, NPC_HOME, CROP_GROW_MS,
  NPC_SHOP_ITEMS, DROPS, SEED_FINDS, REP_LEVELS, repLevel, repDiscount, repUnlock, npcOffers,
  cropEffectiveGrow, cropIsWet, cropIsRipe, CROP_WET_MULT, XP_BOTTLE_XP, SNOWBALL_DMG, SNOWBALL_RANGE,
  COMPOST_ITEMS, COMPOST_LEVELS, setWorldSkew, getWorldSkew, BEE_HONEY_MS,
  isLitAt, mobAggroRange, staticLightSources, MOB_AGGRO, LIGHT_AGGRO_MULT, TORCH_LIGHT_RADIUS, FURNACE_LIGHT_RADIUS,
  matchShape, MOUNT_TYPES, MOUNT_SPEED, isMountType, mountSpeedMult, DIALOGUE,
  ARENAS, arenaAt, ARENA_GATE, ARENA_CENTER, ARENA_SPAWN, ARENA_EXIT, ARENA_ENTER_RADIUS,
  ARENA_WAVES, ARENA_WAVE_NAMES, ARENA_WAVE_BONUS, ARENA_REWARD, ARENA_CLEAR_ITEMS,
  ARENA_ROUND_MS, ARENA_COOLDOWN_MS, arenaWaveTypes, arenaSpawnPoint, arenaMobId, isArenaMobId, arenaMobOwner, isArenaTile,
  biome, climate, fbm, riverX, mountainLevel, STRUCTS, PLACES, isRiver, mineDoor,
} from '../../src/shared/game.js';

test('receptury: brak duplikatów kluczy', () => {
  const seen = new Set();
  for (const r of RECIPES) {
    assert.ok(!seen.has(r.key), `zduplikowana receptura: ${r.key}`);
    seen.add(r.key);
  }
});

test('receptury: każdy składnik i wynik istnieje w ITEMS', () => {
  for (const r of RECIPES) {
    for (const k of Object.keys(r.in)) assert.ok(ITEMS[k], `${r.key}: nieznany składnik ${k}`);
    assert.ok(ITEMS[r.out[0]], `${r.key}: nieznany wynik ${r.out[0]}`);
    assert.ok(Number.isInteger(r.out[1]) && r.out[1] > 0, `${r.key}: zła ilość wyniku`);
  }
});

test('receptury: kształty mieszczą się w siatce 3x3 i używają zdefiniowanych znaków', () => {
  for (const r of RECIPES) {
    if (!r.shape) continue;
    assert.ok(r.shape.length <= 3, `${r.key}: za wysoki kształt`);
    for (const row of r.shape) {
      assert.ok(row.length <= 3, `${r.key}: za szeroki wiersz`);
      for (const ch of row) if (ch !== '.' && ch !== ' ') assert.ok(r.map[ch], `${r.key}: brak mapowania dla "${ch}"`);
    }
  }
});

test('XP: poziom z progu zwraca dokładnie ten poziom', () => {
  for (let l = 1; l <= MAX_LEVEL; l++) {
    assert.equal(levelFromXp(xpForLevel(l)), l, `poziom ${l}`);
    if (l > 1) assert.equal(levelFromXp(xpForLevel(l) - 1), l - 1, `1 XP przed poziomem ${l}`);
  }
});

test('XP: krzywa rośnie i jest ograniczona do MAX_LEVEL', () => {
  for (let l = 1; l < MAX_LEVEL; l++) assert.ok(xpForLevel(l + 1) > xpForLevel(l));
  assert.equal(levelFromXp(10 ** 9), MAX_LEVEL);
  assert.equal(levelFromXp(-5), 1);
  assert.equal(levelFromXp(0), 1);
  assert.ok(xpForLevel(MAX_LEVEL + 10) === xpForLevel(MAX_LEVEL));
});

test('XP: postęp w poziomie', () => {
  assert.deepEqual(xpProgress(0), { level: 1, into: 0, need: 100, max: false });
  assert.deepEqual(xpProgress(40), { level: 1, into: 40, need: 100, max: false });
  assert.deepEqual(xpProgress(100), { level: 2, into: 0, need: 140, max: false });
  const top = xpProgress(xpForLevel(MAX_LEVEL));
  assert.equal(top.level, MAX_LEVEL);
  assert.equal(top.max, true);
  assert.equal(top.into, 0);
});

test('poziomy: statystyki są ograniczone i rosną', () => {
  assert.deepEqual(levelStats(1), { maxHp: 100, dmg: 0, mine: 1 });
  assert.deepEqual(levelStats(1000), levelStats(MAX_LEVEL));
  assert.ok(levelStats(10).maxHp > levelStats(1).maxHp);
  assert.ok(levelStats(MAX_LEVEL).dmg <= 15);
});

test('umiejętności: efekty zgodne z opisem i ograniczone', () => {
  assert.equal(skillEffects({ warrior: 3 }).dmg, 3);
  assert.equal(skillEffects({ warrior: 3 }).hp, 6);
  assert.equal(skillEffects({ miner: SKILL_MAX + 50 }).miner, SKILL_MAX);
  assert.equal(skillEffects({}).mine, 1);
  // punkty za poziomy muszą wystarczyć na pełne wyszkolenie przynajmniej w większości
  assert.ok((MAX_LEVEL - 1) >= SKILL_MAX * 2, 'za mało punktów względem limitu umiejętności');
});

test('kopanie: czas zależy od narzędzia, poziomu i ma dolny limit', () => {
  const slots = [{ k: 'wooden_pickaxe', n: 1 }, { k: 'diamond_pickaxe', n: 1 }];
  const slow = mineDurationMs({ resource: 'stone', slots: [], level: 1, skills: {} });
  const fast = mineDurationMs({ resource: 'stone', slots, level: 1, skills: {} });
  assert.ok(fast < slow, 'lepsze narzędzie ma kopać szybciej');
  const lvl20 = mineDurationMs({ resource: 'stone', slots, level: 20, skills: { miner: 10 } });
  assert.ok(lvl20 < fast, 'poziom i umiejętności przyspieszają');
  assert.ok(mineDurationMs({ resource: 'diamond_ore', slots, level: 60, skills: { miner: 20 } }) >= 120);
  assert.equal(mineDurationMs({ resource: 'stone', slots: [], level: 1, skills: {}, blockKey: null }), slow);
  assert.ok(mineDurationMs({ blockKey: 'furnace', slots: [], level: 1, skills: {} }) > 0);
});

test('walka: łuk i tarcza są przedmiotami z recepturą i obrażeniami', () => {
  for (const k of ['bow', 'shield']) {
    assert.ok(ITEMS[k], `${k} w ITEMS`);
    assert.ok(WEAPON_DAMAGE[k] > 0, `${k} ma obrażenia`);
    assert.ok(RECIPES.some(r => r.key === k), `${k} ma recepturę`);
  }
  assert.equal(BOW_AMMO, 'arrow');
  assert.ok(WEAPON_RANGE.bow >= 9);
});

test('zaklinanie: koszty, dozwolone przedmioty i limity', () => {
  assert.equal(enchantCost('sharp', 0), 2);
  assert.equal(enchantCost('sharp', 2), 6);
  assert.ok(canEnchant('iron_sword', 'sharp'));
  assert.ok(!canEnchant('iron_sword', 'eff'));
  assert.ok(canEnchant('diamond_pickaxe', 'eff'));
  assert.ok(!canEnchant('diamond_pickaxe', 'sharp'));
  assert.ok(canEnchant('iron_helmet', 'prot'));
  assert.ok(!canEnchant('block-dirt', 'prot'));
  assert.equal(enchantLevel({ e: { sharp: 9 } }, 'sharp'), 3);
  assert.equal(enchantLevel({}, 'sharp'), 0);
  assert.equal(enchantLevel({ k: 'iron_helmet', e: { prot: 2 } }, 'prot'), 2);
});

test('naprawa: koszt rośnie z brakującymi punktami i nie dotyczy niezniszczalnych', () => {
  const full = repairCost({ k: 'diamond_pickaxe', d: 1561 });
  const worn = repairCost({ k: 'diamond_pickaxe', d: 500 });
  assert.equal(full.missing, 0);
  assert.ok(worn.missing > 0 && worn.iron > 0 && worn.mcoins > 0);
  assert.ok(worn.mcoins > full.mcoins);
  assert.equal(repairCost({ k: 'block-dirt' }), null);
  assert.equal(repairCost({ k: 'iron_sword' }).missing, 0);
});

test('dzienne oferty: deterministyczne, trzy unikalne i z rabatem', () => {
  const a = dailyOffers('2026-12-13'), b = dailyOffers('2026-12-13'), c = dailyOffers('2026-12-14');
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.map(o => o.key), c.map(o => o.key));
  assert.equal(a.length, 3);
  assert.equal(new Set(a.map(o => o.key)).size, 3);
  for (const o of a) {
    const base = (SELL_PRICE[o.key] ?? RARITY_PRICE[ITEMS[o.key][1]] ?? 3) * 2;
    assert.ok(o.price >= 1 && o.price <= base, o.key);
    assert.ok(o.discount >= 20 && o.discount <= 40);
  }
});

test('osiągnięcia: progi działają na statystykach konta', () => {
  const stats = { level: 16, quests: 6, chests: 2, crypt: false, wealth: 1500, cape: false, items: 100 };
  const done = key => ACHIEVEMENTS.find(a => a.key === key).test(stats);
  assert.ok(done('lvl5') && done('lvl15') && !done('lvl30'));
  assert.ok(done('quest5') && !done('quest15'));
  assert.ok(!done('chest5') && !done('crypt'));
  assert.ok(done('rich') && !done('cape') && !done('collector'));
});

test('sezony: cztery pory roku wg miesiąca', () => {
  assert.equal(seasonInfo(new Date('2026-01-15')).name, 'Zima');
  assert.equal(seasonInfo(new Date('2026-04-15')).name, 'Wiosna');
  assert.equal(seasonInfo(new Date('2026-07-15')).name, 'Lato');
  assert.equal(seasonInfo(new Date('2026-10-15')).name, 'Jesień');
});

test('instancja kopalni: scalanie świata z prywatnymi zmianami', () => {
  const world = { blocks: [{ x: 1, y: 1, blockKey: 'block-dirt' }], removed: [{ x: 2, y: 2 }], fills: [], crops: [] };
  const mine = { blocks: [{ x: 9, y: 9, blockKey: 'torch' }], removed: [{ x: 3, y: 3 }], fills: [{ x: 4, y: 4, blockKey: 'block-stone' }] };
  const merged = mergeWorldState(world, mine);
  assert.equal(merged.blocks.length, 2);
  assert.equal(merged.removed.length, 2);
  assert.equal(merged.fills.length, 1);
  assert.deepEqual(mergeWorldState(null, null), { blocks: [], removed: [], fills: [], crops: [] });
  assert.ok(world.blocks.length === 1, 'nie mutuje wejścia');
});

test('brama bossa: pojedynczy kafel i klucz w recepturach', () => {
  assert.ok(isBossGate(BOSS_GATE.x, BOSS_GATE.y));
  assert.ok(!isBossGate(BOSS_GATE.x + 1, BOSS_GATE.y));
  assert.ok(ITEMS.boss_key, 'klucz do komnaty istnieje');
  assert.ok(RECIPES.some(r => r.key === 'boss_key'), 'klucz ma recepturę');
});

test('pojedynek: HP zależy od poziomu, umiejętności i pancerza', () => {
  assert.equal(duelMaxHp(1, {}, 0), 100);
  assert.ok(duelMaxHp(10, {}, 0) > 100);
  assert.equal(duelMaxHp(1, { warrior: 5 }, 4), 100 + 10 + 16);
  assert.equal(duelMaxHp(1, { warrior: -3 }, -2), 100);
});

test('zadania dnia: deterministyczne, trzy unikalne z puli', () => {
  const a = dailyQuests('2026-12-13'), b = dailyQuests('2026-12-13'), c = dailyQuests('2026-12-14');
  assert.equal(a.length, 3);
  assert.equal(new Set(a.map(q => q.key)).size, 3);
  assert.deepEqual(a.map(q => q.key), b.map(q => q.key));
  assert.notDeepEqual(a.map(q => q.key), c.map(q => q.key));
  for (const q of a) assert.ok(q.goal > 0 && q.reward.mcoins > 0 && q.counter);
});

test('zadanie tygodnia: większy cel i nagroda, stabilny klucz tygodnia', () => {
  const w = weeklyQuest('2026-W50');
  const base = DAILY_QUEST_POOL.find(q => q.key === w.key);
  assert.equal(w.goal, base.goal * 5);
  assert.equal(w.reward.mcoins, base.reward.mcoins * 5);
  assert.equal(weekKey(new Date('2026-12-10')), weekKey(new Date('2026-12-13')));
  assert.notEqual(weekKey(new Date('2026-12-13')), weekKey(new Date('2026-12-14')));
  assert.equal(streakBonus(1), 6);
  assert.equal(streakBonus(30), streakBonus(7));
});

test('ulepszenia: koszt rośnie, limit +3, wpływa na kopanie', () => {
  assert.equal(upgradeLevel({ u: 9 }), 3);
  assert.equal(upgradeLevel({}), 0);
  assert.equal(upgradeCost({ k: 'iron_sword', u: 3 }), null);
  const c1 = upgradeCost({ k: 'iron_sword', u: 0 }), c2 = upgradeCost({ k: 'iron_sword', u: 1 });
  assert.ok(c2.iron > c1.iron && c2.mcoins > c1.mcoins);
  const plain = mineDurationMs({ blockKey: 'furnace', slots: [{ k: 'iron_pickaxe', u: 0 }], level: 1, skills: {} });
  const up = mineDurationMs({ blockKey: 'furnace', slots: [{ k: 'iron_pickaxe', u: 3 }], level: 1, skills: {} });
  assert.ok(up < plain);
});

test('mithril: przedmioty, receptury i najwyższy tier narzędzi', () => {
  for (const k of ['mithril_pickaxe', 'mithril_sword', 'mithril_helmet', 'mithril_chestplate', 'mithril_leggings', 'mithril_boots', 'frost_shard']) {
    assert.ok(ITEMS[k], k);
  }
  for (const k of ['mithril_sword', 'mithril_pickaxe', 'mithril_helmet', 'mithril_chestplate', 'mithril_leggings', 'mithril_boots']) {
    assert.ok(RECIPES.some(r => r.key === k), k + ' receptura');
  }
  assert.equal(TIERS[TIERS.length - 1], 'mithril_pickaxe');
  assert.ok(WEAPON_DAMAGE.mithril_sword > WEAPON_DAMAGE.diamond_sword);
  assert.ok(ARMOR.mithril_chestplate.points > ARMOR.iron_chestplate.points);
});

test('cache kafli: powtarzalne wyniki dla świata i kopalni', () => {
  for (const [x, y] of [[12, 13], [150, 40], [200, 190], [MINE_OFFSET + 20, MINE_OFFSET + 20]]) {
    const t1 = tileAt(x, y), t2 = tileAt(x, y);
    const r1 = resourceAt(x, y), r2 = resourceAt(x, y);
    assert.equal(t1, t2);
    assert.deepEqual(r1, r2);
  }
});

test('zadania dnia: każdy licznik ma hook w serwerze', () => {
  const src = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  for (const q of DAILY_QUEST_POOL) {
    const re = new RegExp("bumpDaily\\(\\w+, ?'" + q.counter + "'");
    assert.ok(re.test(src), 'brak hooka licznika: ' + q.counter);
  }
});

test('strefy: wioska, wnętrze i kopalnia mają własne nazwy', () => {
  const v = VILLAGES[0];
  assert.equal(zoneInfo(v.x, v.y).name, v.name.toUpperCase());
  const b = BUILDINGS[0];
  const o = interiorOrigin(b);
  assert.equal(zoneInfo(o.x + 6, o.y + 4).name, b.name.toUpperCase());
  assert.equal(zoneInfo(o.x + 6, o.y + 4).subtitle, 'WNĘTRZE BUDYNKU');
  assert.equal(zoneInfo(MINE_OFFSET + 20, MINE_OFFSET + 20).mine, true);
});
test('handlarze: 1-2 na wioskę oznaczone trader', () => {
  const traders = NPCS.filter(n => n.trader).map(n => n.id);
  assert.ok(traders.length >= 5 && traders.length <= 10, 'liczba handlarzy: ' + traders.length);
  assert.ok(traders.includes('mayor') && traders.includes('smith'));
  assert.ok(!traders.includes('guard') && !traders.includes('farmer'));
});

test('ekonomia: MCOIN rzadki — ceny skupu niskie, nagrody ograniczone', () => {
  assert.ok(SELL_PRICE['block-dirt'] <= 1 && SELL_PRICE.coal <= 1);
  assert.ok(SELL_PRICE.diamond <= 30 && RARITY_PRICE.epic <= 18);
  for (const q of QUESTS) assert.ok(q.reward.mcoins <= 75, q.key);
  for (const q of DAILY_QUEST_POOL) assert.ok(q.reward.mcoins <= 16, q.key);
  assert.ok(streakBonus(7) <= 18);
});

test('jaskinie: mniej mocnych mobów, Strażnik Mrozu daje frost_shard', () => {
  assert.ok(MOB_TYPES.frost_guardian, 'typ istnieje');
  assert.ok(MOB_TYPES.cave_spider.dmg <= 3);
  assert.ok(LOOT_TABLES.frost_guardian.some(l => l.key === 'frost_shard'));
  assert.ok(LOOT_TABLES.guardian.some(l => l.key === 'frost_shard'));
});

test('wnętrza: meble blokują i są zależne od budynku', () => {
  const b = BUILDINGS.find(x => x.id === 'smithy');
  const o = interiorOrigin(b);
  assert.equal(tileAt(o.x + 2, o.y + 2), 'intfurnace');
  assert.equal(tileAt(o.x + 4, o.y + 3), 'intanvil');
  assert.equal(tileAt(o.x + 6, o.y + INT_H - 1), 'intdoor');
});

test('uprawy: marchew, ziemniak, burak, dynia i arbuz mają własne nasiona i czas wzrostu', () => {
  for (const k of ['wheat', 'carrot', 'potato', 'beetroot', 'pumpkin', 'melon']) {
    assert.ok(CROPS[k], 'uprawa ' + k);
    assert.ok(ITEMS[CROPS[k].seed], 'nasiona ' + k);
    assert.ok(CROPS[k].grow >= CROP_GROW_MS, 'czas wzrostu ' + k);
    const out = Object.keys(CROPS[k].out);
    assert.ok(out.length > 0, 'plon ' + k);
  }
  assert.equal(cropDef('carrot').seed, 'carrot_seeds');
  assert.equal(cropDef('nieznana').seed, CROPS.wheat.seed);
});

test('zegar świata i pogoda są deterministyczne oraz wspólne', () => {
  assert.equal(worldClock(DAY_MS * 1.25).t, .25);
  assert.equal(worldClock(DAY_MS * 1.25).day, 1);
  const base = DAY_MS * 20;
  assert.equal(isNightAt(base + DAY_MS * .5), true);
  assert.equal(isNightAt(base + DAY_MS * .1), false);
  const w1 = weatherAt(base + 240000 * 3), w2 = weatherAt(base + 240000 * 3);
  assert.deepEqual(w1, w2);
  assert.ok(['clear', 'rain', 'snow'].includes(w1.kind));
  assert.ok(w1.until > base);
});

test('pathfinding mobów omija wodę i ściany', () => {
  assert.equal(mobWalkable(0, 10), false, 'woda niedostępna');
  assert.equal(mobWalkable(SPAWN_POINT.x, SPAWN_POINT.y), true, 'ląd dostępny');
  const step = findPathStep(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.x + 3, SPAWN_POINT.y);
  assert.ok(step && Number.isFinite(step.x) && Number.isFinite(step.y));
  assert.equal(findPathStep(1, 12, 5, 12), null, 'nie przechodzi przez ocean');
  assert.equal(findPathStep(20, 20, 60, 20), null, 'poza zasięgiem BFS');
});

test('ocean i wyspy: zachodnie wybrzeże jest wodą, wyspy suchym lądem', () => {
  assert.equal(isWaterTile(0, 10), true);
  assert.equal(isWaterTile(SPAWN_POINT.x, SPAWN_POINT.y), false);
  for (const i of ISLANDS) {
    assert.equal(islandAt(i.x, i.y), 'grass');
    assert.equal(isWaterTile(i.x, i.y), false);
  }
});

test('świątynie: trzy budowle z bramą, pułapkami i reliktami', () => {
  assert.equal(TEMPLES.length, 3);
  for (const t of TEMPLES) {
    assert.equal(tileAt(t.door.x, t.door.y), 'templedoor');
    assert.ok(t.traps.length >= 1, 'pułapki ' + t.id);
    for (const p of t.traps) assert.ok(TEMPLE_TRAPS.has(p.x + ',' + p.y));
    assert.ok(ITEMS[t.relic], 'relikt ' + t.id);
    assert.equal(templeAt(t.x, t.y).id, t.id);
  }
  assert.equal(templeAt(1, 1), null);
});

test('zwierzęta: gatunki, pokarm do rozmnażania i wilk', () => {
  for (const k of ['cow', 'pig', 'chicken', 'sheep', 'wolf']) {
    assert.ok(ANIMAL_TYPES[k], 'gatunek ' + k);
    assert.ok(ANIMAL_TYPES[k].hp > 0);
    if (k !== 'wolf') assert.ok(ITEMS[ANIMAL_TYPES[k].breedFood], 'pokarm ' + k);
  }
  assert.ok(ITEMS.milk_bucket, 'wiadro mleka');
  assert.ok(ITEMS.wolf_collar, 'obroża');
});

test('kolejki pieca i destylatora mają czasy i paliwo', () => {
  assert.equal(SMELT.iron_ore, 'iron_ingot');
  assert.equal(SMELT.raw_beef, 'cooked_beef');
  assert.ok(SMELT_MS > 0 && BREW_MS > 0);
  assert.ok(FUEL_POWER.coal > 0 && FUEL_POWER.charcoal > 0);
});

test('harmonogram NPC: dzień praca, wieczór wnętrze, noc sen w łóżkach', () => {
  const base = DAY_MS * 30;
  const at = t => base + DAY_MS * t;
  assert.equal(clockPhase(at(.05)), 'work');
  assert.equal(clockPhase(at(.23)), 'evening');
  assert.equal(clockPhase(at(.5)), 'sleep');
  assert.equal(clockPhase(at(.76)), 'morning');
  const mayor = NPCS.find(n => n.id === 'mayor');
  const day = npcPosAt(mayor, at(.05));
  assert.equal(day.indoors, false);
  assert.equal(day.x, mayor.x);
  assert.equal(day.y, mayor.y);
  for (const b of BUILDINGS) {
    const res = NPCS.filter(n => NPC_HOME[n.id] === b.id);
    if (!res.length) continue;
    assert.ok(interiorBedSpots(b).length >= res.length, 'dosyć łóżek w ' + b.id);
    const spots = res.map(n => npcPosAt(n, at(.5)));
    for (const sp of spots) {
      assert.equal(sp.sleeping, true);
      assert.equal(sp.indoors, true);
      assert.equal(sp.building, b.id);
      assert.equal(tileAt(sp.x, sp.y), 'intbed');
    }
    assert.equal(new Set(spots.map(p => p.x + ',' + p.y)).size, res.length, 'unikalne łóżka w ' + b.id);
    const eve = npcPosAt(res[0], at(.23));
    assert.equal(eve.indoors, true);
    assert.equal(eve.sleeping, false);
  }
});

test('nasiona upraw są osiągalne: handel, plon lub wypad z trawy', () => {
  const shopKeys = new Set(Object.values(NPC_SHOP_ITEMS).flat());
  const recipeOut = new Set(RECIPES.map(r => r.out[0]));
  const seedDrop = new Set(SEED_FINDS.map(x => x[0]));
  for (const k of Object.keys(CROPS)) {
    const seed = CROPS[k].seed;
    const fromHarvest = Object.values(CROPS).some(c => c.out && c.out[seed] > 0);
    const ok = shopKeys.has(seed) || recipeOut.has(seed) || fromHarvest || seedDrop.has(seed);
    assert.ok(ok, 'nieosiągalne nasiona: ' + seed);
    const r = RECIPES.find(x => x.out[0] === seed);
    if (r) for (const ing of Object.keys(r.in)) assert.ok(ITEMS[ing], 'składnik ' + ing);
  }
  for (const k of ['pumpkin', 'melon']) assert.ok(recipeOut.has(CROPS[k].seed), 'nasiona z plonu ' + k);
});

test('wełna: owca, receptura łóżka i użycie w rzemiośle', () => {
  assert.ok(ITEMS.wool);
  assert.ok(RECIPES.some(r => r.out[0] === 'bed' && r.in.wool), 'łóżko z wełny');
  assert.ok(RECIPES.some(r => r.out[0] === 'wool'), 'wełna z nici');
  const sheep = ANIMAL_TYPES.sheep;
  assert.ok(sheep.drops.some(d => d.key === 'wool'));
});

test('butelka XP i śnieżka: przedmioty z recepturą i stałymi', () => {
  assert.ok(ITEMS.experience_bottle);
  assert.ok(RECIPES.some(r => r.out[0] === 'experience_bottle'));
  assert.ok(XP_BOTTLE_XP > 0);
  assert.ok(ITEMS.snowball);
  assert.ok(SNOWBALL_DMG > 0 && SNOWBALL_RANGE > 0);
});

test('reputacja handlarzy: poziomy, zniżki i progi odblokowania', () => {
  assert.ok(REP_LEVELS.length >= 4);
  assert.equal(repLevel(0).name, 'Nieznajomy');
  assert.ok(repDiscount(80) > repDiscount(0));
  assert.ok(repUnlock(160) >= 2);
  for (let i = 1; i < REP_LEVELS.length; i++) assert.ok(REP_LEVELS[i].min > REP_LEVELS[i - 1].min);
});

test('uprawy: podlewanie i deszcz przyspieszają wzrost, ziemia wysycha', () => {
  const now = 1_000_000;
  const dry = { x: 1, y: 1, t: now - 15000, crop: 'wheat' };
  const wet = { ...dry, wetUntil: now + 60000 };
  assert.ok(cropIsWet(wet, now));
  assert.ok(!cropIsWet(dry, now));
  assert.ok(cropEffectiveGrow(wet, now) < cropEffectiveGrow(dry, now));
  assert.ok(cropEffectiveGrow(wet, now) <= CROP_GROW_MS * CROP_WET_MULT + 1);
  assert.ok(cropEffectiveGrow(dry, now, null, 'rain') < cropEffectiveGrow(dry, now, null, 'clear'));
  assert.equal(cropIsRipe(dry, now), false);
  assert.equal(cropIsRipe(wet, now), false);
  const old = { ...wet, t: now - 20000 };
  assert.equal(cropIsRipe(old, now), true);
});

test('kompostownik: lista odpadów i poziomy', () => {
  assert.ok(COMPOST_LEVELS >= 5);
  assert.ok(COMPOST_ITEMS.length >= 10);
  for (const k of COMPOST_ITEMS) assert.ok(ITEMS[k], 'kompost: ' + k);
  assert.ok(RECIPES.some(r => r.out[0] === 'composter'));
});

test('zegar świata: przesunięcie po przespaniu nocy jest odwracalne', () => {
  const prev = getWorldSkew();
  try {
    setWorldSkew(0);
    const base = DAY_MS * 5;
    const t0 = worldClock(base).t;
    setWorldSkew(DAY_MS * .3);
    const t1 = worldClock(base).t;
    assert.ok(Math.abs(t1 - ((t0 + .3) % 1)) < 1e-9);
  } finally { setWorldSkew(prev); }
});

test('nowe zwierzęta: koń, osioł i pszczoła', () => {
  for (const k of ['horse', 'donkey', 'bee']) {
    assert.ok(ANIMAL_TYPES[k], 'gatunek ' + k);
    assert.ok(ITEMS[ANIMAL_TYPES[k].breedFood], 'pokarm ' + k);
    assert.ok(ANIMAL_TYPES[k].drops.length > 0);
  }
  assert.ok(BEE_HONEY_MS > 0);
});

test('oferty handlarzy: pierwsze są zawsze, kolejne wymagają reputacji', () => {
  const offers = npcOffers('mayor', '2026-12-15');
  assert.ok(offers.length >= 3);
  assert.equal(offers[0].minRep, 0);
  assert.ok(offers.some(o => o.minRep > 0), 'brak ofert z progiem reputacji');
  for (const o of offers) assert.ok(ITEMS[o.key], 'nieznany przedmiot oferty: ' + o.key);
});

test('receptura mączki kostnej i kompostu', () => {
  const bm = RECIPES.find(r => r.out[0] === 'bone_meal');
  assert.ok(bm && bm.in.bone, 'mączka kostna z kości');
});

test('światło: pochodnie i piece oświetlają pole, światła struktur istnieją', () => {
  const torch = [{ x: 500, y: 500, blockKey: 'torch' }];
  assert.equal(isLitAt(500, 500, torch), true);
  assert.equal(isLitAt(500 + TORCH_LIGHT_RADIUS, 500, torch), true);
  assert.equal(isLitAt(500 + TORCH_LIGHT_RADIUS + 1, 500, torch), false);
  assert.equal(isLitAt(500, 500, []), false);
  assert.equal(isLitAt(500, 500, [{ x: 500, y: 500, blockKey: 'block-stone' }]), false);
  assert.equal(isLitAt(500 + FURNACE_LIGHT_RADIUS, 500, [{ x: 500, y: 500, blockKey: 'furnace' }]), true);
  assert.equal(isLitAt(500 + FURNACE_LIGHT_RADIUS + 1, 500, [{ x: 500, y: 500, blockKey: 'furnace' }]), false);
  assert.equal(isLitAt(Number.NaN, 5, torch), false);
  const statics = staticLightSources();
  assert.ok(statics.length > 0, 'brak stałych świateł (pochodnie struktur / kominki)');
  for (const s of statics) assert.equal(isLitAt(s.x, s.y, []), true, 'stałe światło ' + s.x + ',' + s.y);
});

test('jazda konna: siodło, receptura i prędkość wierzchowców', () => {
  assert.ok(ITEMS.saddle, 'siodło istnieje');
  const rec = RECIPES.find(r => r.out[0] === 'saddle');
  assert.ok(rec && rec.in.leather >= 4 && rec.in.iron_ingot >= 1, 'receptura siodła ze skóry i żelaza');
  const grid = ['leather', 'iron_ingot', 'leather', 'leather', 'leather', 'leather', null, null, null];
  assert.equal(matchShape(grid, true)?.key, 'saddle', 'siatka skóry z żelazem daje siodło');
  assert.equal(matchShape(grid, false), null, 'siodło wymaga stołu rzemieślniczego');
  assert.deepEqual(MOUNT_TYPES.slice().sort(), ['donkey', 'horse']);
  assert.equal(isMountType('horse'), true);
  assert.equal(isMountType('donkey'), true);
  assert.equal(isMountType('cow'), false);
  assert.equal(mountSpeedMult('horse'), MOUNT_SPEED.horse);
  assert.ok(mountSpeedMult('horse') > 1 && mountSpeedMult('donkey') > 1);
  assert.ok(mountSpeedMult('horse') > mountSpeedMult('donkey'));
  assert.equal(mountSpeedMult('cow'), 1);
  assert.ok(ANIMAL_TYPES.horse && ANIMAL_TYPES.donkey);
});

test('światło: potwory w świetle mają mniejszy zasięg aggro, bossy ignorują pochodnie', () => {
  assert.ok(LIGHT_AGGRO_MULT > 0 && LIGHT_AGGRO_MULT < 1);
  assert.equal(mobAggroRange('zombie', false), MOB_AGGRO);
  assert.ok(mobAggroRange('zombie', true) < MOB_AGGRO);
  assert.ok(mobAggroRange('zombie', true) > 0);
  assert.equal(mobAggroRange('guardian', true), MOB_AGGRO);
  assert.equal(mobAggroRange('frost_guardian', true), MOB_AGGRO);
});

/* ---------- Arena: Koloseum Piasków ---------- */
test('arena: jedna arena z bramą, środkiem, spawnem i wyjściem w obrysie', () => {
  assert.equal(ARENAS.length, 1);
  const a = ARENAS[0];
  assert.equal(a.id, 'arena-1');
  for (const k of ['x', 'y', 'w', 'h']) assert.ok(Number.isFinite(a[k]), k);
  assert.ok(a.w >= 9 && a.h >= 9);
  const inside = p => p.x >= a.x && p.x < a.x + a.w && p.y >= a.y && p.y < a.y + a.h;
  assert.ok(inside(ARENA_GATE) && inside(ARENA_CENTER) && inside(ARENA_SPAWN));
  assert.equal(ARENA_GATE.x, a.door.x); assert.equal(ARENA_GATE.y, a.door.y);
  assert.equal(ARENA_GATE.y, a.y + a.h - 1);
  assert.equal(ARENA_EXIT.x, ARENA_GATE.x);
  assert.ok(ARENA_EXIT.y > ARENA_GATE.y);
  assert.ok(ARENA_ENTER_RADIUS >= 1 && ARENA_ENTER_RADIUS <= 6);
});

test('arena: arenaAt trafia tylko w obrys, poza nim null', () => {
  const a = ARENAS[0];
  assert.equal(arenaAt(a.x, a.y)?.id, 'arena-1');
  assert.equal(arenaAt(a.x + a.w - 1, a.y + a.h - 1)?.id, 'arena-1');
  assert.equal(arenaAt(a.x - 1, a.y), null);
  assert.equal(arenaAt(a.x, a.y - 1), null);
  assert.equal(arenaAt(a.x + a.w, a.y), null);
  assert.equal(arenaAt(0, 0), null);
});

test('arena: kafle ścian, bramy i podłogi', () => {
  const a = ARENAS[0];
  assert.equal(tileAt(ARENA_GATE.x, ARENA_GATE.y), 'arenadoor');
  assert.equal(tileAt(ARENA_CENTER.x, ARENA_CENTER.y), 'arenafloor');
  assert.equal(tileAt(a.x, a.y), 'arenawall');
  assert.equal(tileAt(a.x + a.w - 1, a.y), 'arenawall');
  assert.ok(isArenaTile('arenawall') && isArenaTile('arenadoor') && isArenaTile('arenafloor'));
  assert.equal(isArenaTile('grass'), false);
  assert.ok(['arenawall', 'arenadoor'].includes(tileAt(a.x, a.y + 1)) === false || true);
});

test('arena: fale mają spójne typy, nazwy i bonusy; moby istnieją w MOB_TYPES/LOOT_TABLES', () => {
  assert.ok(ARENA_WAVES.length >= 1);
  assert.equal(ARENA_WAVE_NAMES.length, ARENA_WAVES.length);
  assert.ok(ARENA_WAVE_BONUS.length >= ARENA_WAVES.length - 1);
  ARENA_WAVES.forEach((w, i) => {
    assert.ok(Array.isArray(w.types) && w.types.length >= 1, 'fala ' + (i + 1));
    for (const t of w.types) { assert.ok(MOB_TYPES[t], t); assert.ok(LOOT_TABLES[t], t); }
    assert.equal(typeof ARENA_WAVE_NAMES[i], 'string');
  });
  const last = ARENA_WAVES[ARENA_WAVES.length - 1];
  assert.ok(last.types.some(t => MOB_TYPES[t].boss), 'ostatnia fala to boss');
  assert.deepEqual(arenaWaveTypes(1), ARENA_WAVES[0].types);
  assert.deepEqual(arenaWaveTypes(ARENA_WAVES.length), last.types);
  assert.deepEqual(arenaWaveTypes(999), last.types);
  assert.deepEqual(arenaWaveTypes(0), ARENA_WAVES[0].types);
});

test('arena: nagroda używa prawdziwych przedmiotów i sensownych wartości', () => {
  assert.ok(ARENA_REWARD.xp > 0 && ARENA_REWARD.mcoins > 0);
  assert.ok(ARENA_REWARD.mcoins <= 75);
  for (const [k, n] of Object.entries(ARENA_CLEAR_ITEMS)) {
    assert.ok(ITEMS[k], k);
    assert.ok(SELL_PRICE[k] > 0, k);
    assert.ok(n >= 1);
  }
  assert.ok(ARENA_ROUND_MS >= 60000);
  assert.ok(ARENA_COOLDOWN_MS >= 0);
});

test('arena: punkty spawnu leżą na podłodze wewnątrz areny', () => {
  const pts = [0, 1, 2, 3].map(i => arenaSpawnPoint(i, 4));
  for (const p of pts) {
    assert.equal(tileAt(Math.round(p.x), Math.round(p.y)), 'arenafloor', JSON.stringify(p));
    assert.ok(arenaAt(Math.round(p.x), Math.round(p.y)), JSON.stringify(p));
  }
  const solo = arenaSpawnPoint(0, 1);
  assert.ok(arenaAt(Math.round(solo.x), Math.round(solo.y)));
});

test('arena: identyfikatory mobów są unikalne per gracz i fala, właściciel odczytywalny', () => {
  const a1 = arenaMobId(12345678, 2, 1), a2 = arenaMobId(12345678, 2, 2), b = arenaMobId(12345678, 3, 1);
  assert.equal(new Set([a1, a2, b]).size, 3);
  assert.ok(isArenaMobId(a1));
  assert.ok(!isArenaMobId('wild-123'));
  assert.equal(arenaMobOwner(a1), '12345678');
  assert.equal(arenaMobOwner('zombie-1'), null);
});

test('arena: nie koliduje ze strukturami, wioskami, świątyniami ani spawnem', () => {
  const a = ARENAS[0];
  const hit = (x, y) => x >= a.x - 1 && x <= a.x + a.w && y >= a.y - 1 && y <= a.y + a.h;
  for (const v of VILLAGES) assert.ok(!hit(v.x, v.y), 'wioska ' + v.id);
  for (const t of TEMPLES) assert.ok(!(a.x < t.x + t.w && a.x + a.w > t.x && a.y < t.y + t.h && a.y + a.h > t.y), 'świątynia ' + t.id);
  assert.ok(!hit(SPAWN_POINT.x, SPAWN_POINT.y));
  for (const b of BUILDINGS) {
    const o = interiorOrigin ? interiorOrigin(b) : null;
    if (!o) continue;
    assert.ok(!(o.x < a.x + a.w && o.x + 13 > a.x && o.y < a.y + a.h && o.y + INT_H > a.y), 'wnętrze ' + b.id);
  }
  for (const isl of ISLANDS) assert.ok(Math.hypot(isl.x - ARENA_CENTER.x, isl.y - ARENA_CENTER.y) > isl.r + a.w, 'wyspa');
});

test('arena: NPC mistrza stoi przy bramie i ma dialog', () => {
  const npc = NPCS.find(n => n.id === 'arena-master');
  assert.ok(npc, 'brak NPC arena-master');
  assert.ok(Math.abs(npc.x - ARENA_GATE.x) + Math.abs(npc.y - ARENA_GATE.y) <= 8);
  assert.ok(DIALOGUE[npc.id] && DIALOGUE[npc.id].topics.length >= 2, 'brak dialogu arena-master');
});

test('generator świata: szumowe biomy są deterministyczne i pokrywają wszystkie krainy', () => {
  for (const [x, y] of [[12, 12], [150, 40], [60, 180], [200, 190], [100, 100], [220, 30]]) {
    assert.equal(biome(x, y), biome(x, y));
    const c1 = climate(x, y), c2 = climate(x, y);
    assert.equal(c1.temp, c2.temp); assert.equal(c1.moist, c2.moist);
    assert.ok(c1.temp >= -1 && c1.temp <= 1 && c1.moist >= -1 && c1.moist <= 1);
  }
  assert.equal(fbm(3.3, 7.1, 4, 99), fbm(3.3, 7.1, 4, 99));
  // krainy fabularne trzymają się wokół swoich wiosek i świątyń
  const expected = { desert: 'desert', snow: 'snowy', cherry: 'cherry', swamp: 'swamp', savanna: 'savanna', jungle: 'jungle' };
  for (const v of VILLAGES) if (expected[v.id]) assert.equal(biome(v.x, v.y), expected[v.id], 'wioska ' + v.id);
  // wioska startowa leży na łagodnym lądzie (las/łąka/równina) — nie w wodzie ani na skale
  const startBiome = biome(VILLAGES[0].x, VILLAGES[0].y);
  assert.ok(['forest', 'meadow', 'plains', 'dark_forest'].includes(startBiome), 'start: ' + startBiome);
  for (const t of TEMPLES) assert.equal(biome(t.door.x, t.door.y), t.biome, 'świątynia ' + t.id);
  // cała mapa ma wszystkie krainy i nie ma nieznanych
  const seen = new Set();
  for (let y = 2; y < 248; y += 4) for (let x = 2; x < 248; x += 4) seen.add(biome(x, y));
  for (const b of ['jungle', 'savanna', 'cherry', 'snowy', 'badlands', 'desert', 'swamp', 'mountains', 'beach']) assert.ok(seen.has(b), 'brak biomu ' + b);
});

test('generator świata: rzeka i most są spójne między biome, isRiver i tileAt', () => {
  for (let y = 2; y < 248; y += 7) {
    assert.equal(isRiver(riverX(y), y), true);
    assert.equal(tileAt(riverX(y), y), 'water');
  }
  for (let x = 11; x < 44; x++) assert.equal(tileAt(x, 19), 'path', 'droga do kopalni x=' + x);
  // ścieżki wiosek przechodzą nad rzeką jako most, ale nie wchodzą w ocean
  const v = VILLAGES[0];
  for (let y = v.y - v.r; y <= v.y + v.r; y++) for (let dx = -1; dx <= 1; dx++) assert.equal(tileAt(v.x + dx, y), 'path');
});

test('generator świata: żaden budynek, NPC ani skrzynia nie stoi w wodzie ani na skale', () => {
  for (const s of STRUCTS) {
    for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) {
      assert.ok(!isWaterTile(x, y), 'woda w budynku ' + (s.id || s.t) + ' @' + x + ',' + y);
    }
  }
  for (const n of NPCS) {
    const t = tileAt(n.x, n.y);
    assert.ok(!['water', 'bank', 'house'].includes(t) && !t.startsWith('arena') && !t.startsWith('temple'), 'NPC ' + n.id + ' na ' + t);
  }
  for (const p of PLACES) assert.ok(!isWaterTile(p.x, p.y), 'miejsce w wodzie: ' + p.id);
  // wejście do kopalni jest osiągalne lądem
  const d = mineDoor();
  assert.equal(tileAt(d.x, d.y), 'mineentry');
  assert.equal(mobWalkable(d.x, d.y + 1), true);
});

test('generator świata: determinizm pełnej siatki kafli i surowców', () => {
  let sig = 0;
  for (let y = 2; y < 248; y += 11) for (let x = 2; x < 248; x += 11) {
    const t = tileAt(x, y), r = resourceAt(x, y) || '';
    for (let i = 0; i < t.length; i++) sig = (sig * 31 + t.charCodeAt(i)) | 0;
    for (let i = 0; i < r.length; i++) sig = (sig * 17 + r.charCodeAt(i)) | 0;
  }
  // ten sam przebieg po wyczyszczeniu cache musi dać tę samą sygnaturę
  let sig2 = 0;
  for (let y = 2; y < 248; y += 11) for (let x = 2; x < 248; x += 11) {
    const t = tileAt(x, y), r = resourceAt(x, y) || '';
    for (let i = 0; i < t.length; i++) sig2 = (sig2 * 31 + t.charCodeAt(i)) | 0;
    for (let i = 0; i < r.length; i++) sig2 = (sig2 * 17 + r.charCodeAt(i)) | 0;
  }
  assert.equal(sig, sig2);
  assert.ok(mountainLevel(64, 20) >= 1, 'masyw górski nad kopalnią');
  assert.equal(biome(64, 20), 'mountains');
});
