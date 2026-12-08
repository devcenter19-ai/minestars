import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { drawScene } from './draw.js';
import { NPCS, QUESTS, RECIPES, ITEMS, SIZE, tileAt, resourceAt, hash, matchRecipe, CHESTS, BUILDINGS, MOB_TYPES, MOB_SPAWNS, WEAPON_DAMAGE, isMine, zoneAt, boundsFor, MINE_SPAWN, MINE_EXIT, MINE_RETURN, MINE_STRUCT, mineDoor, buildingAt, buildingDoor, PLACES, VILLAGES, isInterior, interiorAt, interiorSpawn, interiorExit, interiorNpcSpot, mineLevelAt } from './shared/game.js';
import { SkinViewer, IdleAnimation } from 'skinview3d';
import { Activity, Apple, Backpack, Check, ChevronRight, Coins, Compass, Crown, Gem, Heart, Home, LockKeyhole, LogOut, Mail, Map, Package, Pickaxe, ScrollText, Settings, Shield, ShoppingBag, Sparkles, Swords, UserRound, Utensils, Zap, Maximize2, Minimize2, ArrowUp, ArrowRight, HardHat, Shirt, Sword, Footprints, DoorOpen, Skull, Users, Crosshair, Flame } from 'lucide-react';

type User={id:number;email:string;minecraftUsername:string|null;mcoins:number;level:number;experience:number;health:number;hunger:number;energy:number;x:number;y:number};
type Item={itemKey:string;itemName:string;rarity:string;quantity:number};
type Quest={id:string;title:string;description:string;reward:number;progress:number;total:number;done:boolean;claimed:boolean};
type Product={id:number;productKey:string;name:string;description:string;price:number;rarity:string;itemKey:string};
type Overview={user:User;inventory:Item[];quests:Quest[];products:Product[]};
type Wallet={livicoins:number;capes:string[];cape:string|null;emailVerified?:boolean;email?:string;stock?:number};
type Tab='world'|'profile'|'quests'|'shop'|'settings';


type Building=typeof BUILDINGS[number];
type MobState={id:string;type:string;name:string;x:number;y:number;sx:number;sy:number;hp:number;maxHp:number;dmg:number;speed:number;xp:number;alive:boolean;respawn:number;nextAttack:number;hit:number;dirX:number;dirY:number};
type PlayerMarker={id:number;x:number;y:number;zone:string;username:string|null;level:number};
type FloatEffect={x:number;y:number;text:string;color:string;born:number;kind?:string};
const spawnMob=(s:any):MobState=>{
 const d=(MOB_TYPES as any)[s.type]||(MOB_TYPES as any).zombie;
 return{id:s.id,type:s.type,name:d.name,x:s.x,y:s.y,sx:s.x,sy:s.y,hp:d.hp,maxHp:d.hp,dmg:d.dmg,speed:d.speed,xp:d.xp,alive:true,respawn:0,nextAttack:0,hit:0,dirX:0,dirY:1};
};
const API=import.meta.env.VITE_API_URL||'';
async function api<T=any>(path:string,token?:string,options:RequestInit={}):Promise<T>{
 const res=await fetch(API+'/api'+path,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...options.headers}});
 const data=await res.json().catch(()=>({}));
 if(!res.ok)throw new Error(data.error||'Wystąpił błąd.');
 return data as T;
}
function Skin({nick}:{nick:string}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{if(!ref.current)return;const viewer=new SkinViewer({canvas:ref.current,width:300,height:330,skin:'https://minotar.net/skin/'+encodeURIComponent(nick)});viewer.controls.enableRotate=true;viewer.controls.enableZoom=false;viewer.animation=new IdleAnimation();viewer.camera.position.set(28,18,38);return()=>viewer.dispose()},[nick]);
 return <canvas ref={ref} className="skin-view"/>;
}
function Auth({onLogin}:{onLogin:(token:string)=>void}){
 const [mode,setMode]=useState<'login'|'register'>('login'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError('');try{const d=await api<{token:string}>('/auth/'+mode,undefined,{method:'POST',body:JSON.stringify({email,password})});onLogin(d.token)}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 return <main className="auth"><div className="auth-card"><div className="logo"><span className="logo-icon"><Sparkles/></span> MINE<span>STARS</span></div><div className="eyebrow">TWOJA PRZYGODA ZACZYNA SIĘ TUTAJ</div><h1>{mode==='login'?'Witaj ponownie':'Stwórz konto'}</h1><p>Zaloguj się, wejdź do świata i rozwijaj swoją postać.</p><form onSubmit={submit}><label>E-mail<div className="field"><Mail/><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="ty@example.com"/></div></label><label>Hasło<div className="field"><LockKeyhole/><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} placeholder="Minimum 8 znaków"/></div></label>{error&&<div className="error">{error}</div>}<button className="primary wide" disabled={busy}>{busy?'Ładowanie…':mode==='login'?'Zaloguj się':'Utwórz konto'}<ChevronRight/></button></form><div className="switch">{mode==='login'?'Nie masz konta?':'Masz już konto?'} <button onClick={()=>{setMode(mode==='login'?'register':'login');setError('')}}>{mode==='login'?'Zarejestruj się':'Zaloguj się'}</button></div><small>Bezpieczne logowanie • MineStars RPG</small></div></main>;
}

const TEXTURE_BASE='http://15.235.126.124:5173/textures/';
const TEXTURE_BY_KEY:Record<string,string>={
 'block-dirt':'dirt','block-stone':'stone','block-wood':'oak_planks',
 dirt:'dirt',grass:'grass_block_top',grass_block:'grass_block_top',stone:'stone',
 cobblestone:'cobblestone',wood:'oak_planks',planks:'oak_planks',oak_log:'oak_log',
 oak_planks:'oak_planks',leaves:'oak_leaves',sand:'sand',gravel:'gravel',
 coal_ore:'coal_ore',iron_ore:'iron_ore',gold_ore:'gold_ore',diamond_ore:'diamond_ore',
 diamond:'diamond',iron_ingot:'iron_ingot',gold_ingot:'gold_ingot',stick:'stick',
 apple:'apple',bread:'bread',torch:'torch',chest:'chest',crafting_table:'crafting_table',
 wooden_pickaxe:'wooden_pickaxe',stone_pickaxe:'stone_pickaxe',iron_pickaxe:'iron_pickaxe',
 diamond_pickaxe:'diamond_pickaxe',wooden_sword:'wooden_sword',stone_sword:'stone_sword',
 iron_sword:'iron_sword',diamond_sword:'diamond_sword',oak_leaves:'oak_leaves',bone:'bone',string:'string',gunpowder:'gunpowder',slime_ball:'slime_ball',rotten_flesh:'rotten_flesh',leather:'leather',emerald:'emerald',golden_apple:'golden_apple',arrow:'arrow',wheat:'wheat',recipe_book:'book',map:'map',ender_pearl:'ender_pearl',potion_heal:'potion_bottle_drinkable',potion_speed:'potion_bottle_drinkable',alchemy_table:'crafting_table',flower:'poppy'
};
const textureCache:Record<string,HTMLImageElement>={};
function textureName(key:string,name=''){
 const k=key.toLowerCase().replace(/^item-/,'').replace(/^block-/,'');
 const n=name.toLowerCase();
 return TEXTURE_BY_KEY[key]||TEXTURE_BY_KEY[k]||
  (n.includes('ziem')?'dirt':n.includes('kamie')?'stone':n.includes('drew')?'oak_planks':
   n.includes('diament')?'diamond':n.includes('żelaz')?'iron_ingot':n.includes('złot')?'gold_ingot':
   n.includes('jabł')?'apple':n.includes('chleb')?'bread':n.includes('piask')?'sand':
   n.includes('węg')?'coal_ore':n.includes('pochod')?'torch':'stone');
}
function textureImage(name:string){
 const key='block:'+name;
 if(!textureCache[key]){const img=new Image();img.decoding='async';img.src=TEXTURE_BASE+name+'.png';textureCache[key]=img;}
 return textureCache[key];
}
function skinImage(nick:string){
 const key='skin:'+nick;
 if(!textureCache[key]){const img=new Image();img.src='https://minotar.net/skin/'+encodeURIComponent(nick);textureCache[key]=img;}
 return textureCache[key];
}
function TextureIcon({itemKey,itemName,size=32}:{itemKey:string;itemName?:string;size?:number}){
 const [failed,setFailed]=useState(false),texture=textureName(itemKey,itemName);
 return <span className={'mc-item-texture'+(itemKey==='potion_heal'?' potion-heal':itemKey==='potion_speed'?' potion-speed':'')} style={{width:size,height:size}} data-fallback={(itemName||itemKey).slice(0,1).toUpperCase()}>
  {!failed&&<img src={TEXTURE_BASE+texture+'.png'} alt={itemName||itemKey} onError={()=>setFailed(true)} draggable={false}/>}
 </span>;
}

type WorldBlock={x:number;y:number;blockKey:string};
const BLOCKS=[{key:'block-dirt',name:'Ziemia',texture:'dirt'},{key:'block-stone',name:'Kamień',texture:'stone'},{key:'block-wood',name:'Deski dębowe',texture:'oak_planks'}];
const CAPE_FILE:Record<string,string>={home:'pele_home'};
function capeImage(key:string){const k='cape:'+key;if(!textureCache[k]){const img=new Image();img.src=TEXTURE_BASE+(CAPE_FILE[key]||key)+'.png';textureCache[k]=img}return textureCache[k]}
function drawAvatar(g:CanvasRenderingContext2D,c:HTMLCanvasElement,skin:HTMLImageElement,cape:HTMLImageElement|null,t:number){
  g.clearRect(0,0,c.width,c.height);g.imageSmoothingEnabled=false;
  g.save();g.translate(c.width/2,c.height-18);const s=1.7;g.scale(s,s);
  const part=(sx:number,sy:number,sw:number,sh:number,dx:number,dy:number,dw:number,dh:number,flip=false)=>{if(flip){g.save();g.translate(Math.round(dx+dw),Math.round(dy));g.scale(-1,1);g.drawImage(skin,sx,sy,sw,sh,0,0,dw,dh);g.restore()}else g.drawImage(skin,sx,sy,sw,sh,Math.round(dx),Math.round(dy),dw,dh)};
  g.fillStyle='#0004';g.beginPath();g.ellipse(0,0,17,6,0,0,7);g.fill();
  if(!skin.complete||!skin.naturalWidth){g.fillStyle='#3a3a8f';g.fillRect(-9,-9,18,9);g.fillStyle='#2a9db8';g.fillRect(-10,-23,20,14);g.fillStyle='#c48a62';g.fillRect(-16,-55,32,32);g.restore();return}
  const modern=skin.naturalHeight>=64;
  part(4,20,4,12,-9,-9,9,9);modern?part(20,52,4,12,0,-9,9,9):part(4,20,4,12,0,-9,9,9,true);
  part(20,20,8,12,-10,-23,20,14);if(modern)part(20,36,8,12,-10,-23,20,14);
  part(44,20,4,12,-17,-23,7,13);modern?part(36,52,4,12,10,-23,7,13):part(44,20,4,12,10,-23,7,13,true);
  part(8,8,8,8,-16,-55,32,32);part(40,8,8,8,-16,-55,32,32);
  g.restore();
}
function InvAvatar({nick,cape}:{nick:string|null;cape:string|null}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const c=ref.current,g=c?.getContext('2d');if(!c||!g)return;let raf=0;
    const frame=(t:number)=>{drawAvatar(g,c,skinImage(nick||'Steve'),cape?capeImage(cape):null,t);raf=requestAnimationFrame(frame)};
    raf=requestAnimationFrame(frame);return()=>cancelAnimationFrame(raf);
  },[nick,cape]);
  return <div className="inv-avatar"><canvas ref={ref} width={110} height={170}/></div>;
}
const PantsIcon=()=><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M6 3h12l1 18h-5l-2-10-2 10H5z"/><path d="M6 7h12"/></svg>;
function Inventory({nick,cape,inventory,hotbar,selected,onSelect,onAssign,recipes,onCraft,onClose}:{nick:string|null;cape:string|null;inventory:Item[];hotbar:(string|null)[];selected:number;onSelect:(i:number)=>void;onAssign:(key:string,slot:number)=>void;recipes:string[];onCraft:(ing:Record<string,number>)=>Promise<string>;onClose:()=>void}){
 const [picked,setPicked]=useState<string|null>(null),[bookOpen,setBookOpen]=useState(false),[grid,setGrid]=useState<({k:string;n:number}|null)[]>([null,null,null,null]),[note,setNote]=useState('');
 const count=(key:string|null)=>key?inventory.find(i=>i.itemKey===key)?.quantity||0:0;
 const nm=(k:string)=>ITEMS[k]?.[0]||inventory.find(i=>i.itemKey===k)?.itemName||k;
 const slots=Math.max(27,Math.ceil(inventory.length/9)*9);
 const ing:Record<string,number>={};grid.forEach(g=>{if(g)ing[g.k]=(ing[g.k]||0)+g.n});
 const match=matchRecipe(ing),known=!!match&&recipes.includes(match.key),has=Object.keys(ing).length>0;
 const putCraft=(i:number)=>{const g=grid[i],n=[...grid];if(!picked){if(g){n[i]=null;setGrid(n)}return}if(g&&g.k!==picked)return;if(grid.reduce((a,x)=>a+(x&&x.k===picked?x.n:0),0)>=count(picked))return;n[i]={k:picked,n:(g?.n||0)+1};setGrid(n)};
 const doCraft=async()=>{if(!has)return;setNote(await onCraft(ing));setGrid([null,null,null,null])};
 const Eq=({icon,label}:{icon:React.ReactNode;label:string})=><div className="inv-slot" title={label}>{icon}</div>;
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={e=>e.stopPropagation()}>
  <div className="inv-head"><div><small>POSTAĆ / PRZEDMIOTY</small><h2>Ekwipunek</h2></div><button onClick={onClose} aria-label="Zamknij">×</button></div>
  <div className="inv-top">
   <div className="inv-equip">
    <div className="inv-col"><Eq icon={<HardHat/>} label="Hełm"/><Eq icon={<Shirt/>} label="Napierśnik"/><Eq icon={<PantsIcon/>} label="Spodnie"/></div>
    <InvAvatar nick={nick} cape={cape}/>
    <div className="inv-col"><Eq icon={<Sword/>} label="Broń"/><Eq icon={<Shield/>} label="Druga ręka"/><Eq icon={<Footprints/>} label="Buty"/></div>
   </div>
   <div className="inv-craft"><h3>Crafting</h3><div className="inv-craft-row"><div className="inv-craft-grid">{grid.map((g,i)=><button key={i} className="inv-slot" onClick={()=>putCraft(i)}>{g&&<TextureIcon itemKey={g.k} itemName={nm(g.k)} size={26}/>}{g&&<span className="qty">{g.n}</span>}</button>)}</div><ArrowRight className="inv-arrow"/><button className={'inv-slot result '+(has?'ready':'')} onClick={doCraft} title="Wytwórz">{has&&(known&&match?<TextureIcon itemKey={match.out[0]} itemName={nm(match.out[0])} size={28}/>:<b className="qmark">?</b>)}{known&&match&&<span className="qty">{match.out[1]}</span>}</button></div></div>
  </div>
  <div className="inv-grid">{Array.from({length:slots},(_,i)=>{const it=inventory[i];return it?<button key={i} className={'inv-slot has '+it.rarity+(picked===it.itemKey?' chosen':'')} title={it.itemName} onClick={()=>{if(it.itemKey==='recipe_book'){setBookOpen(v=>!v);return}setPicked(picked===it.itemKey?null:it.itemKey)}}><TextureIcon itemKey={it.itemKey} itemName={it.itemName} size={30}/><span className="qty">{it.quantity}</span></button>:<div key={i} className="inv-slot"/>})}</div>
  <div className="inv-grid inv-hotbar">{hotbar.map((k0,i)=>{const key=k0&&count(k0)>0?k0:null;return <button key={i} className={'inv-slot '+(selected===i?'chosen':'')} title={key?nm(key):'Pusty slot'} onClick={()=>{if(picked){onAssign(picked,i);setPicked(null)}else onSelect(i)}}>{key&&<TextureIcon itemKey={key} itemName={nm(key)} size={30}/>}{key&&<span className="qty">{count(key)}</span>}<small className="num">{i+1}</small></button>})}</div>
  {note&&<div className="inv-note">{note}</div>}
  {count('recipe_book')>0&&bookOpen&&<div className="inv-recipes"><b>KSIĘGA RECEPTUR {recipes.length}/{RECIPES.length}</b>{recipes.length?RECIPES.filter(r=>recipes.includes(r.key)).map(r=><span key={r.key}>{nm(r.out[0])} ← {Object.entries(r.in).map(([k,v])=>v+'× '+nm(k)).join(' + ')}</span>):<span>Brak receptur. Eksperymentuj w craftingu lub pogadaj z mieszkańcami.</span>}</div>}
  <div className="inv-foot"><span>Kliknij przedmiot, potem slot paska lub craftingu. Kliknij pole wyniku, by wytworzyć.</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
 </div></div>;
}
const NPC_SHOP_UI:{key:string;price:number}[]=[{key:'potion_heal',price:40},{key:'potion_speed',price:55}];
function NpcDialog({npc,inventory,done,recipes,onTurn,onBuy,onClose}:{npc:typeof NPCS[number];inventory:Item[];done:string[];recipes:string[];onTurn:(k:string)=>Promise<string>;onBuy:(k:string)=>Promise<string>;onClose:()=>void}){
 const [note,setNote]=useState('');
 const have=(k:string)=>inventory.find(i=>i.itemKey===k)?.quantity||0;
 const list=QUESTS.filter(q=>q.npc===npc.id&&(!q.after||done.includes(q.after)));
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv npc" onClick={e=>e.stopPropagation()}>
  <div className="inv-head"><div><small>MIESZKANIEC</small><h2>{npc.name}</h2></div><button onClick={onClose}>×</button></div>
  <p className="npc-say">„{npc.say}”</p>
  {list.map(q=>{const d=done.includes(q.key),ok=Object.entries(q.need).every(([k,n])=>have(k)>=n);return <div className={'npc-q'+(d?' done':'')} key={q.key}><b>{q.title}</b><p>{q.text}</p><ul>{Object.entries(q.need).map(([k,n])=><li key={k} className={have(k)>=n?'ok':''}>{ITEMS[k]?.[0]||k}: {Math.min(have(k),n)}/{n}</li>)}</ul><div className="npc-rew">+{q.reward.xp} XP · {q.reward.mcoins} MCOIN{q.reward.recipes.length?' · nowa receptura':''}</div>{d?<span className="npc-done">✔ Ukończone</span>:<button className="inv-close" disabled={!ok} onClick={async()=>setNote(await onTurn(q.key))}>ODDAJ</button>}</div>})}
  {npc.id==='joniczka'&&<div className="npc-q"><b>Sklep z miksturami</b><p>Mikstury kupisz po poznaniu receptury (wykonuj moje zadania).</p>{NPC_SHOP_UI.map(s=>{const known=recipes.includes(s.key);return <div key={s.key} className="loot-line"><TextureIcon itemKey={s.key} itemName={ITEMS[s.key]?.[0]} size={30}/><b>{ITEMS[s.key]?.[0]||s.key}</b><span>{s.price} MCOIN</span><button className="inv-close" disabled={!known} onClick={async()=>setNote(await onBuy(s.key))}>{known?'KUP':'🔒'}</button></div>})}</div>}
   {!list.length&&npc.id!=='joniczka'&&<p>Nie mam teraz dla Ciebie zadań. Pogadaj z innymi mieszkańcami!</p>}
  {note&&<div className="inv-note">{note}</div>}
 </div></div>;
}
type ChestSlot={slot:number;itemKey:string;itemName:string;rarity:string;quantity:number}|null;
function ChestModal({name,slots,onDeposit,onWithdraw,onClose,note}:{name:string;slots:ChestSlot[];onDeposit:()=>void;onWithdraw:(slot:number,qty:number)=>void;onClose:()=>void;note:string}){
  return <div className="mmo-modal-bg" onClick={onClose}><div className="inv chest-modal" onClick={e=>e.stopPropagation()}>
   <div className="inv-head"><div><small>SKRZYNIA 3×9</small><h2>{name}</h2></div><button onClick={onClose}>×</button></div>
   <div className="chest-grid">{slots.map((s,i)=>s?<button key={i} className={'inv-slot has '+s.rarity} title={s.itemName} onClick={()=>onWithdraw(i,64)}><TextureIcon itemKey={s.itemKey} itemName={s.itemName} size={30}/><span className="qty">{s.quantity}</span></button>:<div key={i} className="inv-slot"/>)}</div>
   <p className="loot-empty">Klik na stos = wyjmij do ekwipunku.</p>
   {note&&<div className="inv-note">{note}</div>}
   <div className="inv-foot"><span>Maks. 64 sztuki na stos.</span><div className="chest-actions"><button className="inv-close" onClick={onDeposit}>WŁÓŻ Z EKWIPUNKU</button><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div></div>
  </div></div>;
}
const MAP_COLORS:Record<string,string>={grass:'#6fae3a',flower:'#7fbf45',path:'#c98f4e',water:'#4a3fd6',bank:'#5e9a3a',sand:'#dbd3a0',snow:'#eef3fb',savanna:'#c9b458',swamp:'#4f7a4a',cherry:'#e8a8c4',cave:'#55555b',house:'#7a4e26',farm:'#8a5a2a',mineentry:'#2b2118'};
function ProfileModal({user,wallet,onClose}:{user:User;wallet:Wallet;onClose:()=>void}){
  const nick=user.minecraftUsername;
  return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={e=>e.stopPropagation()}>
   <div className="inv-head"><div><small>TWOJA POSTAĆ</small><h2>{nick||'Wędrowiec'}</h2></div><button onClick={onClose}>×</button></div>
   <div className="profile-box"><InvAvatar nick={nick} cape={wallet.cape}/><div className="profile-stats">
    <span>Poziom: <b>{user.level}</b></span><span>XP: <b>{user.experience}</b></span><span>Zdrowie: <b>{user.health}%</b></span><span>Głód: <b>{user.hunger}%</b></span><span>Energia: <b>{user.energy}%</b></span>
    <span><Coins size={13}/> MCOIN: <b>{user.mcoins.toLocaleString('pl-PL')}</b></span>
    <span><img className="livi-ico" src={TEXTURE_BASE+'livi.png'} alt=""/> LiviCoin: <b>{wallet.livicoins}</b></span>
   </div></div>
   <div className="inv-foot"><span>{wallet.cape?"Noszona peleryna: Home":"Brak peleryny"}</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
  </div></div>;
}
function ShopModal({user,wallet,onExchange,onBuyCape,onSendCode,onVerify,onClose}:{user:User;wallet:Wallet;onExchange:(n:number)=>Promise<string>;onBuyCape:(c:string)=>Promise<string>;onSendCode:()=>Promise<string>;onVerify:(c:string)=>Promise<string>;onClose:()=>void}){
  const [n,setN]=useState(1),[note,setNote]=useState(''),[code,setCode]=useState('');
  const max=Math.floor(user.mcoins/1000),owned=wallet.capes.includes('home');
  return <div className="mmo-modal-bg" onClick={onClose}><div className="inv shop-modal" onClick={e=>e.stopPropagation()}>
   <div className="inv-head"><div><small>SKLEP</small><h2>Sklep LiviCoin</h2></div><button onClick={onClose}>×</button></div>
   <div className="shop-bal"><span><Coins size={14}/> {user.mcoins.toLocaleString('pl-PL')} MCOIN</span><span><img className="livi-ico" src={TEXTURE_BASE+'livi.png'} alt=""/> {wallet.livicoins} LiviCoin</span></div>
   <div className="npc-q"><b>Wymiana walut</b><p>1000 MCOIN = 1 LiviCoin</p>
    <div className="exch"><button className="inv-close" onClick={()=>setN(v=>Math.max(1,v-1))}>−</button><b>{n}</b><button className="inv-close" onClick={()=>setN(v=>Math.min(Math.max(1,max),v+1))}>+</button><span>= {(n*1000).toLocaleString('pl-PL')} MCOIN</span>
    <button className="inv-close" disabled={max<1||n>max} onClick={async()=>setNote(await onExchange(n))}>WYMIEŃ</button></div></div>
   {!wallet.emailVerified&&<div className="npc-q"><b>Potwierdź e-mail</b><p>Kod do peleryny wyślemy na {wallet.email}. Najpierw potwierdź, że to Twój adres.</p><div className="exch"><button className="inv-close" onClick={async()=>setNote(await onSendCode())}>WYŚLIJ KOD</button><input className="code-input" value={code} maxLength={6} inputMode="numeric" placeholder="000000" onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,''))}/><button className="inv-close" disabled={code.length!==6} onClick={async()=>{const m=await onVerify(code);setNote(m);setCode('')}}>POTWIERDŹ</button></div></div>}
   <div className="npc-q"><b>Peleryna Home</b><p>Prawdziwa peleryna Minecraft. Po zakupie odbierzesz ją na minecraft.net, a noszona będzie widoczna na Twojej postaci.</p>
    <div className="loot-line"><img className="cape-img" src={TEXTURE_BASE+'pele_home.png'} alt="Peleryna Home"/><b>Peleryna Home</b><span><img className="livi-ico" src={TEXTURE_BASE+'livi.png'} alt=""/> 50</span>
    <button className="inv-close" disabled={owned||wallet.livicoins<50||!wallet.emailVerified||wallet.stock===0} onClick={async()=>setNote(await onBuyCape('home'))}>{owned?'ZAKUPIONA':wallet.stock===0?'BRAK':'KUP'}</button></div></div>
   {note&&<div className="inv-note">{note}</div>}
   <div className="inv-foot"><span>Po zakupie odbierz pelerynę na minecraft.net.</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
  </div></div>;
}
function WorldMap({px,py,onClose}:{px:number;py:number;onClose:()=>void}){
  const ref=useRef<HTMLCanvasElement>(null);
  const R=124,S=2,cx=Math.round(px),cy=Math.round(py),mine=isMine(px,py);
  useEffect(()=>{
    const c=ref.current,g=c?.getContext('2d');if(!c||!g||mine)return;
    const n=R*2+1;c.width=n*S;c.height=n*S;
    g.fillStyle='#0b100d';g.fillRect(0,0,c.width,c.height);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const wx=cx-R+i,wy=cy-R+j;
      if(wx<0||wy<0||wx>=SIZE||wy>=SIZE)continue;
      g.fillStyle=MAP_COLORS[tileAt(wx,wy)]||'#6fae3a';g.fillRect(i*S,j*S,S,S);
    }
    g.font='bold 11px sans-serif';g.textAlign='center';
    const mark=(x:number,y:number,name:string,color:string)=>{
      const sx=(x-(cx-R))*S,sy=(y-(cy-R))*S;if(sx<0||sy<0||sx>c.width||sy>c.height)return;
      g.fillStyle='#000a';g.fillRect(sx-4,sy-4,8,8);g.fillStyle=color;g.fillRect(sx-3,sy-3,6,6);
      const w=g.measureText(name).width;g.fillStyle='#000b';g.fillRect(sx-w/2-3,sy-22,w+6,14);g.fillStyle='#fff';g.fillText(name,sx,sy-11);
    };
    VILLAGES.forEach(v=>mark(v.x,v.y,v.name,v.color));
    PLACES.forEach(p=>mark(p.x,p.y,p.name,p.color));
    const sx=R*S,sy=R*S;g.fillStyle='#fff';g.beginPath();g.arc(sx,sy,6,0,7);g.fill();g.fillStyle='#e03a3a';g.beginPath();g.arc(sx,sy,4,0,7);g.fill();
    g.strokeStyle='#ffffff55';g.strokeRect(0.5,0.5,c.width-1,c.height-1);
  },[cx,cy,mine]);
  return <div className="mmo-modal-bg" onClick={onClose}><div className="inv map-modal" onClick={e=>e.stopPropagation()}>
   <div className="inv-head"><div><small>MAPA ŚWIATA • PROMIEŃ 124</small><h2>Mapa okolicy</h2></div><button onClick={onClose}>×</button></div>
   {mine?<p className="loot-empty">W kopalni mapa nie działa. Wyjdź na powierzchnię.</p>:<div className="map-wrap"><canvas ref={ref} className="map-canvas"/></div>}
   <div className="inv-foot"><span>Czerwona kropka = Ty. X: {cx} Y: {cy}</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
  </div></div>;
}
const SPAWN={x:12,y:14};
function startPos(u:{x:number;y:number}){
 const x=Number(u.x),y=Number(u.y);
 if(!Number.isFinite(x)||!Number.isFinite(y))return {...SPAWN};
 if(isInterior(x,y)){const t=tileAt(Math.round(x),Math.round(y));return t==='intwall'?{...SPAWN}:{x,y}}if(isMine(x,y)){const t=tileAt(Math.round(x),Math.round(y));return t==='minewall'?{...MINE_SPAWN}:{x,y}}
 if(x<2||y<2||x>SIZE-3||y>SIZE-3)return {...SPAWN};
 const t=tileAt(Math.round(x),Math.round(y));return t==='water'||t==='bank'||t==='house'||t==='mineentry'||!!resourceAt(Math.round(x),Math.round(y))?{...SPAWN}:{x,y}
}
function World({user,token,inventory,onMove,onRefresh,onLogout}:{user:User;token:string;inventory:Item[];onMove:(x:number,y:number)=>void;onRefresh:()=>void;onLogout:()=>void}){
 const initial=startPos(user);
 const canvas=useRef<HTMLCanvasElement>(null),pos=useRef(initial),joy=useRef({x:0,y:0}),keys=useRef<Record<string,boolean>>({}),direction=useRef({x:0,y:1});
 const [coords,setCoords]=useState(initial),[blocks,setBlocks]=useState<WorldBlock[]>([]),[removed,setRemoved]=useState<{x:number;y:number}[]>([]);
 const [selected,setSelected]=useState(0),[bagOpen,setBagOpen]=useState(false);
 const [target,setTarget]=useState<{x:number;y:number}|null>(null),[hint,setHint]=useState(''),[joyVisual,setJoyVisual]=useState({x:0,y:0}),[fullscreen,setFullscreen]=useState(false);
 const [hotbar,setHotbar]=useState<(string|null)[]>(()=>{try{return JSON.parse(localStorage.getItem('ms_hotbar')||'null')||['block-dirt','block-stone','block-wood',null,null,null,null,null,null]}catch{return ['block-dirt','block-stone','block-wood',null,null,null,null,null,null]}});
 const [done,setDone]=useState<string[]>([]),[recipes,setRecipes]=useState<string[]>([]),[npc,setNpc]=useState<typeof NPCS[number]|null>(null);
 const [openedChests,setOpenedChests]=useState<string[]>([]),[building,setBuilding]=useState<Building|null>(null),[chestSlots,setChestSlots]=useState<ChestSlot[]>([]),[chestName,setChestName]=useState(''),[chestId,setChestId]=useState<string|null>(null),[chestNote,setChestNote]=useState(''),[mapOpen,setMapOpen]=useState(false),[profileOpen,setProfileOpen]=useState(false),[shopOpen,setShopOpen]=useState(false),[wallet,setWallet]=useState<Wallet>({livicoins:0,capes:[],cape:null}),[mapUnlocked,setMapUnlocked]=useState(false);
 const [hp,setHp]=useState(Math.max(1,user.health||100)),[online,setOnline]=useState<PlayerMarker[]>([]),[dead,setDead]=useState(false),[hurt,setHurt]=useState(0);
 const hpRef=useRef(hp),onlineRef=useRef<PlayerMarker[]>([]),openedRef=useRef<string[]>([]),mobsRef=useRef<MobState[]>(MOB_SPAWNS.map(spawnMob)),effectsRef=useRef<FloatEffect[]>([]);
 const walletRef=useRef<Wallet>({livicoins:0,capes:[],cape:null}),lightRef=useRef(1.5),swingRef=useRef(0),hurtRef=useRef(0),lastAttack=useRef(0),deadRef=useRef(false),lastSave=useRef(0),lastHud=useRef(0),lastHpSync=useRef(0),lastRegen=useRef(0),lastPresence=useRef(0);
 const pointer=useRef<{point:{x:number;y:number};timer:number|null;mined:boolean;mode:'mine'|'interact'|'npc'|'mob'}|null>(null);
 walletRef.current=wallet;hpRef.current=hp; onlineRef.current=online; openedRef.current=openedChests;
 useEffect(()=>{api<{blocks:WorldBlock[];removed:{x:number;y:number}[]}>('/game/world',token).then(d=>{setBlocks(d.blocks);setRemoved(d.removed)}).catch(()=>{})},[token]);
 const loadWallet=()=>api<any>('/game/wallet',token).then(d=>setWallet({livicoins:d.livicoins,capes:d.capes,cape:d.cape,emailVerified:d.emailVerified,email:d.email,stock:d.stock})).catch(()=>{});useEffect(()=>{loadWallet()},[token]);const sendCode=async()=>{try{const r=await api<any>('/game/email/send-code',token,{method:'POST'});if(r.already){setWallet(w=>({...w,emailVerified:true}));return 'E-mail jest już potwierdzony.'}return r.message}catch(e){return (e as Error).message}};const verifyCode=async(code:string)=>{try{await api<any>('/game/email/verify',token,{method:'POST',body:JSON.stringify({code})});setWallet(w=>({...w,emailVerified:true}));return 'E-mail potwierdzony! Możesz kupić pelerynę.'}catch(e){return (e as Error).message}};const exchange=async(n:number)=>{try{const r=await api<any>('/game/livicoin/exchange',token,{method:'POST',body:JSON.stringify({amount:n})});setWallet(w=>({...w,livicoins:r.livicoins}));onRefresh();return r.message}catch(e){return (e as Error).message}};const buyCape=async(c:string)=>{try{const r=await api<any>('/game/cape/buy',token,{method:'POST',body:JSON.stringify({cape:c})});setWallet(w=>({...w,livicoins:r.livicoins,capes:r.capes,cape:r.cape,stock:r.stock}));return r.message}catch(e){return (e as Error).message}};const equipCape=async(c:string|null)=>{try{const r=await api<any>('/game/cape/equip',token,{method:'POST',body:JSON.stringify({cape:c})});setWallet(w=>({...w,cape:r.cape}))}catch(e){setHint((e as Error).message)}};useEffect(()=>{localStorage.setItem('ms_hotbar',JSON.stringify(hotbar))},[hotbar]);
 useEffect(()=>{api<{done:string[];recipes:string[];chests?:string[];mapUnlocked?:boolean}>('/game/progress',token).then(d=>{setDone(d.done);setRecipes(d.recipes);setOpenedChests(d.chests||[]);setMapUnlocked(!!d.mapUnlocked)}).catch(()=>{})},[token]);
 useEffect(()=>{
  let alive=true;
  const tick=()=>{
   const p=pos.current;
   api('/game/presence',token,{method:'POST',body:JSON.stringify({x:p.x,y:p.y,zone:zoneAt(p.x,p.y)})}).catch(()=>{});
   api<{players:PlayerMarker[]}>('/game/players',token).then(d=>{if(alive)setOnline(d.players||[])}).catch(()=>{});
  };
  tick();const id=window.setInterval(tick,5000);
  return()=>{alive=false;clearInterval(id)};
 },[token]);
 const marksRef=useRef<Record<string,boolean>>({});
 useEffect(()=>{marksRef.current=Object.fromEntries(NPCS.map(n=>[n.id,QUESTS.some(q=>q.npc===n.id&&!done.includes(q.key)&&(!q.after||done.includes(q.after)))]))},[done]);
 const craft=async(ing:Record<string,number>)=>{try{const r=await api<any>('/game/craft',token,{method:'POST',body:JSON.stringify({ingredients:ing})});if(r.discovered)setRecipes(v=>[...v,r.recipe]);onRefresh();return r.discovered?'Odkryto recepturę: '+r.name+'! (+25 XP)':'Wytworzono: '+r.name}catch(e){return (e as Error).message}};
 const turnIn=async(key:string)=>{try{const r=await api<any>('/game/quest/turnin',token,{method:'POST',body:JSON.stringify({key})});setDone(v=>[...v,key]);if(r.mapUnlocked)setMapUnlocked(true);setRecipes(v=>[...new Set([...v,...r.reward.recipes])]);onRefresh();return 'Zadanie ukończone! +'+r.reward.xp+' XP, +'+r.reward.mcoins+' MCOIN'+(r.reward.recipes.length?' i nowa receptura!':'')}catch(e){return (e as Error).message}};
 const count=(key:string|null)=>key?inventory.find(i=>i.itemKey===key)?.quantity||0:0;
 const name=(key:string|null)=>inventory.find(i=>i.itemKey===key)?.itemName||BLOCKS.find(b=>b.key===key)?.name||'Pusty slot';
 const selectedKey=hotbar[selected]&&count(hotbar[selected])>0?hotbar[selected]:null;
 lightRef.current=blocks.some(b=>b.blockKey==='torch'&&Math.abs(b.x-pos.current.x)+Math.abs(b.y-pos.current.y)<=6)?5:2.5;/* połowa boku widocznego kwadratu: 1,5 → 3×3, 3 → 6×6 */const weaponDmg=(WEAPON_DAMAGE as any)[selectedKey||'fist']||1;
 const remSet=useMemo(()=>new Set(removed.map(b=>b.x+','+b.y)),[removed]);
 const resAt=(x:number,y:number)=>remSet.has(x+','+y)?null:resourceAt(x,y);
 const blocked=(x:number,y:number)=>{const t=tileAt(x,y);return t==='water'||t==='bank'||t==='house'||t==='minewall'||t==='mineentry'||t==='intwall'||(!!resAt(x,y)&&resAt(x,y)!=='flower')||blocks.some(b=>b.x===x&&b.y===y)||CHESTS.some((c:any)=>c.x===x&&c.y===y)||NPCS.some(n=>n.x===x&&n.y===y)};
 const mobBlocked=(x:number,y:number)=>{const rx=Math.round(x),ry=Math.round(y),t=tileAt(rx,ry);return t==='water'||t==='bank'||t==='house'||t==='minewall'||t==='mineentry'||t==='intwall'||!!resAt(rx,ry)||blocks.some(b=>b.x===rx&&b.y===ry)||CHESTS.some((c:any)=>c.x===rx&&c.y===ry)||NPCS.some(n=>n.x===rx&&n.y===ry)};
 const cellAt=(clientX:number,clientY:number)=>{const c=canvas.current;if(!c)return null;const r=c.getBoundingClientRect(),sx=(clientX-r.left)*c.width/r.width,sy=(clientY-r.top)*c.height/r.height,camX=(pos.current.x+.5)*32-c.width/2,camY=(pos.current.y+.5)*32-c.height/2;return{x:Math.floor((sx+camX)/32),y:Math.floor((sy+camY)/32)}};
 const addEffect=(x:number,y:number,text:string,color:string)=>effectsRef.current.push({x,y,text,color,born:performance.now()});
 const savePos=async(x:number,y:number)=>{pos.current={x,y};setCoords({x,y});onMove(x,y);try{await api('/game/position',token,{method:'PUT',body:JSON.stringify({x,y})})}catch{}};
 const syncHp=(value:number)=>{const now=performance.now();if(now-lastHpSync.current>1400){lastHpSync.current=now;api('/game/player/state',token,{method:'PUT',body:JSON.stringify({health:value,hunger:user.hunger,energy:user.energy})}).catch(()=>{})}};
 const enterMine=()=>{if(isMine(pos.current.x,pos.current.y)){setHint('Już jesteś w kopalni');return}const d=mineDoor();if(Math.abs(pos.current.x-d.x)+Math.abs(pos.current.y-d.y)>7){setHint('Podejdź do wejścia kopalni');return}savePos(MINE_SPAWN.x,MINE_SPAWN.y);setTarget(null);setHint('Kopalnia: wchodzisz coraz głębiej. Uważaj na potwory i szukaj skrzyń!')};
 const exitMine=()=>{if(!isMine(pos.current.x,pos.current.y))return;savePos(MINE_RETURN.x,MINE_RETURN.y);setTarget(null);setHint('Wróciłeś do wioski.')};
 const openChest=async(ch:any)=>{try{const r=await api<{slots:ChestSlot[];name:string;seeded:boolean;mcoins:number;xp:number}>('/game/chest/get',token,{method:'POST',body:JSON.stringify({id:ch.id,px:pos.current.x,py:pos.current.y})});setChestId(ch.id);setChestName(r.name);setChestSlots(r.slots);setChestNote(r.seeded&&(r.mcoins||r.xp)?'+'+r.mcoins+' MCOIN, +'+r.xp+' XP':'');if(r.seeded)setOpenedChests(v=>v.includes(ch.id)?v:[...v,ch.id]);onRefresh()}catch(e){setHint((e as Error).message)}};
  const chestDeposit=async()=>{if(!chestId)return;const key=selectedKey;if(!key){setChestNote('Wybierz przedmiot na pasku podręcznym');return}try{const r=await api<{slots:ChestSlot[]}>('/game/chest/deposit',token,{method:'POST',body:JSON.stringify({id:chestId,itemKey:key,qty:Math.min(64,count(key)),px:pos.current.x,py:pos.current.y})});setChestSlots(r.slots);setChestNote('');onRefresh()}catch(e){setChestNote((e as Error).message)}};
  const chestWithdraw=async(slot:number,qty:number)=>{if(!chestId)return;try{const r=await api<{slots:ChestSlot[]}>('/game/chest/withdraw',token,{method:'POST',body:JSON.stringify({id:chestId,slot,qty,px:pos.current.x,py:pos.current.y})});setChestSlots(r.slots);setChestNote('');onRefresh()}catch(e){setChestNote((e as Error).message)}};
 const doorReturn=useRef({x:12,y:14});const openBuilding=(b:Building)=>{const d=buildingDoor(b);if(!d)return;if(Math.abs(pos.current.x-d.x)+Math.abs(pos.current.y-d.y)>5.5){setHint('Podejdź do drzwi budynku');return}doorReturn.current={x:d.x,y:d.y+1};const sp=interiorSpawn(b);savePos(sp.x,sp.y);setTarget(null);setHint('Wszedłeś do: '+b.name)};const exitBuilding=()=>{const b=interiorAt(pos.current.x,pos.current.y);const d=b?buildingDoor(b):null;const r=d?{x:d.x,y:d.y+1}:doorReturn.current;savePos(r.x,r.y);setTarget(null);setHint('Wyszedłeś na zewnątrz.')};
 const hurtPlayer=(dmg:number)=>{if(deadRef.current)return;hurtRef.current=performance.now();setHurt(hurtRef.current);const next=Math.max(0,hpRef.current-dmg);hpRef.current=next;setHp(next);addEffect(pos.current.x,pos.current.y,'-'+dmg,'#ff6b6b');syncHp(next);if(next<=0){deadRef.current=true;setDead(true);window.setTimeout(()=>{pos.current={...SPAWN};setCoords({...SPAWN});hpRef.current=100;setHp(100);deadRef.current=false;setDead(false);setHint('Zginąłeś! Odrodziłeś się we wsi.');api('/game/position',token,{method:'PUT',body:JSON.stringify(SPAWN)}).catch(()=>{});api('/game/player/state',token,{method:'PUT',body:JSON.stringify({health:100,hunger:user.hunger,energy:user.energy})}).catch(()=>{});onRefresh()},1900)}};
 const attackMob=async(m:MobState)=>{if(!m.alive||deadRef.current)return;const dist=Math.abs(m.x-pos.current.x)+Math.abs(m.y-pos.current.y);if(dist>3.6){setHint('Podejdź bliżej, aby zaatakować');return}const now=performance.now();if(now-lastAttack.current<300)return;lastAttack.current=now;swingRef.current=now;try{const r=await api<any>('/game/combat/attack',token,{method:'POST',body:JSON.stringify({mobId:m.id,mx:m.x,my:m.y,px:pos.current.x,py:pos.current.y,weapon:selectedKey||'fist'})});m.hp=r.hp;m.hit=performance.now();addEffect(m.x,m.y,'-'+r.damage+(r.crit?'!':''),r.crit?'#ffe066':'#fff');if(r.killed){m.alive=false;m.respawn=performance.now()+25000;addEffect(m.x,m.y,'Pokonany!','#a8e879');setHint(r.loot?.length?'Łup: '+r.loot.map((l:any)=>l.itemName+' x'+l.quantity).join(', '):'Potwór pokonany! +'+r.xp+' XP');onRefresh()}}catch(e){setHint((e as Error).message)}};
 const nearestMob=()=>{let best:MobState|null=null,bd=4;for(const m of mobsRef.current){if(!m.alive)continue;const d=Math.abs(m.x-pos.current.x)+Math.abs(m.y-pos.current.y);if(d<bd){bd=d;best=m}}return best};
 const interactNearest=()=>{const p=pos.current;if(isInterior(p.x,p.y)){const ib=interiorAt(p.x,p.y);const ic=CHESTS.find((c:any)=>c.x!==undefined&&Math.abs(c.x-p.x)+Math.abs(c.y-p.y)<=3);if(ic){openChest(ic);return true}if(ib){const ex=interiorExit(ib);if(Math.abs(ex.x-p.x)+Math.abs(ex.y-p.y)<=1.6){exitBuilding();return true}const inpc=NPCS.find(n=>n.id===ib.npc);if(inpc){setNpc(inpc);return true}}return false}const chest=CHESTS.find((c:any)=>c.x!==undefined&&Math.abs(c.x-p.x)+Math.abs(c.y-p.y)<=3);if(chest){openChest(chest);return true}const b=BUILDINGS.find((b:any)=>{const d=buildingDoor(b);return d&&Math.abs(d.x-p.x)+Math.abs(d.y-p.y)<=5});if(b){openBuilding(b);return true}if(isMine(p.x,p.y)){if(Math.abs(MINE_EXIT.x-p.x)+Math.abs(MINE_EXIT.y-p.y)<=1.6){exitMine();return true}return false}const d=mineDoor();if(Math.abs(d.x-p.x)+Math.abs(d.y-p.y)<=7){enterMine();return true}return false};
 const speedUntil=useRef(0);const usePotion=async(key:string)=>{try{const r=await api<any>('/game/potion/use',token,{method:'POST',body:JSON.stringify({itemKey:key})});if(r.effect==='heal'){hpRef.current=100;setHp(100);setHint('Mikstura leczenia: zdrowie 100%')}else{speedUntil.current=performance.now()+r.duration;setHint('Mikstura szybkości: 60 s')}onRefresh()}catch(e){setHint((e as Error).message)}};const primaryAction=()=>{if(deadRef.current)return;if(selectedKey==='potion_heal'||selectedKey==='potion_speed'){usePotion(selectedKey);return}const m=nearestMob();if(m){attackMob(m);return}if(interactNearest())return;doMine({x:Math.round(pos.current.x+direction.current.x),y:Math.round(pos.current.y+direction.current.y)})};
 const doMine=async(p:{x:number;y:number})=>{if(Math.abs(p.x-pos.current.x)+Math.abs(p.y-pos.current.y)>3){setHint('Za daleko – kopać można w promieniu 3 kratek');return}try{const r=await api<{name:string;qty:number}>('/game/world/mine',token,{method:'POST',body:JSON.stringify({...p,px:pos.current.x,py:pos.current.y})});setBlocks(v=>v.filter(b=>b.x!==p.x||b.y!==p.y));setRemoved(v=>[...v.filter(b=>b.x!==p.x||b.y!==p.y),p]);onRefresh();setHint('+'+r.qty+' '+r.name);addEffect(p.x,p.y,'+'+r.qty+' '+r.name,'#a8e879')}catch(e){setHint((e as Error).message)}};
 const doPlace=async(p:{x:number;y:number})=>{if(!selectedKey){setHint('Wybierz blok na pasku podręcznym');return}if(Math.abs(p.x-pos.current.x)+Math.abs(p.y-pos.current.y)>3){setHint('Za daleko – budować można w promieniu 3 kratek');return}if(Math.round(pos.current.x)===p.x&&Math.round(pos.current.y)===p.y){setHint('Nie możesz postawić bloku pod sobą');return}if(blocked(p.x,p.y)){setHint('Nie można budować na tym polu');return}if(!count(selectedKey)){setHint('Nie masz już tego bloku');return}if(blocks.some(b=>b.x===p.x&&b.y===p.y)){setHint('To miejsce jest zajęte');return}try{await api('/game/world/place',token,{method:'POST',body:JSON.stringify({...p,itemKey:selectedKey,px:pos.current.x,py:pos.current.y})});setBlocks(v=>[...v,{...p,blockKey:selectedKey}]);onRefresh();setHint('Postawiono: '+name(selectedKey))}catch(e){setHint((e as Error).message)}};
 const onWorldDown=(e:React.PointerEvent<HTMLCanvasElement>)=>{
  if(bagOpen||building||chestId||deadRef.current)return;
  const p=cellAt(e.clientX,e.clientY);if(!p)return;
  const mob=mobsRef.current.find(m=>m.alive&&Math.abs(m.x-p.x)<1.4&&Math.abs(m.y-p.y)<1.4);
  if(mob){attackMob(mob);setTarget(p);e.currentTarget.setPointerCapture(e.pointerId);pointer.current={point:p,timer:null,mined:true,mode:'mob'};return}
  pointer.current={point:p,timer:window.setTimeout(()=>{if(pointer.current){pointer.current.mined=true;doMine(p)}},420),mined:false,mode:'mine'};
  setTarget(p);e.currentTarget.setPointerCapture(e.pointerId);
 };
 const onWorldUp=()=>{
  const p=pointer.current;if(!p)return;
  if(p.timer)window.clearTimeout(p.timer);
  if(!p.mined){
   const chest=CHESTS.find((c:any)=>c.x===p.point.x&&c.y===p.point.y);
   const b=buildingAt(p.point.x,p.point.y);
   const n=isInterior(pos.current.x,pos.current.y)?(()=>{const ib=interiorAt(pos.current.x,pos.current.y);const s0=ib&&interiorNpcSpot(ib);const n0=ib&&NPCS.find(q=>q.id===ib.npc);return n0&&s0&&s0.x===p.point.x&&s0.y===p.point.y?n0:undefined})():NPCS.find(n=>n.x===p.point.x&&n.y===p.point.y);
   if(chest){openChest(chest)}
   else if(b){openBuilding(b)}
   else if(tileAt(p.point.x,p.point.y)==='mineentry'){enterMine()}
   else if(n){Math.abs(n.x-pos.current.x)+Math.abs(n.y-pos.current.y)>5?setHint('Podejdź bliżej: '+n.name):setNpc(n)}
   else doPlace(p.point);
  }
  pointer.current=null;
 };
 const joystickMove=(e:React.PointerEvent<HTMLDivElement>)=>{const r=e.currentTarget.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.max(1,Math.hypot(dx,dy)),mag=Math.min(1,len/(r.width*.34));joy.current={x:dx/len*mag,y:dy/len*mag};setJoyVisual(joy.current)};
 const joystickStart=(e:React.PointerEvent<HTMLDivElement>)=>{e.currentTarget.setPointerCapture(e.pointerId);joystickMove(e)};
 const joystickEnd=()=>{joy.current={x:0,y:0};setJoyVisual({x:0,y:0})};
 useEffect(()=>{const end=()=>{joy.current={x:0,y:0};setJoyVisual({x:0,y:0});keys.current={}};window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end);window.addEventListener('blur',end);return()=>{window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);window.removeEventListener('blur',end)}},[]);
 const toggleFullscreen=async()=>{try{if(!document.fullscreenElement){const el=canvas.current?.closest('.mmo-shell') as HTMLElement|null;if(el)await el.requestFullscreen();else await document.documentElement.requestFullscreen();setFullscreen(true)}else{await document.exitFullscreen();setFullscreen(false)}}catch{setHint('Pełny ekran nie jest dostępny')}};
 useEffect(()=>{const onFs=()=>setFullscreen(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',onFs);return()=>document.removeEventListener('fullscreenchange',onFs)},[]);
 useEffect(()=>{const down=(e:KeyboardEvent)=>{const k=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){e.preventDefault();keys.current[k]=true}if(k>='1'&&k<='9'&&!bagOpen)setSelected(Number(k)-1);if(k==='e'){e.preventDefault();setBagOpen(v=>!v)}if(k==='f'||k===' '){e.preventDefault();primaryAction()}if(k==='escape'){setBagOpen(false);setNpc(null);setBuilding(null);setChestId(null)}};const up=(e:KeyboardEvent)=>{keys.current[e.key.toLowerCase()]=false};window.addEventListener('keydown',down);window.addEventListener('keyup',up);return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up)}},[bagOpen,selectedKey,openedChests,building,chestId]);
 useEffect(()=>{
  const c=canvas.current,ctx=c?.getContext('2d');if(!c||!ctx)return;let raf=0,last=0;
  const frame=(time:number)=>{
   const dt=Math.min((time-last)/16.67,2);last=time;
   if(!Number.isFinite(pos.current.x)||!Number.isFinite(pos.current.y))pos.current={...SPAWN};
   const k=keys.current,j=joy.current;let dx=j.x+(k.d||k.arrowright?1:0)-(k.a||k.arrowleft?1:0),dy=j.y+(k.s||k.arrowdown?1:0)-(k.w||k.arrowup?1:0),len=Math.hypot(dx,dy);
   if(len>1){dx/=len;dy/=len}
   if(!deadRef.current&&blocked(Math.round(pos.current.x),Math.round(pos.current.y))){const bx=Math.round(pos.current.x),by=Math.round(pos.current.y);let f:any=null;for(let r=1;r<=6&&!f;r++)for(let ddy=-r;ddy<=r&&!f;ddy++)for(let ddx=-r;ddx<=r;ddx++){if(Math.max(Math.abs(ddx),Math.abs(ddy))===r&&!blocked(bx+ddx,by+ddy)){f={x:bx+ddx,y:by+ddy};break}}if(f)pos.current=f}
    if(len>.08&&!deadRef.current){
    const bounds=boundsFor(pos.current.x,pos.current.y);
    const nx=pos.current.x+dx*(performance.now()<speedUntil.current?.115:.075)*dt,ny=pos.current.y+dy*(performance.now()<speedUntil.current?.115:.075)*dt;
    if(!blocked(Math.round(nx),Math.round(pos.current.y)))pos.current.x=Math.max(bounds.minX,Math.min(bounds.maxX,nx));
    if(!blocked(Math.round(pos.current.x),Math.round(ny)))pos.current.y=Math.max(bounds.minY,Math.min(bounds.maxY,ny));
    direction.current=Math.abs(dx)>Math.abs(dy)?{x:Math.sign(dx),y:0}:{x:0,y:Math.sign(dy)};
   }
   const px=pos.current.x,py=pos.current.y,inMine=isMine(px,py);
   // prosta AI potworów: budzą się, gdy podejdziesz, i gonią Cię po kopalni
   if(inMine&&!deadRef.current){
    for(const m of mobsRef.current){
     if(!m.alive){if(m.respawn&&time>m.respawn){m.alive=true;m.hp=m.maxHp;m.x=m.sx;m.y=m.sy;m.nextAttack=0}continue}
     const d=Math.abs(m.x-px)+Math.abs(m.y-py);
     if(d>9)continue;
     if(d>=.8){
      const ax=Math.sign(px-m.x)||0,ay=Math.sign(py-m.y)||0,step=m.speed*5*dt;
      const mx=m.x+ax*step,my=m.y+ay*step;
      if(!mobBlocked(mx,m.y))m.x=mx;
      if(!mobBlocked(m.x,my))m.y=my;
      m.dirX=ax;m.dirY=ay;
     }
     if(d<1.5&&time>m.nextAttack){m.nextAttack=time+1150;m.hit=time;hurtPlayer(m.dmg)}
    }
   }
   effectsRef.current=effectsRef.current.filter(e=>time-e.born<950);
   if(time-lastRegen.current>5000){lastRegen.current=time;if(!deadRef.current&&hpRef.current<100){const nv=Math.min(100,hpRef.current+3);hpRef.current=nv;setHp(nv)}}
   const camX=px*32-c.width/2,camY=py*32-c.height/2;
   drawScene(ctx,c,{camX,camY,time,remSet,blocks,target,walking:len>.08,dir:direction.current,name:user.minecraftUsername||'Wędrowiec',marks:marksRef.current,px,py,skin:skinImage(user.minecraftUsername||'Steve'),cape:walletRef.current.cape?capeImage(walletRef.current.cape):null,mobs:mobsRef.current,chests:CHESTS,players:(onlineRef.current||[]).filter(p=>zoneAt(p.x,p.y)===zoneAt(px,py)),effects:effectsRef.current,swingAt:swingRef.current,hurtAt:hurtRef.current,light:lightRef.current});
   if(time-lastHud.current>450){setCoords({x:Math.round(px),y:Math.round(py)});lastHud.current=time}
   if(len>.08&&time-lastSave.current>1300){onMove(Math.round(px),Math.round(py));lastSave.current=time}
   if(time-lastPresence.current>6000){lastPresence.current=time;api('/game/presence',token,{method:'POST',body:JSON.stringify({x:Math.round(px),y:Math.round(py),zone:zoneAt(px,py)})}).catch(()=>{})}
   raf=requestAnimationFrame(frame);
  };
  raf=requestAnimationFrame(frame);return()=>cancelAnimationFrame(raf);
 },[blocks,removed,remSet,target,user.minecraftUsername,onMove,token]);
 const inMine=isMine(coords.x,coords.y);
 const nearDoor=!inMine&&Math.abs(pos.current.x-mineDoor().x)+Math.abs(pos.current.y-mineDoor().y)<=7;
 const nearExit=inMine&&Math.abs(pos.current.x-MINE_EXIT.x)+Math.abs(pos.current.y-MINE_EXIT.y)<=1.6;
 const nearbyChest=CHESTS.find((c:any)=>c.x!==undefined&&Math.abs(c.x-pos.current.x)+Math.abs(c.y-pos.current.y)<=3);
 const nearbyBuilding=BUILDINGS.find((b:any)=>{const d=buildingDoor(b);return !!d&&Math.abs(d.x-pos.current.x)+Math.abs(d.y-pos.current.y)<=5.5});
 return <section className="mmo-shell rpg2d-shell">
  <div className="mmo-topline"><div><span className="mmo-zone-dot"/>{inMine?'KOPALNIA GŁĘBIN':'ZIELONE DOLINY'} <small>• {inMine?'NIEBEZPIECZNE PODZIEMIA':'WIOSKA WĘDROWCÓW'}</small></div><div className="mmo-coords"><Users size={12}/> {online.length} ONLINE　X: {coords.x}　Y: {coords.y}</div></div>
  <div className="mmo-scene rpg2d-scene">
   <div className="mc-hud">
    <div className="mc-hud-player"><b>{user.minecraftUsername||'Wędrowiec'}</b><span>♥ {Math.round(hp)}%</span><i><em style={{width:Math.max(0,Math.min(100,hp))+'%'}}/></i></div>
    <div className="mc-hud-bars"><span>♥ {Math.round(hp)}</span><span>🍗 {user.hunger}</span><span>⚡ {user.energy}</span><span>★ {user.experience} XP</span><span><Swords size={12}/> {weaponDmg} DMG</span>{inMine?<span className="mine-tag"><Pickaxe size={12}/> KOPALNIA • POZIOM {mineLevelAt(coords.x,coords.y)}</span>:null}</div>
   </div>
   <button className="shop-toggle" onClick={()=>setShopOpen(true)} title="Sklep"><ShoppingBag size={16}/></button><button className="profile-toggle" onClick={()=>setProfileOpen(true)} title="Profil"><UserRound size={16}/></button><button className="logout-toggle" onClick={onLogout} title="Wyloguj"><LogOut size={16}/></button><button className="fullscreen-toggle" onClick={toggleFullscreen} title="Pełny ekran">{fullscreen?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
   <canvas ref={canvas} width={960} height={540} className="mmo-canvas rpg2d-canvas" onPointerDown={onWorldDown} onPointerUp={onWorldUp} onPointerCancel={onWorldUp}/>
   <div className="scene-vignette"/>
   <div className="joystick-area" onPointerDown={joystickStart} onPointerMove={e=>{if(e.buttons)joystickMove(e)}} onPointerUp={joystickEnd} onPointerCancel={joystickEnd}><div className="joy-ring"><div className="joy-knob" style={{transform:`translate(${joyVisual.x*27}px,${joyVisual.y*27}px)`}}/></div></div>
   <div className="scene-help">WSAD / JOYSTICK • KLIK = AKCJA • F = ATAK / INTERAKCJA</div>
   <div className="context-actions">
    {nearExit?<button className="context-button" onClick={exitMine}><DoorOpen size={16}/> WYJDŹ Z KOPALNI</button>:null}
    {nearDoor?<button className="context-button" onClick={enterMine}><Pickaxe size={16}/> WEJDŹ DO KOPALNI</button>:null}
    {nearbyChest?<button className="context-button chest" onClick={()=>openChest(nearbyChest)}><Package size={16}/> OTWÓRZ SKRZYNIĘ</button>:null}
    {isInterior(coords.x,coords.y)?<button className="context-button" onClick={exitBuilding}><DoorOpen size={16}/> WYJDŹ Z BUDYNKU</button>:null}{!isInterior(coords.x,coords.y)&&nearbyBuilding?<button className="context-button" onClick={()=>openBuilding(nearbyBuilding)}><DoorOpen size={16}/> WEJDŹ DO: {nearbyBuilding.name}</button>:null}
   </div>
   <button className="bag-open" onClick={()=>setBagOpen(true)}><Backpack size={17}/> EKWIPUNEK</button>
    <button className="map-open" onClick={()=>mapUnlocked?setMapOpen(true):setHint('Mapę dostaniesz za pierwsze zadanie od burmistrza')}><Map size={17}/> MAPA{mapUnlocked?'':' 🔒'}</button>
   <button className="action-button" onPointerDown={e=>{e.preventDefault();primaryAction()}} title="Atak / interakcja / wydobycie"><Crosshair size={22}/><small>AKCJA</small></button>
  </div>
  <div className="mmo-hotbar-wrap"><div className="hotbar-caption"><span><Package size={13}/> PASEK PODRĘCZNY</span><span>{selectedKey&&(WEAPON_DAMAGE as any)[selectedKey]?'BROŃ: '+weaponDmg+' DMG':'WYBIERZ SLOT 1–9'}</span></div><div className="mmo-hotbar">{hotbar.map((k0,i)=>{const key=k0&&count(k0)>0?k0:null;return <button key={i} className={'hot-slot '+(selected===i?'chosen':'')} onClick={()=>setSelected(i)}><small>{i+1}</small><b className="hot-slot-texture">{key?<TextureIcon itemKey={key} itemName={name(key)} size={30}/>:<span className="empty-slot-plus">+</span>}</b><span>{key?count(key):''}</span></button>})}</div><div className="selected-item">{selectedKey?name(selectedKey):'Pusty slot'} <span>{selectedKey?'ILOŚĆ: '+count(selectedKey):'Otwórz ekwipunek, aby przypisać przedmiot'}</span></div></div>
  {hint&&<div className="game-hint" onAnimationEnd={()=>setHint('')}>{hint}</div>}
  {bagOpen&&<Inventory nick={user.minecraftUsername} cape={wallet.cape} inventory={inventory} hotbar={hotbar} selected={selected} onSelect={setSelected} onAssign={(key,slot)=>{const next=[...hotbar];next[slot]=key;setHotbar(next);setSelected(slot);setHint('Przypisano do slotu '+(slot+1))}} recipes={recipes} onCraft={craft} onClose={()=>setBagOpen(false)}/>}
  {npc&&<NpcDialog npc={npc} inventory={inventory} done={done} recipes={recipes} onTurn={turnIn} onBuy={async(k:string)=>{try{const r=await api<any>('/game/npc/buy',token,{method:'POST',body:JSON.stringify({itemKey:k})});onRefresh();return r.message}catch(e){return (e as Error).message}}} onClose={()=>setNpc(null)}/>}
  
  {profileOpen&&<ProfileModal user={user} wallet={wallet} onClose={()=>setProfileOpen(false)}/>}
   {shopOpen&&<ShopModal user={user} wallet={wallet} onExchange={exchange} onBuyCape={buyCape} onSendCode={sendCode} onVerify={verifyCode} onClose={()=>setShopOpen(false)}/>}
   {mapOpen&&<WorldMap px={pos.current.x} py={pos.current.y} onClose={()=>setMapOpen(false)}/>}
   {chestId&&<ChestModal name={chestName} slots={chestSlots} note={chestNote} onDeposit={chestDeposit} onWithdraw={chestWithdraw} onClose={()=>setChestId(null)}/>}
  {dead&&<div className="death-overlay"><Skull size={54}/><h2>ZGINĄŁEŚ</h2><p>Za chwilę odrodzisz się we wsi…</p></div>}
 </section>;
}
function App(){
 const [token,setToken]=useState(localStorage.getItem('ms_token')||''),[data,setData]=useState<Overview|null>(null),[tab,setTab]=useState<Tab>('world'),[loading,setLoading]=useState(true),[error,setError]=useState(''),[code,setCode]=useState(''),[linkOpen,setLinkOpen]=useState(false),[busy,setBusy]=useState(false),[toast,setToast]=useState('');
 const refresh=useCallback(async(t:string)=>{const d=await api<Overview>('/game/overview',t);setData(d)},[]);
 useEffect(()=>{if(!token){setLoading(false);return}api('/game/overview',token).then(setData).catch(()=>{localStorage.removeItem('ms_token');setToken('')}).finally(()=>setLoading(false))},[token]);
 const flash=(s:string)=>{setToast(s);window.setTimeout(()=>setToast(''),2800)};
 const login=(t:string)=>{localStorage.setItem('ms_token',t);setToken(t);setLoading(true)};
 const logout=()=>{flushPos();localStorage.removeItem('ms_token');setToken('');setData(null)};
 const lastPos=useRef<{x:number;y:number}|null>(null);
 const move=useCallback((x:number,y:number)=>{lastPos.current={x,y}},[]);
 const flushPos=useCallback(()=>{const p=lastPos.current;if(!p||!token)return;lastPos.current=null;fetch(API+'/api/game/position',{method:'PUT',keepalive:true,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(p)}).catch(()=>{})},[token]);
 useEffect(()=>{if(!token)return;const id=window.setInterval(flushPos,4000),hide=()=>{if(document.visibilityState==='hidden')flushPos()};window.addEventListener('pagehide',flushPos);document.addEventListener('visibilitychange',hide);return()=>{clearInterval(id);window.removeEventListener('pagehide',flushPos);document.removeEventListener('visibilitychange',hide);flushPos()}},[token,flushPos]);
 const claim=async(q:Quest)=>{try{const r=await api<{reward:number}>('/quests/'+q.id+'/claim',token,{method:'POST'});await refresh(token);flash('Odebrano '+r.reward+' MCOIN!')}catch(e){flash((e as Error).message)}};
 const buy=async(p:Product)=>{try{const r=await api<{message:string}>('/shop/'+p.id+'/buy',token,{method:'POST'});await refresh(token);flash(r.message)}catch(e){flash((e as Error).message)}};
 const link=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);try{const r=await api<{minecraftUsername:string}>('/link/minecraft',token,{method:'POST',body:JSON.stringify({code})});await refresh(token);setLinkOpen(false);setCode('');flash('Połączono: '+r.minecraftUsername)}catch(e){flash((e as Error).message)}finally{setBusy(false)}};
 if(loading)return <div className="loading">MINESTARS <span>ŁADOWANIE ŚWIATA…</span></div>;
 if(!token||!data)return <Auth onLogin={login}/>;
 const u=data.user;
 const nav:[Tab,string,any][]=[['world','Świat',Map],['profile','Profil',UserRound],['quests','Zadania',ScrollText],['shop','Sklep',ShoppingBag],['settings','Ustawienia',Settings]];
 return <div className="game-only"><World user={u} token={token} inventory={data.inventory} onMove={move} onRefresh={()=>refresh(token)} onLogout={logout}/>
 {linkOpen&&<div className="modal-backdrop" onClick={()=>setLinkOpen(false)}><form className="modal" onSubmit={link} onClick={e=>e.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setLinkOpen(false)}>×</button><div className="logo-icon"><Shield/></div><h2>Połącz konto Minecraft</h2><p>Wejdź na serwer, wpisz <code>/zajmij</code> i przepisz otrzymany kod.</p><input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="KOD Z SERWERA" maxLength={32} required/><button className="primary wide" disabled={busy}>{busy?'Sprawdzanie…':'Połącz konto'}</button></form></div>}
 {toast&&<div className="toast">{toast}</div>}
 </div>;
}
export default App;
