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
import { sendMail, verifyMail, capeMail, assetUrl } from './mailer.js';
import { decCode } from './vault.js';
import { ITEMS, RECIPES, DROPS, TILE_DROPS, HARDNESS, RESOURCE_HARDNESS, BLOCK_HARDNESS, TOOL_POWER, matchShape, levelStats, ARMOR, ARMOR_SLOTS, CROP_GROW_MS, SELL_PRICE, RARITY_PRICE, SKILL_MAX, skillEffects, SKILL_TREES, DURABILITY, SMELT, FUEL_POWER, TIERS, TOOL_NEED, QUESTS, matchRecipe, resourceAt, tileAt, isMine, CHESTS, MOB_TYPES, MOB_SPAWNS, WEAPON_DAMAGE, LOOT_TABLES, NPCS, CHEST_SLOTS, MAX_STACK } from '../../src/shared/game.js';

const app = express();
const PORT = Number(process.env.PORT || 3000);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET musi mieæ co najmniej 32 znaki.');
app.use(helmet());
app.use(cors({ origin: (process.env.WEB_ORIGIN || 'http://localhost:5173').split(',').map(v => v.trim()) }));
app.use(express.json({ limit: '32kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, limit: 20 }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 600 }));

let dailyVisitCache;
const dailyVisitId=async()=>{ if(dailyVisitCache!==undefined)return dailyVisitCache; const [r]=await pool.execute('SELECT id FROM quests WHERE quest_key=?',['daily-visit']); dailyVisitCache=r[0]?.id||null; return dailyVisitCache; };
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const publicUser = u => ({ id:u.id, email:u.email, minecraftUsername:u.minecraft_username, mcoins:u.mcoins, level:u.level, experience:u.experience, health:u.health, hunger:u.hunger, energy:u.energy, x:Number(u.position_x)||0, y:Number(u.position_y)||0 });
function auth(req,res,next) {
  const token=(req.headers.authorization||'').replace(/^Bearer\s+/,'');
  try { req.user=jwt.verify(token,process.env.JWT_SECRET); next(); }
  catch { res.status(401).json({error:'Sesja wygas³a. Zaloguj siê ponownie.'}); }
}
const getUser = async id => { const [r]=await pool.execute('SELECT * FROM users WHERE id=?',[id]); return r[0]; };
app.get('/api/health', asyncRoute(async(_req,res)=>{ await pool.query('SELECT 1'); res.json({ok:true,service:'minestars-api'}); }));

app.post('/api/auth/register', asyncRoute(async(req,res)=>{
  const email=String(req.body.email||'').trim().toLowerCase(), password=String(req.body.password||'');
  if(!/^\S+@\S+\.\S+$/.test(email)||email.length>190) return res.status(400).json({error:'Podaj poprawny adres e-mail.'});
  if(password.length<8||password.length>72) return res.status(400).json({error:'Has³o musi mieæ od 8 do 72 znaków.'});
  const hash=await bcrypt.hash(password,12);
  try {
    const [r]=await pool.execute('INSERT INTO users(email,password_hash) VALUES(?,?)',[email,hash]);
    const user=await getUser(r.insertId);
    await withUser(user.id,async d=>{ d.slots=normSlots([{k:'block-dirt',n:24},{k:'block-stone',n:16},{k:'block-wood',n:12}]); });
    res.status(201).json({token:jwt.sign({sub:String(user.id)},process.env.JWT_SECRET,{expiresIn:'7d'}),user:publicUser(user)});
  } catch(e) { if(e.code==='ER_DUP_ENTRY') return res.status(409).json({error:'Konto z tym e-mailem ju¿ istnieje.'}); throw e; }
}));
app.post('/api/auth/login', asyncRoute(async(req,res)=>{
  const email=String(req.body.email||'').trim().toLowerCase(), password=String(req.body.password||'');
  const [rows]=await pool.execute('SELECT * FROM users WHERE email=?',[email]);
  if(!rows[0]||!(await bcrypt.compare(password,rows[0].password_hash))) return res.status(401).json({error:'Nieprawid³owy e-mail lub has³o.'});
  res.json({token:jwt.sign({sub:String(rows[0].id)},process.env.JWT_SECRET,{expiresIn:'7d'}),user:publicUser(rows[0])});
}));
app.get('/api/me',auth,asyncRoute(async(req,res)=>{const u=await getUser(req.user.sub); if(!u)return res.status(404).json({error:'Konto nie istnieje.'});res.json({user:publicUser(u)});}));

app.post('/api/link/minecraft',auth,asyncRoute(async(req,res)=>{
  const code=String(req.body.code||'').trim().toUpperCase();
  if(!/^[A-Z0-9]{4,32}$/.test(code))return res.status(400).json({error:'Nieprawid³owy kod.'});
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [rows]=await c.execute('SELECT username,created_at FROM zajmij WHERE code=? FOR UPDATE',[code]);
    if(!rows[0]){await c.rollback();return res.status(404).json({error:'Kod nie istnieje lub zosta³ wykorzystany.'});}
    if(Date.now()-new Date(rows[0].created_at).getTime()>15*60_000){await c.execute('DELETE FROM zajmij WHERE code=?',[code]);await c.commit();return res.status(410).json({error:'Kod wygas³. Wygeneruj nowy na serwerze.'});}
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


/* Persistent shared-world data. Tables are created automatically on API startup. */
const worldReady = (async () => {
  const [userCols] = await pool.query(`SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users'`);
  const userNames = new Set(userCols.map(c => c.name));
  if (!userNames.has('position_x')) await pool.query('ALTER TABLE users ADD COLUMN position_x INT NOT NULL DEFAULT 12');
  if (!userNames.has('position_y')) await pool.query('ALTER TABLE users ADD COLUMN position_y INT NOT NULL DEFAULT 14');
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
app.use('/api/game', (req,res,next)=>{ schemaReady.then(()=>next()).catch(next); });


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
})();
const itemMeta = key => ITEMS[key] || [key,'common'];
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
const ensureXp=async(data,uid)=>{ if(data.xp!==undefined)return; const [r]=await pool.execute('SELECT experience FROM users WHERE id=?',[uid]); data.xp=Number(r[0]?.experience||0); data.level=1+Math.floor(data.xp/100); };
const addXpData=(data,uid,xp)=>{ data.xp=(data.xp||0)+Math.max(0,Math.floor(xp)); data.level=1+Math.floor(data.xp/100); dirtyXp.add(String(uid)); };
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
  return {seeded:true,mcoins:chest.mcoins||0,xp:chest.xp||0};
};
const chestNear = (chest,px,py) => chest.x === undefined || (Number.isFinite(px) && Number.isFinite(py) && Math.abs(px-chest.x) + Math.abs(py-chest.y) <= 3);
const lastMine=new Map(), posCache=new Map();
app.get('/api/game/inventory',auth,asyncRoute(async(req,res)=>{
  const d=await ensureSlots(req.user.sub);
  ensureGrid(d);
  res.json({slots:d.slots,grid:d.grid,held:d.held,equipped:equippedMap(d),cryptOpen:!!d.cryptOpen});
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
  res.json({blocks:w.blocks,removed:w.removed,fills:w.fills||[],crops:w.crops||[],mode:d.mode||null,worldId:d.worldId||null});
}));
app.post('/api/game/crop/plant',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)) return res.status(400).json({error:'Z\u0142e pole.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    if(tileAt(x,y)!=='farm') return {status:400,body:{error:'Sadzi\u0107 mo\u017Cna tylko na polu uprawnym.'}};
    data.crops=data.crops||[];
    if(data.crops.some(c=>c.x===x&&c.y===y)) return {status:400,body:{error:'Co\u015B tu ju\u017C ro\u015Bnie.'}};
    if(slotTotal(data.slots,'wheat_seeds')<1) return {status:400,body:{error:'Brak nasion pszenicy.'}};
    slotTake(data.slots,'wheat_seeds',1);
    data.crops.push({x,y,t:Date.now()});
    return {status:200,body:{success:true,crops:data.crops,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/crop/harvest',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    data.crops=data.crops||[];
    const i=data.crops.findIndex(c=>c.x===x&&c.y===y);
    if(i<0) return {status:400,body:{error:'Nic tu nie ro\u015Bnie.'}};
    if(Date.now()-data.crops[i].t<CROP_GROW_MS/skillEffects(data.skills).grow) return {status:400,body:{error:'Pszenica jeszcze ro\u015Bnie.'}};
    data.crops.splice(i,1);
    slotAdd(data.slots,'wheat',2);
    slotAdd(data.slots,'wheat_seeds',1);
    addXpData(data,req.user.sub,2);
    return {status:200,body:{success:true,crops:data.crops,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));
app.get('/api/game/worlds',auth,asyncRoute(async(req,res)=>{
  const d=loadUser(req.user.sub);
  res.json({mode:d.mode||null,worldId:d.worldId||null,worlds:(d.worlds||[]).map(w=>({id:w.id,name:w.name}))});
}));
app.post('/api/game/worlds/new',auth,asyncRoute(async(req,res)=>{
  const name=String(req.body.name||'').trim().slice(0,32);
  const out=await withUser(req.user.sub,async data=>{
    if(!Array.isArray(data.worlds)) data.worlds=[];
    if(data.worlds.length>=50) return {status:400,body:{error:'Limit 50 \u015Bwiat\u00F3w.'}};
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
app.post('/api/game/world/mine',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>30000||y>30000) return res.status(400).json({error:'Nieprawidłowe pole.'});
  const now=Date.now();
  const px=Number(req.body.px),py=Number(req.body.py);
  if(!Number.isFinite(px)||!Number.isFinite(py)) return res.status(400).json({error:'Brak pozycji.'});
  if(Math.abs(x-px)+Math.abs(y-py)>3.5) return res.status(400).json({error:'Możesz kopać tylko w promieniu 3 kratek.'});
  const out=await withUser(req.user.sub,async data=>{
    await ensureXp(data,req.user.sub);
    const fillT=(data.fills||[]).find(f=>f.x===x&&f.y===y);
    const blkT=fillT||data.blocks.find(b=>b.x===x&&b.y===y);
    let dur=0;
    if(blkT) dur=BLOCK_HARDNESS[blkT.blockKey]||1;
    else if(!data.removed.some(b=>b.x===x&&b.y===y)){
      const rr=resourceAt(x,y);
      if(rr){
        const base=RESOURCE_HARDNESS[rr]||1;
        const need=TOOL_NEED[rr];
        let power=1;
        if(need){
          const okT=TIERS.slice(TIERS.indexOf(need));
          const tool=okT.find(t=>slotTotal(data.slots,t)>0);
          if(tool) power=TOOL_POWER[tool]||1;
        }
        dur=base/power;
      } else {
        const tt=tileAt(x,y);
        if(TILE_DROPS[tt]) dur=HARDNESS[tt]||.6;
      }
    }
    const minGap=Math.max(120,Math.round(dur*500));
    if(now-(lastMine.get(req.user.sub)||0)<minGap) return {status:429,error:'Zwolnij!'};
    lastMine.set(req.user.sub,now);
    const ok=(key,qty)=>({status:200,body:{success:true,x,y,blockKey:key,name:(ITEMS[key]||[key])[0],qty,invSlots:data.slots}});
    // zasypana dziura: odkopujemy blok i dziura wraca
    const fi=(data.fills||[]).findIndex(f=>f.x===x&&f.y===y);
    if(fi>=0){ const key=data.fills[fi].blockKey; data.fills.splice(fi,1); data.removed.push({x,y}); slotAdd(data.slots,key,1); addXpData(data,req.user.sub,1); return ok(key,1); }
    // postawiony blok
    const bi=data.blocks.findIndex(b=>b.x===x&&b.y===y);
    if(bi>=0){ const key=data.blocks[bi].blockKey; data.blocks.splice(bi,1); data.removed.push({x,y}); slotAdd(data.slots,key,1); addXpData(data,req.user.sub,1); return ok(key,1); }
    if(data.removed.some(b=>b.x===x&&b.y===y)) return {status:400,body:{error:'Ta kratka jest już wykopana.'}};
    const r=resourceAt(x,y);
    if(r){
      const need=TOOL_NEED[r];
      if(need){
        const okTools=TIERS.slice(TIERS.indexOf(need));
        if(!okTools.some(t=>slotTotal(data.slots,t)>0)) return {status:400,body:{error:'Potrzebujesz: '+ITEMS[need][0]+' (lub lepszego).'}};
      }
      if(need) useTool(data,need);
      const [key,qty]=DROPS[r];
      data.removed.push({x,y});
      if(r==='tree'&&Math.random()<.2) slotAdd(data.slots,'apple',1);
      slotAdd(data.slots,key,qty);
      if(r==='stone'&&Math.random()<.25) slotAdd(data.slots,'cobblestone',1);
      addXpData(data,req.user.sub,r==='diamond_ore'?15:r==='gold_ore'?8:r==='iron_ore'?5:2);
      return ok(key,qty);
    }
    const t=tileAt(x,y);
    const drop=TILE_DROPS[t];
    if(drop){ const key=(t==='sand'&&Math.random()<.12)?'gravel':drop[0]; if((t==='grass'||t==='flower')&&Math.random()<.12) slotAdd(data.slots,'wheat_seeds',1); slotAdd(data.slots,key,drop[1]); data.removed.push({x,y}); addXpData(data,req.user.sub,1); return ok(key,drop[1]); }
    return {status:400,body:{error:'Nie ma tu czego zbierać.'}};
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
app.post('/api/game/world/place',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y)), itemKey=String(req.body.itemKey||'');
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>30000||y>30000) return res.status(400).json({error:'Nieprawidłowe pole.'});
  if(!['block-dirt','block-stone','block-wood','torch','crafting_table','bed','furnace','alchemy_table'].includes(itemKey)) return res.status(400).json({error:'Tego przedmiotu nie można postawić.'});
  const px=Number(req.body.px),py=Number(req.body.py);
  if(!Number.isFinite(px)||!Number.isFinite(py)) return res.status(400).json({error:'Brak pozycji.'});
  if(Math.abs(x-px)+Math.abs(y-py)>3) return res.status(400).json({error:'Budować można tylko w promieniu 3 kratek.'});
  const out=await withUser(req.user.sub,async data=>{
    if(data.blocks.some(b=>b.x===x&&b.y===y)) return {status:400,body:{error:'To miejsce jest już zajęte.'}};
    const t=tileAt(x,y);
    if(['water','bank','house','mineentry','mineexit','farm','minewall'].includes(t)) return {status:400,body:{error:'Nie można budować na tym polu.'}};
    if(CHESTS.some(ch=>ch.x===x&&ch.y===y)||NPCS.some(n=>n.x===x&&n.y===y)) return {status:400,body:{error:'To pole jest zajęte.'}};
    if((data.crops||[]).some(c=>c.x===x&&c.y===y)) return {status:400,body:{error:'Co\u015B tu ro\u015Bnie.'}};
    const gone=data.removed.some(b=>b.x===x&&b.y===y);
    if(!gone&&resourceAt(x,y)) return {status:400,body:{error:'Najpierw usuń przeszkodę.'}};
    const c=await pool.getConnection();
    try {
      await c.beginTransaction();
      if(await countItem(c,req.user.sub,itemKey)<1){await c.rollback();return {status:400,body:{error:'Brak tego bloku w ekwipunku.'}};}
      await consume(c,req.user.sub,itemKey,1);
      await c.commit();
    } catch(e){await c.rollback();throw e;} finally{c.release();}
    data.removed=data.removed.filter(b=>!(b.x===x&&b.y===y));
    if(gone){ data.fills=data.fills||[]; data.fills.push({x,y,blockKey:itemKey}); }
    else data.blocks.push({x,y,blockKey:itemKey});
    posCache.delete(req.user.sub);
    return {status:200,body:{success:true,x,y,itemKey,fill:gone,invSlots:data.slots}};
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));

app.get('/api/game/progress',auth,asyncRoute(async(req,res)=>{
  const d=loadUser(req.user.sub);
  res.json({done:d.done,recipes:d.recipes,chests:d.opened,mapUnlocked:d.mapUnlocked,rep:d.rep||{}});
}));
app.post('/api/game/craft',auth,asyncRoute(async(req,res)=>{
  const key=String(req.body.recipe||'');
  const rec=RECIPES.find(r=>r.key===key);
  if(!rec) return res.status(400).json({error:'Nieznana receptura.'});
  const station=req.body.station==='table'?'table':'inventory';
  const px=Number(req.body.px),py=Number(req.body.py);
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
    const discovered=!data.recipes.includes(rec.key);
    if(discovered) data.recipes.push(rec.key);
    addXpData(data,req.user.sub,discovered?25:3);
    data.slots=st.slots;data.grid=st.grid;data.held=st.held;
    return {status:200,body:{success:true,recipe:rec.key,name:ITEMS[rec.out[0]][0],discovered,times,qty:rec.out[1]*times,slots:data.slots,grid:data.grid,held:data.held}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/furnace',auth,asyncRoute(async(req,res)=>{
  const ore=String(req.body.ore||'');
  const outItem=SMELT[ore];
  if(!outItem) return res.status(400).json({error:'Tego nie da si\u0119 wytopi\u0107.'});
  const px=Number(req.body.px), py=Number(req.body.py);
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub); ensureGrid(data); await ensureXp(data,req.user.sub);
    const st={slots:normSlots(req.body.slots!==undefined?req.body.slots:data.slots),grid:normSlots(req.body.grid!==undefined?req.body.grid:data.grid).slice(0,9),held:req.body.held!==undefined?(req.body.held?normSlots([req.body.held])[0]:null):data.held};
    if(!sameItems(allItems(data),allItems(st))) return {status:409,body:{error:'Stan ekwipunku si\u0119 zmieni\u0142.',slots:data.slots,grid:data.grid,held:data.held}};
    if(!(data.blocks||[]).some(b=>b.blockKey==='furnace'&&Number.isFinite(px)&&Number.isFinite(py)&&Math.abs(b.x-px)+Math.abs(b.y-py)<=3)) return {status:400,body:{error:'Podejd\u017A do pieca.'}};
    const cnt=k=>st.slots.reduce((a,x)=>a+(x&&x.k===k?x.n:0),0);
    const have=cnt(ore);
    if(have<1) return {status:400,body:{error:'Nie masz tej rudy.'}};
    const perFuel=Math.max(1,FUEL_POWER.coal||4);
    let n=Math.max(1,Math.min(64,Math.floor(Number(req.body.count)||1)));
    n=Math.min(n,have);
    let fuel=Math.ceil(n/perFuel);
    if(cnt('coal')<fuel){ n=Math.min(n,cnt('coal')*perFuel); fuel=Math.ceil(n/perFuel); }
    if(n<1) return {status:400,body:{error:'Brakuje w\u0119gla.'}};
    const take=(k,q)=>{let left=q;for(let i=0;i<36&&left>0;i++){const x=st.slots[i];if(!x||x.k!==k)continue;const t=Math.min(x.n,left);x.n-=t;left-=t;if(x.n<=0)st.slots[i]=null}};
    take(ore,n); take('coal',fuel);
    slotAdd(st.slots,outItem,n);
    addXpData(data,req.user.sub,n*2);
    data.slots=st.slots;data.grid=st.grid;data.held=st.held;
    return {status:200,body:{success:true,smelted:n,item:outItem,fuel,slots:data.slots,grid:data.grid,held:data.held}};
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

const lastAttack=new Map(), combatState=new Map();
app.post('/api/game/combat/attack',auth,asyncRoute(async(req,res)=>{
  const mobId=String(req.body.mobId||'');
  const spawn=MOB_SPAWNS.find(m=>m.id===mobId);
  const type=spawn?spawn.type:String(req.body.mobType||'');
  const def=MOB_TYPES[type];
  if(!def) return res.status(404).json({error:'Nie ma tu takiego potwora.'});
  const now=Date.now();
  if(now-(lastAttack.get(req.user.sub)||0)<220) return res.status(429).json({error:'Zwolnij z atakami!'});
  lastAttack.set(req.user.sub,now);
  const px=Number(req.body.px),py=Number(req.body.py),mx=Number(req.body.mx),my=Number(req.body.my);
  if(!Number.isFinite(px)||!Number.isFinite(py)||!Number.isFinite(mx)||!Number.isFinite(my)) return res.status(400).json({error:'Brak pozycji walki.'});
  if(spawn&&Math.abs(mx-spawn.x)+Math.abs(my-spawn.y)>44) return res.status(400).json({error:'Potwór odszedł za daleko od legowiska.'});
  if(Math.abs(px-mx)+Math.abs(py-my)>5) return res.status(400).json({error:'Za daleko, aby trafić.'});
  const key=req.user.sub+':'+mobId;
  let st=combatState.get(key);
  if(!st||now-st.seen>45000) st={hp:def.hp,seen:now,deadUntil:0};
  st.seen=now;
  if(st.deadUntil>now) return res.status(409).json({error:'Potwór jeszcze się nie odrodził.'});
  let weapon=String(req.body.weapon||'fist');
  if(!WEAPON_DAMAGE[weapon]) weapon='fist';
  const wd=await ensureSlots(req.user.sub); await ensureXp(wd,req.user.sub);
  let wi=-1;
  if(weapon!=='fist'){ wi=wd.slots.findIndex(x=>x&&x.k===weapon); if(wi<0) weapon='fist'; }
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    if(wi>=0&&DURABILITY[weapon]){ const ws=wd.slots[wi]; ws.d=(ws.d??DURABILITY[weapon])-1; if(ws.d<=0) wd.slots[wi]=null; saveUser(req.user.sub); }
    const base=WEAPON_DAMAGE[weapon], crit=Math.random()<.12;
    const eq=equippedMap(wd);
    const armorPts=ARMOR_SLOTS.reduce((a,sl)=>a+(eq[sl]&&ARMOR[eq[sl]]?ARMOR[eq[sl]].points:0),0);
    const reduce=Math.min(.6,armorPts*.02);
    const dmg=Math.max(1,Math.round((base+levelStats(wd.level||1).dmg+skillEffects(skillsOf(wd)).dmg+(crit?Math.max(1,Math.ceil(base*.6)):0))*(1-reduce)));
    st.hp-=dmg;
    let killed=false,loot=[],xp=0;
    if(st.hp<=0){
      killed=true; st.hp=def.hp; st.deadUntil=now+20000;
      for(const l of rollLoot(LOOT_TABLES[type])){
        await grant(c,req.user.sub,l.key,l.qty);
        loot.push({itemKey:l.key,itemName:(ITEMS[l.key]||[l.key])[0],quantity:l.qty});
      }
      xp=def.xp;
      await addXp(c,req.user.sub,xp);
    }
    combatState.set(key,st);
    await c.commit();
    res.json({success:true,damage:dmg,crit,hp:Math.max(0,st.hp),maxHp:def.hp,killed,loot,xp,weapon,invSlots:(await ensureSlots(req.user.sub)).slots});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));

app.put('/api/game/player/state',auth,asyncRoute(async(req,res)=>{
  const clamp=(v,d=100)=>{const n=Math.floor(Number(v));return Number.isFinite(n)?Math.max(0,Math.min(100,n)):d;};
  const health=clamp(req.body.health), hunger=clamp(req.body.hunger), energy=clamp(req.body.energy);
  await pool.execute('UPDATE users SET health=?,hunger=?,energy=? WHERE id=?',[health,hunger,energy,req.user.sub]);
  res.json({success:true,health,hunger,energy});
}));
const presence=new Map();
const chatLog = []; let chatSeq = 0; const lastChat = new Map();
app.get('/api/game/chat', auth, (req, res) => {
  const since = Number(req.query.since) || 0;
  res.json({ messages: chatLog.filter(m => m.id > since).slice(-60), last: chatLog.length ? chatLog[chatLog.length - 1].id : 0 });
});
app.post('/api/game/chat', auth, (req, res) => {
  const now = Date.now();
  if (now - (lastChat.get(req.user.sub) || 0) < 1200) return res.status(429).json({ error: 'Zwolnij z czatem!' });
  lastChat.set(req.user.sub, now);
  const text = String(req.body.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!text) return res.status(400).json({ error: 'Pusta wiadomo\u015B\u0107.' });
  const name = String(req.body.name || 'W\u0119drowiec').slice(0, 24);
  const msg = { id: ++chatSeq, at: now, name, text };
  chatLog.push(msg); if (chatLog.length > 200) chatLog.shift();
  res.json({ success: true, message: msg });
});
app.post('/api/game/presence',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)) return res.status(400).json({error:'Nieprawidłowa pozycja.'});
  const zone=String(req.body.zone||'').slice(0,16)||(isMine(x,y)?'mine':'overworld');
  const d=loadUser(req.user.sub);
  presence.set(String(req.user.sub),{x,y,zone,t:Date.now(),username:String(req.body.name||'Wędrowiec').slice(0,32),level:Number(req.body.level)||d.level||1});
  res.json({success:true});
}));
app.get('/api/game/players',auth,asyncRoute(async(req,res)=>{
  const me=String(req.user.sub), now=Date.now(), players=[];
  for(const [id,p] of presence){
    if(id===me||now-p.t>25000) continue;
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
      for(const r of q.reward.recipes) if(!data.recipes.includes(r)) data.recipes.push(r);
      if(q.reward.items&&q.reward.items.map) data.mapUnlocked=true;
      data.rep={...(data.rep||{}),[q.npc]:((data.rep||{})[q.npc]||0)+10};
      return {status:200,body:{success:true,reward:q.reward,mapUnlocked:data.mapUnlocked,invSlots:data.slots,rep:data.rep}};
    } catch(e){await c.rollback();throw e;} finally{c.release();}
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
app.get('/api/game/state',auth,asyncRoute(async(req,res)=>{
  const [r]=await pool.execute('SELECT id,email,minecraft_username,mcoins,level,experience,health,hunger,energy,position_x,position_y FROM users WHERE id=?',[req.user.sub]);
  const u=r[0]; if(!u) return res.status(404).json({error:'Konto nie istnieje.'});
  const d=await ensureSlots(req.user.sub);
  if(d.xp!==undefined){ u.experience=d.xp; u.level=1+Math.floor(d.xp/100); }
  res.json({user:publicUser(u),inventory:slotsToInventory(d.slots)});
}));
app.get('/api/game/overview',auth,asyncRoute(async(req,res)=>{
  const u=await getUser(req.user.sub);if(!u)return res.status(404).json({error:'Konto nie istnieje.'});
  const ud0=loadUser(u.id);
  const visitId=await dailyVisitId();
  if(visitId&&!ud0.visitLogged){ ud0.visitLogged=true; await pool.execute('INSERT INTO user_quests(user_id,quest_id,progress) VALUES(?,?,1) ON DUPLICATE KEY UPDATE progress=GREATEST(progress,1)',[u.id,visitId]); }
  
  const inventory=slotsToInventory((await ensureSlots(u.id)).slots);
  const [quests]=await pool.execute(`SELECT q.quest_key AS id,q.title,q.description,q.reward,
    COALESCE(p.progress,0) AS progress,q.target,
    COALESCE(p.claimed,0) AS claimed
    FROM quests q LEFT JOIN user_quests p ON p.quest_id=q.id AND p.user_id=? WHERE q.active=1 ORDER BY q.sort_order,q.id`,[u.id]);
  const [products]=await pool.execute('SELECT id,product_key AS productKey,name,description,price,rarity,item_key AS itemKey FROM shop_products WHERE active=1 ORDER BY sort_order,id');
  const ud=loadUser(u.id);
  if(ud.xp!==undefined){ u.experience=ud.xp; u.level=1+Math.floor(ud.xp/100); }
  res.json({user:publicUser(u),inventory,quests:quests.map(q=>({...q,total:q.target,done:q.progress>=q.target,claimed:Boolean(q.claimed)})),products});
}));

app.put('/api/game/position',auth,asyncRoute(async(req,res)=>{
  const x=Math.max(0,Math.min(30000,Math.floor(Number(req.body.x)))), y=Math.max(0,Math.min(30000,Math.floor(Number(req.body.y))));
  if(!Number.isFinite(x)||!Number.isFinite(y))return res.status(400).json({error:'Nieprawidłowa pozycja.'});
  const [old]=await pool.execute('SELECT position_x,position_y FROM users WHERE id=?',[req.user.sub]);
  if(!old[0])return res.status(404).json({error:'Konto nie istnieje.'});
  await pool.execute('UPDATE users SET position_x=?,position_y=? WHERE id=?',[x,y,req.user.sub]);
  posCache.delete(req.user.sub);
  try {
    const ox=Number(old[0].position_x)||0, oy=Number(old[0].position_y)||0;
    const distance=Math.abs(x-ox)+Math.abs(y-oy);
    // Teleport do kopalni nie może zaliczać questa na chodzenie.
    if(distance>0&&distance<80&&!isMine(x,y)&&!isMine(ox,oy)){
      const [q]=await pool.execute('SELECT id,target FROM quests WHERE quest_key=?',['first-steps']);
      if(q[0]) await pool.execute('INSERT INTO user_quests(user_id,quest_id,progress) VALUES(?,?,LEAST(?,?)) ON DUPLICATE KEY UPDATE progress=LEAST(?,progress+?)',[req.user.sub,q[0].id,distance,q[0].target,q[0].target,distance]);
    }
  } catch(e) { console.error('Nie udało się zaktualizować postępu chodzenia:',e.message); }
  res.json({success:true,x,y});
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

app.post('/api/game/potion/use',auth,asyncRoute(async(req,res)=>{
  const key=String(req.body.itemKey||'');
  if(!['potion_heal','potion_speed'].includes(key)) return res.status(400).json({error:'To nie jest mikstura.'});
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    if(await countItem(c,req.user.sub,key)<1){await c.rollback();return res.status(400).json({error:'Nie masz tej mikstury.'});}
    await consume(c,req.user.sub,key,1);
    if(key==='potion_heal') await c.execute('UPDATE users SET health=100 WHERE id=?',[req.user.sub]);
    await c.commit();
    res.json({success:true,effect:key==='potion_heal'?'heal':'speed',duration:key==='potion_speed'?60000:0,invSlots:(await ensureSlots(req.user.sub)).slots});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));
const FOOD_VALUES={apple:15,bread:25,wheat:5,golden_apple:40,rotten_flesh:8,cod:6,salmon:8,tropical_fish:4};
app.post('/api/game/eat',auth,asyncRoute(async(req,res)=>{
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
    if(key==='golden_apple') await pool.execute('UPDATE users SET health=LEAST(100,health+10) WHERE id=?',[req.user.sub]);
    slotTake(data.slots,key,1);
    return {status:200,body:{success:true,hunger:next,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));

app.post('/api/game/sell',auth,asyncRoute(async(req,res)=>{
  const key=String(req.body.itemKey||'');
  const qty=Math.max(1,Math.min(64,Math.floor(Number(req.body.qty)||1)));
  if(!ITEMS[key]) return res.status(400).json({error:'Nie ma takiego przedmiotu.'});
  const basePrice=SELL_PRICE[key]??RARITY_PRICE[ITEMS[key][1]]??1;
  const out=await withUser(req.user.sub,async data=>{
    await ensureSlots(req.user.sub);
    const price=Math.round(basePrice*skillEffects(data.skills).sell);
    if(slotTotal(data.slots,key)<qty) return {status:400,body:{error:'Nie masz tylu sztuk.'}};
    slotTake(data.slots,key,qty);
    const earned=price*qty;
    const [r]=await pool.execute('SELECT mcoins FROM users WHERE id=?',[req.user.sub]);
    const total=Number(r[0]?.mcoins||0)+earned;
    await pool.execute('UPDATE users SET mcoins=? WHERE id=?',[total,req.user.sub]);
    await pool.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,earned,'Sprzedaż: '+ITEMS[key][0]]).catch(()=>{});
    return {status:200,body:{success:true,earned,total,invSlots:data.slots}};
  });
  res.status(out.status).json(out.body);
}));
app.post('/api/game/skills/respec', auth, asyncRoute(async (req, res) => {
  const out = await withUser(req.user.sub, async data => {
    await ensureSlots(req.user.sub); await ensureXp(data, req.user.sub);
    const [u] = await pool.execute('SELECT mcoins FROM users WHERE id=?', [req.user.sub]);
    if (Number(u[0]?.mcoins || 0) < 50) return { status: 400, body: { error: 'Respec kosztuje 50 MCOIN.' } };
    await pool.execute('UPDATE users SET mcoins=mcoins-50 WHERE id=?', [req.user.sub]);
    data.skills = { miner: 0, warrior: 0, farmer: 0 };
    return { status: 200, body: { success: true, skills: data.skills, available: skillPoints(data), level: data.level || 1, paid: 50 } };
  });
  res.status(out.status).json(out.body);
}));
app.get('/api/game/skills', auth, asyncRoute(async (req, res) => {
  const d = await ensureSlots(req.user.sub); await ensureXp(d, req.user.sub);
  res.json({ skills: skillsOf(d), available: skillPoints(d), level: d.level || 1 });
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
    slotAdd(data.slots, pick[0], pick[1]);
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
  const out = await withUser(req.user.sub, async data => {
    await ensureSlots(req.user.sub); await ensureXp(data, req.user.sub);
    const near = (data.blocks || []).some(b => b.blockKey === 'alchemy_table' && Number.isFinite(px) && Number.isFinite(py) && Math.abs(b.x - px) + Math.abs(b.y - py) <= 3);
    if (!near) return { status: 400, body: { error: 'Podejd\u017A do sto\u0142u alchemicznego.' } };
    for (const [k, n] of Object.entries(rec)) if (slotTotal(data.slots, k) < n) return { status: 400, body: { error: 'Brakuje: ' + (ITEMS[k] || [k])[0] + '.' } };
    for (const [k, n] of Object.entries(rec)) slotTake(data.slots, k, n);
    slotAdd(data.slots, key, 1);
    addXpData(data, req.user.sub, 5);
    return { status: 200, body: { success: true, name: (ITEMS[key] || [key])[0], invSlots: data.slots } };
  });
  res.status(out.status).json(out.body);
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
const NPC_SHOP={potion_heal:{price:40,recipe:'potion_heal'},potion_speed:{price:55,recipe:'potion_speed'}};
app.post('/api/game/npc/buy',auth,asyncRoute(async(req,res)=>{
  const key=String(req.body.itemKey||''),offer=NPC_SHOP[key];
  if(!offer) return res.status(404).json({error:'Joniczka tego nie sprzedaje.'});
  const out=await withUser(req.user.sub,async data=>{
    const price=Math.max(1,Math.round(offer.price*(1-Math.min(.3,(data.rep?.joniczka||0)/500))));
    if(!data.recipes.includes(offer.recipe)) return {status:400,body:{error:'Najpierw poznaj recepturę (zadania Joniczki).'}};
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      const [u]=await c.execute('SELECT mcoins FROM users WHERE id=? FOR UPDATE',[req.user.sub]);
      if(!u[0]||u[0].mcoins<price){await c.rollback();return {status:400,body:{error:'Masz za mało MCOIN.'}};}
      await c.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?',[price,req.user.sub]);
      await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,-price,'Zakup u Joniczki: '+ITEMS[key][0]]);
      await grant(c,req.user.sub,key,1);
      await c.commit();
      return {status:200,body:{success:true,message:'Kupiono: '+ITEMS[key][0],invSlots:data.slots}};
    }catch(e){await c.rollback();throw e;}finally{c.release();}
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));

app.post('/api/quests/:key/claim',auth,asyncRoute(async(req,res)=>{
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [q]=await c.execute('SELECT * FROM quests WHERE quest_key=? AND active=1',[req.params.key]);
    if(!q[0]){await c.rollback();return res.status(404).json({error:'Nie znaleziono zadania.'});}
    const [p]=await c.execute('SELECT * FROM user_quests WHERE user_id=? AND quest_id=? FOR UPDATE',[req.user.sub,q[0].id]);
    const progress=p[0]?.progress||0;
    if(progress<q[0].target){await c.rollback();return res.status(400).json({error:'Zadanie nie jest jeszcze ukoñczone.'});}
    if(p[0]?.claimed){await c.rollback();return res.status(409).json({error:'Nagroda zosta³a ju¿ odebrana.'});}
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
  res.json({mcoins:u?u.mcoins:0,livicoins:d.livicoins||0,capes:d.capes||[],cape:d.cape||null,rate:1000,emailVerified:isVerified(u),email:u?maskMail(u.email):'',stock:Number(st[0].n)});
}));
app.post('/api/game/livicoin/exchange',auth,asyncRoute(async(req,res)=>{
  const n=Math.floor(Number(req.body.amount));
  if(!Number.isFinite(n)||n<1||n>100000) return res.status(400).json({error:'Podaj poprawną liczbę LiviCoinów.'});
  const out=await withUser(req.user.sub,async data=>{
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      const cost=n*1000;
      const [u]=await c.execute('SELECT mcoins FROM users WHERE id=? FOR UPDATE',[req.user.sub]);
      if(!u[0]||u[0].mcoins<cost){await c.rollback();return {status:400,body:{error:'Potrzebujesz '+cost+' MCOIN.'}};}
      await c.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?',[cost,req.user.sub]);
      await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,-cost,'Wymiana na '+n+' LiviCoin']);
      await c.commit();
      data.livicoins=(data.livicoins||0)+n;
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
    if((data.livicoins||0)<cape.price) return {status:400,body:{error:'Potrzebujesz '+cape.price+' LiviCoin.'}};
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
      await c.commit();
    }catch(e){
      try{await c.rollback();}catch{}
      console.error('Zakup peleryny:',e.message);
      return {status:502,error:'Nie udało się wysłać maila z kodem. LiviCoiny nie zostały pobrane.'};
    }finally{c.release();}
    data.livicoins-=cape.price;
    data.capes.push(key);
    data.cape=key;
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
  const id=Number(req.params.id);if(!Number.isInteger(id)||id<1)return res.status(400).json({error:'Nieprawid³owy produkt.'});
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [u]=await c.execute('SELECT mcoins FROM users WHERE id=? FOR UPDATE',[req.user.sub]);
    const [p]=await c.execute('SELECT * FROM shop_products WHERE id=? AND active=1 FOR UPDATE',[id]);
    if(!p[0]){await c.rollback();return res.status(404).json({error:'Produkt nie jest dostêpny.'});}
    if(u[0].mcoins<p[0].price){await c.rollback();return res.status(400).json({error:'Masz za ma³o MCOIN.'});}
    await c.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?',[p[0].price,req.user.sub]);
    await grant(c,req.user.sub,p[0].item_key,1);
    await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,-p[0].price,'Zakup: '+p[0].name]);
    await c.commit();res.json({success:true,message:'Zakupiono '+p[0].name,invSlots:(await ensureSlots(req.user.sub)).slots});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));

app.get('/api/wallet/history',auth,asyncRoute(async(req,res)=>{
  const [rows]=await pool.execute('SELECT amount,reason,created_at AS createdAt FROM coin_transactions WHERE user_id=? ORDER BY id DESC LIMIT 30',[req.user.sub]);res.json({transactions:rows});
}));
app.use((err,_req,res,_next)=>{console.error(err);res.status(500).json({error:'Wyst¹pi³ b³¹d serwera.'});});
const server=app.listen(PORT,()=>console.log('MineStars API dzia³a na porcie '+PORT));
const wsClients=new Map();
const playersFor=uid=>{const now=Date.now(),out=[];for(const [id,p] of presence){if(id===uid||now-p.t>25000)continue;out.push({id:Number(id),x:p.x,y:p.y,zone:p.zone,username:p.username,level:p.level});}return out.slice(0,32);};
const pushPlayers=()=>{for(const [c,info] of wsClients) if(c.readyState===1) c.send(JSON.stringify({t:'players',players:playersFor(info.uid)}));};
const wss=new WebSocketServer({server,path:'/ws'});
wss.on('connection',(ws,req)=>{
  let sub=null;
  try{ const url=new URL(req.url,'http://x'); sub=jwt.verify(url.searchParams.get('token')||'',process.env.JWT_SECRET).sub; }catch{}
  if(!sub){ try{ws.close(4001,'auth')}catch{}; return; }
  const uid=String(sub);
  wsClients.set(ws,{uid});
  try{ ws.send(JSON.stringify({t:'chat',messages:chatLog.slice(-30)})); }catch{}
  ws.on('message',raw=>{
    let m; try{ m=JSON.parse(raw.toString()); }catch{ return; }
    if(m.t==='presence'){
      const x=Math.floor(Number(m.x)),y=Math.floor(Number(m.y));
      if(Number.isFinite(x)&&Number.isFinite(y)){
        presence.set(uid,{x,y,zone:String(m.zone||'overworld').slice(0,16),t:Date.now(),username:String(m.name||'W\u0119drowiec').slice(0,24),level:Number(m.level)||1});
        pushPlayers();
      }
    } else if(m.t==='chat'){
      const now=Date.now();
      if(now-(lastChat.get(uid)||0)<1200) return;
      lastChat.set(uid,now);
      const text=String(m.text||'').replace(/\s+/g,' ').trim().slice(0,140);
      if(!text) return;
      const name=String(m.name||'W\u0119drowiec').slice(0,24);
      const msg={id:++chatSeq,at:now,name,text};
      chatLog.push(msg); if(chatLog.length>200)chatLog.shift();
      for(const c of wsClients.keys()) if(c.readyState===1) c.send(JSON.stringify({t:'chat',message:msg}));
    }
  });
  ws.on('close',()=>{ wsClients.delete(ws); });
  ws.on('error',()=>{});
});
