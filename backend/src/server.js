import 'dotenv/config';
import express from 'express';
import { WebSocketServer } from 'ws';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';
import { withUser, loadUser, saveUser } from './store.js';
import { loadWorld } from './worldstore.js';
import { normSlots, slotTotal, slotAdd, slotTake, slotsToInventory, SLOT_COUNT, emptySlots } from './inventory.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendMail, verifyMail, capeMail, assetUrl } from './mailer.js';
import { decCode } from './vault.js';
import { guildStore } from './guildstore.js';
import { parties } from './party.js';
import { ITEMS, RECIPES, DROPS, TILE_DROPS, mineDurationMs, matchShape, levelStats, levelFromXp, xpForLevel, MAX_LEVEL, ARMOR, ARMOR_SLOTS,
 SELL_PRICE, RARITY_PRICE, SKILL_MAX, skillEffects, DURABILITY, SMELT, SMELT_MS, BREW_MS, ENCHANTS, canEnchant, enchantLevel, enchantCost, repairCost,
 dailyKey, dailyOffers, npcOffers, NPC_SHOP_ITEMS, MOB_SPEED, MOB_AGGRO, MOB_LEASH, isLitAt, mobAggroRange, MOB_RESPAWN_MS, CRYPT_MOB_SPOTS, SPAWN_POINT, ACHIEVEMENTS,
 mergeWorldState, BOSS_GATE, MINE_RETURN, duelMaxHp, validGuildTag, validGuildName, cleanGuildName, dailyQuests, weeklyQuest, weekKey, streakBonus,
 upgradeCost, upgradeLevel, FRIENDS_MAX, FUEL_POWER, TIERS, TOOL_NEED, QUESTS, resourceAt, tileAt, isMine, CHESTS, MOB_TYPES, MOB_SPAWNS,
 WEAPON_DAMAGE, WEAPON_RANGE, BOW_AMMO, LOOT_TABLES, NPCS, CHEST_SLOTS, MAX_STACK, CROPS, cropDef, DAY_MS, worldClock, isNightAt, weatherAt, TEMPLES,
 templeAt, isWaterTile, SEED_FINDS, ANIMAL_TYPES, ANIMAL_SPAWNS, ANIMAL_SPEED, ANIMAL_BREED_MS, ANIMAL_EGG_MS, ANIMAL_RESPAWN_MS, WOLF_TAME_CHANCE,
 TEMPLE_MOB_SPOTS, RAID_WAVE, RAID_REWARD, SWIM_SPEED_MULT, BOAT_SPEED_MULT, mobWalkable, findPathStep, PLAYER_SPEED_MAX, PLAYER_TELEPORT_TILES, isMountType, mountSpeedMult,
 ARENA, ARENAS, arenaAt, ARENA_GATE, ARENA_CENTER, ARENA_SPAWN, ARENA_EXIT, ARENA_ENTER_RADIUS, ARENA_ROUND_MS, ARENA_COOLDOWN_MS,
 ARENA_WAVES, ARENA_REWARD, ARENA_CLEAR_ITEMS, ARENA_WAVE_NAMES, ARENA_WAVE_BONUS, arenaWaveTypes, arenaMobId, isArenaMobId, arenaMobOwner, arenaSpawnPoint, isArenaTile,
 playerMaxHp, VILLAGES, clockPhase, npcPosAt, npcPhaseLabel, cropIsRipe, cropWetUntil, cropEffectiveGrow, repDiscount, repLevel, REP_LEVELS,
 XP_BOTTLE_XP, SNOWBALL_DMG, SNOWBALL_RANGE, SNOWBALL_STUN_MS, COMPOST_ITEMS, COMPOST_LEVELS, COMPOST_OUT, BONE_MEAL_BOOST, BEE_HONEY_MS,
 setWorldSkew, getWorldSkew,
} from '../../src/shared/game.js';

/* Przesunięcie zegara świata (sen w łóżku) — trzymane w backend/world/skew.json. */
const SKEW_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'world', 'skew.json');
try { setWorldSkew(Number(JSON.parse(fs.readFileSync(SKEW_FILE, 'utf8')).skewMs) || 0); } catch {}
const saveSkew = () => { try { fs.mkdirSync(path.dirname(SKEW_FILE), { recursive: true }); fs.writeFileSync(SKEW_FILE, JSON.stringify({ skewMs: getWorldSkew() })); } catch {} };
const app = express();
const PORT = Number(process.env.PORT || 3000);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET musi mieć co najmniej 32 znaki.');
app.use(helmet());
app.use(cors({ origin: (process.env.WEB_ORIGIN || 'http://localhost:5173').split(',').map(v => v.trim()) }));
app.use(express.json({ limit: '32kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, limit: 20 }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 600 }));

let dailyVisitCache;
const dailyVisitId=async()=>{ if(dailyVisitCache!==undefined)return dailyVisitCache; const [r]=await pool.execute('SELECT id FROM quests WHERE quest_key=?',['daily-visit']); dailyVisitCache=r[0]?.id||null; return dailyVisitCache; };
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
/* Limit akcji gry per gracz: 40 akcji na sekundę (anty-spam), niezależnie od limitu globalnego. */
const actionHits = new Map();
const actionLimit = (req, res, next) => {
  const uid = String(req.user?.sub || 'anon'), now = Date.now();
  let a = actionHits.get(uid);
  if (!a || now - a.t > 1000) { a = { t: now, n: 0 }; actionHits.set(uid, a); }
  if (++a.n > 40) return res.status(429).json({ error: 'Zwolnij tempo akcji.' });
  if (actionHits.size > 2000) actionHits.clear();
  next();
};
/* Walidacja pozycji gracza w akcjach: skończone liczby w rozsądnych granicach. */
const posOk = (x, y) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 30000 && Math.abs(y) < 30000;
const posOf = obj => !!obj && posOk(obj.x, obj.y);
const publicUser = u => ({ id:u.id, email:u.email, minecraftUsername:u.minecraft_username, mcoins:u.mcoins, level:u.level, experience:u.experience, health:u.health, hunger:u.hunger, energy:u.energy, x:Number(u.position_x)||0, y:Number(u.position_y)||0, spawnX:u.spawn_x!=null?Number(u.spawn_x):null, spawnY:u.spawn_y!=null?Number(u.spawn_y):null, respawnX:u.respawn_x!=null?Number(u.respawn_x):null, respawnY:u.respawn_y!=null?Number(u.respawn_y):null });
function auth(req,res,next) {
  const token=(req.headers.authorization||'').replace(/^Bearer\s+/,'');
  try { req.user=jwt.verify(token,process.env.JWT_SECRET); next(); }
  catch { res.status(401).json({error:'Sesja wygasła. Zaloguj się ponownie.'}); }
}
const getUser = async id => { const [r]=await pool.execute('SELECT * FROM users WHERE id=?',[id]); return r[0]; };
app.get('/api/health', asyncRoute(async(_req,res)=>{ await pool.query('SELECT 1'); res.json({ok:true,service:'minestars-api'}); }));

app.post('/api/auth/register', asyncRoute(async(req,res)=>{
  const email=String(req.body.email||'').trim().toLowerCase(), password=String(req.body.password||'');
  if(!/^\S+@\S+\.\S+$/.test(email)||email.length>190) return res.status(400).json({error:'Podaj poprawny adres e-mail.'});
  if(password.length<8||password.length>72) return res.status(400).json({error:'Hasło musi mieć od 8 do 72 znaków.'});
  const hash=await bcrypt.hash(password,12);
  try {
    const [r]=await pool.execute('INSERT INTO users(email,password_hash) VALUES(?,?)',[email,hash]);
    const user=await getUser(r.insertId);
    await withUser(user.id,async d=>{ d.slots=normSlots([{k:'block-dirt',n:24},{k:'block-stone',n:16},{k:'block-wood',n:12}]); });
    res.status(201).json({token:jwt.sign({sub:String(user.id)},process.env.JWT_SECRET,{expiresIn:'7d'}),user:publicUser(user)});
  } catch(e) { if(e.code==='ER_DUP_ENTRY') return res.status(409).json({error:'Konto z tym e-mailem już istnieje.'}); throw e; }
}));
app.post('/api/auth/login', asyncRoute(async(req,res)=>{
  const email=String(req.body.email||'').trim().toLowerCase(), password=String(req.body.password||'');
  const [rows]=await pool.execute('SELECT * FROM users WHERE email=?',[email]);
  if(!rows[0]||!(await bcrypt.compare(password,rows[0].password_hash))) return res.status(401).json({error:'Nieprawidłowy e-mail lub hasło.'});
  res.json({token:jwt.sign({sub:String(rows[0].id)},process.env.JWT_SECRET,{expiresIn:'7d'}),user:publicUser(rows[0])});
}));
app.get('/api/me',auth,asyncRoute(async(req,res)=>{const u=await getUser(req.user.sub); if(!u)return res.status(404).json({error:'Konto nie istnieje.'});res.json({user:publicUser(u)});}));

app.post('/api/link/minecraft',auth,asyncRoute(async(req,res)=>{
  const code=String(req.body.code||'').trim().toUpperCase();
  if(!/^[A-Z0-9]{4,32}$/.test(code))return res.status(400).json({error:'Nieprawidłowy kod.'});
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [rows]=await c.execute('SELECT username,created_at FROM zajmij WHERE code=? FOR UPDATE',[code]);
    if(!rows[0]){await c.rollback();return res.status(404).json({error:'Kod nie istnieje lub został wykorzystany.'});}
    if(Date.now()-new Date(rows[0].created_at).getTime()>15*60_000){await c.execute('DELETE FROM zajmij WHERE code=?',[code]);await c.commit();return res.status(410).json({error:'Kod wygasł. Wygeneruj nowy na serwerze.'});}
    const nick=rows[0].username;
    const [taken]=await c.execute('SELECT id FROM users WHERE minecraft_username=? AND id<>? FOR UPDATE',[nick,req.user.sub]);
    if(taken[0]){await c.rollback();return res.status(409).json({error:'Ten nick jest przypisany do innego konta.'});}
    await c.execute('UPDATE users SET minecraft_username=? WHERE id=?',[nick,req.user.sub]);
    const [linkQuest]=await c.execute('SELECT id FROM quests WHERE quest_key=?',['link-account']);
    if(linkQuest[0]) await c.execute('INSERT INTO user_quests(user_id,quest_id,progress) VALUES(?,?,1) ON DUPLICATE KEY UPDATE progress=GREATEST(progress,1)',[req.user.sub,linkQuest[0].id]);
    await c.execute('DELETE FROM zajmij WHERE code=?',[code]);
    await c.commit();res.json({success:true,minecraftUsername:nick});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));


/* Awaria bazy nie może zabić procesu: zapisujemy błąd i zwracamy 503 z /api/game. */
let dbInitError = null;
const isDbDown = e => !!e && ['ER_ACCOUNT_HAS_BEEN_LOCKED', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND'].includes(e.code);
const reportDbError = (where, e) => {
  dbInitError = e || new Error('Nieznany błąd bazy.');
  const code = e?.code ? ' [' + e.code + ']' : '';
  console.error('[db] ' + where + ' nie powiodła się:' + code + ' ' + (e?.message || String(e)));
  if (isDbDown(e)) console.error('[db] Sprawdź DB_HOST/DB_USER/DB_PASSWORD/DB_NAME w backend/.env i odblokuj konto MySQL: ALTER USER \'uzytkownik\'@\'localhost\' ACCOUNT UNLOCK;');
};
/* Ostatnia siatka bezpieczeństwa: pojedyncze odrzucenie w tle nie może ubić gry. */
process.on('unhandledRejection', e => {
  console.error('[async] Nieobsłużony błąd w tle:', e?.message || String(e));
  if (isDbDown(e)) reportDbError('Zapytanie w tle', e);
});
/* Persistent shared-world data. Tables are created automatically on API startup. */
const worldReady = (async () => {
  const [userCols] = await pool.query(`SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users'`);
  const userNames = new Set(userCols.map(c => c.name));
  if (!userNames.has('position_x')) await pool.query('ALTER TABLE users ADD COLUMN position_x INT NOT NULL DEFAULT 12');
  if (!userNames.has('position_y')) await pool.query('ALTER TABLE users ADD COLUMN position_y INT NOT NULL DEFAULT 14');
  if (!userNames.has('spawn_x')) await pool.query('ALTER TABLE users ADD COLUMN spawn_x INT NULL DEFAULT NULL');
  if (!userNames.has('spawn_y')) await pool.query('ALTER TABLE users ADD COLUMN spawn_y INT NULL DEFAULT NULL');
  if (!userNames.has('respawn_x')) await pool.query('ALTER TABLE users ADD COLUMN respawn_x INT NULL DEFAULT NULL');
  if (!userNames.has('respawn_y')) await pool.query('ALTER TABLE users ADD COLUMN respawn_y INT NULL DEFAULT NULL');
  // Inventory needs a unique (user,item) key so INSERT ... ON DUPLICATE KEY works and quantities never underflow.
  await pool.query(`CREATE TABLE IF NOT EXISTS inventory (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    item_key VARCHAR(64) NOT NULL,
    item_name VARCHAR(128) NOT NULL,
    rarity VARCHAR(16) NOT NULL DEFAULT 'common',
    quantity BIGINT UNSIGNED NOT NULL DEFAULT 0,
    INDEX idx_inventory_user (user_id),
    INDEX idx_inventory_item (user_id,item_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  // Stare konta miały jeden wiersz na przedmiot. Teraz każdy stos ma maks. 64
  // sztuki, więc duplikaty mogą istnieć obok siebie.
  const [invIdx] = await pool.query(`SELECT INDEX_NAME AS name FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='inventory' AND INDEX_NAME='uniq_inventory' LIMIT 1`);
  if (invIdx[0]) {
    const [fks] = await pool.query(`SELECT DISTINCT CONSTRAINT_NAME AS name FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='inventory' AND REFERENCED_TABLE_NAME IS NOT NULL`);
    for (const f of fks) await pool.query(`ALTER TABLE inventory DROP FOREIGN KEY \`${f.name}\``);
    await pool.query('ALTER TABLE inventory DROP INDEX uniq_inventory');
  }
  const [itemIdx] = await pool.query(`SELECT INDEX_NAME AS name FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='inventory' AND INDEX_NAME='idx_inventory_item' LIMIT 1`);
  if (!itemIdx[0]) await pool.query('ALTER TABLE inventory ADD INDEX idx_inventory_item (user_id,item_key)');
  const [bigStacks] = await pool.query('SELECT id,user_id,item_key,item_name,rarity,quantity FROM inventory WHERE quantity>? ORDER BY id',[MAX_STACK]);
  for (const row of bigStacks) {
    let left = Number(row.quantity) - MAX_STACK;
    await pool.query('UPDATE inventory SET quantity=? WHERE id=?',[MAX_STACK,row.id]);
    while (left > 0) {
      const n = Math.min(MAX_STACK,left);
      await pool.query('INSERT INTO inventory(user_id,item_key,item_name,rarity,quantity) VALUES(?,?,?,?,?)',[row.user_id,row.item_key,row.item_name,row.rarity,n]);
      left -= n;
    }
  }
  // Stan świata (bloki, usunięte pola, skrzynie, questy, receptury) żyje w backend/users/<id>.json (patrz store.js).
  await pool.query(`CREATE TABLE IF NOT EXISTS world_presence (
    user_id BIGINT NOT NULL PRIMARY KEY, x INT NOT NULL, y INT NOT NULL, zone VARCHAR(16) NOT NULL DEFAULT 'overworld',
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
})();
app.use('/api/game', (req,res,next)=>{
  if(dbInitError) return res.status(503).json({error:'Baza danych jest chwilowo niedostępna. Spróbuj za moment.',db:true});
  schemaReady.then(()=>next()).catch(next);
});


const sha=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
const maskMail=e=>String(e).replace(/^(.).*(@.*)$/,(m,a,b)=>a+'***'+b);
const isVerified=u=>!!u&&!!u.email_verified&&u.email_verified_for===u.email;
const schemaReady=(async()=>{
  await worldReady;
  const [uc]=await pool.query("SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users'");
  const un=new Set(uc.map(c=>c.name));
  if(!un.has('email_verified')) await pool.query('ALTER TABLE users ADD COLUMN email_verified TINYINT NOT NULL DEFAULT 0');
  if(!un.has('email_verified_for')) await pool.query('ALTER TABLE users ADD COLUMN email_verified_for VARCHAR(190) NULL');
  await pool.query('CREATE TABLE IF NOT EXISTS cape_codes (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, cape_key VARCHAR(32) NOT NULL, code_enc TEXT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_cape_key (cape_key)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
  await pool.query('CREATE TABLE IF NOT EXISTS email_verifications (user_id BIGINT NOT NULL PRIMARY KEY, code_hash CHAR(64) NOT NULL, email VARCHAR(190) NOT NULL, expires_at DATETIME NOT NULL, attempts INT NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
  await pool.query('CREATE TABLE IF NOT EXISTS market_listings (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, seller_id BIGINT NOT NULL, seller_name VARCHAR(24) NOT NULL, item_key VARCHAR(64) NOT NULL, qty INT NOT NULL, price INT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_market_seller (seller_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
  await runMigrations();
  dbInitError = null;
})().catch(e => reportDbError('Inicjalizacja schematu', e));
// Jednorazowe migracje danych. Każda ma własny identyfikator, żeby nie wykonała się dwa razy.
async function runMigrations(){
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (id VARCHAR(64) NOT NULL PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
  const runOnce=async(id,fn)=>{
    const [rows]=await pool.execute('SELECT id FROM schema_migrations WHERE id=?',[id]);
    if(rows[0])return;
    await fn();
    await pool.execute('INSERT IGNORE INTO schema_migrations(id) VALUES(?)',[id]);
    console.log('Migracja wykonana:',id);
  };
  // Stara krzywa XP była liniowa (level = 1 + xp/100), nowa jest kwadratowa. Podnosimy XP
  // dotychczasowych graczy do progu ich obecnego poziomu, żeby nie stracili postępu.
  await runOnce('xp-curve-v1',async()=>{
    const [rows]=await pool.query('SELECT id,level,experience FROM users');
    for(const u of rows){
      const need=xpForLevel(u.level||1);
      if(Number(u.experience||0)<need) await pool.execute('UPDATE users SET experience=? WHERE id=?',[need,u.id]);
    }
  });
}
const itemMeta = key => ITEMS[key] || [key,'common'];
const ensureDaily = data => {
  const dk = dailyKey(), wk = weekKey();
  if (!data.daily || data.daily.d !== dk) data.daily = { d: dk, c: {}, claimed: [] };
  if (!data.weekly || data.weekly.w !== wk) data.weekly = { w: wk, c: {}, claimed: [] };
  data.daily.claimed = data.daily.claimed || []; data.daily.c = data.daily.c || {};
  data.weekly.claimed = data.weekly.claimed || []; data.weekly.c = data.weekly.c || {};
};
const bumpDaily = (data, counter, n = 1) => { ensureDaily(data); data.daily.c[counter] = (data.daily.c[counter] || 0) + n; data.weekly.c[counter] = (data.weekly.c[counter] || 0) + n; };
/* Dziennik wypraw: trwała lista wpisów (max 120) dopisywana przy ważnych wydarzeniach.
   kind: 'arena' | 'quest' | 'system' — klient grupuje wpisy po rodzaju. */
const JOURNAL_MAX = 120;
const journalNote = (data, kind, text) => {
  if (!text) return;
  const list = Array.isArray(data.journal) ? data.journal : (data.journal = []);
  const last = list[list.length - 1];
  if (last && last.text === text && Date.now() - Number(last.at || 0) < 4000) return;
  list.push({ at: Date.now(), kind: String(kind || 'system').slice(0, 12), text: String(text).slice(0, 180) });
  if (list.length > JOURNAL_MAX) list.splice(0, list.length - JOURNAL_MAX);
};

// Dodaje przedmioty, dzieląc je na stosy po MAX_STACK sztuk.
// Ekwipunek trzymamy w backend/users/<id>.json (pole slots). MySQL tylko konto/XP.
const fillSlots = d => (d.slots = normSlots(d.slots));
const ensureSlots = async uid => {
  const d = loadUser(uid);
  if (!Array.isArray(d.slots)) {
    const s = emptySlots();
    const [rows] = await pool.execute('SELECT item_key AS itemKey,CAST(SUM(quantity) AS UNSIGNED) AS q FROM inventory WHERE user_id=? AND quantity>0 GROUP BY item_key ORDER BY MIN(id)',[uid]);
    let i = 0;
    for (const r of rows) { let left = Number(r.q); while (left > 0 && i < SLOT_COUNT) { const take = Math.min(MAX_STACK, left); s[i++] = { k: r.itemKey, n: take }; left -= take; } }
    d.slots = s;
    saveUser(uid);
  } else fillSlots(d);
  return d;
};
const equippedMap = data => {
  const out = { helmet: null, chest: null, legs: null, boots: null };
  const eq = data.equipped || {};
  for (const sl of ARMOR_SLOTS) {
    const k = eq[sl];
    if (k && ARMOR[k] && ARMOR[k].slot === sl && slotTotal(data.slots, k) > 0) out[sl] = k;
  }
  return out;
};
const skillsOf = d => ({ miner: 0, warrior: 0, farmer: 0, ...(d.skills || {}) });
const skillPoints = d => { const sk = skillsOf(d); return Math.max(0, (d.level || 1) - 1) - (sk.miner + sk.warrior + sk.farmer); };
const ensureGrid = data => {
  data.grid = Array.isArray(data.grid) ? normSlots(data.grid).slice(0, 9) : Array.from({length:9},()=>null);
  data.held = data.held ? normSlots([data.held])[0] : null;
};
const allItems = st => [...(st.slots||[]), ...(st.grid||[]), st.held||null].filter(Boolean);
const itemMap = arr => { const m = new Map(); for (const it of arr) if (it) m.set(it.k,(m.get(it.k)||0)+it.n); return m; };
const sameItems = (a,b) => { const ma=itemMap(a), mb=itemMap(b); if(ma.size!==mb.size) return false; for(const [k,v] of ma) if(mb.get(k)!==v) return false; return true; };
const grant = async (_c,uid,key,qty) => { const d = await ensureSlots(uid); slotAdd(fillSlots(d), key, qty); saveUser(uid); };
const countItem = async (_c,uid,key) => slotTotal((await ensureSlots(uid)).slots, key);
const consume = async (_c,uid,key,qty) => { const d = await ensureSlots(uid); const ok = slotTake(fillSlots(d), key, qty); if (ok) saveUser(uid); return ok; };
const dirtyXp=new Set();
const useTool=(data,need)=>{
  const keys=TIERS.slice(TIERS.indexOf(need));
  for(const k of keys){
    const i=data.slots.findIndex(s=>s&&s.k===k);
    if(i<0) continue;
    const s=data.slots[i];
    s.d=(s.d??DURABILITY[k])-1;
    if(s.d<=0) data.slots[i]=null;
    return k;
  }
  return null;
};
const ensureXp=async(data,uid)=>{ if(data.xp!==undefined)return; const [r]=await pool.execute('SELECT experience FROM users WHERE id=?',[uid]); data.xp=Number(r[0]?.experience||0); data.level=levelFromXp(data.xp); };
const addXpData=(data,uid,xp)=>{ data.xp=Math.min(xpForLevel(MAX_LEVEL),(data.xp||0)+Math.max(0,Math.floor(xp))); data.level=levelFromXp(data.xp); dirtyXp.add(String(uid)); };
const addXp=async(c,uid,xp)=>{ const d=loadUser(uid); await ensureXp(d,uid); addXpData(d,uid,xp); };
setInterval(()=>{ for(const uid of [...dirtyXp]){ dirtyXp.delete(uid); const d=loadUser(uid); pool.execute('UPDATE users SET experience=?, level=? WHERE id=?',[d.xp||0,d.level||1,uid]).catch(()=>{}); } }, 30000).unref();

/* ---------- Skrzynie jako prawdziwy magazyn 3x9 ---------- */
// Stan skrzyń: data.chests[chestId] = tablica CHEST_SLOTS elementów {itemKey,itemName,rarity,quantity} lub null (plik users/<id>.json).
const chestSlotsOf = (data,chestId) => {
  let s = data.chests[chestId];
  if (!Array.isArray(s) || s.length !== CHEST_SLOTS) s = data.chests[chestId] = Array.from({length:CHEST_SLOTS},()=>null);
  return s;
};
const chestPut = (data,chestId,key,qty) => {
  const want = Math.max(0, Math.floor(Number(qty) || 0));
  let left = want;
  if (!left) return 0;
  const [name,rarity] = itemMeta(key);
  const slots = chestSlotsOf(data,chestId);
  for (const s of slots) {
    if (left <= 0) break;
    if (!s || s.itemKey !== key) continue;
    const add = Math.min(MAX_STACK - s.quantity,left);
    if (add <= 0) continue;
    s.quantity += add;
    left -= add;
  }
  for (let i = 0; i < CHEST_SLOTS && left > 0; i++) {
    if (slots[i]) continue;
    const n = Math.min(MAX_STACK,left);
    slots[i] = {itemKey:key,itemName:name,rarity,quantity:n};
    left -= n;
  }
  return want - left;
};
const chestCapacity = (data,chestId,key) => {
  let cap = 0;
  for (const s of chestSlotsOf(data,chestId)) cap += !s ? MAX_STACK : s.itemKey === key ? MAX_STACK - s.quantity : 0;
  return cap;
};
const chestSnapshot = (data,chestId) => chestSlotsOf(data,chestId).map((s,i) => s ? {slot:i,...s} : null);
// Pierwsze otwarcie losuje łup do skrzyni i wypłaca bonus MCOIN/XP.
const seedChest = async (c,uid,data,chest) => {
  if (data.opened.includes(chest.id)) return {seeded:false,mcoins:0,xp:0};
  chestSlotsOf(data,chest.id);
  for (const l of rollLoot(chest.loot)) chestPut(data,chest.id,l.key,l.qty);
  if (chest.mcoins) await c.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?',[chest.mcoins,uid]);
  if (chest.xp) await addXp(c,uid,chest.xp);
  data.opened.push(chest.id);
  bumpDaily(data,'chest',1);
  return {seeded:true,mcoins:chest.mcoins||0,xp:chest.xp||0};
};
const chestNear = (chest,px,py) => chest.x === undefined || (Number.isFinite(px) && Number.isFinite(py) && Math.abs(px-chest.x) + Math.abs(py-chest.y) <= 3);
const nearBlock = (data,key,px,py) => Number.isFinite(px) && Number.isFinite(py) && (data.blocks||[]).some(b=>b.blockKey===key&&Math.abs(b.x-px)+Math.abs(b.y-py)<=3);
const lastMine=new Map(), posCache=new Map();
/* Zaufana pozycja: presence (wysyłana co 5 s) wygrywa z żądaniem klienta;
   zapis /game/position jest aktualizowany przy ruchu, więc jest świeży. */
const presencePos = uid => { const p = presence.get(String(uid)); return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null; };
const distOf = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
/* Pick the reported position closest to the action target: presence (sent every ~1s while moving)
   normally wins; a fresh client px/py wins right after a teleport/savePos, avoiding false rejects. */
const pickPos = (uid, cx, cy, tx, ty) => {
  const pp = presencePos(uid);
  const cp = Number.isFinite(cx) && Number.isFinite(cy) ? { x: cx, y: cy } : null;
  if (pp && cp) {
    const dp = Math.abs(pp.x - tx) + Math.abs(pp.y - ty), dc = Math.abs(cp.x - tx) + Math.abs(cp.y - ty);
    return dp <= dc ? pp : cp;
  }
  return pp || cp;
};
app.get('/api/game/inventory',auth,asyncRoute(async(req,res)=>{
  const d=await ensureSlots(req.user.sub);
  ensureGrid(d);
  res.json({slots:d.slots,grid:d.grid,held:d.held,equipped:equippedMap(d),cryptOpen:!!d.cryptOpen,bossOpen:!!d.bossOpen,templesOpen:d.templesOpen||{}});
}));
app.put('/api/game/inventory',auth,asyncRoute(async(req,res)=>{
  const body=req.body&&req.body.slots!==undefined?req.body:{slots:req.body};
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub); ensureGrid(data);
    const next={slots:normSlots(body.slots),grid:normSlots(body.grid).slice(0,9),held:body.held?normSlots([body.held])[0]:null};
    if(!sameItems(allItems(data),allItems(next))) return {status:409,body:{error:'Stan ekwipunku się zmienił.',slots:data.slots,grid:data.grid,held:data.held}};
    data.slots=next.slots;data.grid=next.grid;data.held=next.held;
    return {status:200,body:{success:true,slots:data.slots,grid:data.grid,held:data.held}};
  });
  res.status(out.status).json(out.body);
}));
app.get('/api/game/inventory/raw',auth,asyncRoute(async(req,res)=>{
  const d=await ensureSlots(req.user.sub); ensureGrid(d);
  res.type('application/json').send(JSON.stringify({slots:d.slots,grid:d.grid,held:d.held},null,2));
}));
app.post('/api/game/equip',auth,asyncRoute(async(req,res)=>{
  const slot=String(req.body.slot||''), key=req.body.itemKey?String(req.body.itemKey):null;
  if(!ARMOR_SLOTS.includes(slot)) return res.status(400).json({error:'Z\u0142y slot.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(!data.equipped) data.equipped={};
    if(key){
      if(!ARMOR[key]||ARMOR[key].slot!==slot) return {status:400,body:{error:'To nie pasuje do tego slotu.'}};
      if(slotTotal(data.slots,key)<1) return {status:400,body:{error:'Nie masz tego przedmiotu.'}};
      data.equipped[slot]=key;
    } else delete data.equipped[slot];
    return {status:200,body:{success:true,equipped:equippedMap(data)}};
  });
  res.status(out.status).json(out.body);
}));
app.get('/api/game/world',auth,asyncRoute(async(req,res)=>{
  const d=loadUser(req.user.sub);
  const w=d.mode==='mp'?loadWorld():d;
  const merged=mergeWorldState(w,d.mine);
  res.json({...merged,mode:d.mode||null,worldId:d.worldId||null});
}));
app.post('/api/game/crop/plant',auth,actionLimit,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  const ppP=pickPos(req.user.sub,Number(req.body.px),Number(req.body.py),x,y);
  if(!posOf(ppP)) return res.status(400).json({error:'Brak pozycji.'});
  if(Math.abs(x-ppP.x)+Math.abs(y-ppP.y)>4) return res.status(400).json({error:'Podejdź bliżej pola.'});
  const cropKey=String(req.body.crop||req.body.itemKey||'wheat');
  const def=CROPS[cropKey];
  if(!def) return res.status(400).json({error:'Nieznana uprawa.'});
  if(!Number.isFinite(x)||!Number.isFinite(y)) return res.status(400).json({error:'Z\u0142e pole.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(tileAt(x,y)!=='farm') return {status:400,body:{error:'Sadzi\u0107 mo\u017Cna tylko na polu uprawnym.'}};
    data.crops=data.crops||[];
    if(data.crops.some(c=>c.x===x&&c.y===y)) return {status:400,body:{error:'Co\u015B tu ju\u017C ro\u015Bnie.'}};
    if(slotTotal(data.slots,def.seed)<1) return {status:400,body:{error:'Brak nasion: '+(ITEMS[def.seed]||[def.seed])[0]+'.'}};
    slotTake(data.slots,def.seed,1);
    const nowP=Date.now(), wxP=weatherAt(nowP).kind;
    data.crops.push({x,y,t:nowP,crop:cropKey,...((wxP==='rain'||wxP==='snow')?{wetUntil:cropWetUntil(wxP,nowP)}:{})});
    return {status:200,body:{success:true,crops:data.crops,invSlots:data.slots,crop:cropKey}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/crop/harvest',auth,actionLimit,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)) return res.status(400).json({error:'Złe pole.'});
  const ppH=pickPos(req.user.sub,Number(req.body.px),Number(req.body.py),x,y);
  if(!posOf(ppH)) return res.status(400).json({error:'Brak pozycji.'});
  if(Math.abs(x-ppH.x)+Math.abs(y-ppH.y)>4) return res.status(400).json({error:'Podejdź bliżej uprawy.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    data.crops=data.crops||[];
    const i=data.crops.findIndex(c=>c.x===x&&c.y===y);
    if(i<0) return {status:400,body:{error:'Nic tu nie ro\u015Bnie.'}};
    const cropKey=data.crops[i].crop||'wheat';
    const def=cropDef(cropKey);
    const nowH=Date.now(), wxH=weatherAt(nowH).kind;
    if(!cropIsRipe(data.crops[i],nowH,data.skills,wxH)) return {status:400,body:{error:'Uprawa jeszcze ro\u015Bnie.'}};
    data.crops.splice(i,1);
    const picked=[];
    for(const [k,n] of Object.entries(def.out)){ slotAdd(data.slots,k,n); picked.push({itemKey:k,name:(ITEMS[k]||[k])[0],quantity:n}); }
    addXpData(data,req.user.sub,2);
    bumpDaily(data,'harvest',1);
    journalNote(data,'system','Zebrano plony: '+(picked[0]?.name||cropKey)+'.');
    return {status:200,body:{success:true,crops:data.crops,invSlots:data.slots,crop:cropKey,picked}};
  });
  res.status(out.status).json(out.body);
}));
/* ---------- Zwierzęta, wilk, wiadra, tablice, ramki, pływanie ---------- */
const animalNear=(uid,a,maxD=4)=>{ const pp=presencePos(uid); return pp&&Math.abs(pp.x-a.x)+Math.abs(pp.y-a.y)<=maxD; };
app.post('/api/game/animal/interact',auth,actionLimit,asyncRoute(async(req,res)=>{
  const id=String(req.body.id||''), itemKey=String(req.body.itemKey||'');
  const a=serverAnimals.get(id)||spawnAnimal(ANIMAL_SPAWNS.find(s=>s.id===id)||{id,type:'cow',x:0,y:0});
  if(!a) return res.status(404).json({error:'Nie ma takiego zwierzęcia.'});
  if(!animalNear(req.user.sub,a,4)) return res.status(400).json({error:'Podejdź bliżej zwierzęcia.'});
  const now=Date.now();
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    const def=ANIMAL_TYPES[a.type]||{};
    // Koń/osioł: siodło zakłada się raz (zużywa przedmiot), potem pusta ręka wsiada/zeskakuje.
    if(isMountType(a.type)){
      if(itemKey==='saddle'){
        if(a.saddle) return {status:400,body:{error:'To zwierzę ma już siodło.'}};
        if(slotTotal(data.slots,'saddle')<1) return {status:400,body:{error:'Potrzebujesz siodła.'}};
        slotTake(data.slots,'saddle',1); a.saddle=true; a.owner=String(req.user.sub); a.tame=true;
        return {status:200,body:{success:true,saddled:true,invSlots:data.slots,message:'Załóż siodło: '+(def.name||'wierzchowiec')+' gotowy do jazdy.'}};
      }
      if(!itemKey){
        if(!a.saddle) return {status:400,body:{error:'Najpierw załóż siodło (wybierz siodło i użyj na zwierzęciu).'}};
        if(String(a.mountedBy)===String(req.user.sub)){
          a.mountedBy=null; mounts.delete(String(req.user.sub));
          return {status:200,body:{success:true,mounted:false,invSlots:data.slots,message:'Zsiadasz z wierzchowca.'}};
        }
        if(a.mountedBy) return {status:400,body:{error:'Ktoś już na nim jedzie.'}};
        const cur=mountOf(req.user.sub); if(cur) cur.mountedBy=null;
        a.mountedBy=String(req.user.sub); mounts.set(String(req.user.sub),a.id);
        return {status:200,body:{success:true,mounted:true,mount:a.id,type:a.type,invSlots:data.slots,message:'Wsiadasz na '+(def.name||'wierzchowca').toLowerCase()+'! Prędkość jazdy x'+mountSpeedMult(a.type)+'.'}};
      }
    }
    // Oskubanie/wydojenie: krowa z wiadrem -> mleko, kura z wiadrem -> bez efektu.
    if(itemKey==='bucket'&&a.type==='cow'){
      if(slotTotal(data.slots,'bucket')<1) return {status:400,body:{error:'Potrzebujesz wiadra.'}};
      slotTake(data.slots,'bucket',1); slotAdd(data.slots,'milk_bucket',1);
      return {status:200,body:{success:true,got:'milk_bucket',invSlots:data.slots,message:'Wydoiłeś krowę.'}};
    }
    if(itemKey==='bucket'&&a.type==='chicken'){
      return {status:400,body:{error:'Kurę zbiera się jajkiem (przychodzi samo), nie wiadrem.'}};
    }
    // Strzyżenie owcy (pusta ręka): wełna co 2 minuty.
    if(a.type==='sheep'&&!itemKey){
      if(now>=(a.shearedAt||0)){ a.shearedAt=now+120000; slotAdd(data.slots,'wool',2); bumpDaily(data,'gather',2); return {status:200,body:{success:true,got:'wool',qty:2,invSlots:data.slots,message:'Oskubałeś owcę: +2 wełny.'}}; }
      return {status:400,body:{error:'Owca potrzebuje chwili, by odrosła wełna.'}};
    }
    // Pszczoła: zbieranie miodu (pusta ręka, co BEE_HONEY_MS).
    if(a.type==='bee'&&!itemKey){
      if(now>=(a.honeyAt||0)){ a.honeyAt=now+BEE_HONEY_MS; slotAdd(data.slots,'honey_bottle',1); if(Math.random()<.5) slotAdd(data.slots,'honeycomb',1); bumpDaily(data,'gather',1); return {status:200,body:{success:true,got:'honey_bottle',qty:1,invSlots:data.slots,message:'Zebrano miód od pszczoły.'}}; }
      return {status:400,body:{error:'Pszczoła musi nazbierać nektar (poczekaj chwilę).'}};
    }
    // Wilhelm: karmienie kością = szansa oswojenia.
    if(a.type==='wolf'&&!a.tame&&itemKey===def.tameFood){
      if(slotTotal(data.slots,itemKey)<1) return {status:400,body:{error:'Brak: '+(ITEMS[itemKey]||[itemKey])[0]+'.'}};
      slotTake(data.slots,itemKey,1);
      const tamed=Math.random()<WOLF_TAME_CHANCE;
      if(tamed){ a.tame=true; a.owner=String(req.user.sub); a.name=String(req.body.name||'').slice(0,24)||undefined; }
      return {status:200,body:{success:true,tamed,invSlots:data.slots,message:tamed?'Wilk oswojony! Podąża za Tobą.':'Wilk zjadł, ale jeszcze nie zaufał.'}};
    }
    if(a.type==='wolf'&&a.tame&&itemKey==='wolf_collar'){
      if(slotTotal(data.slots,'wolf_collar')<1) return {status:400,body:{error:'Brak obroży.'}};
      slotTake(data.slots,'wolf_collar',1); a.collar=true; a.owner=String(req.user.sub);
      return {status:200,body:{success:true,collar:true,invSlots:data.slots,message:'Założono obrożę.'}};
    }
    if(a.type==='wolf'&&a.tame&&itemKey==='dog_tag'){
      const tag=String(req.body.tag||'').replace(/\s+/g,' ').trim().slice(0,24);
      if(!tag) return {status:400,body:{error:'Podaj imię wilka (tag).'}};
      if(slotTotal(data.slots,'dog_tag')<1) return {status:400,body:{error:'Brak zawieszki.'}};
      slotTake(data.slots,'dog_tag',1); a.name=tag; a.owner=String(req.user.sub);
      return {status:200,body:{success:true,name:tag,invSlots:data.slots,message:'Wilk nazywa się: '+tag}};
    }
    // Rozmnażanie pokarmem gatunkowym (krowa/pszenica, świnia/marchewka, kura/nasiona, owca/pszenica).
    if(itemKey===(def.breedFood||'')&&a.type!=='wolf'){
      if(slotTotal(data.slots,itemKey)<1) return {status:400,body:{error:'Brak: '+(ITEMS[itemKey]||[itemKey])[0]+'.'}};
      // Znajdź drugie zwierzę tego typu w promieniu 6 (partner do rozmnożenia).
      let partner=null; for(const o of serverAnimals.values()){ if(o!==a&&o.type===a.type&&o.alive&&Math.abs(o.x-a.x)+Math.abs(o.y-a.y)<=6){ partner=o; break; } }
      slotTake(data.slots,itemKey,1);
      if(partner&&now>=a.breedCd){
        a.breedCd=now+ANIMAL_BREED_MS; partner.breedCd=now+ANIMAL_BREED_MS;
        const babyId=a.type+'-'+Date.now().toString(36)+'-'+Math.floor(Math.random()*1e6);
        const baby=spawnAnimal({ id:babyId, type:a.type, x:Math.round(a.x), y:Math.round(a.y), owner:a.owner });
        baby.baby=true; baby.babyUntil=now+ANIMAL_BREED_MS;
        return {status:200,body:{success:true,bred:true,babyId,invSlots:data.slots,message:'Urodziło się młode!'}};
      }
      return {status:200,body:{success:true,bred:false,invSlots:data.slots,message:'Zwierzę zjadło, ale brak partnera w pobliżu.'}};
    }
    return {status:400,body:{error:'To nie działa na to zwierzę. Spróbuj pokarmu gatunkowego ('+(ITEMS[def.breedFood||'']?.[0]||def.breedFood||'brak')+').'}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/bucket/use',auth,actionLimit,asyncRoute(async(req,res)=>{
  const key=String(req.body.itemKey||''), x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)||!posOk(x,y)) return res.status(400).json({error:'Złe pole.'});
  const ppB=pickPos(req.user.sub,Number(req.body.px),Number(req.body.py),x,y);
  if(!posOf(ppB)) return res.status(400).json({error:'Brak pozycji.'});
  const px=ppB.x, py=ppB.y;
  if(!Number.isFinite(px)||!Number.isFinite(py)||!Number.isFinite(x)||!Number.isFinite(y)) return res.status(400).json({error:'Złe pole.'});
  if(Math.abs(x-px)+Math.abs(y-py)>4) return res.status(400).json({error:'Za daleko.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    const inMine=isMine(x,y); if(inMine) data.mine=data.mine||{blocks:[],removed:[],fills:[]};
    if(!Array.isArray(data.fills)) data.fills=[];
    const Z=inMine?data.mine:{blocks:data.blocks,removed:data.removed,fills:data.fills};
    const t=tileAt(x,y);
    if(key==='bucket'){
      if(slotTotal(data.slots,'bucket')<1) return {status:400,body:{error:'Brak wiadra.'}};
      if(t!=='water'&&t!=='bank') return {status:400,body:{error:'Wiadro napełnisz tylko na wodzie.'}};
      slotTake(data.slots,'bucket',1); slotAdd(data.slots,'water_bucket',1);
      return {status:200,body:{success:true,got:'water_bucket',invSlots:data.slots}};
    }
    if(key==='water_bucket'){
      if(slotTotal(data.slots,'water_bucket')<1) return {status:400,body:{error:'Brak wiadra wody.'}};
      /* Podlewanie: wiadro wody na pole z uprawą (lub sąsiednie) moczy ziemię i przyspiesza wzrost. */
      if(t==='farm'){
        data.crops=data.crops||[];
        const near=data.crops.filter(c=>Math.abs(c.x-x)+Math.abs(c.y-y)<=1);
        if(near.length){
          const wet=cropWetUntil('clear',Date.now());
          near.forEach(c=>{c.wetUntil=wet;c.wateredAt=true;});
          slotTake(data.slots,'water_bucket',1); slotAdd(data.slots,'bucket',1);
          return {status:200,body:{success:true,watered:near.length,crops:data.crops,invSlots:data.slots,message:'Podlano uprawy (szybszy wzrost).'}};
        }
      }
      if(Z.blocks.some(b=>b.x===x&&b.y===y)||resourceAt(x,y)) return {status:400,body:{error:'To pole jest zajęte.'}};
      if(t!=='farm'&&t!=='grass'&&t!=='flower'&&t!=='sand'&&t!=='snow'&&t!=='savanna'&&t!=='swamp'&&t!=='cherry'&&t!=='path'&&t!=='cave') return {status:400,body:{error:'Tu nie można wylać wody.'}};
      slotTake(data.slots,'water_bucket',1); slotAdd(data.slots,'bucket',1);
      if(!Z.removed.some(b=>b.x===x&&b.y===y)&&t!=='water') Z.fills.push({x,y,blockKey:'water'});
      return {status:200,body:{success:true,placed:'water',invSlots:data.slots}};
    }
    if(key==='lava_bucket'){
      if(slotTotal(data.slots,'lava_bucket')<1) return {status:400,body:{error:'Brak wiadra lawy.'}};
      return {status:400,body:{error:'Lawa jest niebezpieczna — zbieranie lawy wymaga kopalni głębokiej.'}};
    }
    if(key==='milk_bucket'){
      if(slotTotal(data.slots,'milk_bucket')<1) return {status:400,body:{error:'Brak mleka.'}};
      const hp=await initPlayerHp(req.user.sub);
      hp.hp=Math.min(playerMaxHp((await ensureXp(data,req.user.sub)).level||1,data.skills),hp.hp+20); await syncUserHp(req.user.sub);
      slotTake(data.slots,'milk_bucket',1); slotAdd(data.slots,'bucket',1);
      return {status:200,body:{success:true,healed:20,invSlots:data.slots}};
    }
    return {status:400,body:{error:'Tego wiadra nie da się użyć.'}};
  });
  res.status(out.status).json(out.body);
}));

app.get('/api/game/worlds',auth,asyncRoute(async(req,res)=>{
  const d=loadUser(req.user.sub);
  res.json({mode:d.mode||null,worldId:d.worldId||null,worlds:(d.worlds||[]).map(w=>({id:w.id,name:w.name}))});
}));
const MAX_WORLDS = 10;
// Łączny budżet zmian (postawione/wykopane bloki, zasypane dziury, uprawy) na wszystkie światy konta.
const MAX_WORLD_EDITS = 40000;
const worldEdits = d => (d.worlds || []).reduce((a, w) => a + (w.blocks?.length || 0) + (w.removed?.length || 0) + (w.fills?.length || 0), 0);
app.post('/api/game/worlds/new',auth,asyncRoute(async(req,res)=>{
  const name=String(req.body.name||'').trim().slice(0,32);
  const out=await withUser(req.user.sub,async data=>{
    if(!Array.isArray(data.worlds)) data.worlds=[];
    if(data.worlds.length>=MAX_WORLDS) return {status:400,body:{error:'Limit '+MAX_WORLDS+' światów. Usuń któryś, żeby utworzyć nowy.'}};
    if(worldEdits(data)>=MAX_WORLD_EDITS) return {status:400,body:{error:'Twoje światy są już pełne zmian ('+MAX_WORLD_EDITS+'). Usuń stare budowle.'}};
    const id='w'+Date.now().toString(36);
    const w={id,name:name||('\u015Awiat '+(data.worlds.length+1)),blocks:[],removed:[],fills:[],crops:[]};
    data.worlds.push(w);
    data.blocks=w.blocks;data.removed=w.removed;data.fills=w.fills;data.crops=w.crops;
    data.worldId=id;data.mode='sp';
    return {status:200,body:{success:true,mode:'sp',worldId:id,worlds:data.worlds.map(x=>({id:x.id,name:x.name}))}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/worlds/select',auth,asyncRoute(async(req,res)=>{
  const id=String(req.body.id||'');
  const out=await withUser(req.user.sub,async data=>{
    const w=(data.worlds||[]).find(x=>x.id===id);
    if(!w) return {status:404,body:{error:'Nie ma takiego \u015Bwiata.'}};
    data.blocks=w.blocks;data.removed=w.removed;data.fills=w.fills;data.crops=w.crops;
    data.worldId=id;data.mode='sp';
    return {status:200,body:{success:true,mode:'sp',worldId:id}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/worlds/delete',auth,asyncRoute(async(req,res)=>{
  const id=String(req.body.id||'');
  const out=await withUser(req.user.sub,async data=>{
    const i=(data.worlds||[]).findIndex(x=>x.id===id);
    if(i<0) return {status:404,body:{error:'Nie ma takiego \u015Bwiata.'}};
    data.worlds.splice(i,1);
    if(data.worldId===id){
      if(!data.worlds.length){ data.worlds.push({id:'w'+Date.now().toString(36),name:'\u015Awiat 1',blocks:[],removed:[],fills:[],crops:[]}); }
      const w=data.worlds[0];
      data.blocks=w.blocks;data.removed=w.removed;data.fills=w.fills;data.crops=w.crops;data.worldId=w.id;
    }
    return {status:200,body:{success:true,mode:data.mode,worldId:data.worldId,worlds:data.worlds.map(x=>({id:x.id,name:x.name}))}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/worlds/mode',auth,asyncRoute(async(req,res)=>{
  const mode=req.body.mode==='mp'?'mp':'sp';
  const out=await withUser(req.user.sub,async data=>{
    if(mode==='sp'&&data.worldId){
      const w=(data.worlds||[]).find(x=>x.id===data.worldId);
      if(w){ data.blocks=w.blocks;data.removed=w.removed;data.fills=w.fills;data.crops=w.crops; }
    }
    data.mode=mode;
    return {status:200,body:{success:true,mode}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/world/mode',auth,asyncRoute(async(req,res)=>{
  const mode=req.body.mode==='public'?'public':'private';
  const out=await withUser(req.user.sub,async data=>{ data.worldMode=mode; return {status:200,body:{success:true,mode}}; });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/world/mine',auth,actionLimit,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>30000||y>30000) return res.status(400).json({error:'Nieprawidłowe pole.'});
  const now=Date.now();
  const pp=pickPos(req.user.sub,Number(req.body.px),Number(req.body.py),x,y);
  if(!pp||!Number.isFinite(pp.x)||!Number.isFinite(pp.y)) return res.status(400).json({error:'Brak pozycji.'});
  const px=pp.x,py=pp.y;
  if(Math.abs(x-px)+Math.abs(y-py)>3.5) return res.status(400).json({error:'Możesz kopać tylko w promieniu 3 kratek.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureXp(data,req.user.sub);
    // Kopalnia ma własną, prywatną instancję (bloki/dziury/zasypania), niezależną od świata i innych graczy.
    const inMine=isMine(x,y);
    if(inMine){ data.mine=data.mine||{blocks:[],removed:[],fills:[]}; }
    if(!Array.isArray(data.fills)) data.fills=[];
    const Z=inMine?data.mine:{blocks:data.blocks,removed:data.removed,fills:data.fills};
    const fillT=(Z.fills||[]).find(f=>f.x===x&&f.y===y);
    const blkT=fillT||Z.blocks.find(b=>b.x===x&&b.y===y);
    const removedAlready=Z.removed.some(b=>b.x===x&&b.y===y)||(inMine&&data.removed.some(b=>b.x===x&&b.y===y));
    const resKey=!blkT&&!removedAlready?resourceAt(x,y):null;
    const tileKey=!blkT&&!resKey&&!removedAlready?tileAt(x,y):null;
    const durMs=mineDurationMs({resource:resKey,tile:tileKey,blockKey:blkT?blkT.blockKey:null,slots:data.slots,level:data.level||1,skills:data.skills});
    // 15% tolerancji na opóźnienie sieci; poziom i umiejętności realnie przyspieszają kopanie.
    const minGap=Math.max(90,Math.round(durMs*.85));
    if(now-(lastMine.get(req.user.sub)||0)<minGap) return {status:429,error:'Zwolnij!'};
    lastMine.set(req.user.sub,now);
    const ok=(key,qty)=>{ bumpDaily(data,'mine',1); return {status:200,body:{success:true,x,y,blockKey:key,name:(ITEMS[key]||[key])[0],qty,invSlots:data.slots}}; };
    const chestT=CHESTS.find(ch=>ch.x===x&&ch.y===y);
    if(chestT&&!blkT&&!removedAlready){ Z.removed.push({x,y}); slotAdd(data.slots,'chest',1); addXpData(data,req.user.sub,2); return ok('chest',1); }
    // zasypana dziura: odkopujemy blok i dziura wraca
    const fi=Z.fills.findIndex(f=>f.x===x&&f.y===y);
    if(fi>=0){ const key=Z.fills[fi].blockKey; Z.fills.splice(fi,1); Z.removed.push({x,y}); slotAdd(data.slots,key,1); addXpData(data,req.user.sub,1); return ok(key,1); }
    // postawiony blok
    const bi=Z.blocks.findIndex(b=>b.x===x&&b.y===y);
    if(bi>=0){ const key=Z.blocks[bi].blockKey; Z.blocks.splice(bi,1); Z.removed.push({x,y}); slotAdd(data.slots,key,1); addXpData(data,req.user.sub,1); return ok(key,1); }
    if(Z.removed.some(b=>b.x===x&&b.y===y)) return {status:400,body:{error:'Ta kratka jest już wykopana.'}};
    const r=resourceAt(x,y);
    if(r){
      const need=TOOL_NEED[r];
      if(need){
        const okTools=TIERS.slice(TIERS.indexOf(need));
        if(!okTools.some(t=>slotTotal(data.slots,t)>0)) return {status:400,body:{error:'Potrzebujesz: '+ITEMS[need][0]+' (lub lepszego).'}};
      }
      if(need) useTool(data,need);
      const [key,qty]=DROPS[r];
      Z.removed.push({x,y});
      if(r==='tree'&&Math.random()<.2) slotAdd(data.slots,'apple',1);
      slotAdd(data.slots,key,qty);
      if(r==='stone'&&Math.random()<.25) slotAdd(data.slots,'cobblestone',1);
      addXpData(data,req.user.sub,r==='diamond_ore'?15:r==='gold_ore'?8:r==='iron_ore'?5:2);
      return ok(key,qty);
    }
    const t=tileAt(x,y);
    const drop=TILE_DROPS[t];
    if(drop){ const key=(t==='sand'&&Math.random()<.12)?'gravel':drop[0]; if((t==='grass'||t==='flower')){ if(Math.random()<.12) slotAdd(data.slots,'wheat_seeds',1); for(const [sk,sc] of SEED_FINDS) if(Math.random()<sc) slotAdd(data.slots,sk,1); } slotAdd(data.slots,key,drop[1]); Z.removed.push({x,y}); addXpData(data,req.user.sub,1); return ok(key,drop[1]); }
    return {status:400,body:{error:'Nie ma tu czego zbierać.'}};
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
app.post('/api/game/world/place',auth,actionLimit,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y)), itemKey=String(req.body.itemKey||'');
  const blockText=String(req.body.text||'').replace(/\s+/g,' ').trim().slice(0,60);
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>30000||y>30000) return res.status(400).json({error:'Nieprawidłowe pole.'});
  if(!['block-dirt','block-stone','block-wood','torch','crafting_table','bed','furnace','alchemy_table','anvil','enchanting_table','chest','oak_sign','item_frame','composter'].includes(itemKey)) return res.status(400).json({error:'Tego przedmiotu nie można postawić.'});
  const pp=pickPos(req.user.sub,Number(req.body.px),Number(req.body.py),x,y);
  if(!pp||!Number.isFinite(pp.x)||!Number.isFinite(pp.y)) return res.status(400).json({error:'Brak pozycji.'});
  const px=pp.x,py=pp.y;
  if(Math.abs(x-px)+Math.abs(y-py)>3) return res.status(400).json({error:'Budować można tylko w promieniu 3 kratek.'});
  const out=await withUser(req.user.sub,async data=>{
    const inMine=isMine(x,y);
    if(inMine){ data.mine=data.mine||{blocks:[],removed:[],fills:[]}; }
    if(!Array.isArray(data.fills)) data.fills=[];
    const Z=inMine?data.mine:{blocks:data.blocks,removed:data.removed,fills:data.fills};
    if(Z.blocks.some(b=>b.x===x&&b.y===y)) return {status:400,body:{error:'To miejsce jest już zajęte.'}};
    const t=tileAt(x,y);
    if(['water','bank','house','mineentry','mineexit','farm','minewall','intwall','intfurnace','intanvil','inttable','intbed','intbar','intbarrel','intfireplace','intcauldron','templewall','templedoor','templetrap','arenawall','arenadoor','arenafloor'].includes(t)) return {status:400,body:{error:'Nie można budować na tym polu.'}};
    if(CHESTS.some(ch=>ch.x===x&&ch.y===y)||NPCS.some(n=>{const sp=npcPosAt(n);return !sp.indoors&&sp.x===x&&sp.y===y})) return {status:400,body:{error:'To pole jest zajęte.'}};
    if(!inMine&&(data.crops||[]).some(c=>c.x===x&&c.y===y)) return {status:400,body:{error:'Co\u015B tu ro\u015Bnie.'}};
    const gone=Z.removed.some(b=>b.x===x&&b.y===y)||(inMine&&data.removed.some(b=>b.x===x&&b.y===y));
    if(!gone&&resourceAt(x,y)) return {status:400,body:{error:'Najpierw usuń przeszkodę.'}};
    const c=await pool.getConnection();
    try {
      await c.beginTransaction();
      if(await countItem(c,req.user.sub,itemKey)<1){await c.rollback();return {status:400,body:{error:'Brak tego bloku w ekwipunku.'}};}
      await consume(c,req.user.sub,itemKey,1);
      await c.commit();
    } catch(e){await c.rollback();throw e;} finally{c.release();}
    Z.removed=Z.removed.filter(b=>!(b.x===x&&b.y===y));
    if(inMine){ data.mine.removed=Z.removed; }
    else data.removed=Z.removed;
    const placedBlock={x,y,blockKey:itemKey,...(blockText?{text:blockText}:{})};
    if(gone) Z.fills.push(placedBlock);
    else Z.blocks.push(placedBlock);
    posCache.delete(req.user.sub);
    if(itemKey==='bed') await pool.execute('UPDATE users SET spawn_x=?,spawn_y=? WHERE id=?',[x,y,req.user.sub]).catch(()=>{});
    return {status:200,body:{success:true,x,y,itemKey,fill:gone,invSlots:data.slots}};
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));

app.get('/api/game/progress',auth,asyncRoute(async(req,res)=>{
  const d=loadUser(req.user.sub);
  res.json({done:d.done,recipes:d.recipes,chests:d.opened,mapUnlocked:d.mapUnlocked,rep:d.rep||{},journal:Array.isArray(d.journal)?d.journal.slice(-60):[]});
}));
app.post('/api/game/craft',auth,actionLimit,asyncRoute(async(req,res)=>{
  const key=String(req.body.recipe||'');
  const rec=RECIPES.find(r=>r.key===key);
  if(!rec) return res.status(400).json({error:'Nieznana receptura.'});
  const station=req.body.station==='table'?'table':'inventory';
  const px=Number(req.body.px),py=Number(req.body.py);
  if(req.body.px!==undefined&&req.body.py!==undefined&&!posOk(px,py)) return res.status(400).json({error:'Złe pole.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub); ensureGrid(data); await ensureXp(data,req.user.sub);
    const st={slots:normSlots(req.body.slots!==undefined?req.body.slots:data.slots),grid:normSlots(req.body.grid!==undefined?req.body.grid:data.grid).slice(0,9),held:req.body.held!==undefined?(req.body.held?normSlots([req.body.held])[0]:null):data.held};
    if(!sameItems(allItems(data),allItems(st))) return {status:409,body:{error:'Stan ekwipunku się zmienił.',slots:data.slots,grid:data.grid,held:data.held}};
    if(station==='table'&&!((data.blocks||[]).some(b=>b.blockKey==='crafting_table'&&Number.isFinite(px)&&Number.isFinite(py)&&Math.abs(b.x-px)+Math.abs(b.y-py)<=3))) return {status:400,body:{error:'Potrzebujesz stołu rzemieślniczego.'}};
    const gridKeys=st.grid.map(c=>c?c.k:null);
    const found=matchShape(gridKeys,station==='table');
    if(!found||found.key!==rec.key) return {status:400,body:{error:'Składniki nie pasują do recepty.'}};
    const count=k=>st.grid.reduce((a,c)=>a+(c&&c.k===k?c.n:0),0);
    const maxBatches=Math.max(0,Math.min(...Object.entries(rec.in).map(([k,need])=>Math.floor(count(k)/need))));
    if(maxBatches<1) return {status:400,body:{error:'Brakuje składników.'}};
    const times=Math.max(1,Math.min(maxBatches,Math.floor(Number(req.body.times)||1)));
    for(const [k,need] of Object.entries(rec.in)){
      let left=need*times;
      for(let i=0;i<9&&left>0;i++){const c=st.grid[i];if(!c||c.k!==k)continue;const take=Math.min(c.n,left);c.n-=take;left-=take;if(c.n<=0)st.grid[i]=null}
    }
    slotAdd(st.slots,rec.out[0],rec.out[1]*times);
    bumpDaily(data,'craft',times);
    const discovered=!data.recipes.includes(rec.key);
    if(discovered) data.recipes.push(rec.key);
    addXpData(data,req.user.sub,discovered?25:3);
    data.slots=st.slots;data.grid=st.grid;data.held=st.held;
    return {status:200,body:{success:true,recipe:rec.key,name:ITEMS[rec.out[0]][0],discovered,times,qty:rec.out[1]*times,slots:data.slots,grid:data.grid,held:data.held}};
  });
  res.status(out.status).json(out.body);
}));
/* ---------- Piece i destylatory z kolejka (praca w tle, niezalezna od sesji) ---------- */
const settleQueues=async (data,uid)=>{
  const now=Date.now();
  if(!Array.isArray(data.smeltQ)) data.smeltQ=[];
  if(!Array.isArray(data.brewQ)) data.brewQ=[];
  const finished=[];
  for(const j of [...data.smeltQ]){
    if(now>=j.doneAt){
      data.smeltQ=data.smeltQ.filter(x=>x!==j);
      slotAdd(data.slots,j.outItem,1);
      if(uid) addXpData(data,uid,2);
      finished.push({ kind:'smelt', item:j.outItem, qty:1 });
    }
  }
  for(const j of [...data.brewQ]){
    if(now>=j.doneAt){
      data.brewQ=data.brewQ.filter(x=>x!==j);
      slotAdd(data.slots,j.outItem,1);
      if(uid) addXpData(data,uid,5);
      finished.push({ kind:'brew', item:j.outItem, qty:1 });
    }
  }
  return finished;
};
const queueView=data=>{
  const now=Date.now();
  const map=j=>({ id:j.id, ore:j.ore||null, outItem:j.outItem, fuel:j.fuel||'coal', startedAt:j.startedAt, doneAt:j.doneAt, progress:Math.max(0,Math.min(1,(now-j.startedAt)/Math.max(1,(j.doneAt-j.startedAt)))) });
  return { smeltQ:(data.smeltQ||[]).map(map), brewQ:(data.brewQ||[]).map(map) };
};
app.get('/api/game/queue',auth,asyncRoute(async(req,res)=>{
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub); await ensureXp(data,req.user.sub);
    const done=await settleQueues(data,req.user.sub);
    return { status:200, body:{ success:true, ...queueView(data), finished:done, slots:data.slots } };
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/furnace',auth,asyncRoute(async(req,res)=>{
  const ore=String(req.body.ore||'');
  const outItem=SMELT[ore];
  if(!outItem) return res.status(400).json({error:'Tego nie da si\u0119 wytopi\u0107.'});
  const fuelKey=['coal','charcoal'].includes(String(req.body.fuel||''))?String(req.body.fuel):'coal';
  const px=Number(req.body.px), py=Number(req.body.py);
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub); ensureGrid(data); await ensureXp(data,req.user.sub);
    const st={slots:normSlots(req.body.slots!==undefined?req.body.slots:data.slots),grid:normSlots(req.body.grid!==undefined?req.body.grid:data.grid).slice(0,9),held:req.body.held!==undefined?(req.body.held?normSlots([req.body.held])[0]:null):data.held};
    if(!sameItems(allItems(data),allItems(st))) return {status:409,body:{error:'Stan ekwipunku si\u0119 zmieni\u0142.',slots:data.slots,grid:data.grid,held:data.held}};
    if(!(data.blocks||[]).some(b=>b.blockKey==='furnace'&&Number.isFinite(px)&&Number.isFinite(py)&&Math.abs(b.x-px)+Math.abs(b.y-py)<=3)) return {status:400,body:{error:'Podejd\u017A do pieca.'}};
    await settleQueues(data,req.user.sub);
    const cnt=k=>st.slots.reduce((a,x)=>a+(x&&x.k===k?x.n:0),0);
    const have=cnt(ore);
    if(have<1) return {status:400,body:{error:'Nie masz tej rudy.'}};
    const perFuel=Math.max(1,FUEL_POWER[fuelKey]||4);
    let n=Math.max(1,Math.min(64,Math.floor(Number(req.body.count)||1)));
    n=Math.min(n,have);
    let fuel=Math.ceil(n/perFuel);
    if(cnt(fuelKey)<fuel){ n=Math.min(n,cnt(fuelKey)*perFuel); fuel=Math.ceil(n/perFuel); }
    if(n<1) return {status:400,body:{error:'Brakuje paliwa.'}};
    const take=(k,q)=>{let left=q;for(let i=0;i<36&&left>0;i++){const x=st.slots[i];if(!x||x.k!==k)continue;const t=Math.min(x.n,left);x.n-=t;if(x.n<=0)st.slots[i]=null}};
    take(ore,n); take(fuelKey,fuel);
    const now=Date.now();
    data.smeltQ=data.smeltQ||[];
    for(let i=0;i<n;i++) data.smeltQ.push({ id:'s'+now+'-'+i, ore, outItem, fuel:fuelKey, startedAt:now+i*SMELT_MS, doneAt:now+(i+1)*SMELT_MS });
    addXpData(data,req.user.sub,n*2);
    data.slots=st.slots;data.grid=st.grid;data.held=st.held;
    return {status:200,body:{success:true,queued:n,item:outItem,fuel,slots:data.slots,grid:data.grid,held:data.held,...queueView(data)}};
  });
  res.status(out.status).json(out.body);
}));
const rollLoot = table => {
  const out = [];
  for (const l of table || []) {
    if (Math.random() <= (l.chance ?? 1)) {
      const qty = l.min + Math.floor(Math.random() * (l.max - l.min + 1));
      if (qty > 0) out.push({ ...l, qty });
    }
  }
  return out;
};
app.post('/api/game/chest/open',auth,asyncRoute(async(req,res)=>{
  const chest=CHESTS.find(c=>c.id===String(req.body.id||''));
  if(!chest) return res.status(404).json({error:'Nie znaleziono skrzyni.'});
  if(chest.x!==undefined){
    const px=Number(req.body.px),py=Number(req.body.py);
    if(!Number.isFinite(px)||!Number.isFinite(py)) return res.status(400).json({error:'Brak pozycji gracza.'});
    if(Math.abs(px-chest.x)+Math.abs(py-chest.y)>6) return res.status(400).json({error:'Podejdź bliżej skrzyni.'});
  }
  const out=await withUser(req.user.sub,async data=>{
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      const seed=await seedChest(c,req.user.sub,data,chest);
      const slots=chestSnapshot(data,chest.id);
      await c.commit();
      return {success:true,slots,seeded:seed.seeded,mcoins:seed.mcoins,xp:seed.xp};
    }catch(e){await c.rollback();throw e;}finally{c.release();}
  });
  res.json(out);
}));

const lastAttack=new Map(), combatState=new Map(), mobLastPos=new Map(), activeRaids=new Map();
/* Serwerowe zwierzęta i wilk: te same byty co moby, ale AI pasywne/podążające; stan w serverAnimals. */
const serverAnimals=new Map();
/* Wierzchowce: gracz wsiada na konia/osła z siodłem (animal/interact, pusta ręka).
   Serwer pamięta, kto na czym jedzie; prędkość jazdy wynika z gatunku (mountSpeedMult). */
const mounts=new Map(); // uid -> id wierzchowca
const mountOf=uid=>{
  const u=String(uid), id=mounts.get(u); const a=id?serverAnimals.get(id):null;
  if(!a||!a.alive||!a.saddle||String(a.mountedBy)!==u){ if(id) mounts.delete(u); return null; }
  return a;
};
const dismount=uid=>{
  const u=String(uid), a=mountOf(u);
  if(a) a.mountedBy=null;
  mounts.delete(u);
  return a;
};
const ANIMAL_PUSH_EVERY_MS=1000;
const ANIMAL_CHICKEN_EVERY_MS=ANIMAL_EGG_MS;
/* Serwerowe moby: serwer trzyma pozycje i AI; klient wysyła tylko mobId+weapon. */
const serverMobs=new Map(); // id -> {id,type,x,y,sx,sy,hp,maxHp,alive,deadUntil,seen,hit}
const MOB_RESYNC_MS=60000;
function mobKey(id){ const s=(serverMobs.get(id)||{}); const def=MOB_TYPES[s.type]; return (def&&def.boss?'boss:':s.owner||'')+id; }
function mobState(id){
  const m=serverMobs.get(id);
  return m ? { id:m.id, type:m.type, x:m.x, y:m.y, hp:m.hp, maxHp:m.maxHp, alive:m.alive, hit:m.hit||0, tel:m.tel||0, telDmg:m.telDmg||0, kbX:m.kbX||0, kbY:m.kbY||0 } : null;
}
function ensureMob(sp){
  const cur=serverMobs.get(sp.id);
  const now=Date.now();
  if(cur&&cur.type===sp.type) return cur;
  const def=MOB_TYPES[sp.type]||MOB_TYPES.zombie;
  const m={ id:sp.id, type:sp.type, x:sp.x, y:sp.y, sx:sp.x, sy:sp.y, hp:def.hp, maxHp:def.hp, alive:true, deadUntil:0, seen:now, hit:0, tel:0, telDmg:0, kbX:0, kbY:0, kbT:0, nextAttack:0, lastPos:0 };
  serverMobs.set(sp.id,m);
  return m;
}
function seedMobs(){
  for(const sp of MOB_SPAWNS) ensureMob(sp);
  for(const sp of CRYPT_MOB_SPOTS) ensureMob({ id:'crypt-'+sp.type.toLowerCase(), type:sp.type, x:sp.x, y:sp.y });
  for(const sp of CRYPT_MOB_SPOTS) serverMobs.get('crypt-'+sp.type.toLowerCase()).sx=sp.x, serverMobs.get('crypt-'+sp.type.toLowerCase()).sy=sp.y;
  for(const sp of TEMPLE_MOB_SPOTS) ensureMob(sp);
}
seedMobs();
function spawnAnimal(sp){
  const def=ANIMAL_TYPES[sp.type]||ANIMAL_TYPES.cow;
  const a={ id:sp.id, type:sp.type, x:sp.x, y:sp.y, sx:sp.x, sy:sp.y, hp:def.hp, maxHp:def.hp, alive:true, deadUntil:0, seen:Date.now(), hit:0, owner:sp.owner||null, tame:!!sp.tame, baby:!!sp.baby, breedCd:0, loveUntil:0, lastPos:0, eggAt:Date.now()+ANIMAL_EGG_MS, honeyAt:Date.now()+BEE_HONEY_MS };
  serverAnimals.set(a.id,a); return a;
}
function seedAnimals(){ for(const sp of ANIMAL_SPAWNS) if(!serverAnimals.has(sp.id)) spawnAnimal(sp); }
seedAnimals();
const playerPosOf = uid => { const p=presence.get(String(uid)); return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?{x:p.x,y:p.y}:null; };
/* Nocne spawny dzikich mobow (jak dawniej klienckie wild-): serwer trzyma je per gracz. */
const wildSeq=new Map();
let wildLastSweep=0;
const animalTickMs=120;
function animalTick(){
  const now=Date.now();
  for(const a of serverAnimals.values()){
    if(!a.alive){ if(a.deadUntil&&now>=a.deadUntil){ const near=[...presence.values()].some(p=>Math.abs(p.x-a.sx)+Math.abs(p.y-a.sy)<=14); if(near){ a.alive=true; a.hp=a.maxHp; a.x=a.sx; a.y=a.sy; a.hit=0; a.mountedBy=null; } } continue; }
    const def=ANIMAL_TYPES[a.type]||{};
    // Wierzchowiec pod graczem jedzie razem z nim (pozycja zwierzęcia = pozycja jeźdźca).
    if(a.mountedBy){
      const rider=String(a.mountedBy), mp=presence.get(rider);
      if(mp&&Number.isFinite(mp.x)&&Number.isFinite(mp.y)){ a.x=mp.x; a.y=mp.y; a.lastPos=now; a.hit=a.hit||0; continue; }
      a.mountedBy=null; mounts.delete(rider);
    }
    const speed=(ANIMAL_SPEED[a.type]||.3)*animalTickMs/1000;
    if(now-a.breedCd<0) a.breedCd=now;
    // Kura: co ANIMAL_EGG_MS produkuje jajko (leniwie przy ticku, bez osobnego endpointu).
    if(a.type==='chicken'&&now>=a.eggAt){ a.eggAt=now+ANIMAL_EGG_MS; if(a.owner){ grant(null,a.owner,'egg',1).catch(()=>{}); } }
    if(a.type==='bee'&&now>=(a.honeyAt||0)&&a.owner){ a.honeyAt=now+BEE_HONEY_MS; grant(null,a.owner,'honey_bottle',1).catch(()=>{}); }
    // Wilk oswojony podąża za właścicielem i pomaga w walce (cel = najbliższy mob w pobliżu właściciela).
    if(a.type==='wolf'&&a.tame&&a.owner){
      const p=presence.get(String(a.owner));
      if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y)){
        const d=Math.abs(a.x-p.x)+Math.abs(a.y-p.y);
        if(d>2){
          const step=findPathStep(a.x,a.y,p.x,p.y)||null;
          if(step){ a.x+=(step.x-a.x)*Math.min(1,speed); a.y+=(step.y-a.y)*Math.min(1,speed); }
          else { const dx=p.x-a.x,dy=p.y-a.y; if(Math.abs(dx)>Math.abs(dy)) a.x+=Math.sign(dx)*speed; else a.y+=Math.sign(dy)*speed; }
        }
        // Pomoc w walce: atakuj najbliższego żywego moba w promieniu 5 od właściciela.
        let best=null,bd=1e9;
        for(const m of serverMobs.values()){ if(!m.alive) continue; if(m.owner&&m.owner!==a.owner) continue; const md=Math.abs(m.x-p.x)+Math.abs(m.y-p.y); if(md<bd){bd=md;best=m;} }
        if(best&&bd<=5&&now>=(a.nextAttack||0)){ a.nextAttack=now+1200; const dmg=3+Math.floor(Math.random()*2); best.hp=Math.max(0,best.hp-dmg); best.hit=now; best.kbX=(best.kbX||0)+Math.sign(best.x-a.x)*.4; best.kbY=(best.kbY||0)+Math.sign(best.y-a.y)*.4; best.kbT=now+200;
          if(best.hp<=0&&best.alive){ best.alive=false; best.deadUntil=now+(MOB_TYPES[best.type]?.boss?10*60_000:MOB_RESPAWN_MS); }
        }
        continue;
      }
    }
    // Pasywne: powolne błądzenie wokół legowiska (omijanie wody/ścian przez mobWalkable).
    const homeD=Math.abs(a.x-a.sx)+Math.abs(a.y-a.sy);
    if(homeD>6){ const nx=a.x+Math.sign(a.sx-a.x)*speed,ny=a.y+Math.sign(a.sy-a.y)*speed; if(mobWalkable(Math.round(nx),Math.round(ny))){a.x=nx;a.y=ny;} continue; }
    if(now-a.lastPos>2400){ a.lastPos=now; const dx=[-1,0,1][Math.floor(Math.random()*3)],dy=[-1,0,1][Math.floor(Math.random()*3)]; const nx=a.x+dx*speed,ny=a.y+dy*speed; if(mobWalkable(Math.round(nx),Math.round(ny))){a.x=nx;a.y=ny;} }
    if(a.baby&&now-a.babyUntil>0) a.baby=false;
  }
}
setInterval(animalTick,animalTickMs);
function pushAnimals(){
  const list=[...serverAnimals.values()].map(a=>({ id:a.id,type:a.type,x:a.x,y:a.y,hp:a.hp,maxHp:a.maxHp,alive:a.alive,hit:a.hit||0,owner:a.owner||null,tame:a.tame||false,baby:a.baby||false,name:a.name||null,collar:!!a.collar,saddle:!!a.saddle,mountedBy:a.mountedBy?String(a.mountedBy):null }));
  for(const [c] of wsClients) if(c.readyState===1) c.send(JSON.stringify({ t:'animals', animals:list }));
}
setInterval(pushAnimals,ANIMAL_PUSH_EVERY_MS);
function wildSweep(now){
  for(const [id,m] of [...serverMobs]){ if(m.id.startsWith('wild-')&&!m.alive) serverMobs.delete(id); }
  /* Rajdy nocne na wioski: gdy jest noc i gracz jest w wiosce, raz na okno nocy startuje fala.
     Klucz = gracz+wioska+dzień; po odpędzeniu (lub świcie) nagroda RAID_REWARD z limitem raz/dzień. */
  const night=isNightAt(now), wc=worldClock(now);
  if(night){
    for(const [uid,p] of presence){
      if(now-p.t>12000||(p.hiddenUntil&&p.hiddenUntil>now)||!Number.isFinite(p.x)||!Number.isFinite(p.y)||isMine(p.x,p.y)) continue;
      const v=VILLAGES.find(vv=>Math.hypot(p.x-vv.x,p.y-vv.y)<=vv.r);
      if(!v) continue;
      const key=uid+':'+v.id+':'+wc.day;
      if(activeRaids.has(key)) continue;
      // jeden rajd na gracza na noc
      if([...activeRaids.keys()].some(k=>k.startsWith(uid+':'))) continue;
      const waveIdx=Math.min(2,Math.floor(Math.random()*RAID_WAVE.length));
      const types=RAID_WAVE[waveIdx]||RAID_WAVE[0];
      const ids=[];
      types.forEach((type,i)=>{
        const ang=Math.random()*Math.PI*2, dist=8+Math.random()*5;
        const wx=Math.round(v.x+Math.cos(ang)*dist), wy=Math.round(v.y+Math.sin(ang)*dist);
        const nid='raid-'+uid.slice(0,6)+'-'+Date.now().toString(36)+'-'+i;
        const def=MOB_TYPES[type]||MOB_TYPES.zombie;
        serverMobs.set(nid,{ id:nid, type, x:wx, y:wy, sx:wx, sy:wy, hp:def.hp, maxHp:def.hp, alive:true, deadUntil:0, seen:now, hit:0, tel:0, telDmg:0, kbX:0, kbY:0, kbT:0, nextAttack:0, lastPos:0, owner:uid, raid:true, raidVillage:v.id, raidWave:waveIdx });
        ids.push(nid);
      });
      activeRaids.set(key,{ village:v.id, wave:waveIdx, ids, started:now, day:wc.day });
      for(const [c,info] of wsClients) if(c.readyState===1&&info.uid===uid) c.send(JSON.stringify({ t:'raid', village:v.id, wave:waveIdx+1, count:types.length, bell:true }));
    }
  } else {
    // Świt: rajdy znikają, niedokończone nie dają nagrody.
    for(const [key,r] of [...activeRaids]){ for(const mid of r.ids){ const m=serverMobs.get(mid); if(m) { m.alive=false; m.deadUntil=now; } } activeRaids.delete(key); }
  }
  // Zakończone rajdy (wszystkie moby martwe) -> nagroda raz na dzień na klucz.
  for(const [key,r] of [...activeRaids]){
    const alive=r.ids.filter(id=>{ const m=serverMobs.get(id); return m&&m.alive; }).length;
    if(alive===0){
      activeRaids.delete(key);
      const uid=key.split(':')[0];
      (async()=>{
        try{
          await pool.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?',[RAID_REWARD.mcoins,uid]);
          await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[uid,RAID_REWARD.mcoins,'Rajd: obrona wioski']).catch(()=>{});
          const d=await ensureSlots(uid); await ensureXp(d,uid);
          addXpData(d,uid,RAID_REWARD.xp);
          d.rep=d.rep||{}; const villageId=r.village; d.rep['raid:'+villageId]=(d.rep['raid:'+villageId]||0)+10; saveUser(uid);
          for(const [lid] of [[uid]]){ const msg=JSON.stringify({ t:'raid-won', village:villageId, mcoins:RAID_REWARD.mcoins, xp:RAID_REWARD.xp }); for(const [c,info] of wsClients) if(c.readyState===1&&info.uid===uid) c.send(msg); }
        }catch(e){ console.error('Rajd nagroda:',e.message); }
      })();
      for(const mid of r.ids) serverMobs.delete(mid);
    }
  }
  const byOwner=new Map();
  for(const m of serverMobs.values()) if(m.id.startsWith('wild-')) byOwner.set(m.owner,(byOwner.get(m.owner)||0)+1);
  for(const [id,p] of presence){
    const mineId='wild-'+id;
    if(now-p.t>12000||(p.hiddenUntil&&p.hiddenUntil>now)){ for(const [mid,m] of [...serverMobs]) if(m.id.startsWith(mineId)) serverMobs.delete(mid); continue; }
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||isMine(p.x,p.y)) continue;
    // despawn dzikich mobow dalej niz ~16 kratek od wlasciciela (odleglosc euklidesowa)
    for(const [mid,m] of [...serverMobs]) if(m.id.startsWith(mineId)&&Math.hypot(m.x-p.x,m.y-p.y)>16.5) serverMobs.delete(mid);
    if(!night){ for(const [mid,m] of [...serverMobs]) if(m.id.startsWith(mineId)) serverMobs.delete(mid); continue; }
    let cnt=0; for(const m of serverMobs.values()) if(m.id.startsWith(mineId)) cnt++;
    if(cnt>=3) continue;
    if(now-(wildSeq.get(id)||0)<18000) continue;
    wildSeq.set(id,now);
    const lightB=lightBlocksOf(id);
    for(let tries=0;tries<12;tries++){
      const ang=Math.random()*Math.PI*2, dist=12+Math.random()*4;
      const wx=Math.round(p.x+Math.cos(ang)*dist), wy=Math.round(p.y+Math.sin(ang)*dist);
      if(isMine(wx,wy)) continue;
      if(isLitAt(wx,wy,lightB)) continue;
      const t=tileAt(wx,wy);
      if(t==='water'||t==='bank'||t==='house'||t==='minewall'||t==='intwall') continue;
      if(typeof t==='string'&&(t.startsWith('int')||t.startsWith('arena')||t.startsWith('temple'))) continue;
      if(resourceAt(wx,wy)) continue;
      const type=['zombie','skeleton','spider','creeper','enderman'][Math.floor(Math.random()*5)];
      const nid=mineId+'-'+(Math.floor(Math.random()*1e9));
      const def=MOB_TYPES[type]||MOB_TYPES.zombie;
      serverMobs.set(nid,{ id:nid, type, x:wx, y:wy, sx:wx, sy:wy, hp:def.hp, maxHp:def.hp, alive:true, deadUntil:0, seen:now, hit:0, tel:0, telDmg:0, kbX:0, kbY:0, kbT:0, nextAttack:0, lastPos:0, owner:id });
      break;
    }
    byOwner.set(id,(byOwner.get(id)||0)+1);
  }
}
/* Tick serwerowych mobów: gonią najbliższego gracza w zasięgu aggro, wracają na smyczy, biją z telegrafem. */
/* Bloki świetlne w świecie gracza: postawione pochodnie/piece (także w dziurach) + prywatna kopalnia.
   W trybie mp świat publiczny pochodzi z pliku świata, nie z prywatnej kopii gracza. */
const lightBlocksOf = uid => {
  const d = loadUser(uid), mine = d.mine || {};
  const w = d.mode === 'mp' ? loadWorld() : d;
  return [...(w.blocks || []), ...(w.fills || []), ...(mine.blocks || []), ...(mine.fills || [])];
};
function mobTick(){
  const now=Date.now();
  if(now-wildLastSweep>=6000){ wildLastSweep=now; wildSweep(now); }
  /* Arena: fala żyje tylko dopóki właściciel jest na arenie i nie minął czas rundy. */
  for(const [mid,m] of [...serverMobs]){
    if(!m.arena) continue;
    const own=presence.get(String(m.owner));
    const away=!own||now-own.t>12000||!Number.isFinite(own.x)||Math.abs(m.x-ARENA_CENTER.x)+Math.abs(m.y-ARENA_CENTER.y)>14;
    if(away&&!m.alive){ serverMobs.delete(mid); continue; }
    if(away||(m.arenaStartedAt&&now-m.arenaStartedAt>ARENA_ROUND_MS+120000)) serverMobs.delete(mid);
  }
  const players=[];
  for(const [id,p] of presence){ if(now-p.t>12000||(p.hiddenUntil&&p.hiddenUntil>now)) continue; if(Number.isFinite(p.x)&&Number.isFinite(p.y)) players.push({uid:id,x:p.x,y:p.y,lit:isLitAt(p.x,p.y,lightBlocksOf(id))}); }
  for(const m of serverMobs.values()){
    if(!m.alive){ if(m.deadUntil&&now>=m.deadUntil){ const near=players.some(p=>Math.abs(p.x-m.sx)+Math.abs(p.y-m.sy)<=14); if(near){ m.alive=true; m.hp=m.maxHp; m.x=m.sx; m.y=m.sy; m.tel=0; m.kbX=0; m.kbY=0; } } continue; }
    if(m.stunUntil&&now<m.stunUntil){ m.tel=0; continue; }
    let best=null,bd=1e9;
    for(const p of players){ const d=Math.abs(p.x-m.x)+Math.abs(p.y-m.y); if(d<bd&&d<=mobAggroRange(m.type,p.lit)){bd=d;best=p;} }
    if(!best){
      const dx=m.sx-m.x,dy=m.sy-m.y,dl=Math.abs(dx)+Math.abs(dy);
      if(dl>0.6){ const step=Math.min(dl,0.12); if(Math.abs(dx)>Math.abs(dy)) m.x+=Math.sign(dx)*step; else m.y+=Math.sign(dy)*step; }
      m.tel=0; continue;
    }
    const def=MOB_TYPES[m.type]||{};
    const boss=!!def.boss;
    const hpPct=m.hp/m.maxHp, enraged=boss&&hpPct<.5, fury=boss&&hpPct<.25;
    if(m.kbT&&now<m.kbT){ m.x+=m.kbX; m.y+=m.kbY; m.kbX*=.82; m.kbY*=.82; if(Math.abs(m.kbX)<.02)m.kbX=0; if(Math.abs(m.kbY)<.02)m.kbY=0; }
    const d=Math.abs(best.x-m.x)+Math.abs(best.y-m.y);
    if(def.ranged&&d>2.2&&d<6.5){
      if(now>m.nextAttack&&!m.tel){ m.nextAttack=now+1800; m.tel=now+(enraged?420:560); m.telDmg=Math.max(1,Math.round((def.dmg||1))); }
      continue;
    }
    if(d>=.8){
      const spd=(MOB_SPEED[m.type]||.7)*.12*(fury?1.8:enraged?1.3:1);
      const dl=Math.abs(best.x-m.x)+Math.abs(best.y-m.y);
      if(dl>0.8){
        /* Pathfinding: BFS omijający wodę/ściany/drzewa; fallback = ruch osią dominującą jak dawniej. */
        const step=findPathStep(m.x,m.y,best.x,best.y);
        if(step){
          const sl=Math.hypot(step.x-m.x,step.y-m.y)||1;
          const mv=Math.min(sl,spd);
          m.x+=(step.x-m.x)/sl*mv; m.y+=(step.y-m.y)/sl*mv;
        } else {
          const stepv=Math.min(dl,spd);
          if(Math.abs(best.x-m.x)>Math.abs(best.y-m.y)) m.x+=Math.sign(best.x-m.x)*stepv; else m.y+=Math.sign(best.y-m.y)*stepv;
        }
      }
    }
    if(d<1.5&&now>m.nextAttack&&!m.tel){
      m.nextAttack=now+(boss?(fury?550:enraged?700:900):1150);
      m.tel=now+(boss?(fury?240:enraged?320:420):520);
      m.telDmg=Math.max(1,Math.round((def.dmg||1)*(fury?1.5:enraged?1.25:1)));
    }
    if(m.tel&&now>=m.tel&&best){ const dmg=m.telDmg||def.dmg||1; m.tel=0; m.hit=now; broadcastHit(m,best.uid,dmg); }
    if(Math.abs(m.x-m.sx)+Math.abs(m.y-m.sy)>MOB_LEASH+8){ m.x=m.sx; m.y=m.sy; }
  }
}
function broadcastHit(m,uid,dmg){
  const msg=JSON.stringify({ t:'mobhit', mobId:m.id, uid:String(uid), dmg, x:m.x, y:m.y });
  for(const [c,info] of wsClients) if(c.readyState===1) c.send(msg);
  /* Serwerowe HP: obrażenia mobów realnie odejmują HP celu (nie tylko telegraf klienta). */
  if(uid!==undefined&&uid!==null&&dmg>0) hitPlayer(uid,dmg,'mob:'+m.type).catch(()=>{});
}
/* Pułapki świątyni: wejście na templetrap rani gracza raz na cooldown (serwerowe HP). */
const trapCd=new Map();
function trapSweep(){
  const now=Date.now();
  for(const [uid,p] of [...presence]){
    if(now-p.t>12000||(p.hiddenUntil&&p.hiddenUntil>now)||!Number.isFinite(p.x)||!Number.isFinite(p.y)) continue;
    const t=tileAt(Math.round(p.x),Math.round(p.y));
    if(t==='templetrap'){
      const last=trapCd.get(uid)||0;
      if(now-last>2000){ trapCd.set(uid,now); hitPlayer(uid,4,'temple-trap').catch(()=>{}); }
    }
  }
}
setInterval(trapSweep,400);
setInterval(mobTick,120);
app.post('/api/game/combat/attack',auth,actionLimit,asyncRoute(async(req,res)=>{
  const mobId=String(req.body.mobId||'');
  /* Bramka tempa bojowego (globalna dla atakującego): chroni przed spamem ataków. */
  const now0=Date.now();
  if(now0-(mobLastPos.get(req.user.sub)||0)<350) return res.status(429).json({error:'Zwolnij z atakami!'});
  mobLastPos.set(req.user.sub,now0);
  let spawn=MOB_SPAWNS.find(m=>m.id===mobId);
  let st=null;
  const isAnimalId=ANIMAL_SPAWNS.some(a=>a.id===mobId)||serverAnimals.has(mobId);
  // Zwierzęta i wilk: osobna ścieżka (drop z ANIMAL_TYPES, brak telegrafu obrażeń na gracza).
  if(isAnimalId||serverAnimals.has(mobId)){
    const a=serverAnimals.get(mobId)||spawnAnimal(ANIMAL_SPAWNS.find(s=>s.id===mobId));
    if(!a||!a.alive) return res.status(409).json({error:'To zwierzę już nie żyje.'});
    let weapon=String(req.body.weapon||'fist'); if(!WEAPON_DAMAGE[weapon]) weapon='fist';
    const pp=pickPos(req.user.sub,Number(req.body.px),Number(req.body.py),a.x,a.y);
    if(!pp||!Number.isFinite(pp.x)||!Number.isFinite(pp.y)) return res.status(400).json({error:'Brak pozycji.'});
    const distA=Math.abs(pp.x-a.x)+Math.abs(pp.y-a.y);
    if(distA>(WEAPON_RANGE[weapon]||5)) return res.status(400).json({error:'Za daleko.'});
    const wdA=await ensureSlots(req.user.sub);
    let wiA=-1; if(weapon!=='fist'){ wiA=wdA.slots.findIndex(x=>x&&x.k===weapon); if(wiA<0) weapon='fist'; }
    const sharpA=wiA>=0?enchantLevel(wdA.slots[wiA],'sharp'):0;
    const upgA=wiA>=0?upgradeLevel(wdA.slots[wiA]):0;
    const dmgA=Math.max(1,Math.round(WEAPON_DAMAGE[weapon]+sharpA+upgA));
    a.hp=Math.max(0,a.hp-dmgA); a.hit=now0;
    const carcassDrops=ANIMAL_TYPES[a.type]?.drops||[];
    let killedA=false; const lootA=[];
    if(wiA>=0&&DURABILITY[weapon]){ const ws=wdA.slots[wiA]; ws.d=(ws.d??DURABILITY[weapon])-1; if(ws.d<=0) wdA.slots[wiA]=null; }
    if(a.hp<=0){
      if(a.mountedBy){ mounts.delete(String(a.mountedBy)); a.mountedBy=null; }
      if(a.saddle){ a.saddle=false; slotAdd(wdA.slots,'saddle',1); lootA.push({itemKey:'saddle',itemName:(ITEMS.saddle||['Siodło'])[0],quantity:1}); }
      killedA=true; a.alive=false; a.deadUntil=now0+ANIMAL_RESPAWN_MS; a.tame=false; a.owner=null;
      for(const l of rollLoot(carcassDrops)){ slotAdd(wdA.slots,l.key,l.qty); lootA.push({itemKey:l.key,itemName:(ITEMS[l.key]||[l.key])[0],quantity:l.qty}); }
    }
    saveUser(req.user.sub);
    return res.json({success:true,damage:dmgA,hp:a.hp,maxHp:a.maxHp,killed:killedA,loot:lootA,xp:0,weapon,invSlots:wdA.slots,animal:true});
  }
  if(!spawn&&mobId.startsWith('wild-')){
    const w0=serverMobs.get(mobId); if(w0) spawn={id:w0.id,type:w0.type,x:w0.x,y:w0.y};
  }
  if(!spawn&&mobId.startsWith('raid-')){
    const r0=serverMobs.get(mobId); if(r0) spawn={id:r0.id,type:r0.type,x:r0.x,y:r0.y};
  }
  if(!spawn&&TEMPLE_MOB_SPOTS.some(m=>m.id===mobId)){
    const tp=TEMPLE_MOB_SPOTS.find(m=>m.id===mobId); spawn={id:tp.id,type:tp.type,x:tp.x,y:tp.y};
  }
  if(!spawn&&mobId.startsWith('crypt-')){
    const t=mobId.slice(6); const sp=CRYPT_MOB_SPOTS.find(s=>s.type.toLowerCase()===t); if(sp) spawn={id:'crypt-'+sp.type.toLowerCase(),type:sp.type,x:sp.x,y:sp.y};
  }
  if(!spawn&&isArenaMobId(mobId)){
    const m0=serverMobs.get(mobId);
    if(!m0||!m0.arena||String(m0.owner)!==String(req.user.sub)) return res.status(403).json({error:'To nie Twoja walka na arenie.'});
    spawn={id:m0.id,type:m0.type,x:m0.x,y:m0.y};
  }
  if(!spawn&&serverMobs.has(mobId)){
    const m0=serverMobs.get(mobId); spawn={id:m0.id,type:m0.type,x:m0.x,y:m0.y};
  }
  if(!spawn) return res.status(404).json({error:'Nie ma tu takiego potwora.'});
  const type=spawn.type;
  const def=MOB_TYPES[type];
  if(!def) return res.status(404).json({error:'Nie ma tu takiego potwora.'});
  st=serverMobs.get(spawn.id)||ensureMob(spawn);
  const now=Date.now();
  let weapon=String(req.body.weapon||'fist');
  if(!WEAPON_DAMAGE[weapon]) weapon='fist';
  if(now-(lastAttack.get(req.user.sub)||0)<(weapon==='bow'?650:220)) return res.status(429).json({error:'Zwolnij z atakami!'});
  lastAttack.set(req.user.sub,now);
  const pp=pickPos(req.user.sub,Number(req.body.px),Number(req.body.py),st.x,st.y);
  if(!pp||!Number.isFinite(pp.x)||!Number.isFinite(pp.y)) return res.status(400).json({error:'Brak pozycji walki.'});
  const px=pp.x,py=pp.y;
  const dist=Math.abs(px-st.x)+Math.abs(py-st.y);
  const maxRange=WEAPON_RANGE[weapon]||5;
  if(dist>maxRange) return res.status(400).json({error:weapon==='bow'?'Za daleko, aby trafić z łuku.':'Za daleko, aby trafić.'});
  if(weapon==='bow'&&dist<2) return res.status(400).json({error:'Z łuku strzela się z dystansu (2+ kratki).'});
  if(Math.abs(st.x-st.sx)+Math.abs(st.y-st.sy)>44) return res.status(400).json({error:'Potwór odszedł za daleko od legowiska.'});
  const bossFight=!!def.boss;
  const key=mobKey(spawn.id);
  let cs=combatState.get(key);
  if(!cs||(now-cs.seen>45000&&cs.deadUntil<=now)) cs={hp:def.hp,seen:now,deadUntil:0};
  cs.seen=now;
  if(cs.deadUntil>now) return res.status(409).json({error:'Potwór jeszcze się nie odrodził.'});
  if(!st.alive) return res.status(409).json({error:'Potwór jeszcze się nie odrodził.'});
  const wd=await ensureSlots(req.user.sub); await ensureXp(wd,req.user.sub);
  let wi=-1;
  if(weapon!=='fist'){ wi=wd.slots.findIndex(x=>x&&x.k===weapon); if(wi<0) weapon='fist'; }
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    if(weapon==='bow'){
      if(slotTotal(wd.slots,BOW_AMMO)<1){await c.rollback();return res.status(400).json({error:'Brakuje strzał.'});}
      slotTake(wd.slots,BOW_AMMO,1);
    }
    if(wi>=0&&DURABILITY[weapon]){ const ws=wd.slots[wi]; ws.d=(ws.d??DURABILITY[weapon])-1; if(ws.d<=0) wd.slots[wi]=null; saveUser(req.user.sub); }
    const base=WEAPON_DAMAGE[weapon], crit=Math.random()<.12;
    const sharp=wi>=0?enchantLevel(wd.slots[wi],'sharp'):0;
    const upg=wi>=0?upgradeLevel(wd.slots[wi]):0;
    const eq=equippedMap(wd);
    const armorPts=ARMOR_SLOTS.reduce((a,sl)=>{
      const k=eq[sl]; if(!k||!ARMOR[k]) return a;
      const bestProt=(wd.slots||[]).reduce((m,s)=>s&&s.k===k?Math.max(m,enchantLevel(s,'prot'),upgradeLevel(s)):m,0);
      return a+ARMOR[k].points+bestProt;
    },0);
    const reduce=Math.min(.6,armorPts*.02);
    const dmg=Math.max(1,Math.round((base+sharp+upg+levelStats(wd.level||1).dmg+skillEffects(skillsOf(wd)).dmg+(crit?Math.max(1,Math.ceil(base*.6)):0))*(1-reduce)));
    cs.hp-=dmg; st.hp=Math.max(0,cs.hp); st.hit=now;
    const kx=Math.sign(st.x-px)||0,ky=Math.sign(st.y-py)||0;
    st.kbX=(st.kbX||0)+kx*(weapon==='bow'?.35:.6); st.kbY=(st.kbY||0)+ky*(weapon==='bow'?.35:.6); st.kbT=now+200;
    let killed=false,loot=[],xp=0,arena=null;
    if(cs.hp<=0){
      killed=true; bumpDaily(wd,'kill',1); cs.hp=def.hp; cs.deadUntil=now+(bossFight?10*60_000:MOB_RESPAWN_MS);
      st.alive=false; st.deadUntil=cs.deadUntil;
      for(const l of rollLoot(LOOT_TABLES[type])){
        await grant(c,req.user.sub,l.key,l.qty);
        loot.push({itemKey:l.key,itemName:(ITEMS[l.key]||[l.key])[0],quantity:l.qty});
      }
      xp=def.xp;
      await addXp(c,req.user.sub,xp);
      if(st.arena) arena=arenaOnKill(req.user.sub,st.id);
    }
    combatState.set(key,cs);
    await c.commit();
    if(arena) await arenaGrant(req.user.sub,arena);
    res.json({success:true,damage:dmg,crit,hp:Math.max(0,cs.hp),maxHp:def.hp,killed,loot,xp,weapon,arena,arenaResult:arena,invSlots:(await ensureSlots(req.user.sub)).slots});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));

/* Serwerowe HP gracza: klient nie raportuje HP; obrażenia z mobów/świątyń trafiają tu
   przez hitPlayer(). health/hunger/energy z body są ignorowane (kompatybilność wsteczna). */
const serverHp=new Map();
const syncUserHp=async uid=>{
  const hp=serverHp.get(String(uid)); if(!hp) return null;
  const d=await ensureSlots(uid); const max=playerMaxHp(d.level||1,d.skills);
  const h=Math.max(0,Math.min(max,Math.round(hp.hp)));
  await pool.execute('UPDATE users SET health=? WHERE id=?',[h,uid]).catch(()=>{});
  return { health:h, maxHp:max, dead:hp.dead };
};
async function initPlayerHp(uid){
  const id=String(uid);
  if(serverHp.has(id)) return serverHp.get(id);
  const [r]=await pool.execute('SELECT health,hunger,energy,experience,level FROM users WHERE id=?',[uid]);
  const d=await ensureXp(loadUser(uid),uid).catch(()=>loadUser(uid));
  const max=playerMaxHp(levelFromXp(Number(d.xp||r[0]?.experience||0))||r[0]?.level||1,d.skills);
  const stored=Number(r[0]?.health);
  const hp={ hp:Number.isFinite(stored)&&stored>0?Math.min(max,stored):max, hunger:Number.isFinite(Number(r[0]?.hunger))?Number(r[0].hunger):100, energy:Number.isFinite(Number(r[0]?.energy))?Number(r[0].energy):100, lastAt:Date.now(), dead:false };
  serverHp.set(id,hp);
  return hp;
}
const hitPlayer=async (uid,dmg,source)=>{
  const id=String(uid); const hp=await initPlayerHp(uid);
  const before=hp.hp; hp.hp=Math.max(0,hp.hp-dmg); hp.lastAt=Date.now();
  const st=await syncUserHp(uid);
  const msg=JSON.stringify({ t:'hurt', uid:id, dmg, health:st?.health??hp.hp, maxHp:st?.maxHp??100, source:source||'' });
  for(const [c,info] of wsClients) if(c.readyState===1&&info.uid===id) c.send(msg);
  if(hp.hp<=0&&!hp.dead){ hp.dead=true; dismount(id); const msg2=JSON.stringify({ t:'died', uid:id, at:Date.now() }); for(const [c,info] of wsClients) if(c.readyState===1&&info.uid===id) c.send(msg2); }
  return { before, after:hp.hp, fallen:hp.hp<=0 };
};
const healPlayer=async (uid,amount)=>{
  const hp=await initPlayerHp(uid);
  const d=await ensureSlots(uid); const max=playerMaxHp(d.level||1,d.skills);
  hp.hp=Math.min(max,hp.hp+amount); hp.dead=false; hp.lastAt=Date.now();
  return syncUserHp(uid);
};
app.put('/api/game/player/state',auth,asyncRoute(async(req,res)=>{
  const uid=String(req.user.sub);
  const hp=await initPlayerHp(req.user.sub);
  const d=await ensureXp(loadUser(req.user.sub),req.user.sub).catch(()=>loadUser(req.user.sub));
  const max=playerMaxHp(d.level||1,d.skills);
  const clamp=(v,dflt)=>{const n=Math.floor(Number(v));return Number.isFinite(n)?Math.max(0,Math.min(100,n)):dflt;};
  hp.hunger=clamp(req.body.hunger,hp.hunger); hp.energy=clamp(req.body.energy,hp.energy);
  /* Regen serwerowy: pełny brzuch leczy powoli; głód rani (klient nie liczy HP sam). */
  const nowRegen=Date.now();
  hp.regenAt=hp.regenAt||nowRegen;
  if(!hp.dead&&hp.hunger>0){
    if(hp.hunger>=30){ const steps=Math.floor((nowRegen-hp.regenAt)/5000); if(steps>0){ hp.hp=Math.min(max,hp.hp+steps*3); hp.regenAt+=steps*5000; } }
    else hp.regenAt=nowRegen;
  } else hp.regenAt=nowRegen;
  await pool.execute('UPDATE users SET hunger=?,energy=? WHERE id=?',[hp.hunger,hp.energy,req.user.sub]).catch(()=>{});
  if(hp.hunger<=0&&!hp.dead&&nowRegen-(hp.starveAt||0)>8000){ hp.starveAt=nowRegen; await hitPlayer(req.user.sub,1,'starve'); }
  const st=await syncUserHp(req.user.sub);
  res.json({success:true, health:st?.health??hp.hp, hunger:hp.hunger, energy:hp.energy, maxHp:max, serverHp:true});
}));
app.put('/api/game/spawn',auth,asyncRoute(async(req,res)=>{
  const x=Number(req.body.x),y=Number(req.body.y);
  if(!Number.isFinite(x)||!Number.isFinite(y)) return res.status(400).json({error:'Zła pozycja łóżka.'});
  await pool.execute('UPDATE users SET spawn_x=?,spawn_y=? WHERE id=?',[Math.floor(x),Math.floor(y),req.user.sub]);
  res.json({success:true,spawnX:Math.floor(x),spawnY:Math.floor(y)});
}));
const moveState=new Map();
const serverMoveSync=(uid,nx,ny)=>{
  const id=String(uid), now=Date.now();
  const st=moveState.get(id)||{ lastX:null,lastY:null,lastT:0 };
  if(st.lastX!==null&&st.lastT){
    const dist=Math.abs(nx-st.lastX)+Math.abs(ny-st.lastY);
    const dt=Math.max(0.05,(now-st.lastT)/1000);
    const zoneJump=isMine(nx,ny)!==isMine(st.lastX,st.lastY)||(isInteriorPos(nx,ny)!==isInteriorPos(st.lastX,st.lastY));
    if(!zoneJump&&dist>PLAYER_TELEPORT_TILES){
      st.lastT=now; moveState.set(id,st);
      return { ok:false, error:'Teleport odrzucony. Zaloguj sie ponownie lub wroc do lozka.', x:st.lastX, y:st.lastY };
    }
    /* Pływanie/łódka: na wodzie limit spada do SWIM_SPEED_MULT (łódka daje BOAT_SPEED_MULT zamiast tego limitu). */
    const inWater=isWaterTile(Math.round(nx),Math.round(ny))||isWaterTile(Math.round(st.lastX),Math.round(st.lastY));
    const mnt=mountOf(id);
    const spdLim=inWater?PLAYER_SPEED_MAX*SWIM_SPEED_MULT*BOAT_SPEED_MULT:PLAYER_SPEED_MAX*(mnt?mountSpeedMult(mnt.type):1);
    if(!zoneJump&&dist>spdLim*dt+2){
      st.lastT=now; moveState.set(id,st);
      return { ok:false, error:'Za szybko sie poruszasz.', x:st.lastX, y:st.lastY };
    }
  }
  st.lastX=nx; st.lastY=ny; st.lastT=now; moveState.set(id,st);
  return { ok:true, x:nx, y:ny };
};
const serverMove=async (uid,nx,ny)=>serverMoveSync(uid,nx,ny);
const isInteriorPos=(x,y)=>Number(x)>=20000&&Number(y)<10000;
app.put('/api/game/position',auth,asyncRoute(async(req,res)=>{
  const x=Math.max(0,Math.min(30000,Math.floor(Number(req.body.x)))), y=Math.max(0,Math.min(30000,Math.floor(Number(req.body.y))));
  if(!Number.isFinite(x)||!Number.isFinite(y))return res.status(400).json({error:'Nieprawidłowa pozycja.'});
  const [old]=await pool.execute('SELECT position_x,position_y FROM users WHERE id=?',[req.user.sub]);
  if(!old[0])return res.status(404).json({error:'Konto nie istnieje.'});
  const mv=await serverMove(req.user.sub,x,y);
  if(!mv.ok) return res.status(409).json({error:mv.error,trusted:{x:mv.x,y:mv.y}});
  await pool.execute('UPDATE users SET position_x=?,position_y=? WHERE id=?',[x,y,req.user.sub]);
  posCache.delete(req.user.sub);
  try {
    const ox=Number(old[0].position_x)||0, oy=Number(old[0].position_y)||0;
    const distance=Math.abs(x-ox)+Math.abs(y-oy);
    if(distance>0&&distance<80&&!isMine(x,y)&&!isMine(ox,oy)){
      const [q]=await pool.execute('SELECT id,target FROM quests WHERE quest_key=?',['first-steps']);
      if(q[0]) await pool.execute('INSERT INTO user_quests(user_id,quest_id,progress) VALUES(?,?,LEAST(?,?)) ON DUPLICATE KEY UPDATE progress=LEAST(?,progress+?)',[req.user.sub,q[0].id,distance,q[0].target,q[0].target,distance]);
    }
  } catch(e) { console.error('Nie udało się zaktualizować postępu chodzenia:',e.message); }
  res.json({success:true,x,y});
}));
app.put('/api/game/respawn',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)) return res.status(400).json({error:'Nieprawidłowa pozycja.'});
  await pool.execute('UPDATE users SET respawn_x=?,respawn_y=? WHERE id=?',[x,y,req.user.sub]);
  res.json({success:true,x,y});
}));
const presence=new Map();
const hidePlayer=(sub,ms=30000)=>{const p=presence.get(String(sub));if(p)p.hiddenUntil=Date.now()+ms;};
const chatLog = []; let chatSeq = 0; const lastChat = new Map();
app.get('/api/game/chat', auth, (req, res) => {
  const since = Number(req.query.since) || 0, zone = String(req.query.zone || '').slice(0, 16);
  const messages = chatLog.filter(m => m.id > since && (!zone || m.zone === zone)).slice(-60);
  res.json({ messages, last: chatLog.length ? chatLog[chatLog.length - 1].id : 0 });
});
app.post('/api/game/chat', auth, (req, res) => {
  const hiddenP = presence.get(String(req.user.sub));
  if (hiddenP && hiddenP.hiddenUntil && hiddenP.hiddenUntil > Date.now()) return res.status(403).json({ error: 'Jesteś ukryty (reklama) — czat chwilowo niedostępny.' });
  const now = Date.now();
  if (now - (lastChat.get(req.user.sub) || 0) < 1200) return res.status(429).json({ error: 'Zwolnij z czatem!' });
  lastChat.set(req.user.sub, now);
  const text = String(req.body.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!text) return res.status(400).json({ error: 'Pusta wiadomo\u015B\u0107.' });
  const name = String(req.body.name || 'W\u0119drowiec').slice(0, 24);
  const zone = String(req.body.zone || '').slice(0, 16);
  const msg = { id: ++chatSeq, at: now, name, text, zone };
  chatLog.push(msg); if (chatLog.length > 200) chatLog.shift();
  res.json({ success: true, message: msg });
});
app.post('/api/game/presence',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)) return res.status(400).json({error:'Nieprawidłowa pozycja.'});
  /* Jeden kanał pozycji: WS presence jest główny; HTTP to fallback tylko gdy coś się nie zgadza.
     Serwerowa kontrola ruchu odrzuca teleporty/skok prędkości (z zaufaną pozycją w odpowiedzi). */
  const mv=await serverMove(req.user.sub,x,y);
  if(!mv.ok) return res.status(409).json({error:mv.error,trusted:{x:mv.x,y:mv.y},world:worldInfo()});
  const zone=String(req.body.zone||'').slice(0,16)||(isMine(x,y)?'mine':'overworld');
  const d=loadUser(req.user.sub);
  const hu=Math.floor(Number(req.body.hiddenUntil)||0);const prevHu=presence.get(String(req.user.sub))?.hiddenUntil||0;presence.set(String(req.user.sub),{x,y,zone,t:Date.now(),username:String(req.body.name||'Wędrowiec').slice(0,32),level:Number(req.body.level)||d.level||1,hiddenUntil:Math.max(hu>Date.now()?hu:0,prevHu>Date.now()?prevHu:0)});
  res.json({success:true,world:worldInfo()});
}));
const worldInfo=()=>{ const now=Date.now(), wc=worldClock(now), w=weatherAt(now); return { now, day:wc.day, t:wc.t, night:isNightAt(now), weather:w.kind, weatherUntil:w.until, skewMs:getWorldSkew() }; };
app.get('/api/game/players',auth,asyncRoute(async(req,res)=>{
  const me=String(req.user.sub), now=Date.now(), players=[];
  for(const [id,p] of presence){
    if(id===me||now-p.t>25000||(p.hiddenUntil&&p.hiddenUntil>now)) continue;
    players.push({id:Number(id),x:p.x,y:p.y,zone:p.zone,username:p.username,level:p.level});
  }
  players.sort((a,b)=>(presence.get(String(b.id))?.t||0)-(presence.get(String(a.id))?.t||0));
  res.json({players:players.slice(0,32)});
}));

app.post('/api/game/quest/turnin',auth,asyncRoute(async(req,res)=>{
  const q=QUESTS.find(v=>v.key===req.body.key);
  if(!q) return res.status(404).json({error:'Nie ma takiego zadania.'});
  const out=await withUser(req.user.sub,async data=>{
    const c=await pool.getConnection();
    try {
      await c.beginTransaction();
      if(data.done.includes(q.key)){await c.rollback();return {status:409,error:'To zadanie jest już ukończone.'};}
      if(q.after&&!data.done.includes(q.after)){await c.rollback();return {status:400,body:{error:'Najpierw ukończ poprzednie zadanie.'}};}
      for(const [k,n] of Object.entries(q.need)){
        if(await countItem(c,req.user.sub,k)<n){await c.rollback();return {status:400,body:{error:'Brakuje przedmiotów.'}};}
      }
      for(const [k,n] of Object.entries(q.need)) await consume(c,req.user.sub,k,n);
      await c.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?',[q.reward.mcoins,req.user.sub]);
      await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,q.reward.mcoins,'Zadanie: '+q.title]);
      await addXp(c,req.user.sub,q.reward.xp);
      for(const [k,n] of Object.entries(q.reward.items||{})) await grant(c,req.user.sub,k,n);
      await c.commit();
      data.done.push(q.key);
      bumpDaily(data,'quest',1);
      for(const r of q.reward.recipes) if(!data.recipes.includes(r)) data.recipes.push(r);
      if(q.reward.items&&q.reward.items.map) data.mapUnlocked=true;
      data.rep={...(data.rep||{}),[q.npc]:((data.rep||{})[q.npc]||0)+10};
      journalNote(data,'quest','Ukończono zadanie: '+q.title);
      return {status:200,body:{success:true,reward:q.reward,mapUnlocked:data.mapUnlocked,invSlots:data.slots,rep:data.rep}};
    } catch(e){await c.rollback();throw e;} finally{c.release();}
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
app.get('/api/game/state',auth,asyncRoute(async(req,res)=>{
  const [r]=await pool.execute('SELECT id,email,minecraft_username,mcoins,level,experience,health,hunger,energy,position_x,position_y,spawn_x,spawn_y,respawn_x,respawn_y FROM users WHERE id=?',[req.user.sub]);
  const u=r[0]; if(!u) return res.status(404).json({error:'Konto nie istnieje.'});
  const d=await ensureSlots(req.user.sub);
  if(d.xp!==undefined){ u.experience=d.xp; u.level=levelFromXp(d.xp); }
  res.json({user:publicUser(u),inventory:slotsToInventory(d.slots)});
}));
app.get('/api/game/overview',auth,asyncRoute(async(req,res)=>{
  const u=await getUser(req.user.sub);if(!u)return res.status(404).json({error:'Konto nie istnieje.'});
  const ud0=loadUser(u.id);
  const today=dailyKey();
  if(!ud0.streak||ud0.streak.last!==today){
    const y=new Date(Date.now()-86400000).toISOString().slice(0,10);
    const count=ud0.streak&&ud0.streak.last===y?ud0.streak.count+1:1;
    ud0.streak={last:today,count};
    const bonus=streakBonus(count);
    await pool.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?',[bonus,u.id]).catch(()=>{});
    await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[u.id,bonus,'Seria dni: '+count]).catch(()=>{});
    saveUser(u.id);
  }
  const visitId=await dailyVisitId();
  if(visitId&&!ud0.visitLogged){ ud0.visitLogged=true; await pool.execute('INSERT INTO user_quests(user_id,quest_id,progress) VALUES(?,?,1) ON DUPLICATE KEY UPDATE progress=GREATEST(progress,1)',[u.id,visitId]); }
  
  const inventory=slotsToInventory((await ensureSlots(u.id)).slots);
  const [quests]=await pool.execute(`SELECT q.quest_key AS id,q.title,q.description,q.reward,
    COALESCE(p.progress,0) AS progress,q.target,
    COALESCE(p.claimed,0) AS claimed
    FROM quests q LEFT JOIN user_quests p ON p.quest_id=q.id AND p.user_id=? WHERE q.active=1 ORDER BY q.sort_order,q.id`,[u.id]);
  const [products]=await pool.execute('SELECT id,product_key AS productKey,name,description,price,rarity,item_key AS itemKey FROM shop_products WHERE active=1 ORDER BY sort_order,id');
  const ud=loadUser(u.id);
  if(ud.xp!==undefined){ u.experience=ud.xp; u.level=levelFromXp(ud.xp); }
  res.json({user:publicUser(u),inventory,quests:quests.map(q=>({...q,total:q.target,done:q.progress>=q.target,claimed:Boolean(q.claimed)})),products});
}));

app.post('/api/game/chest/get',auth,asyncRoute(async(req,res)=>{
  const chest=CHESTS.find(c=>c.id===String(req.body.id||''));
  if(!chest) return res.status(404).json({error:'Nie znaleziono skrzyni.'});
  if(!chestNear(chest,Number(req.body.px),Number(req.body.py))) return res.status(400).json({error:'Podejdź bliżej skrzyni.'});
  const out=await withUser(req.user.sub,async data=>{
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      const seed=await seedChest(c,req.user.sub,data,chest);
      await c.commit();
      return {slots:chestSnapshot(data,chest.id),name:chest.name,seeded:seed.seeded,mcoins:seed.mcoins,xp:seed.xp};
    }catch(e){await c.rollback();throw e;}finally{c.release();}
  });
  res.json(out);
}));
app.post('/api/game/chest/sort',auth,asyncRoute(async(req,res)=>{
  const chest=CHESTS.find(c=>c.id===String(req.body.id||''));
  if(!chest) return res.status(404).json({error:'Nie znaleziono skrzyni.'});
  const out=await withUser(req.user.sub,async data=>{
    const list=chestSlotsOf(data,chest.id).filter(Boolean).sort((a,b)=>String(a.itemName).localeCompare(String(b.itemName),'pl'));
    const arr=Array.from({length:CHEST_SLOTS},()=>null);
    list.forEach((x,i)=>{ if(i<CHEST_SLOTS) arr[i]=x; });
    data.chests[chest.id]=arr;
    return {status:200,body:{success:true,slots:chestSnapshot(data,chest.id)}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/chest/takeall',auth,asyncRoute(async(req,res)=>{
  const chest=CHESTS.find(c=>c.id===String(req.body.id||''));
  if(!chest) return res.status(404).json({error:'Nie znaleziono skrzyni.'});
  if(!chestNear(chest,Number(req.body.px),Number(req.body.py))) return res.status(400).json({error:'Podejd\u017A bli\u017Cej skrzyni.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    const slots=chestSlotsOf(data,chest.id);
    let moved=0;
    for(let i=0;i<slots.length;i++){
      const st=slots[i]; if(!st) continue;
      const before=st.quantity;
      st.quantity=slotAdd(data.slots,st.itemKey,st.quantity);
      moved+=before-st.quantity;
      if(st.quantity<=0) slots[i]=null;
    }
    return {status:200,body:{success:true,slots:chestSnapshot(data,chest.id),invSlots:data.slots,moved}};
  });
  res.status(out.status).json(out.body);
}));


app.post('/api/game/chest/deposit',auth,asyncRoute(async(req,res)=>{
  const chest=CHESTS.find(c=>c.id===String(req.body.id||''));
  if(!chest) return res.status(404).json({error:'Nie znaleziono skrzyni.'});
  if(!chestNear(chest,Number(req.body.px),Number(req.body.py))) return res.status(400).json({error:'Podejdź bliżej skrzyni.'});
  const key=String(req.body.itemKey||''), qty=Math.floor(Number(req.body.qty)||0);
  if(!ITEMS[key]||qty<1||qty>MAX_STACK) return res.status(400).json({error:'Nieprawidłowy przedmiot.'});
  const out=await withUser(req.user.sub,async data=>{
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      await seedChest(c,req.user.sub,data,chest);
      if(await countItem(c,req.user.sub,key)<qty){await c.rollback();return {status:400,body:{error:'Nie masz tylu sztuk.'}};}
      if(chestCapacity(data,chest.id,key)<qty){await c.rollback();return {status:400,body:{error:'W skrzyni nie ma miejsca.'}};}
      await consume(c,req.user.sub,key,qty);
      const placed=chestPut(data,chest.id,key,qty);
      await c.commit();
      return {status:200,body:{slots:chestSnapshot(data,chest.id),placed,invSlots:data.slots}};
    }catch(e){await c.rollback();throw e;}finally{c.release();}
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
app.post('/api/game/chest/withdraw',auth,asyncRoute(async(req,res)=>{
  const chest=CHESTS.find(c=>c.id===String(req.body.id||''));
  if(!chest) return res.status(404).json({error:'Nie znaleziono skrzyni.'});
  if(!chestNear(chest,Number(req.body.px),Number(req.body.py))) return res.status(400).json({error:'Podejdź bliżej skrzyni.'});
  const slot=Math.floor(Number(req.body.slot)), qty=Math.floor(Number(req.body.qty)||0);
  if(!(slot>=0&&slot<CHEST_SLOTS)||qty<1) return res.status(400).json({error:'Nieprawidłowy slot.'});
  const out=await withUser(req.user.sub,async data=>{
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      await seedChest(c,req.user.sub,data,chest);
      const slots=chestSlotsOf(data,chest.id), s=slots[slot];
      if(!s){await c.rollback();return {status:400,body:{error:'Pusty slot.'}};}
      const take=Math.min(qty,s.quantity), key=s.itemKey;
      await grant(c,req.user.sub,key,take);
      await c.commit();
      s.quantity-=take;
      if(s.quantity<=0) slots[slot]=null;
      return {status:200,body:{slots:chestSnapshot(data,chest.id),taken:take,itemKey:key,invSlots:data.slots}};
    }catch(e){await c.rollback();throw e;}finally{c.release();}
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));

app.post('/api/game/potion/use',auth,actionLimit,asyncRoute(async(req,res)=>{
  const key=String(req.body.itemKey||'');
  if(key==='experience_bottle'){
    const out=await withUser(req.user.sub,async data=>{
      await ensureSlots(req.user.sub); await ensureXp(data,req.user.sub);
      if(slotTotal(data.slots,'experience_bottle')<1) return {status:400,body:{error:'Nie masz butelki doświadczenia.'}};
      slotTake(data.slots,'experience_bottle',1);
      addXpData(data,req.user.sub,XP_BOTTLE_XP);
      return {status:200,body:{success:true,effect:'xp',xp:XP_BOTTLE_XP,level:data.level,xpTotal:data.xp,invSlots:data.slots}};
    });
    return res.status(out.status).json(out.body);
  }
  if(!['potion_heal','potion_speed'].includes(key)) return res.status(400).json({error:'To nie jest mikstura.'});
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    if(await countItem(c,req.user.sub,key)<1){await c.rollback();return res.status(400).json({error:'Nie masz tej mikstury.'});}
    await consume(c,req.user.sub,key,1);
    await c.commit();
    if(key==='potion_heal') await healPlayer(req.user.sub,playerMaxHp((await ensureSlots(req.user.sub)).level||1,(await ensureSlots(req.user.sub)).skills)).catch(()=>{});
    res.json({success:true,effect:key==='potion_heal'?'heal':'speed',duration:key==='potion_speed'?60000:0,invSlots:(await ensureSlots(req.user.sub)).slots});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));
/* Śnieżka: rzut w najbliższego potwora w zasięgu SNOWBALL_RANGE; obrażenia + ogłuszenie. */
app.post('/api/game/snowball',auth,actionLimit,asyncRoute(async(req,res)=>{
  const now=Date.now();
  const pp=pickPos(req.user.sub,Number(req.body.px),Number(req.body.py),Number.NaN,Number.NaN)||presencePos(req.user.sub);
  if(!posOf(pp)) return res.status(400).json({error:'Brak pozycji.'});
  if(!pp||!Number.isFinite(pp.x)||!Number.isFinite(pp.y)) return res.status(400).json({error:'Brak pozycji.'});
  let best=null,bd=1e9;
  for(const m of serverMobs.values()){ if(!m.alive) continue; const d=Math.abs(m.x-pp.x)+Math.abs(m.y-pp.y); if(d<=SNOWBALL_RANGE&&d<bd){bd=d;best=m;} }
  if(!best) return res.status(400).json({error:'Brak celu w zasięgu śnieżki.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(slotTotal(data.slots,'snowball')<1) return {status:400,body:{error:'Brak śnieżek.'}};
    slotTake(data.slots,'snowball',1);
    best.hp=Math.max(0,best.hp-SNOWBALL_DMG); best.hit=now; best.stunUntil=now+SNOWBALL_STUN_MS;
    const kx=Math.sign(best.x-pp.x)||0,ky=Math.sign(best.y-pp.y)||0;
    best.kbX=(best.kbX||0)+kx*.4; best.kbY=(best.kbY||0)+ky*.4; best.kbT=now+200;
    const killed=best.hp<=0;
    if(killed&&best.alive){ best.alive=false; best.deadUntil=now+(MOB_TYPES[best.type]?.boss?10*60_000:MOB_RESPAWN_MS); }
    return {status:200,body:{success:true,damage:SNOWBALL_DMG,stunned:SNOWBALL_STUN_MS,mobId:best.id,killed,hp:best.hp,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));
/* Sen w łóżku: wymaga łóżka w pobliżu i braku wrogów; przewija zegar świata do rana (offset). */
app.post('/api/game/sleep',auth,actionLimit,asyncRoute(async(req,res)=>{
  const pp=presencePos(req.user.sub);
  const ux=Number.isFinite(Number(req.body.px))?Number(req.body.px):pp?.x, uy=Number.isFinite(Number(req.body.py))?Number(req.body.py):pp?.y;
  if(!posOk(ux,uy)) return res.status(400).json({error:'Brak pozycji.'});
  if(!Number.isFinite(ux)||!Number.isFinite(uy)) return res.status(400).json({error:'Brak pozycji.'});
  const now=Date.now();
  if(!isNightAt(now)) return res.status(400).json({error:'Nie możesz spać w dzień.'});
  const nearEnemy=[...serverMobs.values()].some(m=>m.alive&&Math.abs(m.x-ux)+Math.abs(m.y-uy)<=8);
  if(nearEnemy) return res.status(400).json({error:'Nie możesz spać — w pobliżu są potwory!'});
  const data=loadUser(req.user.sub);
  const nearBed=(data.blocks||[]).some(b=>b.blockKey==='bed'&&Math.abs(b.x-ux)+Math.abs(b.y-uy)<=3);
  const inInterior=isInteriorPos(Math.round(ux),Math.round(uy));
  if(!nearBed&&!inInterior) return res.status(400).json({error:'Potrzebujesz łóżka w pobliżu.'});
  const wc=worldClock(now);
  const target=.76; // świt (NPC_WAKE_FROM)
  const delta=((target-wc.t+1)%1)*DAY_MS;
  if(delta<1000) return res.status(400).json({error:'Wkrótce świt.'});
  setWorldSkew(getWorldSkew()+delta);
  saveSkew();
  await healPlayer(req.user.sub,10).catch(()=>{});
  pushWorld();
  res.json({success:true,skippedMs:Math.round(delta),world:worldInfo()});
}));
/* Kompostownik: wrzucanie odpadów organicznych; po COMPOST_LEVELS poziomach wypada mączka kostna. */
app.post('/api/game/compost',auth,actionLimit,asyncRoute(async(req,res)=>{
  const key=String(req.body.itemKey||'');
  if(!COMPOST_ITEMS.includes(key)) return res.status(400).json({error:'Tego nie można kompostować.'});
  const pp=presencePos(req.user.sub), px=Number.isFinite(Number(req.body.px))?Number(req.body.px):pp?.x, py=Number.isFinite(Number(req.body.py))?Number(req.body.py):pp?.y;
  if(!posOk(px,py)) return res.status(400).json({error:'Brak pozycji.'});
  const data0=loadUser(req.user.sub);
  const nearComp=(data0.blocks||[]).some(b=>b.blockKey==='composter'&&Math.abs(b.x-px)+Math.abs(b.y-py)<=3);
  if(!nearComp) return res.status(400).json({error:'Podejdź do kompostownika.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub); await ensureXp(data,req.user.sub);
    if(slotTotal(data.slots,key)<1) return {status:400,body:{error:'Nie masz tego przedmiotu.'}};
    slotTake(data.slots,key,1);
    data.compost=data.compost||{level:0};
    data.compost.level+=1;
    let produced=null;
    if(data.compost.level>=COMPOST_LEVELS){ data.compost.level=0; slotAdd(data.slots,'bone_meal',COMPOST_OUT); produced='bone_meal'; addXpData(data,req.user.sub,4); }
    return {status:200,body:{success:true,level:data.compost.level,max:COMPOST_LEVELS,produced,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));
/* Mączka kostna: natychmiast przyspiesza wzrost jednej uprawy w poborze. */
app.post('/api/game/bonemeal',auth,actionLimit,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)) return res.status(400).json({error:'Złe pole.'});
  const ppM=pickPos(req.user.sub,Number(req.body.px),Number(req.body.py),x,y);
  if(!posOf(ppM)) return res.status(400).json({error:'Brak pozycji.'});
  if(Math.abs(x-ppM.x)+Math.abs(y-ppM.y)>4) return res.status(400).json({error:'Podejdź bliżej uprawy.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(slotTotal(data.slots,'bone_meal')<1) return {status:400,body:{error:'Brak mączki kostnej.'}};
    data.crops=data.crops||[];
    const c=data.crops.find(cc=>cc.x===x&&cc.y===y);
    if(!c) return {status:400,body:{error:'Nie ma tu uprawy.'}};
    const now=Date.now(), def=cropDef(c.crop);
    const g=cropEffectiveGrow(c,now,data.skills,weatherAt(now).kind);
    c.t-=g*BONE_MEAL_BOOST;
    slotTake(data.slots,'bone_meal',1);
    return {status:200,body:{success:true,crops:data.crops,invSlots:data.slots,message:'Mączka kostna przyspieszyła wzrost.'}};
  });
  res.status(out.status).json(out.body);
}));
const FOOD_VALUES={apple:15,bread:25,honey_bottle:6,wheat:5,golden_apple:40,rotten_flesh:8,cod:6,salmon:8,tropical_fish:4,carrot:6,potato:5,beetroot:5,pumpkin:4,melon:6,raw_beef:3,cooked_beef:14,raw_pork:3,cooked_pork:14,raw_chicken:3,cooked_chicken:12,mutton:3,cooked_mutton:12,cooked_cod:10,cooked_salmon:12,cake:12,cookie:3};
app.post('/api/game/eat',auth,actionLimit,asyncRoute(async(req,res)=>{
  const key=String(req.body.itemKey||'');
  const val=FOOD_VALUES[key];
  if(!val) return res.status(400).json({error:'Tego nie da si\u0119 zje\u015B\u0107.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(slotTotal(data.slots,key)<1) return {status:400,body:{error:'Nie masz tego.'}};
    const [r]=await pool.execute('SELECT hunger FROM users WHERE id=?',[req.user.sub]);
    const cur=Number(r[0]?.hunger||0);
    if(cur>=100) return {status:400,body:{error:'Jeste\u015B najedzony.'}};
    const next=Math.min(100,cur+val);
    await pool.execute('UPDATE users SET hunger=? WHERE id=?',[next,req.user.sub]);
    if(key==='golden_apple') await healPlayer(req.user.sub,10).catch(()=>{});
    slotTake(data.slots,key,1);
    return {status:200,body:{success:true,hunger:next,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));

/* ---------- PvP: autorytatywne pojedynki ---------- */
// Stan walki trzyma serwer: klient tylko prosi o atak i rysuje HP. Stawka idzie do puli,
// zwycięzca dostaje 90% puli (10% to podatek/zrzut MCOIN).
const duels = new Map(), pendingDuels = new Map();
const DUEL_MIN = 10, DUEL_MAX = 500, DUEL_MS = 90000, DUEL_ATTACK_MS = 450;
const armorPointsFor = data => {
  const eq = equippedMap(data);
  return ARMOR_SLOTS.reduce((a, sl) => {
    const k = eq[sl]; if (!k || !ARMOR[k]) return a;
    const prot = (data.slots || []).reduce((m, s) => s && s.k === k ? Math.max(m, enchantLevel(s, 'prot'), upgradeLevel(s)) : m, 0);
    return a + ARMOR[k].points + prot;
  }, 0);
};
const duelView = (d, uid) => {
  const meA = String(d.a) === String(uid);
  return {
    id: d.id, state: d.state,
    opponent: meA ? d.bName : d.aName,
    hp: meA ? d.hpA : d.hpB, max: meA ? d.maxA : d.maxB,
    oppHp: meA ? d.hpB : d.hpA, oppMax: meA ? d.maxB : d.maxA,
    wager: d.wager, until: d.until, result: d.result || null, winner: d.winner ? (String(d.winner) === String(uid) ? 'me' : 'them') : null,
    prize: d.prize || 0,
  };
};
const settleDuel = async (d, winnerId, reason) => {
  if (d.state !== 'active') return;
  d.state = 'done'; d.result = reason; d.finishedAt = Date.now();
  if (winnerId) {
    d.winner = winnerId;
    const prize = Math.floor(d.wager * 2 * 0.9);
    d.prize = prize;
    try {
      await pool.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?', [prize, winnerId]);
      await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)', [winnerId, prize, 'Pojedynek: wygrana']).catch(() => {});
    } catch (e) { console.error('Pojedynek — wypłata:', e.message); }
  } else {
    try {
      await pool.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?', [d.wager, d.a]);
      await pool.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?', [d.wager, d.b]);
    } catch (e) { console.error('Pojedynek — zwrot:', e.message); }
  }
  dirtyXp.add(String(d.a));
  setTimeout(() => duels.delete(d.id), 60000).unref?.();
};
app.post('/api/game/duel/challenge', auth, asyncRoute(async (req, res) => {
  const target = String(req.body.target || ''), wager = Math.floor(Number(req.body.wager) || 50), uid = String(req.user.sub);
  if (!target || target === uid) return res.status(400).json({ error: 'Nie możesz wyzwać siebie.' });
  if (wager < DUEL_MIN || wager > DUEL_MAX) return res.status(400).json({ error: 'Stawka musi być od ' + DUEL_MIN + ' do ' + DUEL_MAX + ' MCOIN.' });
  const p = presence.get(target);
  if (!p || Date.now() - p.t > 25000 || (p.hiddenUntil && p.hiddenUntil > Date.now())) return res.status(404).json({ error: 'Ten gracz nie jest teraz online.' });
  if (pendingDuels.has(target)) return res.status(409).json({ error: 'Ten gracz ma już wyzwanie.' });
  if ([...duels.values()].some(d => d.state === 'active' && (d.a === target || d.b === target || d.a === uid || d.b === uid))) return res.status(409).json({ error: 'Ktoś z was jest już w pojedynku.' });
  const [rows] = await pool.execute('SELECT id,mcoins FROM users WHERE id IN (?,?)', [uid, target]);
  const me = rows.find(r => String(r.id) === uid), th = rows.find(r => String(r.id) === target);
  if (!me || !th) return res.status(404).json({ error: 'Konto nie istnieje.' });
  if (Number(me.mcoins) < wager) return res.status(400).json({ error: 'Nie masz ' + wager + ' MCOIN.' });
  if (Number(th.mcoins) < wager) return res.status(400).json({ error: 'Przeciwnik nie ma ' + wager + ' MCOIN.' });
  const myName = presence.get(uid)?.username || 'Wędrowiec';
  const id = crypto.randomUUID();
  const d = { id, a: uid, aName: myName, b: target, bName: p.username || 'Gracz', wager, state: 'pending', created: Date.now(), until: 0, hpA: 0, hpB: 0, maxA: 0, maxB: 0 };
  duels.set(id, d);
  pendingDuels.set(target, { id, from: uid, fromName: myName, wager, created: Date.now() });
  res.json({ success: true, id, message: 'Wyzwanie wysłane.' });
}));
app.post('/api/game/duel/respond', auth, asyncRoute(async (req, res) => {
  const id = String(req.body.id || ''), accept = !!req.body.accept, uid = String(req.user.sub);
  const d = duels.get(id);
  if (!d || d.state !== 'pending') return res.status(404).json({ error: 'Wyzwanie już nie istnieje.' });
  if (d.b !== uid) return res.status(403).json({ error: 'To nie Twoje wyzwanie.' });
  if (Date.now() - d.created > 30000) { duels.delete(id); pendingDuels.delete(uid); return res.status(410).json({ error: 'Wyzwanie wygasło.' }); }
  pendingDuels.delete(uid);
  if (!accept) { d.state = 'done'; d.result = 'declined'; d.finishedAt = Date.now(); return res.json({ success: true, message: 'Odrzucono pojedynek.' }); }
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [rows] = await c.execute('SELECT id,mcoins,level FROM users WHERE id IN (?,?) FOR UPDATE', [d.a, d.b]);
    const A = rows.find(r => String(r.id) === d.a), B = rows.find(r => String(r.id) === d.b);
    if (!A || !B || Number(A.mcoins) < d.wager || Number(B.mcoins) < d.wager) {
      await c.rollback(); duels.delete(id); return res.status(400).json({ error: 'Brakuje MCOIN na stawkę.' });
    }
    await c.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?', [d.wager, d.a]);
    await c.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?', [d.wager, d.b]);
    await c.commit();
  } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
  const da = await ensureSlots(d.a), db = await ensureSlots(d.b);
  await ensureXp(da, d.a); await ensureXp(db, d.b);
  const maxA = duelMaxHp(da.level || 1, skillsOf(da), armorPointsFor(da));
  const maxB = duelMaxHp(db.level || 1, skillsOf(db), armorPointsFor(db));
  d.state = 'active'; d.until = Date.now() + DUEL_MS; d.hpA = maxA; d.hpB = maxB; d.maxA = maxA; d.maxB = maxB; d.lastHit = {};
  res.json({ success: true, message: 'Pojedynek rozpoczęty!' });
}));
app.post('/api/game/duel/attack', auth, asyncRoute(async (req, res) => {
  const id = String(req.body.id || ''), uid = String(req.user.sub);
  const d = duels.get(id);
  if (!d || d.state !== 'active') return res.status(404).json({ error: 'Pojedynek już się skończył.' });
  if (uid !== d.a && uid !== d.b) return res.status(403).json({ error: 'Nie bierzesz udziału w tym pojedynku.' });
  const now = Date.now();
  if (now > d.until) { await settleDuel(d, null, 'timeout'); return res.json({ success: true, ended: true, result: 'timeout' }); }
  d.lastHit = d.lastHit || {};
  if (now - (d.lastHit[uid] || 0) < DUEL_ATTACK_MS) return res.status(429).json({ error: 'Zwolnij z atakami!' });
  d.lastHit[uid] = now;
  const wd = await ensureSlots(uid); await ensureXp(wd, uid);
  let weapon = String(req.body.weapon || 'fist');
  if (!WEAPON_DAMAGE[weapon]) weapon = 'fist';
  let wi = -1;
  if (weapon !== 'fist') { wi = wd.slots.findIndex(s => s && s.k === weapon); if (wi < 0) weapon = 'fist'; }
  const sharp = wi >= 0 ? enchantLevel(wd.slots[wi], 'sharp') : 0;
  const base = WEAPON_DAMAGE[weapon], crit = Math.random() < .12;
  const dmg = Math.max(1, Math.round(base + sharp + levelStats(wd.level || 1).dmg + skillEffects(skillsOf(wd)).dmg + (crit ? Math.ceil(base * .5) : 0)));
  if (uid === d.a) d.hpB = Math.max(0, d.hpB - dmg); else d.hpA = Math.max(0, d.hpA - dmg);
  const winner = d.hpA <= 0 ? d.b : d.hpB <= 0 ? d.a : null;
  if (winner) await settleDuel(d, winner, 'ko');
  res.json({ success: true, damage: dmg, crit, ...duelView(d, uid), ended: !!winner || d.state === 'done' });
}));
app.post('/api/game/duel/forfeit', auth, asyncRoute(async (req, res) => {
  const id = String(req.body.id || ''), uid = String(req.user.sub);
  const d = duels.get(id);
  if (!d || d.state !== 'active') return res.status(404).json({ error: 'Brak aktywnego pojedynku.' });
  if (uid !== d.a && uid !== d.b) return res.status(403).json({ error: 'To nie Twój pojedynek.' });
  const winner = uid === d.a ? d.b : d.a;
  await settleDuel(d, winner, 'poddanie');
  res.json({ success: true, ended: true, result: 'poddanie' });
}));
app.get('/api/game/duel/state', auth, asyncRoute(async (req, res) => {
  const uid = String(req.user.sub);
  const active = [...duels.values()].find(d => d.state === 'active' && (d.a === uid || d.b === uid));
  if (active && Date.now() > active.until) await settleDuel(active, null, 'timeout');
  const pend = pendingDuels.get(uid);
  if (pend && Date.now() - pend.created > 30000) pendingDuels.delete(uid);
  const finished = [...duels.values()]
    .filter(d => (d.a === uid || d.b === uid) && d.state === 'done' && Date.now() - (d.finishedAt || 0) < 30000)
    .sort((x, y) => (y.finishedAt || 0) - (x.finishedAt || 0))[0];
  res.json({
    pending: (pend && Date.now() - pend.created <= 30000) ? { id: pend.id, fromName: pend.fromName, wager: pend.wager } : null,
    duel: active ? duelView(active, uid) : null,
    recent: finished ? duelView(finished, uid) : null,
  });
}));
setInterval(() => {
  const now = Date.now();
  for (const [id, d] of duels) {
    if (d.state === 'active' && now > d.until) settleDuel(d, null, 'timeout').catch(() => {});
    if (d.state === 'pending' && now - d.created > 30000) {
      duels.delete(id);
      if (pendingDuels.get(d.b)?.id === id) pendingDuels.delete(d.b);
    }
  }
}, 10000).unref();

/* ---------- Partie i gildie ---------- */
const partyLogs = new Map(), guildLogs = new Map(); // id -> ostatnie wiadomości czatu
const isOnline = uid => { const p = presence.get(String(uid)); return !!p && Date.now() - p.t < 25000 && !(p.hiddenUntil && p.hiddenUntil > Date.now()); };
const displayName = uid => presence.get(String(uid))?.username || 'Wędrowiec';
const pushLog = (map, id, msg) => { const arr = map.get(id) || []; arr.push(msg); if (arr.length > 60) arr.shift(); map.set(id, arr); };
app.get('/api/game/social', auth, asyncRoute(async (req, res) => {
  const uid = String(req.user.sub);
  const p = parties.of(uid), g = guildStore.forUser(uid);
  res.json({
    party: p ? { id: p.id, leader: String(p.leader), members: p.members.map(m => ({ id: String(m.id), name: m.name, online: isOnline(m.id), leader: String(p.leader) === String(m.id) })) } : null,
    partyInvite: parties.inviteFor(uid),
    guild: g ? (() => { const pub = guildStore.pub(g); pub.members = pub.members.map(m => ({ ...m, online: isOnline(m.id) })); return pub; })() : null,
    guildInvites: guildStore.invitesFor(uid),
    friends: (loadUser(req.user.sub).friends || []).map(f => ({ id: f.id, name: f.name, online: isOnline(f.id), level: presence.get(String(f.id))?.level || null })),
  });
}));
app.post('/api/game/friends/add',auth,asyncRoute(async(req,res)=>{
  const target=String(req.body.target||''),uid=String(req.user.sub);
  if(!target||target===uid) return res.status(400).json({error:'Zły gracz.'});
  if(!isOnline(target)) return res.status(404).json({error:'Ten gracz nie jest online.'});
  const name=displayName(target);
  let added=false;
  await withUser(uid,async data=>{
    data.friends=data.friends||[];
    if(data.friends.length>=FRIENDS_MAX) return;
    if(!data.friends.some(f=>String(f.id)===target)){data.friends.push({id:target,name});added=true;}
  });
  if(added) await withUser(target,async data=>{
    data.friends=data.friends||[];
    if(!data.friends.some(f=>String(f.id)===uid)) data.friends.push({id:uid,name:displayName(uid)});
  });
  res.json({success:true,message:added?'Dodano do znajomych.':'Już jesteście znajomymi.'});
}));
app.post('/api/game/friends/remove',auth,asyncRoute(async(req,res)=>{
  const target=String(req.body.target||''),uid=String(req.user.sub);
  await withUser(uid,async data=>{ data.friends=(data.friends||[]).filter(f=>String(f.id)!==target); });
  await withUser(target,async data=>{ data.friends=(data.friends||[]).filter(f=>String(f.id)!==uid); });
  res.json({success:true,message:'Usunięto ze znajomych.'});
}));
app.get('/api/game/social/chat', auth, asyncRoute(async (req, res) => {
  const uid = String(req.user.sub), channel = String(req.query.channel || 'party');
  if (channel === 'guild') { const g = guildStore.forUser(uid); return res.json({ messages: g ? (guildLogs.get(g.id) || []).slice(-40) : [] }); }
  const p = parties.of(uid);
  res.json({ messages: p ? (partyLogs.get(p.id) || []).slice(-40) : [] });
}));
app.post('/api/game/party/create', auth, asyncRoute(async (req, res) => {
  const r = parties.create(req.user.sub, displayName(req.user.sub));
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ success: true, ...r });
}));
app.post('/api/game/party/invite', auth, asyncRoute(async (req, res) => {
  const target = String(req.body.target || '');
  if (!target || target === String(req.user.sub)) return res.status(400).json({ error: 'Zły gracz.' });
  if (!isOnline(target)) return res.status(404).json({ error: 'Ten gracz nie jest online.' });
  const r = parties.invite(req.user.sub, target, displayName(req.user.sub));
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ success: true, message: 'Zaproszenie wysłane.' });
}));
app.post('/api/game/party/respond', auth, asyncRoute(async (req, res) => {
  const uid = String(req.user.sub), accept = !!req.body.accept;
  const r = accept ? parties.accept(uid, displayName(uid)) : parties.decline(uid);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ success: true, ...r });
}));
app.post('/api/game/party/leave', auth, asyncRoute(async (req, res) => {
  const r = parties.leave(req.user.sub);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ success: true, ...r });
}));
app.post('/api/game/party/kick', auth, asyncRoute(async (req, res) => {
  const r = parties.kick(req.user.sub, String(req.body.target || ''));
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ success: true });
}));
app.post('/api/game/guild/create', auth, asyncRoute(async (req, res) => {
  const name = cleanGuildName(req.body.name), tag = String(req.body.tag || '').trim().toUpperCase();
  if (!validGuildName(name)) return res.status(400).json({ error: 'Nazwa 3–24 znaki (litery, cyfry, spacja, . _ -).' });
  if (!validGuildTag(tag)) return res.status(400).json({ error: 'Tag 2–5 znaków A–Z/0–9.' });
  const r = await guildStore.create({ name, tag, uid: req.user.sub, uname: displayName(req.user.sub) });
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ success: true, guild: r.guild });
}));
app.post('/api/game/guild/invite', auth, asyncRoute(async (req, res) => {
  const g = guildStore.forUser(req.user.sub);
  if (!g) return res.status(400).json({ error: 'Nie jesteś w gildii.' });
  const target = String(req.body.target || '');
  if (!target || target === String(req.user.sub)) return res.status(400).json({ error: 'Zły gracz.' });
  if (!isOnline(target)) return res.status(404).json({ error: 'Ten gracz nie jest online.' });
  const r = await guildStore.invite(g.id, req.user.sub, target);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ success: true, message: 'Zaproszenie do gildii wysłane.' });
}));
app.post('/api/game/guild/respond', auth, asyncRoute(async (req, res) => {
  const id = String(req.body.id || ''), accept = !!req.body.accept;
  if (!id) return res.status(400).json({ error: 'Brak gildii.' });
  const r = accept ? await guildStore.accept(id, req.user.sub, displayName(req.user.sub)) : await guildStore.decline(id, req.user.sub);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ success: true, ...r });
}));
app.post('/api/game/guild/leave', auth, asyncRoute(async (req, res) => {
  const r = await guildStore.leave(req.user.sub);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ success: true });
}));
app.post('/api/game/guild/kick', auth, asyncRoute(async (req, res) => {
  const g = guildStore.forUser(req.user.sub);
  if (!g) return res.status(400).json({ error: 'Nie jesteś w gildii.' });
  const r = await guildStore.kick(g.id, req.user.sub, String(req.body.target || ''));
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ success: true });
}));

app.get('/api/game/dailies',auth,asyncRoute(async(req,res)=>{
  const d=loadUser(req.user.sub); ensureDaily(d);
  const dk=dailyKey(), wk=weekKey();
  const daily=dailyQuests(dk).map(q=>({...q,progress:Math.min(q.goal,d.daily.c[q.counter]||0),claimed:d.daily.claimed.includes(q.key)}));
  const wq=weeklyQuest(wk);
  const weekly={...wq,progress:Math.min(wq.goal,d.weekly.c[wq.counter]||0),claimed:d.weekly.claimed.includes(wq.key)};
  res.json({date:dk,week:wk,daily,weekly,streak:d.streak||{count:0}});
}));
app.post('/api/game/dailies/claim',auth,asyncRoute(async(req,res)=>{
  const key=String(req.body.key||''),kind=req.body.kind==='weekly'?'weekly':'daily';
  const out=await withUser(req.user.sub,async data=>{
    ensureDaily(data); await ensureXp(data,req.user.sub);
    const q=kind==='weekly'?weeklyQuest(weekKey()):dailyQuests(dailyKey()).find(x=>x.key===key);
    if(!q||q.key!==key) return {status:404,body:{error:'Nie ma takiego zadania.'}};
    const store=kind==='weekly'?data.weekly:data.daily;
    if(store.claimed.includes(q.key)) return {status:409,body:{error:'Nagroda już odebrana.'}};
    const progress=store.c[q.counter]||0;
    if(progress<q.goal) return {status:400,body:{error:'Zadanie nie jest jeszcze ukończone.'}};
    store.claimed.push(q.key);
    addXpData(data,req.user.sub,q.reward.xp);
    await pool.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?',[q.reward.mcoins,req.user.sub]);
    await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,q.reward.mcoins,(kind==='weekly'?'Tydzień: ':'Dzień: ')+q.name]).catch(()=>{});
    return {status:200,body:{success:true,mcoins:q.reward.mcoins,xp:q.reward.xp,message:'Odebrano '+q.reward.mcoins+' MCOIN i '+q.reward.xp+' XP.'}};
  });
  res.status(out.status).json(out.body);
}));
app.get('/api/game/achievements',auth,asyncRoute(async(req,res)=>{
  const d=await ensureSlots(req.user.sub); await ensureXp(d,req.user.sub);
  const [r]=await pool.execute('SELECT mcoins FROM users WHERE id=?',[req.user.sub]);
  const stats={level:d.level||1,quests:(d.done||[]).length,chests:(d.opened||[]).length,crypt:!!d.cryptOpen,wealth:Number(r[0]?.mcoins||0),cape:(d.capes||[]).length>0,items:(d.slots||[]).reduce((a,s)=>a+(s?s.n:0),0),arena:!!d.arenaCleared,relics:['desert_relic','jungle_relic','snow_relic'].filter(k=>slotTotal(d.slots||[],k)>0).length,mount:[...serverAnimals.values()].some(a=>a&&a.saddle&&String(a.owner)===String(req.user.sub))};
  res.json({achievements:ACHIEVEMENTS.map(a=>({key:a.key,name:a.name,desc:a.desc,done:!!a.test(stats)})),stats});
}));
app.get('/api/game/rankings',auth,asyncRoute(async(req,res)=>{
  const [level]=await pool.execute('SELECT minecraft_username AS name,level,experience FROM users WHERE minecraft_username IS NOT NULL ORDER BY experience DESC LIMIT 10');
  const [coins]=await pool.execute('SELECT minecraft_username AS name,mcoins FROM users WHERE minecraft_username IS NOT NULL ORDER BY mcoins DESC LIMIT 10');
  res.json({level,coins});
}));
app.get('/api/game/daily',auth,asyncRoute(async(req,res)=>{
  const key=dailyKey(),d=loadUser(req.user.sub);
  const bought=d.daily&&d.daily.date===key?d.daily.bought:[];
  res.json({date:key,offers:dailyOffers(key),bought});
}));
app.post('/api/game/daily/buy',auth,asyncRoute(async(req,res)=>{
  const key=dailyKey(),id=Math.floor(Number(req.body.id));
  const offer=dailyOffers(key)[id];
  if(!offer) return res.status(404).json({error:'Nie ma takiej oferty.'});
  const out=await withUser(req.user.sub,async data=>{
    data.daily=data.daily&&data.daily.date===key?data.daily:{date:key,bought:[]};
    if(data.daily.bought.includes(id)) return {status:409,body:{error:'Ta oferta jest już kupiona.'}};
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      const [u]=await c.execute('SELECT mcoins FROM users WHERE id=? FOR UPDATE',[req.user.sub]);
      if(!u[0]||u[0].mcoins<offer.price){await c.rollback();return {status:400,body:{error:'Potrzebujesz '+offer.price+' MCOIN.'}};}
      await c.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?',[offer.price,req.user.sub]);
      await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,-offer.price,'Oferta dnia: '+ITEMS[offer.key][0]]).catch(()=>{});
      await grant(c,req.user.sub,offer.key,offer.qty);
      await c.commit();
    }catch(e){await c.rollback();throw e;}finally{c.release();}
    data.daily.bought.push(id);
    return {status:200,body:{success:true,invSlots:(await ensureSlots(req.user.sub)).slots,message:'Kupiono: '+ITEMS[offer.key][0]+' x'+offer.qty,hidden:true}};
  });
  if(out.status===200) hidePlayer(req.user.sub);
  res.status(out.status).json(out.body);
}));
app.post('/api/game/repair',auth,asyncRoute(async(req,res)=>{
  const idx=Math.floor(Number(req.body.slot)),px=Number(req.body.px),py=Number(req.body.py);
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(!nearBlock(data,'anvil',px,py)) return {status:400,body:{error:'Podejdź do kowadła.'}};
    const s=data.slots[idx]; if(!s) return {status:400,body:{error:'Wybierz przedmiot do naprawy.'}};
    const cost=repairCost(s);
    if(!cost||cost.missing<=0) return {status:400,body:{error:'Ten przedmiot nie wymaga naprawy.'}};
    if(slotTotal(data.slots,'iron_ingot')<cost.iron) return {status:400,body:{error:'Potrzebujesz '+cost.iron+' sztabek żelaza.'}};
    const [u]=await pool.execute('SELECT mcoins FROM users WHERE id=?',[req.user.sub]);
    if(Number(u[0]?.mcoins||0)<cost.mcoins) return {status:400,body:{error:'Potrzebujesz '+cost.mcoins+' MCOIN.'}};
    slotTake(data.slots,'iron_ingot',cost.iron);
    await pool.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?',[cost.mcoins,req.user.sub]);
    s.d=DURABILITY[s.k];
    return {status:200,body:{success:true,invSlots:data.slots,spent:cost,message:'Naprawiono za '+cost.mcoins+' MCOIN i '+cost.iron+' żelaza.'}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/upgrade',auth,asyncRoute(async(req,res)=>{
  const idx=Math.floor(Number(req.body.slot)),px=Number(req.body.px),py=Number(req.body.py);
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(!nearBlock(data,'anvil',px,py)) return {status:400,body:{error:'Podejdź do kowadła.'}};
    const s=data.slots[idx]; if(!s) return {status:400,body:{error:'Wybierz przedmiot.'}};
    const cost=upgradeCost(s);
    if(!cost) return {status:400,body:{error:'Ten przedmiot jest już maksymalnie ulepszony.'}};
    if(slotTotal(data.slots,'iron_ingot')<cost.iron) return {status:400,body:{error:'Potrzebujesz '+cost.iron+' sztabek żelaza.'}};
    const [u]=await pool.execute('SELECT mcoins FROM users WHERE id=?',[req.user.sub]);
    if(Number(u[0]?.mcoins||0)<cost.mcoins) return {status:400,body:{error:'Potrzebujesz '+cost.mcoins+' MCOIN.'}};
    slotTake(data.slots,'iron_ingot',cost.iron);
    await pool.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?',[cost.mcoins,req.user.sub]);
    s.u=cost.level;
    addXpData(data,req.user.sub,15);
    return {status:200,body:{success:true,invSlots:data.slots,level:cost.level,message:'Ulepszono do +'+cost.level+'.'}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/enchant',auth,asyncRoute(async(req,res)=>{
  const idx=Math.floor(Number(req.body.slot)),key=String(req.body.enchant||''),px=Number(req.body.px),py=Number(req.body.py);
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub); await ensureXp(data,req.user.sub);
    if(!nearBlock(data,'enchanting_table',px,py)) return {status:400,body:{error:'Podejdź do stołu zaklęć.'}};
    if(!ENCHANTS[key]) return {status:400,body:{error:'Nie ma takiego zaklęcia.'}};
    const s=data.slots[idx]; if(!s) return {status:400,body:{error:'Wybierz przedmiot.'}};
    if(!canEnchant(s.k,key)) return {status:400,body:{error:'To zaklęcie nie pasuje do tego przedmiotu.'}};
    const lvl=enchantLevel(s,key);
    if(lvl>=ENCHANTS[key].max) return {status:400,body:{error:'Maksymalny poziom tego zaklęcia.'}};
    const need=enchantCost(key,lvl);
    if(slotTotal(data.slots,'diamond')<need) return {status:400,body:{error:'Potrzebujesz '+need+' diamentów.'}};
    slotTake(data.slots,'diamond',need);
    s.e={...(s.e||{}),[key]:lvl+1};
    addXpData(data,req.user.sub,10);
    return {status:200,body:{success:true,invSlots:data.slots,level:lvl+1,cost:need,message:ENCHANTS[key].name+' '+(lvl+1)+' (koszt: '+need+' diamentów).'}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/sell',auth,actionLimit,asyncRoute(async(req,res)=>{
  const key=String(req.body.itemKey||''),npc=String(req.body.npc||'');
  const qty=Math.max(1,Math.min(64,Math.floor(Number(req.body.qty)||1)));
  if(!ITEMS[key]) return res.status(400).json({error:'Nie ma takiego przedmiotu.'});
  const trader=NPCS.find(n=>n.id===npc);
  if(!trader||!trader.trader) return res.status(403).json({error:'Sprzedawać możesz tylko u handlarza (burmistrz, kowal, kupiec…).'});
  { const ph=clockPhase(); if(ph!=='work') return res.status(400).json({error:'Handel tylko w dzień — mieszkaniec teraz: '+npcPhaseLabel(ph)+'.'}); }
  const basePrice=SELL_PRICE[key]??RARITY_PRICE[ITEMS[key][1]]??1;
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    const repNow=(data.rep||{})[npc]||0;
    const repBonus=1+Math.min(.2,repNow/500);
    const price=Math.max(1,Math.round(basePrice*skillEffects(data.skills).sell*repBonus));
    if(slotTotal(data.slots,key)<qty) return {status:400,body:{error:'Nie masz tylu sztuk.'}};
    slotTake(data.slots,key,qty);
    const earned=price*qty; bumpDaily(data,'sell',qty);
    data.rep={...(data.rep||{}),[npc]:Math.min(400,repNow+Math.min(6,1+Math.floor(qty/4)))};
    const repAfter=data.rep[npc], rl=repLevel(repAfter);
    const [r]=await pool.execute('SELECT mcoins FROM users WHERE id=?',[req.user.sub]);
    const total=Number(r[0]?.mcoins||0)+earned;
    await pool.execute('UPDATE users SET mcoins=? WHERE id=?',[total,req.user.sub]);
    await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,earned,'Sprzedaż: '+ITEMS[key][0]]).catch(()=>{});
    return {status:200,body:{success:true,earned,total,rep:repAfter,repLevel:rl.name,repNext:REP_LEVELS[Math.min(REP_LEVELS.length-1,REP_LEVELS.indexOf(rl)+1)].min,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/skills/respec', auth, asyncRoute(async (req, res) => {
  const out = await withUser(req.user.sub, async data => {
    await ensureSlots(req.user.sub); await ensureXp(data, req.user.sub);
    const [u] = await pool.execute('SELECT mcoins FROM users WHERE id=?', [req.user.sub]);
    if (Number(u[0]?.mcoins || 0) < 25) return { status: 400, body: { error: 'Respec kosztuje 25 MCOIN.' } };
    await pool.execute('UPDATE users SET mcoins=mcoins-25 WHERE id=?', [req.user.sub]);
    data.skills = { miner: 0, warrior: 0, farmer: 0 };
    return { status: 200, body: { success: true, skills: data.skills, available: skillPoints(data), level: data.level || 1, paid: 25 } };
  });
  res.status(out.status).json(out.body);
}));
app.get('/api/game/skills', auth, asyncRoute(async (req, res) => {
  const d = await ensureSlots(req.user.sub); await ensureXp(d, req.user.sub);
  res.json({ skills: skillsOf(d), available: skillPoints(d), level: d.level || 1 });
}));
/* Świątynie: brama templedoor otwierana kluczem temple_key (stan per gracz, jak krypta/boss). */
app.post('/api/game/temple/open',auth,asyncRoute(async(req,res)=>{
  const temple=TEMPLES.find(t=>t.id===String(req.body.templeId||''))||templeAt(Math.floor(Number(req.body.x)),Math.floor(Number(req.body.y)));
  if(!temple) return res.status(400).json({error:'Nieznana świątynia.'});
  const px=Number(req.body.px),py=Number(req.body.py);
  if(!Number.isFinite(px)||!Number.isFinite(py)||Math.abs(px-temple.door.x)+Math.abs(py-temple.door.y)>3) return res.status(400).json({error:'Podejdź do bramy świątyni.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    data.templesOpen=data.templesOpen||{};
    if(data.templesOpen[temple.id]) return {status:200,body:{success:true,already:true,templesOpen:data.templesOpen,invSlots:data.slots}};
    if(slotTotal(data.slots,'temple_key')<1) return {status:400,body:{error:'Potrzebujesz klucza świątyni (temple_key).'}};
    slotTake(data.slots,'temple_key',1);
    data.templesOpen[temple.id]=true;
    addXpData(data,req.user.sub,40);
    journalNote(data,'system','Otwarto świątynię: '+(temple.name||temple.id)+'.');
    return {status:200,body:{success:true,templeId:temple.id,templesOpen:data.templesOpen,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/boss/open',auth,asyncRoute(async(req,res)=>{
  const px=Number(req.body.px),py=Number(req.body.py);
  if(!Number.isFinite(px)||!Number.isFinite(py)||Math.abs(px-BOSS_GATE.x)+Math.abs(py-BOSS_GATE.y)>2) return res.status(400).json({error:'Podejdź do bramy komnaty bossa.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(data.bossOpen) return {status:200,body:{success:true,already:true,bossOpen:true,invSlots:data.slots}};
    if(!data.cryptOpen) return {status:400,body:{error:'Najpierw otwórz kryptę.'}};
    if(slotTotal(data.slots,'boss_key')<1) return {status:400,body:{error:'Potrzebujesz klucza do komnaty bossa.'}};
    slotTake(data.slots,'boss_key',1);
    data.bossOpen=true;
    addXpData(data,req.user.sub,40);
    return {status:200,body:{success:true,bossOpen:true,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/crypt/open',auth,asyncRoute(async(req,res)=>{
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(data.cryptOpen) return {status:200,body:{success:true,already:true,invSlots:data.slots}};
    if(slotTotal(data.slots,'crypt_key')<1) return {status:400,body:{error:'Potrzebujesz klucza do krypty.'}};
    slotTake(data.slots,'crypt_key',1);
    data.cryptOpen=true;
    addXpData(data,req.user.sub,20);
    return {status:200,body:{success:true,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/skills/spend', auth, asyncRoute(async (req, res) => {
  const tree = String(req.body.tree || '');
  if (!['miner', 'warrior', 'farmer'].includes(tree)) return res.status(400).json({ error: 'Nie ma takiej \u015Bcie\u017Cki.' });
  const out = await withUser(req.user.sub, async data => {
    await ensureSlots(req.user.sub); await ensureXp(data, req.user.sub);
    const sk = skillsOf(data);
    if (skillPoints(data) < 1) return { status: 400, body: { error: 'Brak punkt\u00F3w umiej\u0119tno\u015Bci.' } };
    if (sk[tree] >= SKILL_MAX) return { status: 400, body: { error: 'Ta \u015Bcie\u017Cka jest ju\u017C maksymalna.' } };
    data.skills = { ...sk, [tree]: sk[tree] + 1 };
    return { status: 200, body: { success: true, skills: data.skills, available: skillPoints(data), level: data.level || 1 } };
  });
  res.status(out.status).json(out.body);
}));
const FISH_LOOT = [['cod', 1, 40], ['salmon', 1, 20], ['tropical_fish', 1, 5], ['string', 1, 10], ['leather', 1, 8], ['bone', 1, 8], ['slime_ball', 1, 5], ['gunpowder', 1, 2], ['ender_pearl', 1, 1.5], ['golden_apple', 1, 0.5]];
const lastFish = new Map();
app.post('/api/game/fish', auth, asyncRoute(async (req, res) => {
  const now = Date.now();
  if (now - (lastFish.get(req.user.sub) || 0) < 4000) return res.status(429).json({ error: 'Zaraz! W\u0119dka musi odpocz\u0105\u0107.' });
  const px = Math.floor(Number(req.body.px)), py = Math.floor(Number(req.body.py));
  const out = await withUser(req.user.sub, async data => {
    await ensureSlots(req.user.sub); await ensureXp(data, req.user.sub);
    if (slotTotal(data.slots, 'fishing_rod') < 1) return { status: 400, body: { error: 'Potrzebujesz w\u0119dki.' } };
    let water = false;
    for (let dy = -3; dy <= 3 && !water; dy++) for (let dx = -3; dx <= 3; dx++) { const t = tileAt(px + dx, py + dy); if (t === 'water' || t === 'bank') { water = true; break; } }
    if (!water) return { status: 400, body: { error: 'Podejd\u017A do wody.' } };
    lastFish.set(req.user.sub, now);
    let roll = Math.random() * 100, pick = FISH_LOOT[0];
    for (const l of FISH_LOOT) { if (roll < l[2]) { pick = l; break; } roll -= l[2]; }
    const wxKind=weatherAt(Date.now()).kind;
    if(wxKind==='snow'&&Math.random()<.3) pick=['string',1,0];
    else if(wxKind==='rain'&&Math.random()<.12) pick=['golden_apple',1,0];
    slotAdd(data.slots, pick[0], pick[1]);
    bumpDaily(data, 'fish', 1);
    addXpData(data, req.user.sub, 2);
    return { status: 200, body: { success: true, key: pick[0], name: (ITEMS[pick[0]] || [pick[0]])[0], qty: pick[1], invSlots: data.slots } };
  });
  res.status(out.status).json(out.body);
}));
const BREW = { potion_heal: { flower: 3, apple: 1 }, potion_speed: { flower: 2, slime_ball: 1 } };
app.post('/api/game/brew', auth, asyncRoute(async (req, res) => {
  const key = String(req.body.potion || '');
  const rec = BREW[key];
  if (!rec) return res.status(400).json({ error: 'Nie ma takiej mikstury.' });
  const px = Number(req.body.px), py = Number(req.body.py);
  const count = Math.max(1, Math.min(16, Math.floor(Number(req.body.count) || 1)));
  const out = await withUser(req.user.sub, async data => {
    await ensureSlots(req.user.sub); await ensureXp(data, req.user.sub);
    const near = (data.blocks || []).some(b => b.blockKey === 'alchemy_table' && Number.isFinite(px) && Number.isFinite(py) && Math.abs(b.x - px) + Math.abs(b.y - py) <= 3);
    if (!near) return { status: 400, body: { error: 'Podejd\u017A do sto\u0142u alchemicznego.' } };
    await settleQueues(data);
    let n = count;
    for (const [k, need] of Object.entries(rec)) { const have = slotTotal(data.slots, k); n = Math.min(n, Math.floor(have / need)); }
    if (n < 1) { const missing = Object.entries(rec).find(([k, need]) => slotTotal(data.slots, k) < need); return { status: 400, body: { error: 'Brakuje: ' + (ITEMS[missing[0]] || [missing[0]])[0] + '.' } }; }
    for (const [k, need] of Object.entries(rec)) slotTake(data.slots, k, need * n);
    const now = Date.now();
    data.brewQ = data.brewQ || [];
    for (let i = 0; i < n; i++) data.brewQ.push({ id: 'b' + now + '-' + i, outItem: key, fuel: 'alchemy', startedAt: now + i * BREW_MS, doneAt: now + (i + 1) * BREW_MS });
    bumpDaily(data, 'brew', n);
    addXpData(data, req.user.sub, 5 * n);
    return { status: 200, body: { success: true, name: (ITEMS[key] || [key])[0], queued: n, invSlots: data.slots, ...queueView(data) } };
  });
  res.status(out.status).json(out.body);
}));
/* ---------- Nazywanie na kowadle (pole nm) ---------- */
app.post('/api/game/name', auth, asyncRoute(async (req, res) => {
  const idx = Math.floor(Number(req.body.slot)), px = Number(req.body.px), py = Number(req.body.py);
  const name = String(req.body.name || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  if (!name) return res.status(400).json({ error: 'Podaj nazwę (1–24 znaki).' });
  const out = await withUser(req.user.sub, async data => {
    await ensureSlots(req.user.sub); await ensureXp(data, req.user.sub);
    if (!nearBlock(data, 'anvil', px, py)) return { status: 400, body: { error: 'Podejdź do kowadła.' } };
    const s = data.slots[idx]; if (!s) return { status: 400, body: { error: 'Wybierz przedmiot.' } };
    if (slotTotal(data.slots, 'label') < 1) return { status: 400, body: { error: 'Potrzebujesz kartki z nazwą (label).' } };
    slotTake(data.slots, 'label', 1);
    s.nm = name;
    addXpData(data, req.user.sub, 3);
    return { status: 200, body: { success: true, invSlots: data.slots, name: s.nm } };
  });
  res.status(out.status).json(out.body);
}));
/* ---------- Pochłaniacze MCOIN: szybka podróż, naprawa premium, odrodzenie ---------- */
/* ---------- Arena Koloseum: fale bossów i pojedynki poza kopalnią ---------- */
// Stan trzyma serwer: bieżąca fala, id mobów gracza, czas startu i cooldown po ukończeniu.
const arenaState = new Map(); // uid -> { round, mobIds, startedAt, clearedAt, best }
const arenaOf = uid => {
  const id = String(uid);
  let s = arenaState.get(id);
  if (!s) { s = { round: 0, mobIds: [], startedAt: 0, clearedAt: 0, best: 0 }; arenaState.set(id, s); }
  return s;
};
const arenaResetRound = (uid, cooldownUntil = 0) => { const s = arenaOf(uid); s.round = 0; s.mobIds = []; s.startedAt = 0; s.clearedAt = cooldownUntil || s.clearedAt || 0; return s; };
const arenaClearMobs = uid => {
  const s = arenaOf(uid);
  for (const mid of s.mobIds) serverMobs.delete(mid);
  s.mobIds = [];
};
// Teleport na arenę/z areny: zapis pozycji w SQL + reset kontroli ruchu (wzór /travel).
const arenaPut = async (uid, x, y) => {
  const id = String(uid);
  await pool.execute('UPDATE users SET position_x=?, position_y=? WHERE id=?', [x, y, uid]).catch(() => {});
  moveState.delete(id);
  const p = presence.get(id);
  presence.set(id, { x, y, zone: 'overworld', t: Date.now(), username: p?.username || 'W\u0119drowiec', level: p?.level || 1, hiddenUntil: p?.hiddenUntil || 0 });
};
const arenaInGate = (px, py) => Number.isFinite(px) && Number.isFinite(py) && Math.abs(px - ARENA_GATE.x) + Math.abs(py - ARENA_GATE.y) <= ARENA_ENTER_RADIUS;
const arenaView = uid => {
  const s = arenaOf(uid), now = Date.now();
  const alive = s.mobIds.filter(mid => serverMobs.get(mid)?.alive).length;
  const defs = (s.round ? ARENA_WAVES[s.round - 1] : null) || null;
  return {
    round: s.round, total: ARENA_WAVES.length,
    roundName: s.round ? (ARENA_WAVE_NAMES[s.round - 1] || 'Fala ' + s.round) : '',
    alive, mobs: s.mobIds.slice(), types: defs ? defs.types : [],
    startedAt: s.startedAt, endsAt: s.startedAt ? s.startedAt + ARENA_ROUND_MS : 0,
    cooldownUntil: s.clearedAt > now ? s.clearedAt : 0, best: s.best || 0,
    reward: ARENA_REWARD, center: ARENA_CENTER, gate: ARENA_GATE, exit: ARENA_EXIT,
  };
};
// Start fali: moby dostają id per gracz, legowisko w środku areny i właściciela (widoczność / sprzątanie).
const arenaSpawnWave = (uid, round) => {
  const id = String(uid), s = arenaOf(id);
  arenaClearMobs(id);
  const n = Math.max(1, Math.min(ARENA_WAVES.length, Math.floor(Number(round) || 1)));
  const types = arenaWaveTypes(n), ids = [];
  types.forEach((type, i) => {
    const sp = arenaSpawnPoint(i, types.length);
    const nid = arenaMobId(id, n, i);
    const def = MOB_TYPES[type] || MOB_TYPES.zombie;
    serverMobs.set(nid, {
      id: nid, type, x: sp.x, y: sp.y, sx: sp.x, sy: sp.y, hp: def.hp, maxHp: def.hp,
      alive: true, deadUntil: 0, seen: Date.now(), hit: 0, tel: 0, telDmg: 0,
      kbX: 0, kbY: 0, kbT: 0, nextAttack: 0, lastPos: 0, owner: id, arena: true, arenaRound: n, arenaStartedAt: Date.now(),
    });
    ids.push(nid);
  });
  s.mobIds = ids; s.round = n; s.startedAt = Date.now();
  return ids;
};
// Po zabiciu ostatniego moba fali: kolejna fala albo finał (nagroda + cooldown).
const arenaOnKill = (uid, mobId) => {
  const id = String(uid), s = arenaOf(id);
  const mob = serverMobs.get(mobId);
  if (!mob || !mob.arena || String(mob.owner) !== id) return null;
  const round = s.round || mob.arenaRound || 1;
  const stillAlive = s.mobIds.some(mid => { const m = serverMobs.get(mid); return m && m.alive; });
  if (stillAlive) return null;
  const bonus = ARENA_WAVE_BONUS[Math.min(ARENA_WAVE_BONUS.length - 1, Math.max(0, round - 1))] || 0;
  if (round < ARENA_WAVES.length) {
    const next = round + 1;
    arenaSpawnWave(id, next);
    return { round, next, cleared: false, mcoins: bonus, xp: 20 + bonus * 2 };
  }
  arenaClearMobs(id);
  s.round = ARENA_WAVES.length; s.startedAt = 0; s.clearedAt = Date.now() + ARENA_COOLDOWN_MS;
  s.best = Math.max(s.best || 0, ARENA_WAVES.length);
  return { round, next: 0, cleared: true, mcoins: ARENA_REWARD.mcoins, xp: ARENA_REWARD.xp, items: ARENA_CLEAR_ITEMS };
};
const arenaGrant = async (uid, res) => {
  if (!res) return;
  const id = String(uid);
  await withUser(uid, async data => {
    await ensureSlots(uid);
    for (const [k, n] of Object.entries(res.items || {})) slotAdd(data.slots, k, n);
    if (res.xp) addXpData(data, id, res.xp);
    if (res.cleared) { data.arenaCleared = true; journalNote(data, 'arena', 'Koloseum Piasków: pokonano Mistrza Koloseum.'); }
    if (res.mcoins) {
      await pool.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?', [res.mcoins, uid]).catch(() => {});
      await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)', [uid, res.mcoins, res.cleared ? 'Arena: Mistrz Koloseum' : 'Arena: fala ' + res.round]).catch(() => {});
    }
  }).catch(e => console.error('Arena nagroda:', e.message));
};
app.get('/api/game/arena/state', auth, asyncRoute(async (req, res) => {
  res.json({
    arena: arenaView(req.user.sub),
    waves: ARENA_WAVES.map((w, i) => ({ round: i + 1, name: ARENA_WAVE_NAMES[i] || 'Fala ' + (i + 1), types: w.types, bonus: ARENA_WAVE_BONUS[i] || 0 })),
    reward: ARENA_REWARD,
  });
}));
app.post('/api/game/arena/enter', auth, actionLimit, asyncRoute(async (req, res) => {
  const px = Number(req.body.px), py = Number(req.body.py);
  if (!arenaInGate(px, py)) return res.status(400).json({ error: 'Podejd\u017A do bramy Koloseum Piask\u00F3w.' });
  await arenaPut(req.user.sub, ARENA_SPAWN.x, ARENA_SPAWN.y);
  res.json({ success: true, x: ARENA_SPAWN.x, y: ARENA_SPAWN.y, arena: arenaView(req.user.sub) });
}));
app.post('/api/game/arena/start', auth, actionLimit, asyncRoute(async (req, res) => {
  const id = String(req.user.sub), s = arenaOf(id), now = Date.now();
  const px = Math.floor(Number(req.body.px)), py = Math.floor(Number(req.body.py));
  if (!arenaAt(px, py)) return res.status(400).json({ error: 'Wejd\u017A na aren\u0119 przy bramie.' });
  if (s.clearedAt > now) return res.status(409).json({ error: 'Arena odpoczywa jeszcze ' + Math.ceil((s.clearedAt - now) / 1000) + ' s.' });
  if (s.round && s.startedAt && now - s.startedAt < ARENA_ROUND_MS) return res.status(409).json({ error: 'Walka trwa \u2014 doko\u0144cz fal\u0119.' });
  if (s.round) arenaClearMobs(id);
  const ids = arenaSpawnWave(id, 1);
  res.json({ success: true, round: 1, name: ARENA_WAVE_NAMES[0], mobIds: ids, arena: arenaView(id) });
}));
app.post('/api/game/arena/leave', auth, actionLimit, asyncRoute(async (req, res) => {
  const id = String(req.user.sub);
  arenaClearMobs(id);
  arenaResetRound(id);
  await arenaPut(id, ARENA_EXIT.x, ARENA_EXIT.y);
  res.json({ success: true, x: ARENA_EXIT.x, y: ARENA_EXIT.y });
}));
const TRAVEL_DESTINATIONS = { green: SPAWN_POINT, desert: { x: 150, y: 40 }, snow: { x: 60, y: 180 }, cherry: { x: 200, y: 190 }, swamp: { x: 70, y: 110 }, savanna: { x: 205, y: 120 }, jungle: { x: 150, y: 180 }, mine: MINE_RETURN, arena: { x: ARENA_EXIT.x, y: ARENA_EXIT.y } };
const TRAVEL_COST = 15;
app.post('/api/game/travel', auth, asyncRoute(async (req, res) => {
  const destKey = String(req.body.dest || '');
  const dest = TRAVEL_DESTINATIONS[destKey];
  if (!dest) return res.status(400).json({ error: 'Nieznany cel podróży.' });
  const out = await withUser(req.user.sub, async data => {
    await ensureSlots(req.user.sub);
    const [u] = await pool.execute('SELECT mcoins FROM users WHERE id=? FOR UPDATE', [req.user.sub]);
    if (!u[0] || u[0].mcoins < TRAVEL_COST) return { status: 400, body: { error: 'Szybka podróż kosztuje ' + TRAVEL_COST + ' MCOIN.' } };
    await pool.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?', [TRAVEL_COST, req.user.sub]);
    await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)', [req.user.sub, -TRAVEL_COST, 'Szybka podróż: ' + destKey]);
    await pool.execute('UPDATE users SET position_x=?, position_y=? WHERE id=?', [dest.x, dest.y, req.user.sub]);
    moveState.delete(String(req.user.sub));
    return { status: 200, body: { success: true, x: dest.x, y: dest.y, dest: destKey, paid: TRAVEL_COST } };
  });
  res.status(out.status).json(out.body);
}));
const REVIVE_COST = 10;
app.post('/api/game/player/revive', auth, asyncRoute(async (req, res) => {
  const uid = String(req.user.sub);
  const out = await withUser(req.user.sub, async data => {
    await ensureSlots(req.user.sub);
    const [u] = await pool.execute('SELECT mcoins FROM users WHERE id=? FOR UPDATE', [req.user.sub]);
    if (!u[0] || u[0].mcoins < REVIVE_COST) return { status: 400, body: { error: 'Natychmiastowe odrodzenie kosztuje ' + REVIVE_COST + ' MCOIN.' } };
    await pool.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?', [REVIVE_COST, req.user.sub]);
    await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)', [req.user.sub, -REVIVE_COST, 'Natychmiastowe odrodzenie']);
    return { status: 200, body: { success: true, paid: REVIVE_COST } };
  });
  if(out.status!==200) return res.status(out.status).json(out.body);
  const d2=await loadUser(uid); const healed=await healPlayer(uid, playerMaxHp(d2.level||1,d2.skills));
  res.json({ success:true, paid:REVIVE_COST, health:healed?.health??null, maxHp:healed?.maxHp??null });
}));
/* Darmowy respawn po śmierci: pełne HP serwerowe + powrót do łóżka (spawn_x/y, dawniej respawn_x/y). */
app.post('/api/game/player/respawn',auth,asyncRoute(async(req,res)=>{
  const uid=String(req.user.sub);
  const [r]=await pool.execute('SELECT spawn_x,spawn_y,respawn_x,respawn_y FROM users WHERE id=?',[req.user.sub]).catch(()=>[] );
  const spx=Number(r?.[0]?.spawn_x??r?.[0]?.respawn_x), spy=Number(r?.[0]?.spawn_y??r?.[0]?.respawn_y);
  const sp=Number.isFinite(spx)&&Number.isFinite(spy)?{x:Math.floor(spx),y:Math.floor(spy)}:{...SPAWN_POINT};
  dismount(uid);
  const d2=await loadUser(uid); const healed=await healPlayer(uid, playerMaxHp(d2.level||1,d2.skills));
  res.json({ success:true, x:sp.x, y:sp.y, health:healed?.health??null, maxHp:healed?.maxHp??null });
}));
let marketChain = Promise.resolve();
const marketRows = async () => {
  const [rows] = await pool.execute('SELECT id,seller_id,seller_name,item_key,qty,price,created_at FROM market_listings ORDER BY id DESC LIMIT 100');
  return rows.map(r => ({ id: r.id, sellerId: String(r.seller_id), seller: r.seller_name, itemKey: r.item_key, itemName: (ITEMS[r.item_key] || [r.item_key])[0], qty: r.qty, price: r.price, at: new Date(r.created_at).getTime() }));
};
const lockMarket = async () => { const prev = marketChain; let rel; marketChain = new Promise(r => { rel = r; }); await prev; return rel; };
app.get('/api/game/market', auth, asyncRoute(async (_req, res) => { res.json({ listings: await marketRows() }); }));
app.post('/api/game/market/sell', auth, asyncRoute(async (req, res) => {
  const key = String(req.body.itemKey || '');
  const qty = Math.max(1, Math.min(64, Math.floor(Number(req.body.qty) || 1)));
  const price = Math.max(1, Math.min(100000, Math.floor(Number(req.body.price) || 1)));
  if (!ITEMS[key]) return res.status(400).json({ error: 'Nie ma takiego przedmiotu.' });
  const out = await withUser(req.user.sub, async data => {
    await ensureSlots(req.user.sub);
    if (slotTotal(data.slots, key) < qty) return { status: 400, body: { error: 'Nie masz tylu sztuk.' } };
    const [cnt] = await pool.execute('SELECT COUNT(*) AS n FROM market_listings WHERE seller_id=?', [req.user.sub]);
    if (Number(cnt[0].n) >= 10) return { status: 400, body: { error: 'Limit 10 ofert.' } };
    slotTake(data.slots, key, qty);
    await pool.execute('INSERT INTO market_listings(seller_id,seller_name,item_key,qty,price) VALUES(?,?,?,?,?)', [req.user.sub, String(req.body.name || 'Gracz').slice(0, 24), key, qty, price]);
    return { status: 200, body: { success: true, invSlots: data.slots, listings: await marketRows() } };
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/market/buy', auth, asyncRoute(async (req, res) => {
  const id = Number(req.body.id);
  const rel = await lockMarket();
  try {
    const [rows] = await pool.execute('SELECT * FROM market_listings WHERE id=?', [id]);
    const l = rows[0];
    if (!l) return res.status(404).json({ error: 'Oferta ju\u017C nie istnieje.' });
    if (String(l.seller_id) === String(req.user.sub)) return res.status(400).json({ error: 'To Twoja oferta.' });
    const [u] = await pool.execute('SELECT mcoins FROM users WHERE id=?', [req.user.sub]);
    if (Number(u[0]?.mcoins || 0) < l.price) return res.status(400).json({ error: 'Masz za ma\u0142o MCOIN.' });
    const out = await withUser(req.user.sub, async data => {
      await ensureSlots(req.user.sub);
      let cap = 0;
      for (const st of data.slots) { if (!st) cap += 64; else if (st.k === l.item_key) cap += Math.max(0, 64 - st.n); }
      if (cap < l.qty) return { status: 400, body: { error: 'Plecak jest pe\u0142ny.' } };
      const [del] = await pool.execute('DELETE FROM market_listings WHERE id=?', [id]);
      if (!del.affectedRows) return { status: 404, body: { error: 'Oferta ju\u017C nie istnieje.' } };
      await pool.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?', [l.price, req.user.sub]);
      const sellerGets = l.price - Math.floor(l.price * .05);
      await pool.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?', [sellerGets, l.seller_id]);
      slotAdd(data.slots, l.item_key, l.qty);
      await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)', [req.user.sub, -l.price, 'Targ: ' + (ITEMS[l.item_key] || [l.item_key])[0]]).catch(() => {});
      await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)', [l.seller_id, sellerGets, 'Targ: sprzeda\u017C ' + (ITEMS[l.item_key] || [l.item_key])[0]]).catch(() => {});
      return { status: 200, body: { success: true, invSlots: data.slots, listings: await marketRows(), paid: l.price, fee: l.price - sellerGets } };
    });
    res.status(out.status).json(out.body);
  } finally { rel(); }
}));
app.post('/api/game/market/cancel', auth, asyncRoute(async (req, res) => {
  const id = Number(req.body.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Nieprawidłowa oferta.' });
  const rel = await lockMarket();
  try {
    const out = await withUser(req.user.sub, async data => {
      await ensureSlots(req.user.sub);
      const [rows] = await pool.execute('SELECT * FROM market_listings WHERE id=?', [id]);
      const l = rows[0];
      if (!l) return { status: 404, body: { error: 'Oferta już nie istnieje.' } };
      if (String(l.seller_id) !== String(req.user.sub)) return { status: 403, body: { error: 'To nie Twoja oferta.' } };
      const qty = Number(l.qty);
      const capacity = data.slots.reduce((a, s) => a + (!s ? MAX_STACK : s.k === l.item_key ? Math.max(0, MAX_STACK - s.n) : 0), 0);
      if (capacity < qty) return { status: 400, body: { error: 'Plecak jest pełny — zwolnij miejsce, żeby odebrać ofertę.' } };
      const [del] = await pool.execute('DELETE FROM market_listings WHERE id=?', [id]);
      if (!del.affectedRows) return { status: 404, body: { error: 'Oferta już nie istnieje.' } };
      slotAdd(data.slots, l.item_key, qty);
      return { status: 200, body: { success: true, invSlots: data.slots, listings: await marketRows() } };
    });
    res.status(out.status).json(out.body);
  } finally { rel(); }
}));
const NPC_POTIONS={potion_heal:{price:40,recipe:'potion_heal'},potion_speed:{price:55,recipe:'potion_speed'}};
const npcById=id=>NPCS.find(n=>n.id===id);
const nearNpc=(uid,npcId)=>{
  const pp=presencePos(uid); if(!pp) return false;
  const n=npcById(npcId); if(!n) return false;
  const sp=npcPosAt(n);
  return Math.abs(pp.x-sp.x)+Math.abs(pp.y-sp.y)<=6;
};
app.post('/api/game/npc/buy',auth,actionLimit,asyncRoute(async(req,res)=>{
  const npcId=String(req.body.npcId||''), key=String(req.body.itemKey||'');
  const npc=npcById(npcId);
  if(!npc||!npc.trader) return res.status(404).json({error:'Ten mieszkaniec nic nie sprzedaje.'});
  if(!nearNpc(req.user.sub,npcId)) return res.status(400).json({error:'Podejdź bliżej handlarza.'});
  { const ph=clockPhase(); if(ph!=='work') return res.status(400).json({error:'Mieszkaniec jest teraz zajęty ('+npcPhaseLabel(ph)+'). Handel tylko w dzień — w godzinach pracy.'}); }
  const key2=dailyKey();
  const offers=npcOffers(npcId,key2);
  let offer=offers.find(o=>o.key===key)||offers[Number(req.body.id)||-1];
  if(offer&&offer.key!==key) offer=null;
  if(!offer&&(NPC_SHOP_ITEMS[npcId]||[]).includes(key)) offer={ key, qty:key==='arrow'?8:1, price:Math.max(1,Math.round(((SELL_PRICE[key]??RARITY_PRICE[ITEMS[key]?.[1]]??3)*2))) };
  if(!offer) return res.status(404).json({error:'Handlarz nie ma tego w ofercie dziś.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(NPC_POTIONS[key]&&!data.recipes.includes(key)) return {status:400,body:{error:'Najpierw poznaj recepturę tej mikstury.'}};
    const repNow=data.rep?.[npcId]||0;
    if(offer.minRep&&repNow<offer.minRep) return {status:403,body:{error:'Ta oferta wymaga wyższej reputacji u handlarza (potrzebne '+offer.minRep+', masz '+repNow+').'}};
    const price=Math.max(1,Math.round(offer.price*(1-repDiscount(repNow))));
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      const [u]=await c.execute('SELECT mcoins FROM users WHERE id=? FOR UPDATE',[req.user.sub]);
      if(!u[0]||u[0].mcoins<price){await c.rollback();return {status:400,body:{error:'Masz za mało MCOIN.'}};}
      await c.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?',[price,req.user.sub]);
      await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,-price,'Zakup: '+ITEMS[key][0]]);
      await grant(c,req.user.sub,key,offer.qty||1);
      await c.commit();
      data.rep={...(data.rep||{}),[npcId]:Math.min(400,repNow+2)};
      const rl=repLevel(data.rep[npcId]);
      hidePlayer(req.user.sub);
      return {status:200,body:{success:true,message:'Kupiono: '+ITEMS[key][0],invSlots:data.slots,hidden:true,rep:data.rep[npcId],repLevel:rl.name}};
    }catch(e){await c.rollback();throw e;}finally{c.release();}
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
app.get('/api/game/npc/offers',auth,asyncRoute(async(req,res)=>{
  const npcId=String(req.query.npcId||'');
  const npc=npcById(npcId);
  if(!npc||!npc.trader) return res.status(404).json({error:'Ten mieszkaniec nie handluje.'});
  const key=dailyKey(), d=loadUser(req.user.sub), repNow=(d.rep||{})[npcId]||0, lvl=repLevel(repNow);
  const offers=npcOffers(npcId,key).map(o=>({ ...o, name:(ITEMS[o.key]||[o.key])[0], locked:repNow<(o.minRep||0) }));
  const fixed=(NPC_SHOP_ITEMS[npcId]||[]).map(k=>({ key:k, name:(ITEMS[k]||[k])[0], qty:k==='arrow'?8:1, price:Math.max(1,Math.round(((SELL_PRICE[k]??RARITY_PRICE[ITEMS[k]?.[1]]??3)*2))), fixed:true }));
  res.json({ date:key, offers, fixed, rep:repNow, level:lvl.name, discount:Math.round(repDiscount(repNow)*100), levels:REP_LEVELS.map(l=>({ min:l.min, name:l.name, discount:Math.round(l.discount*100) })) });
}));

app.post('/api/quests/:key/claim',auth,asyncRoute(async(req,res)=>{
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [q]=await c.execute('SELECT * FROM quests WHERE quest_key=? AND active=1',[req.params.key]);
    if(!q[0]){await c.rollback();return res.status(404).json({error:'Nie znaleziono zadania.'});}
    const [p]=await c.execute('SELECT * FROM user_quests WHERE user_id=? AND quest_id=? FOR UPDATE',[req.user.sub,q[0].id]);
    const progress=p[0]?.progress||0;
    if(progress<q[0].target){await c.rollback();return res.status(400).json({error:'Zadanie nie jest jeszcze ukończone.'});}
    if(p[0]?.claimed){await c.rollback();return res.status(409).json({error:'Nagroda została już odebrana.'});}
    await c.execute('INSERT INTO user_quests(user_id,quest_id,progress,claimed) VALUES(?,?,?,1) ON DUPLICATE KEY UPDATE claimed=1',[req.user.sub,q[0].id,progress]);
    await c.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?',[q[0].reward,req.user.sub]);
    await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,q[0].reward,'Nagroda: '+q[0].title]);
    await c.commit();res.json({success:true,reward:q[0].reward});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));

const CAPES={home:{name:'Peleryna Home',price:50}};
app.get('/api/game/wallet',auth,asyncRoute(async(req,res)=>{
  const d=loadUser(req.user.sub),u=await getUser(req.user.sub);
  const [st]=await pool.execute('SELECT COUNT(*) AS n FROM cape_codes WHERE cape_key=?',['home']);
  res.json({mcoins:u?u.mcoins:0,livicoins:d.livicoins||0,capes:d.capes||[],cape:d.cape||null,rate:500,emailVerified:isVerified(u),email:u?maskMail(u.email):'',stock:Number(st[0].n)});
}));
app.post('/api/game/livicoin/exchange',auth,asyncRoute(async(req,res)=>{
  const n=Math.floor(Number(req.body.amount));
  if(!Number.isFinite(n)||n<1||n>100000) return res.status(400).json({error:'Podaj poprawną liczbę LiviCoinów.'});
  const out=await withUser(req.user.sub,async data=>{
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      const cost=n*500;
      const [u]=await c.execute('SELECT mcoins FROM users WHERE id=? FOR UPDATE',[req.user.sub]);
      if(!u[0]||u[0].mcoins<cost){await c.rollback();return {status:400,body:{error:'Potrzebujesz '+cost+' MCOIN.'}};}
      await c.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?',[cost,req.user.sub]);
      await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,-cost,'Wymiana na '+n+' LiviCoin']);
      await c.commit();
      data.livicoins=(data.livicoins||0)+n;
      hidePlayer(req.user.sub);
      return {status:200,body:{success:true,livicoins:data.livicoins,message:'Wymieniono na '+n+' LiviCoin'}};
    }catch(e){await c.rollback();throw e;}finally{c.release();}
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
const mailLimiter=rateLimit({windowMs:10*60_000,limit:5,message:{error:'Za dużo prób. Spróbuj za kilka minut.'}});
app.post('/api/game/email/send-code',auth,mailLimiter,asyncRoute(async(req,res)=>{
  const u=await getUser(req.user.sub);
  if(!u) return res.status(404).json({error:'Konto nie istnieje.'});
  if(isVerified(u)) return res.json({success:true,already:true});
  const code=String(crypto.randomInt(100000,1000000));
  await pool.execute('REPLACE INTO email_verifications(user_id,code_hash,email,expires_at,attempts) VALUES(?,?,?,DATE_ADD(NOW(),INTERVAL 10 MINUTE),0)',[u.id,sha(code+':'+u.id),u.email]);
  try{
    const m=verifyMail({code,nick:u.minecraft_username});
    await sendMail({to:u.email,subject:m.subject,html:m.html,text:m.text});
  }catch(e){console.error('Mail (weryfikacja):',e.message);return res.status(502).json({error:'Nie udało się wysłać maila. Spróbuj później.'});}
  res.json({success:true,message:'Wysłaliśmy kod na '+maskMail(u.email)+'. Jest ważny 10 minut.'});
}));
app.post('/api/game/email/verify',auth,asyncRoute(async(req,res)=>{
  const code=String(req.body.code||'').trim();
  if(!/^[0-9]{6}$/.test(code)) return res.status(400).json({error:'Kod ma 6 cyfr.'});
  const u=await getUser(req.user.sub);
  if(!u) return res.status(404).json({error:'Konto nie istnieje.'});
  const [rows]=await pool.execute('SELECT code_hash,email,expires_at,attempts,(expires_at>NOW()) AS valid FROM email_verifications WHERE user_id=?',[u.id]);
  const r=rows[0];
  if(!r||!r.valid) return res.status(400).json({error:'Kod wygasł. Wyślij nowy.'});
  if(r.email!==u.email) return res.status(400).json({error:'Adres e-mail się zmienił. Wyślij nowy kod.'});
  if(r.attempts>=5) return res.status(429).json({error:'Za dużo błędnych prób. Wyślij nowy kod.'});
  const a=Buffer.from(r.code_hash),b=Buffer.from(sha(code+':'+u.id));
  if(a.length!==b.length||!crypto.timingSafeEqual(a,b)){
    await pool.execute('UPDATE email_verifications SET attempts=attempts+1 WHERE user_id=?',[u.id]);
    return res.status(400).json({error:'Nieprawidłowy kod.'});
  }
  await pool.execute('UPDATE users SET email_verified=1,email_verified_for=email WHERE id=?',[u.id]);
  await pool.execute('DELETE FROM email_verifications WHERE user_id=?',[u.id]);
  res.json({success:true});
}));
app.post('/api/game/cape/buy',auth,asyncRoute(async(req,res)=>{
  const key=String(req.body.cape||''),cape=CAPES[key];
  if(!cape) return res.status(404).json({error:'Nie ma takiej pelerynki.'});
  const u=await getUser(req.user.sub);
  if(!u) return res.status(404).json({error:'Konto nie istnieje.'});
  if(!isVerified(u)) return res.status(403).json({error:'Najpierw potwierdź adres e-mail.'});
  const out=await withUser(req.user.sub,async data=>{
    data.capes=data.capes||[];
    if(data.capes.includes(key)) return {status:409,error:'Już masz tę pelerynkę.'};
    if((data.livicoins||0)<cape.price) return {status:400,error:'Potrzebujesz '+cape.price+' LiviCoin.'};
    const before={livicoins:data.livicoins||0,capes:[...data.capes],cape:data.cape||null};
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      const [rows]=await c.execute('SELECT id,code_enc FROM cape_codes WHERE cape_key=? ORDER BY id LIMIT 1 FOR UPDATE',[key]);
      if(!rows[0]){await c.rollback();return {status:503,error:'Chwilowo brak kodów tej pelerynki. Spróbuj później.'};}
      let code;
      try{code=decCode(rows[0].code_enc);}catch(e){console.error('Odszyfrowanie kodu:',e.message);await c.rollback();return {status:500,error:'Błąd kodu pelerynki. Skontaktuj się z administracją.'};}
      await c.execute('DELETE FROM cape_codes WHERE id=?',[rows[0].id]);
      const m=capeMail({code,capeName:cape.name,nick:u.minecraft_username,image:assetUrl('pele_home.png')});
      await sendMail({to:u.email,subject:m.subject,html:m.html,text:m.text});
      // Konto obciążamy i zapisujemy PRZED commitem. Gdyby zapis stanu padł, wycofujemy
      // transakcję i zmiany w pamięci — inaczej gracz dostałby kod z maila za darmo.
      data.livicoins=before.livicoins-cape.price;
      data.capes=[...before.capes,key];
      data.cape=key;
      saveUser(req.user.sub);
      await c.commit();
    }catch(e){
      try{await c.rollback();}catch{}
      data.livicoins=before.livicoins;data.capes=before.capes;data.cape=before.cape;
      console.error('Zakup peleryny:',e.message);
      return {status:502,error:'Nie udało się zrealizować zakupu. LiviCoiny nie zostały pobrane.'};
    }finally{c.release();}
    const [st]=await pool.execute('SELECT COUNT(*) AS n FROM cape_codes WHERE cape_key=?',[key]);
    return {status:200,body:{success:true,livicoins:data.livicoins,capes:data.capes,cape:data.cape,stock:Number(st[0].n),message:'Kupiono: '+cape.name+'. Kod wysłaliśmy na '+maskMail(u.email)+'.'}};
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
app.post('/api/game/cape/equip',auth,asyncRoute(async(req,res)=>{
  const key=req.body.cape===null||req.body.cape===''?null:String(req.body.cape);
  const out=await withUser(req.user.sub,async data=>{
    if(key!==null&&!(data.capes||[]).includes(key)) return {status:400,body:{error:'Nie masz tej pelerynki.'}};
    data.cape=key;
    return {status:200,body:{success:true,cape:data.cape}};
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
app.post('/api/shop/:id/buy',auth,asyncRoute(async(req,res)=>{
  const id=Number(req.params.id);if(!Number.isInteger(id)||id<1)return res.status(400).json({error:'Nieprawidłowy produkt.'});
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [u]=await c.execute('SELECT mcoins FROM users WHERE id=? FOR UPDATE',[req.user.sub]);
    const [p]=await c.execute('SELECT * FROM shop_products WHERE id=? AND active=1 FOR UPDATE',[id]);
    if(!p[0]){await c.rollback();return res.status(404).json({error:'Produkt nie jest dostępny.'});}
    if(u[0].mcoins<p[0].price){await c.rollback();return res.status(400).json({error:'Masz za mało MCOIN.'});}
    await c.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?',[p[0].price,req.user.sub]);
    await grant(c,req.user.sub,p[0].item_key,1);
    await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,-p[0].price,'Zakup: '+p[0].name]);
    await c.commit();hidePlayer(req.user.sub);res.json({success:true,message:'Zakupiono '+p[0].name,invSlots:(await ensureSlots(req.user.sub)).slots});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));

app.get('/api/wallet/history',auth,asyncRoute(async(req,res)=>{
  const [rows]=await pool.execute('SELECT amount,reason,created_at AS createdAt FROM coin_transactions WHERE user_id=? ORDER BY id DESC LIMIT 30',[req.user.sub]);res.json({transactions:rows});
}));
// Proxy skina z Mojang z cache w pamięci — klient nie musi już znać minotar.net.
const skinCache=new Map();
app.get('/api/skins/:nick',asyncRoute(async(req,res)=>{
  const nick=String(req.params.nick||'').replace(/[^A-Za-z0-9_]/g,'').slice(0,16);
  if(!nick) return res.status(400).json({error:'Nieprawidłowy nick.'});
  const key=nick.toLowerCase();
  const hit=skinCache.get(key);
  if(hit){ res.set('Content-Type','image/png'); res.set('Cache-Control','public, max-age=86400'); return res.send(hit); }
  try{
    const p=await fetch('https://api.mojang.com/users/profiles/minecraft/'+encodeURIComponent(nick),{signal:AbortSignal.timeout(4000)});
    if(!p.ok) throw new Error('brak profilu');
    const {id}=await p.json();
    const s=await fetch('https://sessionserver.mojang.com/session/minecraft/profile/'+id,{signal:AbortSignal.timeout(4000)});
    if(!s.ok) throw new Error('brak sesji');
    const prof=await s.json();
    const prop=(prof.properties||[]).find(x=>x.name==='textures');
    const url=prop?JSON.parse(Buffer.from(prop.value,'base64').toString('utf8')).textures?.SKIN?.url:null;
    if(!url) throw new Error('brak tekstury');
    const img=await fetch(url,{signal:AbortSignal.timeout(6000)});
    if(!img.ok) throw new Error('brak obrazka');
    const buf=Buffer.from(await img.arrayBuffer());
    if(skinCache.size>500) skinCache.delete(skinCache.keys().next().value);
    skinCache.set(key,buf);
    res.set('Content-Type','image/png'); res.set('Cache-Control','public, max-age=86400'); res.send(buf);
  }catch(e){
    res.status(404).json({error:'Nie udało się pobrać skina.'});
  }
}));
app.use((err,_req,res,_next)=>{console.error(err);res.status(500).json({error:'Wystąpił błąd serwera.'});});
const server=app.listen(PORT,()=>console.log('MineStars API działa na porcie '+PORT));
const wsClients=new Map();
const playersFor=uid=>{const now=Date.now(),out=[];for(const [id,p] of presence){if(id===uid||now-p.t>25000||(p.hiddenUntil&&p.hiddenUntil>now))continue;out.push({id:Number(id),x:p.x,y:p.y,zone:p.zone,username:p.username,level:p.level});}return out.slice(0,32);};
const pushPlayers=()=>{for(const [c,info] of wsClients) if(c.readyState===1) c.send(JSON.stringify({t:'players',players:playersFor(info.uid)}));};
const pushMobs=()=>{ const ms=[...serverMobs.values()].map(m=>({ id:m.id,type:m.type,x:m.x,y:m.y,hp:m.hp,maxHp:m.maxHp,alive:m.alive,hit:m.hit||0,tel:m.tel||0,telDmg:m.telDmg||0,kbX:m.kbX||0,kbY:m.kbY||0,respawn:m.deadUntil||0 })); for(const [c] of wsClients) if(c.readyState===1) c.send(JSON.stringify({t:'mobs',mobs:ms})); };
setInterval(pushMobs,1000);
/* Jeden zegar świata i pogoda: broadcast co 5 s (client synchronizuje lokalny efekt).
   Pogoda wpływa na widoczność i wędkowanie po stronie klienta; serwer v1 tylko ją nadaje. */
const pushWorld=()=>{ const w=worldInfo(); for(const [c] of wsClients) if(c.readyState===1) c.send(JSON.stringify({t:'world',...w})); };
setInterval(pushWorld,5000);
const wss=new WebSocketServer({server,path:'/ws'});
wss.on('connection',(ws,req)=>{
  let sub=null;
  try{ const url=new URL(req.url,'http://x'); sub=jwt.verify(url.searchParams.get('token')||'',process.env.JWT_SECRET).sub; }catch{}
  if(!sub){ try{ws.close(4001,'auth')}catch{}; return; }
  const uid=String(sub);
  let urlZone=''; try{ urlZone=String(new URL(req.url,'http://x').searchParams.get('zone')||'').slice(0,16); }catch{}
  const info={uid,zone:urlZone};
  wsClients.set(ws,info);
  try{ ws.send(JSON.stringify({t:'chat',messages:chatLog.filter(m=>!urlZone||m.zone===urlZone).slice(-30),zone:urlZone})); }catch{}
  try{ ws.send(JSON.stringify({t:'world',...worldInfo()})); }catch{}
  try{ const ms=[...serverMobs.values()].map(m=>({ id:m.id,type:m.type,x:m.x,y:m.y,hp:m.hp,maxHp:m.maxHp,alive:m.alive,hit:m.hit||0,tel:m.tel||0,telDmg:m.telDmg||0,kbX:m.kbX||0,kbY:m.kbY||0 })); ws.send(JSON.stringify({t:'mobs',mobs:ms})); }catch{}
  try{ const al=[...serverAnimals.values()].map(a=>({ id:a.id,type:a.type,x:a.x,y:a.y,hp:a.hp,maxHp:a.maxHp,alive:a.alive,hit:a.hit||0,owner:a.owner||null,tame:a.tame||false,baby:a.baby||false,name:a.name||null,collar:!!a.collar,saddle:!!a.saddle,mountedBy:a.mountedBy?String(a.mountedBy):null })); ws.send(JSON.stringify({t:'animals',animals:al})); }catch{}
  ws.on('message',raw=>{
    let m; try{ m=JSON.parse(raw.toString()); }catch{ return; }
    if(m.t==='presence'){
      const x=Math.floor(Number(m.x)),y=Math.floor(Number(m.y));
      if(Number.isFinite(x)&&Number.isFinite(y)){
        /* Jeden kanał pozycji przez WS z heartbeatem: serwerowa kontrola ruchu odrzuca skoki. */
        const mv=serverMoveSync(uid,x,y);
        if(!mv.ok){ try{ws.send(JSON.stringify({t:'pos-reject',x:mv.x,y:mv.y,error:mv.error,world:worldInfo()}));}catch{} return; }
        const z=String(m.zone||'overworld').slice(0,16);
        const hu=Math.floor(Number(m.hiddenUntil)||0);const prevHu=presence.get(uid)?.hiddenUntil||0;presence.set(uid,{x,y,zone:z,t:Date.now(),username:String(m.name||'W\u0119drowiec').slice(0,24),level:Number(m.level)||1,hiddenUntil:Math.max(hu>Date.now()?hu:0,prevHu>Date.now()?prevHu:0)});
        const info=wsClients.get(ws); if(info) info.zone=z;
        pushPlayers();
      }
    } else if(m.t==='ping'){
      try{ ws.send(JSON.stringify({t:'pong',at:Date.now()})); }catch{}
    } else if(m.t==='chat'){
      const hp2=presence.get(uid); if(hp2&&hp2.hiddenUntil&&hp2.hiddenUntil>Date.now()) return;
      const now=Date.now();
      if(now-(lastChat.get(uid)||0)<1200) return;
      lastChat.set(uid,now);
      const text=String(m.text||'').replace(/\s+/g,' ').trim().slice(0,140);
      if(!text) return;
      const name=String(m.name||'W\u0119drowiec').slice(0,24);
      const channel=String(m.channel||'zone');
      if(channel==='party'||channel==='guild'){
        let targets=[],logId=null;
        if(channel==='party'){ const p=parties.of(uid); if(!p) return; targets=p.members.map(x=>String(x.id)); logId=p.id; }
        else { const g=guildStore.forUser(uid); if(!g) return; targets=g.members.map(x=>String(x.id)); logId=g.id; }
        const msg={id:++chatSeq,at:now,name,text,channel};
        pushLog(channel==='party'?partyLogs:guildLogs,logId,msg);
        for(const [c,ci] of wsClients) if(c.readyState===1&&targets.includes(ci.uid)) c.send(JSON.stringify({t:'chat',message:msg}));
        return;
      }
      const zone=info.zone||String(m.zone||'').slice(0,16)||'overworld';
      const msg={id:++chatSeq,at:now,name,text,zone};
      chatLog.push(msg); if(chatLog.length>200)chatLog.shift();
      for(const [c,ci] of wsClients) if(c.readyState===1&&ci.zone===zone) c.send(JSON.stringify({t:'chat',message:msg}));
    }
  });
  ws.on('close',()=>{ wsClients.delete(ws); if(![...wsClients.values()].some(v=>String(v.uid)===String(info.uid))){ dismount(info.uid); arenaClearMobs(info.uid); } });
  ws.on('error',()=>{});
});
