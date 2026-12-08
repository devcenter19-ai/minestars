import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'users');
fs.mkdirSync(DIR, { recursive: true });

const cache = new Map();
const locks = new Map();
const fileFor = id => path.join(DIR, String(id).replace(/[^a-zA-Z0-9_-]/g, '') + '.json');
const fresh = () => ({ blocks: [], removed: [], chests: {}, opened: [], done: [], recipes: [], mapUnlocked: false, livicoins: 0, capes: [], cape: null });

export function loadUser(id) {
  const key = String(id);
  if (cache.has(key)) return cache.get(key);
  let data = fresh();
  try { data = { ...fresh(), ...JSON.parse(fs.readFileSync(fileFor(key), 'utf8')) }; } catch {}
  cache.set(key, data);
  return data;
}

export function saveUser(id) {
  const key = String(id), data = cache.get(key);
  if (!data) return;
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
  try {
    const data = loadUser(key);
    const result = await fn(data);
    saveUser(key);
    return result;
  } finally {
    release();
    if (locks.get(key) === next) locks.delete(key);
  }
}
