import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';
import { withUser, loadUser } from './store.js';
import crypto from 'node:crypto';
import { sendMail, verifyMail, capeMail, assetUrl } from './mailer.js';
import { decCode } from './vault.js';
import { ITEMS, DROPS, TIERS, TOOL_NEED, QUESTS, matchRecipe, resourceAt, tileAt, isMine, CHESTS, MOB_TYPES, MOB_SPAWNS, WEAPON_DAMAGE, LOOT_TABLES, CHEST_SLOTS, MAX_STACK } from '../../src/shared/game.js';

const app = express();
const PORT = Number(process.env.PORT || 3000);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET musi mieæ co najmniej 32 znaki.');
app.use(helmet());
app.use(cors({ origin: (process.env.WEB_ORIGIN || 'http://localhost:5173').split(',').map(v => v.trim()) }));
app.use(express.json({ limit: '32kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, limit: 20 }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120 }));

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
    await pool.execute("INSERT INTO inventory(user_id,item_key,item_name,rarity,quantity) VALUES(?, 'block-dirt','Ziemia','common',24),(?, 'block-stone','Kamieñ','common',16),(?, 'block-wood','Drewno','uncommon',12)", [user.id, user.id, user.id]);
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
})();
const itemMeta = key => ITEMS[key] || [key,'common'];
// Dodaje przedmioty, dzieląc je na stosy po MAX_STACK sztuk.
const grant = async (c,uid,key,qty) => {
  let left = Math.max(0, Math.floor(Number(qty) || 0));
  if (!left) return;
  const [name,rarity] = itemMeta(key);
  const [stacks] = await c.execute('SELECT id,quantity FROM inventory WHERE user_id=? AND item_key=? AND quantity<? ORDER BY id FOR UPDATE',[uid,key,MAX_STACK]);
  for (const s of stacks) {
    if (left <= 0) break;
    const add = Math.min(MAX_STACK - Number(s.quantity), left);
    if (add <= 0) continue;
    await c.execute('UPDATE inventory SET quantity=quantity+? WHERE id=?',[add,s.id]);
    left -= add;
  }
  while (left > 0) {
    const n = Math.min(MAX_STACK,left);
    await c.execute('INSERT INTO inventory(user_id,item_key,item_name,rarity,quantity) VALUES(?,?,?,?,?)',[uid,key,name,rarity,n]);
    left -= n;
  }
};
const countItem = async (c,uid,key) => {
  const [r] = await c.execute('SELECT COALESCE(SUM(quantity),0) AS q FROM inventory WHERE user_id=? AND item_key=?',[uid,key]);
  return Number(r[0]?.q || 0);
};
const consume = async (c,uid,key,qty) => {
  let left = Math.max(0, Math.floor(Number(qty) || 0));
  if (!left) return true;
  const [rows] = await c.execute('SELECT id,quantity FROM inventory WHERE user_id=? AND item_key=? AND quantity>0 ORDER BY id FOR UPDATE',[uid,key]);
  const total = rows.reduce((a,r) => a + Number(r.quantity),0);
  if (total < left) return false;
  for (const r of rows) {
    if (left <= 0) break;
    const take = Math.min(Number(r.quantity),left), rest = Number(r.quantity) - take;
    if (rest > 0) await c.execute('UPDATE inventory SET quantity=? WHERE id=?',[rest,r.id]);
    else await c.execute('DELETE FROM inventory WHERE id=?',[r.id]);
    left -= take;
  }
  return true;
};
const addXp=(c,uid,xp)=>c.execute('UPDATE users SET experience=experience+?, level=1+FLOOR(experience/100) WHERE id=?',[xp,uid]);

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
app.get('/api/game/world',auth,asyncRoute(async(req,res)=>{
  const d=loadUser(req.user.sub);
  res.json({blocks:d.blocks,removed:d.removed});
}));
app.post('/api/game/world/mine',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>30000||y>30000) return res.status(400).json({error:'Nieprawidłowe pole.'});
  const now=Date.now(); if(now-(lastMine.get(req.user.sub)||0)<180) return res.status(429).json({error:'Zwolnij!'}); lastMine.set(req.user.sub,now);
  const px=Number(req.body.px),py=Number(req.body.py);
  if(!Number.isFinite(px)||!Number.isFinite(py)) return res.status(400).json({error:'Brak pozycji.'});
  const prev=posCache.get(req.user.sub);
  if(prev&&Math.abs(px-prev.x)+Math.abs(py-prev.y)>6+(now-prev.t)/1000*9) return res.status(400).json({error:'Zbyt szybki ruch.'});
  if(Math.abs(x-px)+Math.abs(y-py)>3) return res.status(400).json({error:'Możesz kopać tylko w promieniu 3 kratek.'});
  posCache.set(req.user.sub,{x:px,y:py,t:now});
  const out=await withUser(req.user.sub,async data=>{
    const c=await pool.getConnection();
    try {
      await c.beginTransaction();
      let key,qty=1;
      const bi=data.blocks.findIndex(b=>b.x===x&&b.y===y);
      if(bi>=0){ key=data.blocks[bi].blockKey; data.blocks.splice(bi,1); }
      else {
        const gone=data.removed.some(b=>b.x===x&&b.y===y);
        const r=gone?null:resourceAt(x,y);
        if(!r){await c.rollback();return {status:400,error:'Nie ma tu czego zbierać.'};}
        const need=TOOL_NEED[r];
        if(need){
          const ok=TIERS.slice(TIERS.indexOf(need));
          const [t]=await c.execute('SELECT 1 FROM inventory WHERE user_id=? AND quantity>0 AND item_key IN ('+ok.map(()=>'?').join(',')+') LIMIT 1',[req.user.sub,...ok]);
          if(!t[0]){await c.rollback();return {status:400,error:'Potrzebujesz: '+ITEMS[need][0]+' (lub lepszego).'};}
        }
        [key,qty]=DROPS[r];
        data.removed.push({x,y});
        if(r==='tree'&&Math.random()<.2) await grant(c,req.user.sub,'apple',1);
        await addXp(c,req.user.sub,r==='diamond_ore'?15:r==='gold_ore'?8:r==='iron_ore'?5:2);
      }
      await grant(c,req.user.sub,key,qty);
      await c.commit();
      return {status:200,body:{success:true,x,y,blockKey:key,name:(ITEMS[key]||[key])[0],qty}};
    } catch(e){await c.rollback();throw e;} finally{c.release();}
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
app.post('/api/game/world/place',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y)), itemKey=String(req.body.itemKey||'');
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>30000||y>30000) return res.status(400).json({error:'Nieprawidłowe pole.'});
  if(!['block-dirt','block-stone','block-wood','torch'].includes(itemKey)) return res.status(400).json({error:'Tego przedmiotu nie można postawić.'});
  const px=Number(req.body.px),py=Number(req.body.py);
  if(!Number.isFinite(px)||!Number.isFinite(py)) return res.status(400).json({error:'Brak pozycji.'});
  if(Math.abs(x-px)+Math.abs(y-py)>3) return res.status(400).json({error:'Budować można tylko w promieniu 3 kratek.'});
  const out=await withUser(req.user.sub,async data=>{
    if(data.blocks.some(b=>b.x===x&&b.y===y)) return {status:400,error:'To miejsce jest już zajęte.'};
    const t=tileAt(x,y);
    if(['water','bank','house','mineentry','mineexit','farm','minewall','path'].includes(t)) return {status:400,error:'Nie można budować na tym polu.'};
    if(CHESTS.some(ch=>ch.x===x&&ch.y===y)||NPCS.some(n=>n.x===x&&n.y===y)) return {status:400,error:'To pole jest zajęte.'};
    const gone=data.removed.some(b=>b.x===x&&b.y===y);
    if(!gone&&resourceAt(x,y)) return {status:400,error:'Najpierw usuń przeszkodę.'};
    const c=await pool.getConnection();
    try {
      await c.beginTransaction();
      if(await countItem(c,req.user.sub,itemKey)<1){await c.rollback();return {status:400,error:'Brak tego bloku w ekwipunku.'};}
      await consume(c,req.user.sub,itemKey,1);
      await c.commit();
    } catch(e){await c.rollback();throw e;} finally{c.release();}
    data.removed=data.removed.filter(b=>!(b.x===x&&b.y===y));
    data.blocks.push({x,y,blockKey:itemKey});
    posCache.delete(req.user.sub);
    return {status:200,body:{success:true,x,y,itemKey}};
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));

app.get('/api/game/progress',auth,asyncRoute(async(req,res)=>{
  const d=loadUser(req.user.sub);
  res.json({done:d.done,recipes:d.recipes,chests:d.opened,mapUnlocked:d.mapUnlocked});
}));
app.post('/api/game/craft',auth,asyncRoute(async(req,res)=>{
  const ing={};
  for(const [k,v] of Object.entries(req.body.ingredients||{})){const n=Math.floor(Number(v));if(n>0&&n<=64&&k.length<64)ing[k]=n;}
  const rec=matchRecipe(ing);
  if(!rec) return res.status(400).json({error:'Nic z tego nie wyszło… spróbuj innej kombinacji.'});
  const out=await withUser(req.user.sub,async data=>{
    const c=await pool.getConnection();
    try {
      await c.beginTransaction();
      for(const [k,n] of Object.entries(rec.in)){
        if(await countItem(c,req.user.sub,k)<n){await c.rollback();return {status:400,error:'Brakuje składników.'};}
      }
      for(const [k,n] of Object.entries(rec.in)) await consume(c,req.user.sub,k,n);
      await grant(c,req.user.sub,rec.out[0],rec.out[1]);
      const discovered=!data.recipes.includes(rec.key);
      if(discovered) data.recipes.push(rec.key);
      await addXp(c,req.user.sub,discovered?25:3);
      await c.commit();
      return {status:200,body:{success:true,recipe:rec.key,name:ITEMS[rec.out[0]][0],discovered}};
    } catch(e){await c.rollback();throw e;} finally{c.release();}
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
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
  const spawn=MOB_SPAWNS.find(m=>m.id===String(req.body.mobId||''));
  const def=spawn&&MOB_TYPES[spawn.type];
  if(!spawn||!def) return res.status(404).json({error:'Nie ma tu takiego potwora.'});
  const now=Date.now();
  if(now-(lastAttack.get(req.user.sub)||0)<220) return res.status(429).json({error:'Zwolnij z atakami!'});
  lastAttack.set(req.user.sub,now);
  const px=Number(req.body.px),py=Number(req.body.py),mx=Number(req.body.mx),my=Number(req.body.my);
  if(!Number.isFinite(px)||!Number.isFinite(py)||!Number.isFinite(mx)||!Number.isFinite(my)) return res.status(400).json({error:'Brak pozycji walki.'});
  if(Math.abs(mx-spawn.x)+Math.abs(my-spawn.y)>44) return res.status(400).json({error:'Potwór odszedł za daleko od legowiska.'});
  if(Math.abs(px-mx)+Math.abs(py-my)>5) return res.status(400).json({error:'Za daleko, aby trafić.'});
  const key=req.user.sub+':'+spawn.id;
  let st=combatState.get(key);
  if(!st||now-st.seen>45000) st={hp:def.hp,seen:now,deadUntil:0};
  st.seen=now;
  if(st.deadUntil>now) return res.status(409).json({error:'Potwór jeszcze się nie odrodził.'});
  let weapon=String(req.body.weapon||'fist');
  if(!WEAPON_DAMAGE[weapon]) weapon='fist';
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    if(weapon!=='fist'){
      const [w]=await c.execute('SELECT quantity FROM inventory WHERE user_id=? AND item_key=? LIMIT 1',[req.user.sub,weapon]);
      if(!w[0]||w[0].quantity<1) weapon='fist';
    }
    const base=WEAPON_DAMAGE[weapon], crit=Math.random()<.12;
    const dmg=base+(crit?Math.max(1,Math.ceil(base*.6)):0);
    st.hp-=dmg;
    let killed=false,loot=[],xp=0;
    if(st.hp<=0){
      killed=true; st.hp=def.hp; st.deadUntil=now+20000;
      for(const l of rollLoot(LOOT_TABLES[spawn.type])){
        await grant(c,req.user.sub,l.key,l.qty);
        loot.push({itemKey:l.key,itemName:(ITEMS[l.key]||[l.key])[0],quantity:l.qty});
      }
      xp=def.xp;
      await addXp(c,req.user.sub,xp);
    }
    combatState.set(key,st);
    await c.commit();
    res.json({success:true,damage:dmg,crit,hp:Math.max(0,st.hp),maxHp:def.hp,killed,loot,xp,weapon});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));

app.put('/api/game/player/state',auth,asyncRoute(async(req,res)=>{
  const clamp=(v,d=100)=>{const n=Math.floor(Number(v));return Number.isFinite(n)?Math.max(0,Math.min(100,n)):d;};
  const health=clamp(req.body.health), hunger=clamp(req.body.hunger), energy=clamp(req.body.energy);
  await pool.execute('UPDATE users SET health=?,hunger=?,energy=? WHERE id=?',[health,hunger,energy,req.user.sub]);
  res.json({success:true,health,hunger,energy});
}));
app.post('/api/game/presence',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)) return res.status(400).json({error:'Nieprawidłowa pozycja.'});
  const zone=String(req.body.zone||'').slice(0,16)||(isMine(x,y)?'mine':'overworld');
  await pool.execute('INSERT INTO world_presence(user_id,x,y,zone) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE x=VALUES(x),y=VALUES(y),zone=VALUES(zone),updated_at=CURRENT_TIMESTAMP',[req.user.sub,x,y,zone]);
  res.json({success:true});
}));
app.get('/api/game/players',auth,asyncRoute(async(req,res)=>{
  const [rows]=await pool.execute(`SELECT p.user_id AS id,p.x,p.y,p.zone,u.minecraft_username AS username,u.level
    FROM world_presence p JOIN users u ON u.id=p.user_id
    WHERE p.user_id<>? AND p.updated_at>NOW()-INTERVAL 25 SECOND
    ORDER BY p.updated_at DESC LIMIT 32`,[req.user.sub]);
  res.json({players:rows});
}));

app.post('/api/game/quest/turnin',auth,asyncRoute(async(req,res)=>{
  const q=QUESTS.find(v=>v.key===req.body.key);
  if(!q) return res.status(404).json({error:'Nie ma takiego zadania.'});
  const out=await withUser(req.user.sub,async data=>{
    const c=await pool.getConnection();
    try {
      await c.beginTransaction();
      if(data.done.includes(q.key)){await c.rollback();return {status:409,error:'To zadanie jest już ukończone.'};}
      if(q.after&&!data.done.includes(q.after)){await c.rollback();return {status:400,error:'Najpierw ukończ poprzednie zadanie.'};}
      for(const [k,n] of Object.entries(q.need)){
        if(await countItem(c,req.user.sub,k)<n){await c.rollback();return {status:400,error:'Brakuje przedmiotów.'};}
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
      return {status:200,body:{success:true,reward:q.reward,mapUnlocked:data.mapUnlocked}};
    } catch(e){await c.rollback();throw e;} finally{c.release();}
  });
  if(out.status!==200) return res.status(out.status).json({error:out.error});
  res.json(out.body);
}));
app.get('/api/game/overview',auth,asyncRoute(async(req,res)=>{
  const u=await getUser(req.user.sub);if(!u)return res.status(404).json({error:'Konto nie istnieje.'});
  const [visitQuest]=await pool.execute('SELECT id FROM quests WHERE quest_key=?',['daily-visit']);
  if(visitQuest[0]) await pool.execute('INSERT INTO user_quests(user_id,quest_id,progress) VALUES(?,?,1) ON DUPLICATE KEY UPDATE progress=GREATEST(progress,1)',[u.id,visitQuest[0].id]);
  const [inventory]=await pool.execute('SELECT item_key AS itemKey,MAX(item_name) AS itemName,MAX(rarity) AS rarity,CAST(SUM(quantity) AS UNSIGNED) AS quantity FROM inventory WHERE user_id=? AND quantity>0 GROUP BY item_key ORDER BY MIN(id)',[u.id]);
  const [quests]=await pool.execute(`SELECT q.quest_key AS id,q.title,q.description,q.reward,
    COALESCE(p.progress,0) AS progress,q.target,
    COALESCE(p.claimed,0) AS claimed
    FROM quests q LEFT JOIN user_quests p ON p.quest_id=q.id AND p.user_id=? WHERE q.active=1 ORDER BY q.sort_order,q.id`,[u.id]);
  const [products]=await pool.execute('SELECT id,product_key AS productKey,name,description,price,rarity,item_key AS itemKey FROM shop_products WHERE active=1 ORDER BY sort_order,id');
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
      if(await countItem(c,req.user.sub,key)<qty){await c.rollback();return {status:400,error:'Nie masz tylu sztuk.'};}
      if(chestCapacity(data,chest.id,key)<qty){await c.rollback();return {status:400,error:'W skrzyni nie ma miejsca.'};}
      await consume(c,req.user.sub,key,qty);
      const placed=chestPut(data,chest.id,key,qty);
      await c.commit();
      return {status:200,body:{slots:chestSnapshot(data,chest.id),placed}};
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
      if(!s){await c.rollback();return {status:400,error:'Pusty slot.'};}
      const take=Math.min(qty,s.quantity), key=s.itemKey;
      await grant(c,req.user.sub,key,take);
      await c.commit();
      s.quantity-=take;
      if(s.quantity<=0) slots[slot]=null;
      return {status:200,body:{slots:chestSnapshot(data,chest.id),taken:take,itemKey:key}};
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
    res.json({success:true,effect:key==='potion_heal'?'heal':'speed',duration:key==='potion_speed'?60000:0});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));
const NPC_SHOP={potion_heal:{price:40,recipe:'potion_heal'},potion_speed:{price:55,recipe:'potion_speed'}};
app.post('/api/game/npc/buy',auth,asyncRoute(async(req,res)=>{
  const key=String(req.body.itemKey||''),offer=NPC_SHOP[key];
  if(!offer) return res.status(404).json({error:'Joniczka tego nie sprzedaje.'});
  const out=await withUser(req.user.sub,async data=>{
    if(!data.recipes.includes(offer.recipe)) return {status:400,error:'Najpierw poznaj recepturę (zadania Joniczki).'};
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      const [u]=await c.execute('SELECT mcoins FROM users WHERE id=? FOR UPDATE',[req.user.sub]);
      if(!u[0]||u[0].mcoins<offer.price){await c.rollback();return {status:400,error:'Masz za mało MCOIN.'};}
      await c.execute('UPDATE users SET mcoins=mcoins-? WHERE id=?',[offer.price,req.user.sub]);
      await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,-offer.price,'Zakup u Joniczki: '+ITEMS[key][0]]);
      await grant(c,req.user.sub,key,1);
      await c.commit();
      return {status:200,body:{success:true,message:'Kupiono: '+ITEMS[key][0]}};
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
      if(!u[0]||u[0].mcoins<cost){await c.rollback();return {status:400,error:'Potrzebujesz '+cost+' MCOIN.'};}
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
    if((data.livicoins||0)<cape.price) return {status:400,error:'Potrzebujesz '+cape.price+' LiviCoin.'};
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
    if(key!==null&&!(data.capes||[]).includes(key)) return {status:400,error:'Nie masz tej pelerynki.'};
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
    await c.commit();res.json({success:true,message:'Zakupiono '+p[0].name});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));

app.get('/api/wallet/history',auth,asyncRoute(async(req,res)=>{
  const [rows]=await pool.execute('SELECT amount,reason,created_at AS createdAt FROM coin_transactions WHERE user_id=? ORDER BY id DESC LIMIT 30',[req.user.sub]);res.json({transactions:rows});
}));
app.use((err,_req,res,_next)=>{console.error(err);res.status(500).json({error:'Wyst¹pi³ b³¹d serwera.'});});
app.listen(PORT,()=>console.log('MineStars API dzia³a na porcie '+PORT));