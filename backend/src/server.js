import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';
import { ITEMS, DROPS, TIERS, TOOL_NEED, QUESTS, matchRecipe, resourceAt } from '../../src/shared/game.js';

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
  await pool.query(`CREATE TABLE IF NOT EXISTS world_blocks (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    x INT NOT NULL, y INT NOT NULL, block_key VARCHAR(64) NOT NULL,
    UNIQUE KEY uniq_world_block (user_id,x,y), INDEX idx_world_user (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS world_removed (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL, x INT NOT NULL, y INT NOT NULL,
    UNIQUE KEY uniq_world_removed (user_id,x,y), INDEX idx_removed_user (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS npc_quests_done (user_id BIGINT NOT NULL, quest_key VARCHAR(32) NOT NULL, PRIMARY KEY(user_id,quest_key)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS user_recipes (user_id BIGINT NOT NULL, recipe_key VARCHAR(32) NOT NULL, PRIMARY KEY(user_id,recipe_key)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
})();
app.use('/api/game', (req,res,next)=>{ worldReady.then(()=>next()).catch(next); });


const grant=(c,uid,key,qty)=>{const [n,r]=ITEMS[key]||[key,'common'];return c.execute('INSERT INTO inventory(user_id,item_key,item_name,rarity,quantity) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE quantity=quantity+?',[uid,key,n,r,qty,qty]);};
const addXp=(c,uid,xp)=>c.execute('UPDATE users SET experience=experience+?, level=1+FLOOR(experience/100) WHERE id=?',[xp,uid]);
const lastMine=new Map(), posCache=new Map();
app.get('/api/game/world',auth,asyncRoute(async(req,res)=>{
  const [blocks]=await pool.execute('SELECT x,y,block_key AS blockKey FROM world_blocks WHERE user_id=?',[req.user.sub]);
  const [removed]=await pool.execute('SELECT x,y FROM world_removed WHERE user_id=?',[req.user.sub]);
  res.json({blocks,removed});
}));
app.post('/api/game/world/mine',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y));
  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>9999||Math.abs(y)>9999) return res.status(400).json({error:'Nieprawidłowe pole.'});
  const now=Date.now(); if(now-(lastMine.get(req.user.sub)||0)<180) return res.status(429).json({error:'Zwolnij!'}); lastMine.set(req.user.sub,now);
  const c=await pool.getConnection();
  try {
    await c.beginTransaction();
    const px=Number(req.body.px),py=Number(req.body.py);
    if(!Number.isFinite(px)||!Number.isFinite(py)){await c.rollback();return res.status(400).json({error:'Brak pozycji.'});}
    const prev=posCache.get(req.user.sub);
    if(prev&&Math.abs(px-prev.x)+Math.abs(py-prev.y)>6+(now-prev.t)/1000*9){await c.rollback();return res.status(400).json({error:'Zbyt szybki ruch.'});}
    if(Math.abs(x-px)+Math.abs(y-py)>6){await c.rollback();return res.status(400).json({error:'Za daleko.'});}
    posCache.set(req.user.sub,{x:px,y:py,t:now});
    const [existing]=await c.execute('SELECT block_key FROM world_blocks WHERE user_id=? AND x=? AND y=? FOR UPDATE',[req.user.sub,x,y]);
    let key,qty=1,name;
    if(existing[0]){ key=existing[0].block_key; await c.execute('DELETE FROM world_blocks WHERE user_id=? AND x=? AND y=?',[req.user.sub,x,y]); }
    else {
      const [rem]=await c.execute('SELECT 1 FROM world_removed WHERE user_id=? AND x=? AND y=?',[req.user.sub,x,y]);
      const r=rem[0]?null:resourceAt(x,y);
      if(!r){await c.rollback();return res.status(400).json({error:'Nie ma tu czego zbierać.'});}
      const need=TOOL_NEED[r];
      if(need){
        const ok=TIERS.slice(TIERS.indexOf(need));
        const [t]=await c.execute('SELECT 1 FROM inventory WHERE user_id=? AND quantity>0 AND item_key IN ('+ok.map(()=>'?').join(',')+') LIMIT 1',[req.user.sub,...ok]);
        if(!t[0]){await c.rollback();return res.status(400).json({error:'Potrzebujesz: '+ITEMS[need][0]+' (lub lepszego).'});}
      }
      [key,qty]=DROPS[r];
      await c.execute('INSERT INTO world_removed(user_id,x,y) VALUES(?,?,?) ON DUPLICATE KEY UPDATE x=VALUES(x)',[req.user.sub,x,y]);
      if(r==='tree'&&Math.random()<.2) await grant(c,req.user.sub,'apple',1);
      await addXp(c,req.user.sub,r==='diamond_ore'?15:r==='gold_ore'?8:r==='iron_ore'?5:2);
    }
    await grant(c,req.user.sub,key,qty);
    await c.commit(); res.json({success:true,x,y,blockKey:key,name:(ITEMS[key]||[key])[0],qty});
  } catch(e){await c.rollback();throw e;} finally{c.release();}
}));
app.post('/api/game/world/place',auth,asyncRoute(async(req,res)=>{
  const x=Math.floor(Number(req.body.x)), y=Math.floor(Number(req.body.y)), itemKey=String(req.body.itemKey||'');
  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>9999||Math.abs(y)>9999) return res.status(400).json({error:'Nieprawidłowe pole.'});
  if(!['block-dirt','block-stone','block-wood'].includes(itemKey)) return res.status(400).json({error:'Tego przedmiotu nie można postawić.'});
  const c=await pool.getConnection();
  try {
    await c.beginTransaction();
    const [items]=await c.execute('SELECT quantity FROM inventory WHERE user_id=? AND item_key=? FOR UPDATE',[req.user.sub,itemKey]);
    if(!items[0]||items[0].quantity<1){await c.rollback();return res.status(400).json({error:'Brak tego bloku w ekwipunku.'});}
    await c.execute('INSERT INTO world_blocks(user_id,x,y,block_key) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE block_key=VALUES(block_key)',[req.user.sub,x,y,itemKey]);
    await c.execute('DELETE FROM world_removed WHERE user_id=? AND x=? AND y=?',[req.user.sub,x,y]);
    await c.execute('UPDATE inventory SET quantity=quantity-1 WHERE user_id=? AND item_key=?',[req.user.sub,itemKey]);
    await c.commit();res.json({success:true,x,y,itemKey});
  } catch(e){await c.rollback();throw e;} finally{c.release();}
}));

app.get('/api/game/progress',auth,asyncRoute(async(req,res)=>{
  const [d]=await pool.execute('SELECT quest_key FROM npc_quests_done WHERE user_id=?',[req.user.sub]);
  const [r]=await pool.execute('SELECT recipe_key FROM user_recipes WHERE user_id=?',[req.user.sub]);
  res.json({done:d.map(v=>v.quest_key),recipes:r.map(v=>v.recipe_key)});
}));
app.post('/api/game/craft',auth,asyncRoute(async(req,res)=>{
  const ing={};
  for(const [k,v] of Object.entries(req.body.ingredients||{})){const n=Math.floor(Number(v));if(n>0&&n<=64&&k.length<64)ing[k]=n;}
  const rec=matchRecipe(ing);
  if(!rec) return res.status(400).json({error:'Nic z tego nie wyszło… spróbuj innej kombinacji.'});
  const c=await pool.getConnection();
  try {
    await c.beginTransaction();
    for(const [k,n] of Object.entries(rec.in)){
      const [i]=await c.execute('SELECT quantity FROM inventory WHERE user_id=? AND item_key=? FOR UPDATE',[req.user.sub,k]);
      if(!i[0]||i[0].quantity<n){await c.rollback();return res.status(400).json({error:'Brakuje składników.'});}
      await c.execute('UPDATE inventory SET quantity=quantity-? WHERE user_id=? AND item_key=?',[n,req.user.sub,k]);
    }
    await grant(c,req.user.sub,rec.out[0],rec.out[1]);
    const [ins]=await c.execute('INSERT IGNORE INTO user_recipes(user_id,recipe_key) VALUES(?,?)',[req.user.sub,rec.key]);
    const discovered=ins.affectedRows>0;
    await addXp(c,req.user.sub,discovered?25:3);
    await c.commit(); res.json({success:true,recipe:rec.key,name:ITEMS[rec.out[0]][0],discovered});
  } catch(e){await c.rollback();throw e;} finally{c.release();}
}));
app.post('/api/game/quest/turnin',auth,asyncRoute(async(req,res)=>{
  const q=QUESTS.find(v=>v.key===req.body.key);
  if(!q) return res.status(404).json({error:'Nie ma takiego zadania.'});
  const c=await pool.getConnection();
  try {
    await c.beginTransaction();
    const [d]=await c.execute('SELECT quest_key FROM npc_quests_done WHERE user_id=? FOR UPDATE',[req.user.sub]);
    const done=d.map(v=>v.quest_key);
    if(done.includes(q.key)){await c.rollback();return res.status(409).json({error:'To zadanie jest już ukończone.'});}
    if(q.after&&!done.includes(q.after)){await c.rollback();return res.status(400).json({error:'Najpierw ukończ poprzednie zadanie.'});}
    for(const [k,n] of Object.entries(q.need)){
      const [i]=await c.execute('SELECT quantity FROM inventory WHERE user_id=? AND item_key=? FOR UPDATE',[req.user.sub,k]);
      if(!i[0]||i[0].quantity<n){await c.rollback();return res.status(400).json({error:'Brakuje przedmiotów.'});}
    }
    for(const [k,n] of Object.entries(q.need)) await c.execute('UPDATE inventory SET quantity=quantity-? WHERE user_id=? AND item_key=?',[n,req.user.sub,k]);
    await c.execute('INSERT INTO npc_quests_done(user_id,quest_key) VALUES(?,?)',[req.user.sub,q.key]);
    await c.execute('UPDATE users SET mcoins=mcoins+? WHERE id=?',[q.reward.mcoins,req.user.sub]);
    await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,q.reward.mcoins,'Zadanie: '+q.title]);
    await addXp(c,req.user.sub,q.reward.xp);
    for(const r of q.reward.recipes) await c.execute('INSERT IGNORE INTO user_recipes(user_id,recipe_key) VALUES(?,?)',[req.user.sub,r]);
    await c.commit(); res.json({success:true,reward:q.reward});
  } catch(e){await c.rollback();throw e;} finally{c.release();}
}));
app.get('/api/game/overview',auth,asyncRoute(async(req,res)=>{
  const u=await getUser(req.user.sub);if(!u)return res.status(404).json({error:'Konto nie istnieje.'});
  const [visitQuest]=await pool.execute('SELECT id FROM quests WHERE quest_key=?',['daily-visit']);
  if(visitQuest[0]) await pool.execute('INSERT INTO user_quests(user_id,quest_id,progress) VALUES(?,?,1) ON DUPLICATE KEY UPDATE progress=GREATEST(progress,1)',[u.id,visitQuest[0].id]);
  const [inventory]=await pool.execute('SELECT item_key AS itemKey,item_name AS itemName,rarity,quantity FROM inventory WHERE user_id=? AND quantity>0 ORDER BY id',[u.id]);
  const [quests]=await pool.execute(`SELECT q.quest_key AS id,q.title,q.description,q.reward,
    COALESCE(p.progress,0) AS progress,q.target,
    COALESCE(p.claimed,0) AS claimed
    FROM quests q LEFT JOIN user_quests p ON p.quest_id=q.id AND p.user_id=? WHERE q.active=1 ORDER BY q.sort_order,q.id`,[u.id]);
  const [products]=await pool.execute('SELECT id,product_key AS productKey,name,description,price,rarity,item_key AS itemKey FROM shop_products WHERE active=1 ORDER BY sort_order,id');
  res.json({user:publicUser(u),inventory,quests:quests.map(q=>({...q,total:q.target,done:q.progress>=q.target,claimed:Boolean(q.claimed)})),products});
}));

app.put('/api/game/position',auth,asyncRoute(async(req,res)=>{
  const x=Math.max(0,Math.min(9999,Math.floor(Number(req.body.x)))), y=Math.max(0,Math.min(9999,Math.floor(Number(req.body.y))));
  if(!Number.isFinite(x)||!Number.isFinite(y))return res.status(400).json({error:'Nieprawidłowa pozycja.'});
  const [old]=await pool.execute('SELECT position_x,position_y FROM users WHERE id=?',[req.user.sub]);
  if(!old[0])return res.status(404).json({error:'Konto nie istnieje.'});
  await pool.execute('UPDATE users SET position_x=?,position_y=? WHERE id=?',[x,y,req.user.sub]);
  try { const distance=Math.abs(x-Number(old[0].position_x))+Math.abs(y-Number(old[0].position_y)); const [q]=await pool.execute('SELECT id,target FROM quests WHERE quest_key=?',['first-steps']); if(q[0]&&distance>0) await pool.execute('INSERT INTO user_quests(user_id,quest_id,progress) VALUES(?,?,LEAST(?,?)) ON DUPLICATE KEY UPDATE progress=LEAST(?,progress+?)',[req.user.sub,q[0].id,distance,q[0].target,q[0].target,distance]); } catch(e) { console.error('Nie udało się zaktualizować postępu chodzenia:',e.message); }
  res.json({success:true,x,y});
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
    await c.execute('INSERT INTO inventory(user_id,item_key,item_name,rarity,quantity) VALUES(?,?,?,?,1) ON DUPLICATE KEY UPDATE quantity=quantity+1',[req.user.sub,p[0].item_key,p[0].name,p[0].rarity]);
    await c.execute('INSERT INTO coin_transactions(user_id,amount,reason) VALUES(?,?,?)',[req.user.sub,-p[0].price,'Zakup: '+p[0].name]);
    await c.commit();res.json({success:true,message:'Zakupiono '+p[0].name});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}));

app.get('/api/wallet/history',auth,asyncRoute(async(req,res)=>{
  const [rows]=await pool.execute('SELECT amount,reason,created_at AS createdAt FROM coin_transactions WHERE user_id=? ORDER BY id DESC LIMIT 30',[req.user.sub]);res.json({transactions:rows});
}));
app.use((err,_req,res,_next)=>{console.error(err);res.status(500).json({error:'Wyst¹pi³ b³¹d serwera.'});});
app.listen(PORT,()=>console.log('MineStars API dzia³a na porcie '+PORT));