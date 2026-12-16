// Smoke-test integracyjny backendu: uruchamia serwer na porcie testowym (bez zapisu do bazy),
// sprawdza /api/health, ochronę tras (401) oraz handshake WebSocket (odrzucenie bez tokenu, powitanie z tokenem).
// Gdy MySQL jest niedostępny w środowisku (brak sieci / konto zablokowane) test kończy się SKIP, nie FAIL.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from '../backend/node_modules/jsonwebtoken/index.js';
import { WebSocket } from '../backend/node_modules/ws/wrapper.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.MS_TEST_PORT || 3999);
const base = `http://127.0.0.1:${PORT}`;
let failed = false;
const fail = m => { console.log('FAIL: ' + m); failed = true; };

const child = spawn(process.execPath, ['src/server.js'], {
  cwd: path.join(root, 'backend'),
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
child.stdout.on('data', d => { log += d.toString(); });
child.stderr.on('data', d => { log += d.toString(); });

const waitUp = async (ms = 15000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { const r = await fetch(base + '/api/health'); if (r.ok) return true; } catch {}
    if (child.exitCode !== null) return false;
    await new Promise(r => setTimeout(r, 200));
  }
  return false;
};
const wsConnect = (query, ms = 6000) => new Promise(resolve => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?${query}`);
  const got = [];
  let closed = null;
  let doneCalled = false;
  const done = () => { if (doneCalled) return; doneCalled = true; try { ws.close(); } catch {} resolve({ got, closed }); };
  const timer = setTimeout(done, ms);
  ws.on('message', raw => {
    try { got.push(JSON.parse(raw.toString()).t); } catch {}
    if (got.includes('world') && got.includes('animals')) { clearTimeout(timer); done(); }
  });
  ws.on('close', code => { closed = code; clearTimeout(timer); setTimeout(done, 50); });
  ws.on('error', () => { closed = closed || -1; clearTimeout(timer); done(); });
});

let skipped = false;
try {
  if (!(await waitUp())) {
    if (/Access denied|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ER_ACCESS_DENIED|account is locked|too many connections/i.test(log)) {
      skipped = true;
      const why = (log.match(/sqlMessage: '([^']+)'/) || log.match(/code: '([^']+)'/) || [, 'błąd połączenia'])[1];
      console.log('SKIP: API smoke — baza MySQL niedostępna w tym środowisku (' + why + ')');
    } else {
      throw new Error('Serwer nie wstał w 15 s: ' + log.slice(-400));
    }
  } else {
    const h = await (await fetch(base + '/api/health')).json();
    if (!h.ok) fail('health bez ok:true');
    const st = await fetch(base + '/api/game/state');
    if (st.status !== 401) fail('GET /api/game/state bez tokenu powinno dać 401, jest ' + st.status);
    const w = await fetch(base + '/api/game/world');
    if (w.status !== 401) fail('GET /api/game/world bez tokenu powinno dać 401, jest ' + w.status);
    const bad = await fetch(base + '/api/game/nope');
    if (bad.status !== 401 && bad.status !== 404) fail('nieznana trasa /api/game/nope: ' + bad.status);

    const anon = await wsConnect('');
    if (anon.closed !== 4001) fail('WS bez tokenu powinien zamknąć się kodem 4001, jest ' + anon.closed);
    if (anon.got.length) fail('WS bez tokenu nie powinien nic wysyłać: ' + anon.got.join(','));

    // Token podpisany lokalnym JWT_SECRET z backend/.env (tylko handshake, bez zapisów do bazy).
    const envTxt = fs.readFileSync(path.join(root, 'backend/.env'), 'utf8');
    const secret = (envTxt.match(/^JWT_SECRET=(.*)$/m) || [])[1]?.trim();
    if (!secret) fail('brak JWT_SECRET w backend/.env');
    else {
      const token = jwt.sign({ sub: '0' }, secret, { expiresIn: '5m' });
      const auth = await wsConnect('token=' + encodeURIComponent(token));
      if (auth.closed) fail('WS z tokenem zamknął się kodem ' + auth.closed);
      for (const t of ['world', 'mobs', 'animals']) if (!auth.got.includes(t)) fail('WS z tokenem nie dostał wiadomości t=' + t + ' (dostał: ' + auth.got.join(',') + ')');
    }
    if (!failed) console.log('OK: API smoke — health, 401 na trasach gry, WS auth (4001 bez tokenu, świat/moby/zwierzęta z tokenem)');
  }
} catch (e) {
  fail(e?.message || String(e));
} finally {
  try { child.kill(); } catch {}
}
process.exitCode = failed ? 1 : 0;
