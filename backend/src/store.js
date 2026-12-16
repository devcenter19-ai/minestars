import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireWorld } from './worldstore.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'users');
fs.mkdirSync(DIR, { recursive: true });

const cache = new Map();
const locks = new Map();
const fileFor = id => path.join(DIR, String(id).replace(/[^a-zA-Z0-9_-]/g, '') + '.json');
const fresh = () => ({ blocks: [], removed: [], chests: {}, opened: [], done: [], recipes: [], mapUnlocked: false, livicoins: 0, capes: [], cape: null, slots: null, fills: [], crops: [], worldMode: null, worlds: null, worldId: null, mode: null, journal: [], rep: {} });

const ensureWorlds = data => {
  if (!Array.isArray(data.worlds) || !data.worlds.length) {
    data.worlds = [{ id: 'w1', name: '\u015Awiat 1', blocks: data.blocks || [], removed: data.removed || [], fills: data.fills || [], crops: data.crops || [] }];
    if (!data.worldId) data.worldId = 'w1';
    if (data.mode !== 'mp') data.mode = null;
  }
  if (!data.worldId || !data.worlds.some(w => w.id === data.worldId)) data.worldId = data.worlds[0].id;
  return data.worlds;
};
export function loadUser(id) {
  const key = String(id);
  if (cache.has(key)) return cache.get(key);
  let data = fresh();
  try { data = { ...fresh(), ...JSON.parse(fs.readFileSync(fileFor(key), 'utf8')) }; } catch {}
  ensureWorlds(data);
  cache.set(key, data);
  return data;
}

export function saveUser(id) {
  const key = String(id), data = cache.get(key);
  if (!data) return;
  if (data.worldId && Array.isArray(data.worlds)) {
    const w = data.worlds.find(w => w.id === data.worldId);
    if (w) { w.blocks = data.blocks; w.removed = data.removed; w.fills = data.fills; w.crops = data.crops; }
  }
  const tmp = fileFor(key) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, fileFor(key));
}

// Serializuje operacje jednego gracza, żeby równoległe żądania nie nadpisywały sobie stanu.
export async function withUser(id, fn) {
  const key = String(id);
  const prev = locks.get(key) || Promise.resolve();
  let release;
  const next = new Promise(r => { release = r; });
  locks.set(key, prev.then(() => next));
  await prev;
  let pub = null, priv = null;
  try {
    const data = loadUser(key);
    if (data.mode === 'mp') {
      pub = await acquireWorld();
      priv = { blocks: data.blocks, removed: data.removed, fills: data.fills, crops: data.crops };
      data.blocks = pub.world.blocks;
      data.removed = pub.world.removed;
      data.fills = pub.world.fills;
      data.crops = pub.world.crops;
    }
    try {
      return await fn(data);
    } finally {
      if (pub) {
        pub.world.blocks = data.blocks;
        pub.world.removed = data.removed;
        pub.world.fills = data.fills;
        pub.world.crops = data.crops;
        data.blocks = priv.blocks; data.removed = priv.removed; data.fills = priv.fills; data.crops = priv.crops;
        pub.release();
      }
      saveUser(key);
    }
  } finally {
    release();
    if (locks.get(key) === next) locks.delete(key);
  }
}
