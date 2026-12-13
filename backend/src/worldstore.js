import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'world');
fs.mkdirSync(DIR, { recursive: true });
const FILE = path.join(DIR, 'public.json');

const fresh = () => ({ blocks: [], removed: [], fills: [], crops: [] });
let cache = null;
let chain = Promise.resolve();

export function loadWorld() {
  if (!cache) {
    try { cache = { ...fresh(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; }
    catch { cache = fresh(); }
  }
  return cache;
}

function save() {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cache));
  fs.renameSync(tmp, FILE);
}

// Jeden globalny zamek: wszyscy gracze na świecie publicznym zapisują po kolei.
export async function acquireWorld() {
  const prev = chain;
  let release;
  chain = new Promise(r => { release = r; });
  await prev;
  const world = loadWorld();
  let done = false;
  return {
    world,
    release() {
      if (done) return;
      done = true;
      save();
      release();
    },
  };
}
