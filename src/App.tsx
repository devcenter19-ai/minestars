import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { drawScene } from './draw.js';
import { NPCS, QUESTS, RECIPES, ITEMS, CRYPT_GATE, levelStats, SKILL_MAX, SKILL_TREES, skillEffects, ARMOR, ARMOR_SLOTS, CROP_GROW_MS, SELL_PRICE, RARITY_PRICE, biome, DURABILITY, HARDNESS, RESOURCE_HARDNESS, BLOCK_HARDNESS, TOOL_POWER, TILE_DROPS, SIZE, tileAt, resourceAt, hash, matchRecipe, matchShape, CHESTS, BUILDINGS, MOB_TYPES, MOB_SPAWNS, WEAPON_DAMAGE, isMine, zoneAt, boundsFor, MINE_SPAWN, MINE_EXIT, MINE_RETURN, MINE_STRUCT, mineDoor, buildingAt, buildingDoor, PLACES, VILLAGES, isInterior, interiorAt, interiorSpawn, interiorExit, interiorNpcSpot, mineLevelAt } from './shared/game.js';
import { SkinViewer, IdleAnimation } from 'skinview3d';
import { BrickWall, Activity, Apple, Backpack, Check, ChevronRight, Coins, Compass, Crown, Gem, Heart, Home, LockKeyhole, LogOut, Mail, Map, Package, Pickaxe, ScrollText, Settings, Shield, ShoppingBag, Sparkles, Swords, UserRound, Utensils, Zap, Maximize2, Minimize2, ArrowUp, ArrowRight, HardHat, Shirt, Sword, Footprints, DoorOpen, Skull, Users, Crosshair, Flame } from 'lucide-react';

type User={id:number;email:string;minecraftUsername:string|null;mcoins:number;level:number;experience:number;health:number;hunger:number;energy:number;x:number;y:number};
type InvSlot={k:string;n:number;d?:number};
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
 if(!res.ok){const err:any=new Error(data.error||'Wystąpił błąd.');err.data=data;throw err;}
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

let audioCtx:any=null, sfxMuted=false, sfxScale=1;
function sfx(kind:string){
  try{
    if(sfxMuted)return;
    const C=audioCtx||(audioCtx=new (window.AudioContext||(window as any).webkitAudioContext)());
    const cfg:any={mine:[170,.07,'square'],place:[260,.05,'triangle'],craft:[430,.12,'sine'],hit:[120,.05,'sawtooth'],level:[660,.2,'sine'],step:[95,.03,'triangle']}[kind]||[200,.05,'sine'];
    const o=C.createOscillator(), g=C.createGain();
    o.type=cfg[2]; o.frequency.value=cfg[0]; g.gain.value=.05*sfxScale;
    o.connect(g); g.connect(C.destination); o.start();
    g.gain.exponentialRampToValueAtTime(.0001,C.currentTime+cfg[1]);
    o.stop(C.currentTime+cfg[1]);
  }catch{}
}
let rainNode:any=null;
function setRainSound(on:boolean){
  try{
    const C=audioCtx||(audioCtx=new (window.AudioContext||(window as any).webkitAudioContext)());
    if(on&&!rainNode){
      const len=2*C.sampleRate, buf=C.createBuffer(1,len,C.sampleRate), d=buf.getChannelData(0);
      for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*.5;
      const src=C.createBufferSource(); src.buffer=buf; src.loop=true;
      const f=C.createBiquadFilter(); f.type='lowpass'; f.frequency.value=900;
      const g=C.createGain(); g.gain.value=sfxMuted?0:.02*sfxScale;
      src.connect(f); f.connect(g); g.connect(C.destination); src.start();
      rainNode={src,g};
    } else if(!on&&rainNode){
      try{rainNode.src.stop()}catch{}
      rainNode=null;
    }
  }catch{}
}
function ambientNote(){
  try{
    if(sfxMuted)return;
    const C=audioCtx||(audioCtx=new (window.AudioContext||(window as any).webkitAudioContext)());
    const scale=[261.63,293.66,329.63,392,440,523.25];
    const f=scale[Math.floor(Math.random()*scale.length)]*(Math.random()<.3?2:1);
    const o=C.createOscillator(), g=C.createGain();
    o.type='triangle'; o.frequency.value=f; g.gain.value=.012*sfxScale;
    o.connect(g); g.connect(C.destination); o.start();
    g.gain.exponentialRampToValueAtTime(.0001,C.currentTime+1.6); o.stop(C.currentTime+1.7);
  }catch{}
}
const TEXTURE_BASE='/textures/';
const TEXTURE_BY_KEY:Record<string,string>={
 'block-dirt':'dirt','block-stone':'stone','block-wood':'oak_planks',
 dirt:'dirt',grass:'grass_block_top',grass_block:'grass_block_top',stone:'stone',
 cobblestone:'cobblestone',wood:'oak_planks',planks:'oak_planks',oak_log:'oak_log',
 oak_planks:'oak_planks',leaves:'oak_leaves',fishing_rod:'fishing_rod',cod:'cod',salmon:'salmon',tropical_fish:'tropical_fish',alchemy_table:'brewing_stand',crypt_key:'tripwire_hook',sand:'sand',gravel:'gravel',
 coal_ore:'coal_ore',iron_ore:'iron_ore',gold_ore:'gold_ore',diamond_ore:'diamond_ore',
 diamond:'diamond',iron_ingot:'iron_ingot',gold_ingot:'gold_ingot',stick:'stick',
 apple:'apple',bread:'bread',torch:'torch',chest:'crafting_table_front',crafting_table:'crafting_table_front',furnace:'furnace_front',bed:'bed',coal:'coal',magma_cream:'magma_cream',glowstone_dust:'glowstone_dust',relic:'ender_pearl',
 wooden_pickaxe:'wooden_pickaxe',stone_pickaxe:'stone_pickaxe',iron_pickaxe:'iron_pickaxe',
 diamond_pickaxe:'diamond_pickaxe',wooden_sword:'wooden_sword',stone_sword:'stone_sword',
 iron_sword:'iron_sword',diamond_sword:'diamond_sword',oak_leaves:'oak_leaves',bone:'bone',string:'string',gunpowder:'gunpowder',slime_ball:'slime_ball',rotten_flesh:'rotten_flesh',leather:'leather',emerald:'emerald',golden_apple:'golden_apple',arrow:'arrow',wheat:'wheat',recipe_book:'book',map:'map',ender_pearl:'ender_pearl',potion_heal:'potion_bottle_drinkable',potion_speed:'potion_bottle_drinkable',flower:'poppy'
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
  {!failed&&<img src={TEXTURE_BASE+texture+'.png'} alt={itemName||itemKey} loading="eager" decoding="async" onError={()=>setFailed(true)} draggable={false}/>}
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
const INV_MAX = 64;
type InvArr = (InvSlot | null)[];

function invAdd(arr: InvArr, item: InvSlot): InvSlot | null {
  const dur = DURABILITY[item.k];
  let left = dur ? 1 : item.n;
  if (!dur) for (const s of arr) {
    if (left <= 0) break;
    if (s && s.k === item.k && s.n < INV_MAX) {
      const add = Math.min(INV_MAX - s.n, left);
      s.n += add;
      left -= add;
    }
  }
  while (left > 0) {
    const free = arr.findIndex(v => !v);
    if (free < 0) break;
    const take = dur ? 1 : Math.min(INV_MAX, left);
    arr[free] = dur ? { k: item.k, n: 1, d: item.d ?? dur } : { k: item.k, n: take };
    left -= take;
  }
  return left > 0 ? { k: item.k, n: left } : null;
}

// Zachowanie slotów jak w Minecrafcie: LPM cały stos / zamiana, PPM połowa / jedna sztuka.
function invClickSlot(cursor: InvSlot | null, slot: InvSlot | null, right: boolean): { cursor: InvSlot | null; slot: InvSlot | null } {
  const cp = (s: InvSlot | null): InvSlot | null => s ? { k: s.k, n: s.n, ...(s.d !== undefined ? { d: s.d } : {}) } : null;
  if (!cursor) {
    if (!slot) return { cursor: null, slot: null };
    if (right) {
      const take = Math.ceil(slot.n / 2);
      return { cursor: cp({ k: slot.k, n: take }), slot: slot.n - take > 0 ? cp({ k: slot.k, n: slot.n - take }) : null };
    }
    return { cursor: cp(slot), slot: null };
  }
  if (!slot) {
    if (right) return { cursor: cursor.n > 1 ? cp({ k: cursor.k, n: cursor.n - 1 }) : null, slot: cp({ k: cursor.k, n: 1 }) };
    return { cursor: null, slot: cp(cursor) };
  }
  if (slot.k === cursor.k) {
    const add = Math.min(INV_MAX - slot.n, right ? 1 : cursor.n);
    if (add <= 0) return { cursor, slot };
    const left = cursor.n - add;
    return { cursor: left > 0 ? cp({ k: cursor.k, n: left }) : null, slot: cp({ k: slot.k, n: slot.n + add }) };
  }
  if (right) return { cursor, slot };
  return { cursor: cp(slot), slot: cp(cursor) };
}

// W siatce craftingu każdy klik kładzie jedną sztukę.
function invClickGrid(cursor: InvSlot | null, cell: InvSlot | null): { cursor: InvSlot | null; cell: InvSlot | null } {
  if (!cursor) return { cursor: cell, cell: null };
  if (!cell) return { cursor: cursor.n > 1 ? { k: cursor.k, n: cursor.n - 1 } : null, cell: { k: cursor.k, n: 1 } };
  if (cell.k === cursor.k && cell.n < INV_MAX) return { cursor: cursor.n > 1 ? { k: cursor.k, n: cursor.n - 1 } : null, cell: { k: cell.k, n: cell.n + 1 } };
  return { cursor: cell, cell: cursor };
}

function Inventory({nick,cape,inventory,slots,setSlots,selected,onSelect,recipes,onCraft,onClose,hasTable,onSaveSlots,station,initialGrid,initialHeld,onState,equipped,onEquip}:{nick:string|null;cape:string|null;inventory:Item[];slots:(InvSlot|null)[];setSlots:(s:(InvSlot|null)[])=>void;selected:number;onSelect:(i:number)=>void;recipes:string[];onCraft:(key:string,times:number,station:'inventory'|'table')=>Promise<{ok:boolean;message:string;slots?:(InvSlot|null)[];grid?:(InvSlot|null)[];held?:InvSlot|null}>;onClose:()=>void;hasTable:boolean;onSaveSlots:(s:(InvSlot|null)[])=>void;station:'inventory'|'table';initialGrid:(InvSlot|null)[];initialHeld:InvSlot|null;onState:(grid:(InvSlot|null)[],held:InvSlot|null)=>void;equipped:Record<string,string|null>;onEquip:(slot:string,itemKey:string|null)=>void}){
 const [cursor,setCursor]=useState<InvSlot|null>(initialHeld||null),[grid,setGrid]=useState<(InvSlot|null)[]>(initialGrid&&initialGrid.length===9?initialGrid:Array(9).fill(null));
 const [pos,setPos]=useState({x:0,y:0}),[note,setNote]=useState(''),[bookOpen,setBookOpen]=useState(false);
 const [busy,setBusy]=useState(false),[hover,setHover]=useState(-1),[tip,setTip]=useState<{x:number;y:number;i:number}|null>(null);
 const press=useRef<{i:number;moved:boolean;used:Set<number>}|null>(null);
 const slotsRef=useRef<(InvSlot|null)[]>(slots);slotsRef.current=slots;
 const releaseRef=useRef<()=>void>(()=>{});
 const moveRef=useRef<(ev:PointerEvent)=>void>(()=>{});
 const cursorRef=useRef<InvSlot|null>(null);cursorRef.current=cursor;
 const stateRef=useRef({slots,grid,cursor});stateRef.current={slots,grid,cursor};
 const closedRef=useRef(false);
 useEffect(()=>{if(!cursor)return;const mv=(ev:PointerEvent)=>setPos({x:ev.clientX,y:ev.clientY});window.addEventListener('pointermove',mv);return()=>window.removeEventListener('pointermove',mv)},[cursor]);
 useEffect(()=>{onState(grid,cursor)},[grid,cursor]);
 const nm=(k:string)=>ITEMS[k]?.[0]||inventory.find(i=>i.itemKey===k)?.itemName||k;
 const setSlotAt=(i:number,v:InvSlot|null)=>setSlots(slots.map((s,j)=>j===i?v:s));
 const setCellAt=(i:number,v:InvSlot|null)=>setGrid(g=>g.map((c,j)=>j===i?v:c));
 const commit=(cur:InvSlot|null,arr?:(InvSlot|null)[])=>{
   cursorRef.current=cur;setCursor(cur);
   if(arr){slotsRef.current=arr;setSlots(arr);}
 };
 const placeOne=(i:number)=>{
   const cur=cursorRef.current;if(!cur)return false;
   const arr=(slotsRef.current||[]).map(s=>s?{...s}:null);
   const s0=arr[i];
   if(s0&&s0.k!==cur.k)return false;
   if(s0&&s0.n>=INV_MAX)return false;
   arr[i]=s0?{...s0,n:s0.n+1,...(s0.d!==undefined?{d:s0.d}:{})}:{k:cur.k,n:1,...(cur.d!==undefined?{d:cur.d}:{})};
   const rest=cur.n-1;
   commit(rest>0?{...cur,n:rest}:null,arr);
   return true;
 };
 releaseRef.current=()=>{
   const p=press.current;press.current=null;
   if(!p||p.moved)return;
   const cur=cursorRef.current,sl=slotsRef.current,now=Date.now();
   if(lastTap.current.i===p.i&&now-lastTap.current.t<400&&cur){lastTap.current={i:-1,t:0};gather(cur.k);return}
   lastTap.current={i:p.i,t:now};
   const res=invClickSlot(cur,sl[p.i],false);
   commit(res.cursor,sl.map((s,j)=>j===p.i?res.slot:s));
 };
 moveRef.current=(ev)=>{
   const p=press.current;if(!p||!(ev.buttons&1))return;
   const el=document.elementFromPoint(ev.clientX,ev.clientY) as HTMLElement|null;
   const btn=el&&el.closest?el.closest('[data-slot]') as HTMLElement|null:null;
   if(!btn)return;
   const i=Number(btn.dataset.slot);if(!Number.isFinite(i))return;
   if(!p.moved){if(i===p.i)return;p.moved=true;p.used.add(p.i);placeOne(p.i);}
   if(p.used.has(i))return;
   if(placeOne(i))p.used.add(i);
 };
 useEffect(()=>{
   const up=()=>releaseRef.current();
   const mv=(ev:PointerEvent)=>moveRef.current(ev);
   window.addEventListener('pointerup',up);
   window.addEventListener('pointermove',mv);
   return()=>{window.removeEventListener('pointerup',up);window.removeEventListener('pointermove',mv)};
 },[]);
 const returnAll=()=>{
   const arr=slots.map(s=>s?{k:s.k,n:s.n}:null);
   for(const c of grid)if(c)invAdd(arr,c);
   if(cursor)invAdd(arr,cursor);
   setSlots(arr);setGrid(Array(9).fill(null));setCursor(null);onSaveSlots(arr);
 };
 const sortSlots=()=>{
   const head=slots.slice(0,9), main=slots.slice(9).filter((s):s is InvSlot=>!!s)
     .sort((x,y)=>(ITEMS[x.k]?.[0]||x.k).localeCompare(ITEMS[y.k]?.[0]||y.k,'pl'));
   const out=[...head,...main,...Array(27-main.length).fill(null)].slice(0,36);
   setSlots(out);onSaveSlots(out);setNote('Posortowano plecak');
 };
 const fillRecipe=(rec:typeof RECIPES[number])=>{
   const avail:{[k:string]:number}={};
   slots.forEach(s=>{if(s)avail[s.k]=(avail[s.k]||0)+s.n});
   for(const [k,n] of Object.entries(rec.in))if((avail[k]||0)<n){setNote('Brakuje składników');return}
   const g:(InvSlot|null)[]=Array(9).fill(null);
   const shape=(rec as any).shape as string[]|undefined, map=(rec as any).map as Record<string,string>|undefined;
   if(shape){
     if(shape.length>2||shape[0].length>2){setNote('Potrzebujesz stołu rzemieślniczego');return}
     shape.forEach((row,r)=>[...row].forEach((ch,c)=>{if(ch!=='.'&&map?.[ch])g[r*3+c]={k:map[ch],n:1}}));
   } else {
     let cell=0;for(const [k,n] of Object.entries(rec.in))g[cell++]={k,n};
   }
   const arr=slots.map(s=>s?{k:s.k,n:s.n}:null);
   for(const [k,n] of Object.entries(rec.in)){
     let left=n;
     for(let i=0;i<arr.length&&left>0;i++){const s=arr[i];if(!s||s.k!==k)continue;const take=Math.min(s.n,left);s.n-=take;left-=take;if(s.n<=0)arr[i]=null}
   }
   setSlots(arr);setGrid(g);onSaveSlots(arr);setNote('Uzupełniono siatkę');
 };
 const closeAll=()=>onClose();
 // Shift+klik: pasek <-> plecak (jak w Minecrafcie).
 const quickMove=(i:number)=>{
   const sl=slotsRef.current,s0=sl[i];if(!s0)return;
   const arr=sl.map(s=>s?{k:s.k,n:s.n,...(s.d!==undefined?{d:s.d}:{})}:null);arr[i]=null;
   const [a,b]=i<9?[9,36]:[0,9];
   const sub=arr.slice(a,b);
   const rest=invAdd(sub,{k:s0.k,n:s0.n,...(s0.d!==undefined?{d:s0.d}:{})});
   for(let j=0;j<sub.length;j++)arr[a+j]=sub[j];
   if(rest)arr[i]=rest;
   slotsRef.current=arr;setSlots(arr);
 };
 // Dwuklik: zbierz wszystkie takie same sztuki na kursor.
 const gather=(k:string)=>{
   const arr=slotsRef.current.map(s=>s?{...s}:null);
   const cur=cursorRef.current;
   let total=cur?cur.n:0;
   for(let i=0;i<arr.length&&total<INV_MAX;i++){
     const s=arr[i];if(!s||s.k!==k)continue;
     const take=Math.min(s.n,INV_MAX-total);s.n-=take;total+=take;
     if(s.n<=0)arr[i]=null;
   }
   if(total<=0)return;
   commit({k,n:total,...(cur&&cur.d!==undefined?{d:cur.d}:{})},arr);
 };
 const slotDown=(ev:React.PointerEvent,i:number)=>{
   ev.preventDefault();setPos({x:ev.clientX,y:ev.clientY});
   if(ev.shiftKey){quickMove(i);return}
   if(ev.button===2){
     const res=invClickSlot(cursorRef.current,slotsRef.current[i],true);
     commit(res.cursor,slotsRef.current.map((s,j)=>j===i?res.slot:s));
     return;
   }
   press.current={i,moved:false,used:new Set()};
 };
 const lastTap=useRef({i:-1,t:0});
 const gridDown=(ev:React.PointerEvent,i:number)=>{
   ev.preventDefault();setPos({x:ev.clientX,y:ev.clientY});
   if(ev.shiftKey){
     if(cursor){
       const c=grid[i];
       const room=c?(c.k===cursor.k?INV_MAX-c.n:0):INV_MAX;
       if(room<=0)return;
       const put=Math.min(room,cursor.n);
       const base=c&&c.k===cursor.k?c.n:0;
       setGrid(g=>g.map((v,j)=>j===i?{k:cursor.k,n:base+put}:v));
       setCursor(cursor.n-put>0?{k:cursor.k,n:cursor.n-put}:null);
       return;
     }
     const c=grid[i];if(!c)return;
     const arr=slots.map(s=>s?{k:s.k,n:s.n}:null);
     if(!invAdd(arr,c)){setSlots(arr);setCellAt(i,null);onSaveSlots(arr)}
     return;
   }
   const res=invClickGrid(cursor,grid[i]);
   setCursor(res.cursor);setCellAt(i,res.cell);
 };
 // Klawisze 1-9 zamieniają najechany slot z paskiem (jak w Minecrafcie).
 useEffect(()=>{
   const onKey=(e:KeyboardEvent)=>{
     if(e.key<'1'||e.key>'9'||hover<0)return;
     const h=Number(e.key)-1;
     if(h===hover)return;
     const arr=slots.map(s=>s?{k:s.k,n:s.n}:null);
     const a=arr[hover],b=arr[h];
     arr[hover]=b;arr[h]=a;setSlots(arr);onSaveSlots(arr);
   };
   window.addEventListener('keydown',onKey);
   return()=>window.removeEventListener('keydown',onKey);
 },[hover,slots]);
 const gridCount=(k:string)=>grid.reduce((a,c)=>a+(c&&c.k===k?c.n:0),0);
 const match=matchShape(grid.map(c=>c?c.k:null),false);
 const maxBatches=match?Math.max(0,Math.min(...Object.entries(match.in).map(([k,need])=>Math.floor(gridCount(k)/need)))):0;
 const consumeGrid=(batches:number)=>{
   const g=grid.map(c=>c?{k:c.k,n:c.n}:null);
   for(const [k,need] of Object.entries(match?match.in:{})){
     let left=need*batches;
     for(let i=0;i<g.length&&left>0;i++){
       const c=g[i];if(!c||c.k!==k)continue;
       const take=Math.min(c.n,left);c.n-=take;left-=take;
       if(c.n<=0)g[i]=null;
     }
   }
   return g;
 };
 const takeResult=(shift:boolean)=>{
   if(!match||busy||maxBatches<1)return;
   const batches=shift?maxBatches:1;
   setBusy(true);
   void onCraft(match.key,batches,station).then(r=>{ setNote(r.message); if(r.ok){ if(r.slots)setSlots(r.slots); if(r.grid)setGrid(r.grid); setCursor(r.held||null); } setBusy(false); }).catch(()=>setBusy(false));
 };
  const bookCount=slots.reduce((a,s)=>a+(s&&s.k==='recipe_book'?s.n:0),0);
 const cells=[0,1,3,4];
 const Eq=({icon,label}:{icon:React.ReactNode;label:string})=><div className="inv-slot" title={label}>{icon}</div>;
 const ArmorSlot=({slot,icon,label}:{slot:string;icon:React.ReactNode;label:string})=>{
   const k=equipped[slot];
   return <button className={'inv-slot armor-slot'+(k?' has':'')} title={k?nm(k):label}
     onClick={()=>{
       const cur=cursorRef.current;
       if(cur&&ARMOR[cur.k]&&ARMOR[cur.k].slot===slot){onEquip(slot,cur.k);return}
       if(!cur&&k){onEquip(slot,null)}
     }}>{k?<TextureIcon itemKey={k} itemName={nm(k)} size={30}/>:icon}</button>;
 };
 const Slot=({i}:{i:number})=>{const s0=slots[i];return <button className={'inv-slot'+(s0?' has '+(ITEMS[s0.k]?.[1]||''):'')} title={s0?nm(s0.k):'Pusty slot'} data-slot={i} onPointerDown={ev=>slotDown(ev,i)} onPointerEnter={ev=>{setHover(i);setTip({x:ev.clientX,y:ev.clientY,i})}} onPointerLeave={()=>setTip(null)} onContextMenu={e=>e.preventDefault()}>{s0&&<TextureIcon itemKey={s0.k} itemName={nm(s0.k)} size={30}/>}{s0&&<span className="qty">{s0.n}</span>}{s0&&DURABILITY[s0.k]&&<span className="dura"><i style={{width:Math.max(0,Math.min(100,100*((s0.d??DURABILITY[s0.k])/DURABILITY[s0.k])))+'%'}}/></span>}{i<9&&<small className="num">{i+1}</small>}</button>};
 return <div className="mmo-modal-bg" onClick={closeAll} onContextMenu={e=>e.preventDefault()}><div className="inv" onClick={ev=>ev.stopPropagation()}>
  <div className="inv-head"><div><small>POSTAĆ / PRZEDMIOTY</small><h2>Ekwipunek</h2></div><button className="inv-sort" onClick={sortSlots} title="Sortuj plecak">SORT</button>{bookCount>0&&<button className="inv-book" onClick={()=>setBookOpen(v=>!v)} title="Księga receptur">KSIĘGA</button>}<button onClick={closeAll} aria-label="Zamknij">×</button></div>
  <div className="inv-top">
   <div className="inv-equip">
    <div className="inv-col"><ArmorSlot slot="helmet" icon={<HardHat/>} label="Hełm"/><ArmorSlot slot="chest" icon={<Shirt/>} label="Napierśnik"/><ArmorSlot slot="legs" icon={<PantsIcon/>} label="Spodnie"/></div>
    <InvAvatar nick={nick} cape={cape}/>
    <div className="inv-col"><Eq icon={<Sword/>} label="Broń"/><Eq icon={<Shield/>} label="Druga ręka"/><ArmorSlot slot="boots" icon={<Footprints/>} label="Buty"/></div>
   </div>
   <div className="inv-craft"><h3>Crafting</h3><div className="inv-craft-row"><div className="inv-craft-grid">{cells.map(i=><button key={i} className={'inv-slot'+(grid[i]?' has':'')} onPointerDown={ev=>gridDown(ev,i)} onContextMenu={e=>e.preventDefault()}>{grid[i]&&<TextureIcon itemKey={grid[i]!.k} itemName={nm(grid[i]!.k)} size={26}/>}{grid[i]&&<span className="qty">{grid[i]!.n}</span>}</button>)}</div><ArrowRight className="inv-arrow"/><button className={'inv-slot result '+((match&&maxBatches>0)?'ready':'')} onPointerDown={ev=>{ev.preventDefault();takeResult(ev.shiftKey)}} onContextMenu={e=>e.preventDefault()} disabled={busy} title="Wytwórz (Shift = wszystko)">{match?<TextureIcon itemKey={match.out[0]} itemName={nm(match.out[0])} size={28}/>:<b className="qmark">?</b>}{match&&<span className="qty">{match.out[1]}</span>}</button></div></div>
  </div>
  <div className="inv-grid">{Array.from({length:27},(_,i)=><Slot key={i+9} i={i+9}/>)}</div>
  <div className="inv-grid inv-hotbar">{Array.from({length:9},(_,i)=><Slot key={i} i={i}/>)}</div>
  {cursor&&<div className="drag-ghost" style={{left:pos.x,top:pos.y}}><TextureIcon itemKey={cursor.k} itemName={nm(cursor.k)} size={34}/><span>{cursor.n}</span></div>}
  {tip&&slots[tip.i]&&<div className="inv-tip" style={{left:tip.x+14,top:tip.y+14}}>
    <b>{nm(slots[tip.i]!.k)}</b>
    <small>{(ITEMS[slots[tip.i]!.k]?.[1]||'common')} · ilość: {slots[tip.i]!.n}</small>
  </div>}
  {note&&<div className="inv-note">{note}</div>}
  {bookCount>0&&bookOpen&&<div className="inv-recipes"><b>KSIĘGA RECEPTUR</b>{RECIPES.filter(r=>recipes.includes(r.key)).map(r=><button key={r.key} className="recipe-row" onClick={()=>fillRecipe(r)}>{nm(r.out[0])} — {Object.entries(r.in).map(([k,v])=>v+'× '+nm(k)).join(' + ')}</button>)}</div>}
  <div className="inv-foot"><span>LPM: cały stos / zamiana · PPM: połowa / jedna sztuka · Shift: pasek ↔ plecak · Dwuklik: zbierz wszystko · 1-9: zamień z paskiem. Zamknięcie odkłada przedmioty z siatki.</span><button className="inv-close" onClick={closeAll}>ZAMKNIJ</button></div>
 </div></div>;
}
function CraftingModal({inventory,slots,setSlots,onCraft,onClose,onSaveSlots,initialGrid,initialHeld,onState}:{inventory:Item[];slots:(InvSlot|null)[];setSlots:(s:(InvSlot|null)[])=>void;onCraft:(key:string,times:number,station:'inventory'|'table')=>Promise<{ok:boolean;message:string;slots?:(InvSlot|null)[];grid?:(InvSlot|null)[];held?:InvSlot|null}>;onClose:()=>void;onSaveSlots:(s:(InvSlot|null)[])=>void;station:'inventory'|'table';initialGrid:(InvSlot|null)[];initialHeld:InvSlot|null;onState:(grid:(InvSlot|null)[],held:InvSlot|null)=>void}){
 const [grid,setGrid]=useState<(InvSlot|null)[]>(initialGrid&&initialGrid.length===9?initialGrid:Array(9).fill(null)),[cursor,setCursor]=useState<InvSlot|null>(initialHeld||null),[pos,setPos]=useState({x:0,y:0}),[note,setNote]=useState(''),[busy,setBusy]=useState(false);
 const stateRef=useRef({slots,grid,cursor});stateRef.current={slots,grid,cursor};
 const closedRef=useRef(false);
 useEffect(()=>{if(!cursor)return;const mv=(ev:PointerEvent)=>setPos({x:ev.clientX,y:ev.clientY});window.addEventListener('pointermove',mv);return()=>window.removeEventListener('pointermove',mv)},[cursor]);
 useEffect(()=>{onState(grid,cursor)},[grid,cursor]);
 const nm=(k:string)=>ITEMS[k]?.[0]||inventory.find(i=>i.itemKey===k)?.itemName||k;
 const setSlotAt=(i:number,v:InvSlot|null)=>setSlots(slots.map((s,j)=>j===i?v:s));
 const setCellAt=(i:number,v:InvSlot|null)=>setGrid(g=>g.map((c,j)=>j===i?v:c));
 const returnAll=()=>{
   const arr=slots.map(s=>s?{k:s.k,n:s.n}:null);
   for(const c of grid)if(c)invAdd(arr,c);
   if(cursor)invAdd(arr,cursor);
   setSlots(arr);setGrid(Array(9).fill(null));setCursor(null);onSaveSlots(arr);
 };
 const closeAll=()=>onClose();
 const slotDown=(ev:React.PointerEvent,i:number)=>{
   ev.preventDefault();setPos({x:ev.clientX,y:ev.clientY});
   const res=invClickSlot(cursor,slots[i],ev.button===2);
   setCursor(res.cursor);
   if(res.slot!==slots[i])setSlotAt(i,res.slot);
 };
 const gridDown=(ev:React.PointerEvent,i:number)=>{
   ev.preventDefault();setPos({x:ev.clientX,y:ev.clientY});
   if(ev.shiftKey){
     if(cursor){
       const c=grid[i];
       const room=c?(c.k===cursor.k?INV_MAX-c.n:0):INV_MAX;
       if(room<=0)return;
       const put=Math.min(room,cursor.n);
       const base=c&&c.k===cursor.k?c.n:0;
       setGrid(g=>g.map((v,j)=>j===i?{k:cursor.k,n:base+put}:v));
       setCursor(cursor.n-put>0?{k:cursor.k,n:cursor.n-put}:null);
       return;
     }
     const c=grid[i];if(!c)return;
     const arr=slots.map(s=>s?{k:s.k,n:s.n}:null);
     if(!invAdd(arr,c)){setSlots(arr);setCellAt(i,null);onSaveSlots(arr)}
     return;
   }
   const res=invClickGrid(cursor,grid[i]);
   setCursor(res.cursor);setCellAt(i,res.cell);
 };
 const gridCount=(k:string)=>grid.reduce((a,c)=>a+(c&&c.k===k?c.n:0),0);
 const match=matchShape(grid.map(c=>c?c.k:null),true);
 const maxBatches=match?Math.max(0,Math.min(...Object.entries(match.in).map(([k,need])=>Math.floor(gridCount(k)/need)))):0;
 const consumeGrid=(batches:number)=>{
   const g=grid.map(c=>c?{k:c.k,n:c.n}:null);
   for(const [k,need] of Object.entries(match?match.in:{})){
     let left=need*batches;
     for(let i=0;i<g.length&&left>0;i++){
       const c=g[i];if(!c||c.k!==k)continue;
       const take=Math.min(c.n,left);c.n-=take;left-=take;
       if(c.n<=0)g[i]=null;
     }
   }
   return g;
 };
 const takeResult=(shift:boolean)=>{
   if(!match||busy||maxBatches<1)return;
   const batches=shift?maxBatches:1;
   setBusy(true);
   void onCraft(match.key,batches,'table').then(r=>{ setNote(r.message); if(r.ok){ if(r.slots)setSlots(r.slots); if(r.grid)setGrid(r.grid); setCursor(r.held||null); } setBusy(false); }).catch(()=>setBusy(false));
 };
  return <div className="mmo-modal-bg" onClick={closeAll} onContextMenu={e=>e.preventDefault()}><div className="inv" onClick={ev=>ev.stopPropagation()}>
  <div className="inv-head"><div><small>STÓŁ RZEMIEŚLNICZY</small><h2>Crafting</h2></div><button onClick={closeAll} aria-label="Zamknij">×</button></div>
  <div className="inv-craft-row" style={{margin:'14px 0',justifyContent:'center'}}>
   <div className="inv-craft-grid big">{grid.map((g,i)=><button key={i} className={'inv-slot'+(g?' has':'')} onPointerDown={ev=>gridDown(ev,i)} onContextMenu={e=>e.preventDefault()}>{g&&<TextureIcon itemKey={g.k} itemName={nm(g.k)} size={26}/>}{g&&<span className="qty">{g.n}</span>}</button>)}</div>
   <ArrowRight className="inv-arrow"/>
   <button className={'inv-slot result '+((match&&maxBatches>0)?'ready':'')} onPointerDown={ev=>{ev.preventDefault();takeResult(ev.shiftKey)}} onContextMenu={e=>e.preventDefault()} disabled={busy} title="Wytwórz (Shift = wszystko)">{match?<TextureIcon itemKey={match.out[0]} itemName={nm(match.out[0])} size={28}/>:<b className="qmark">?</b>}{match&&<span className="qty">{match.out[1]}</span>}</button>
  </div>
  <div className="inv-grid inv-hotbar">{Array.from({length:9},(_,i)=>{const s0=slots[i];return <button key={i} className={'inv-slot'+(s0?' has':'')} onPointerDown={ev=>slotDown(ev,i)} onContextMenu={e=>e.preventDefault()}>{s0&&<TextureIcon itemKey={s0.k} itemName={nm(s0.k)} size={30}/>}{s0&&<span className="qty">{s0.n}</span>}{s0&&DURABILITY[s0.k]&&<span className="dura"><i style={{width:Math.max(0,Math.min(100,100*((s0.d??DURABILITY[s0.k])/DURABILITY[s0.k])))+'%'}}/></span>}<small className="num">{i+1}</small></button>})}</div>
  {cursor&&<div className="drag-ghost" style={{left:pos.x,top:pos.y}}><TextureIcon itemKey={cursor.k} itemName={nm(cursor.k)} size={34}/><span>{cursor.n}</span></div>}
  {note&&<div className="inv-note">{note}</div>}
  <div className="inv-foot"><span>Wstaw składniki klikając · PPM dokłada po jednej · Shift: cały stos do komórki · Shift-klik na wyniku robi wszystko naraz.</span><button className="inv-close" onClick={closeAll}>ZAMKNIJ</button></div>
 </div></div>;
}
function FurnaceModal({slots,onSmelt,onClose}:{slots:(InvSlot|null)[];onSmelt:(ore:string,count:number)=>Promise<{ok:boolean;message:string}>;onClose:()=>void}){
 const [note,setNote]=useState(''),[busy,setBusy]=useState(false);
 const count=(k:string)=>slots.reduce((a,s)=>a+(s&&s.k===k?s.n:0),0);
 const coal=count('coal');
 const opts=[{ore:'iron_ore',out:'iron_ingot'},{ore:'gold_ore',out:'gold_ingot'},{ore:'cobblestone',out:'block-stone'}];
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={ev=>ev.stopPropagation()}>
  <div className="inv-head"><div><small>PIEC</small><h2>Wytapianie</h2></div><button onClick={onClose} aria-label="Zamknij">×</button></div>
  <p className="inv-foot"><span>Węgiel: <b>{coal}</b> · 1 węgiel = 4 sztuki · potrzebny piec w pobliżu</span></p>
  {opts.map(o=>{const have=count(o.ore);return <div className="loot-line" key={o.ore}>
    <TextureIcon itemKey={o.ore} itemName={ITEMS[o.ore]?.[0]} size={30}/>
    <b>{ITEMS[o.ore]?.[0]||o.ore} → {ITEMS[o.out]?.[0]||o.out}</b>
    <span>masz: {have}</span>
    <button className="inv-close" disabled={busy||have<1||coal<1} onClick={async()=>{setBusy(true);const r=await onSmelt(o.ore,Math.min(64,have));setNote(r.message);setBusy(false)}}>WYTOP</button>
  </div>})}
  {note&&<div className="inv-note">{note}</div>}
 </div></div>;
}
const NPC_SHOP_UI:{key:string;price:number}[]=[{key:'potion_heal',price:40},{key:'potion_speed',price:55}];
function NpcDialog({npc,inventory,done,recipes,rep,onTurn,onBuy,onSell,onClose}:{npc:typeof NPCS[number];inventory:Item[];done:string[];recipes:string[];rep:Record<string,number>;onTurn:(k:string)=>Promise<string>;onBuy:(k:string)=>Promise<string>;onSell:(k:string,q:number)=>Promise<string>;onClose:()=>void}){
 const [note,setNote]=useState('');
 const have=(k:string)=>inventory.find(i=>i.itemKey===k)?.quantity||0;
 const list=QUESTS.filter(q=>q.npc===npc.id&&(!q.after||done.includes(q.after)));
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv npc" onClick={e=>e.stopPropagation()}>
  <div className="inv-head"><div><small>MIESZKANIEC</small><h2>{npc.name}</h2></div><button onClick={onClose}>×</button></div>
  <p className="npc-rep">Reputacja: <b>{rep[npc.id]||0}</b></p>
  <p className="npc-say">„{npc.say}”</p>
  {list.map(q=>{const d=done.includes(q.key),ok=Object.entries(q.need).every(([k,n])=>have(k)>=n);return <div className={'npc-q'+(d?' done':'')} key={q.key}><b>{q.title}</b><p>{q.text}</p><ul>{Object.entries(q.need).map(([k,n])=><li key={k} className={have(k)>=n?'ok':''}>{ITEMS[k]?.[0]||k}: {Math.min(have(k),n)}/{n}</li>)}</ul><div className="npc-rew">+{q.reward.xp} XP · {q.reward.mcoins} MCOIN{q.reward.recipes.length?' · nowa receptura':''}</div>{d?<span className="npc-done">✔ Ukończone</span>:<button className="inv-close" disabled={!ok} onClick={async()=>setNote(await onTurn(q.key))}>ODDAJ</button>}</div>})}
  {npc.id==='joniczka'&&<div className="npc-q"><b>Sklep z miksturami</b><p>Mikstury kupisz po poznaniu receptury (wykonuj moje zadania).</p>{NPC_SHOP_UI.map(s=>{const known=recipes.includes(s.key);return <div key={s.key} className="loot-line"><TextureIcon itemKey={s.key} itemName={ITEMS[s.key]?.[0]} size={30}/><b>{ITEMS[s.key]?.[0]||s.key}</b><span>{s.price} MCOIN</span><button className="inv-close" disabled={!known} onClick={async()=>setNote(await onBuy(s.key))}>{known?'KUP':'🔒'}</button></div>})}</div>}
   {!list.length&&npc.id!=='joniczka'&&<p>Nie mam teraz dla Ciebie zadań. Pogadaj z innymi mieszkańcami!</p>}
    <div className="npc-q">
    <b>Sprzedaż surowców</b>
    <p>Handlarz kupi wszystko, co masz w plecaku—po cenach zależnych od rzadkości.</p>
    {inventory.filter(i=>i.quantity>0&&(SELL_PRICE[i.itemKey]??RARITY_PRICE[i.rarity]??0)>0).slice(0,10).map(i=>{
      const price=SELL_PRICE[i.itemKey]??RARITY_PRICE[i.rarity]??1;
      return <div className="loot-line" key={i.itemKey}>
        <TextureIcon itemKey={i.itemKey} itemName={i.itemName} size={28}/>
        <b>{i.itemName}</b>
        <span>{price} MCOIN/szt. · masz {i.quantity}</span>
        <button className="inv-close" onClick={async()=>setNote(await onSell(i.itemKey,Math.min(64,i.quantity)))}>SPRZEDAJ</button>
      </div>;
    })}
  </div>
  {note&&<div className="inv-note">{note}</div>}{note&&<div className="inv-note">{note}</div>}
 </div></div>;
}
type ChestSlot={slot:number;itemKey:string;itemName:string;rarity:string;quantity:number}|null;
function ChestModal({name,slots,onDeposit,onWithdraw,onSort,onTakeAll,onClose,note}:{name:string;slots:ChestSlot[];onDeposit:()=>void;onWithdraw:(slot:number,qty:number)=>void;onSort:()=>void;onTakeAll:()=>void;onClose:()=>void;note:string}){
  return <div className="mmo-modal-bg" onClick={onClose}><div className="inv chest-modal" onClick={e=>e.stopPropagation()}>
   <div className="inv-head"><div><small>SKRZYNIA 3×9</small><h2>{name}</h2></div><button onClick={onClose}>×</button></div>
   <div className="chest-grid">{slots.map((s,i)=>s?<button key={i} className={'inv-slot has '+s.rarity} title={s.itemName} onClick={()=>onWithdraw(i,64)}><TextureIcon itemKey={s.itemKey} itemName={s.itemName} size={30}/><span className="qty">{s.quantity}</span></button>:<div key={i} className="inv-slot"/>)}</div>
   <p className="loot-empty">Klik na stos = wyjmij do ekwipunku.</p>
   {note&&<div className="inv-note">{note}</div>}
   <div className="inv-foot"><span>Maks. 64 sztuki na stos.</span><div className="chest-actions"><button className="inv-close" onClick={onSort}>SORTUJ</button><button className="inv-close" onClick={onTakeAll}>WEŹ WSZYSTKO</button><button className="inv-close" onClick={onDeposit}>WŁÓŻ Z EKWIPUNKU</button><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div></div>
  </div></div>;
}
const MAP_COLORS:Record<string,string>={grass:'#6fae3a',flower:'#7fbf45',path:'#c98f4e',water:'#4a3fd6',bank:'#5e9a3a',sand:'#dbd3a0',snow:'#eef3fb',savanna:'#c9b458',swamp:'#4f7a4a',cherry:'#e8a8c4',cave:'#55555b',house:'#7a4e26',farm:'#8a5a2a',mineentry:'#2b2118'};
function ProfileModal({user,wallet,skills,points,onSpend,onRespec,onClose}:{user:User;wallet:Wallet;skills:{miner:number;warrior:number;farmer:number};points:number;onSpend:(tree:string)=>Promise<void>;onRespec:()=>Promise<void>;onClose:()=>void}){
  const nick=user.minecraftUsername;
  const lvl=levelStats(user.level),hpMax=lvl.maxHp+skillEffects(skills).hp,hunger=user.hunger;
  return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={e=>e.stopPropagation()}>
   <div className="inv-head"><div><small>TWOJA POSTAĆ</small><h2>{nick||'Wędrowiec'}</h2></div><button onClick={onClose}>×</button></div>
   <div className="profile-box"><InvAvatar nick={nick} cape={wallet.cape}/><div className="profile-stats">
    <span>Poziom: <b>{user.level}</b></span><span>XP: <b>{user.experience}</b></span><span>Zdrowie: <b>{hpMax} HP</b></span><span>Głód: <b>{hunger}%</b></span><span>Energia: <b>{user.energy}%</b><span>Kopanie: <b>+{Math.round((lvl.mine-1)*100)}%</b></span><span>Obrażenia: <b>+{lvl.dmg.toFixed(1)}</b></span></span>
    <span><Coins size={13}/> MCOIN: <b>{user.mcoins.toLocaleString('pl-PL')}</b></span>
    <span><img className="livi-ico" src={TEXTURE_BASE+'livi.png'} alt=""/> LiviCoin: <b>{wallet.livicoins}</b></span>
   </div></div>
   <div className="inv-recipes skill-trees">
     <b>UMIEJĘTNOŚCI · punkty: {points}</b><button className="menu-small" onClick={onRespec} title="Reset umiej\u0119tno\u015Bci za 50 MCOIN">RESPEC 50</button>
     {Object.entries(SKILL_TREES).map(([k,t])=><div className="skill-row" key={k}>
       <span>{t.name} <b>{skills[k as keyof typeof skills]}/{SKILL_MAX}</b></span>
       <small>{t.desc}</small>
       <button className="inv-close" disabled={points<1||skills[k as keyof typeof skills]>=SKILL_MAX} onClick={()=>onSpend(k)}>+</button>
     </div>)}
   </div>
   <div className="inv-foot"><span>{wallet.cape?"Noszona peleryna: Home":"Brak peleryny"}</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
  </div></div>;
}
function AlchemyModal({inventory,onBrew,onClose}:{inventory:Item[];onBrew:(p:string)=>Promise<string>;onClose:()=>void}){
 const [note,setNote]=useState(''),[busy,setBusy]=useState(false);
 const count=(k:string)=>inventory.find(i=>i.itemKey===k)?.quantity||0;
 const opts=[{key:'potion_heal',need:{flower:3,apple:1}},{key:'potion_speed',need:{flower:2,slime_ball:1}}];
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={ev=>ev.stopPropagation()}>
  <div className="inv-head"><div><small>STÓŁ ALCHEMICZNY</small><h2>Warzenie</h2></div><button onClick={onClose} aria-label="Zamknij">×</button></div>
  {opts.map(o=>{const ok=Object.entries(o.need).every(([k,n])=>count(k)>=n);return <div className="loot-line" key={o.key}>
    <TextureIcon itemKey={o.key} itemName={ITEMS[o.key]?.[0]} size={30}/>
    <b>{ITEMS[o.key]?.[0]||o.key}</b>
    <span>{Object.entries(o.need).map(([k,n])=>n+'× '+(ITEMS[k]?.[0]||k)+' ('+Math.min(count(k),n)+'/'+n+')').join(' + ')}</span>
    <button className="inv-close" disabled={busy||!ok} onClick={async()=>{setBusy(true);setNote(await onBrew(o.key));setBusy(false)}}>WARZ</button>
  </div>})}
  {note&&<div className="inv-note">{note}</div>}
 </div></div>;
}
function MarketModal({inventory,mcoins,userId,listings,note,onSell,onBuy,onClose}:{inventory:Item[];mcoins:number;userId:number;listings:any[];note:string;onSell:(k:string,q:number,p:number)=>Promise<void>;onBuy:(id:number)=>Promise<void>;onClose:()=>void}){
 const sellables=inventory.filter(i=>i.quantity>0);
 const [sel,setSel]=useState(sellables[0]?.itemKey||'');
 const [qty,setQty]=useState(1),[price,setPrice]=useState(10);
 const cur=sellables.find(i=>i.itemKey===sel);
 const maxQty=cur?Math.min(64,cur.quantity):1;
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={ev=>ev.stopPropagation()}>
  <div className="inv-head"><div><small>TARG GRACZY</small><h2>Oferty</h2></div><button onClick={onClose} aria-label="Zamknij">×</button></div>
  <div className="npc-q"><b>Wystaw przedmiot</b>
   {sellables.length?<div className="market-form">
     <select value={sel} onChange={e=>setSel(e.target.value)}>{sellables.map(i=><option key={i.itemKey} value={i.itemKey}>{i.itemName} ({i.quantity})</option>)}</select>
     <label>Ilość <input type="number" min={1} max={maxQty} value={qty} onChange={e=>setQty(Math.max(1,Math.min(maxQty,Number(e.target.value)||1)))}/></label>
     <label>Cena <input type="number" min={1} value={price} onChange={e=>setPrice(Math.max(1,Number(e.target.value)||1))}/></label>
     <button className="inv-close" onClick={()=>onSell(sel,Math.min(qty,maxQty),price)}>WYSTAW</button>
   </div>:<p>Brak przedmiotów.</p>}
  </div>
  <div className="npc-q"><b>Oferty graczy ({listings.length})</b>
   <div className="market-list">
     {listings.map(l=><div className="loot-line" key={l.id}>
       <TextureIcon itemKey={l.itemKey} itemName={l.itemName} size={28}/>
       <b>{l.itemName} ×{l.qty}</b>
       <span>{l.price} MCOIN · {l.seller}</span>
       <button className="inv-close" disabled={l.sellerId===String(userId)||mcoins<l.price} onClick={()=>onBuy(l.id)}>KUP</button>
     </div>)}
     {!listings.length&&<p>Nikt nic nie wystawił.</p>}
   </div>
  </div>
  {note&&<div className="inv-note">{note}</div>}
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
 const [worldMode,setWorldMode]=useState<string|null>(null),[choosingWorld,setChoosingWorld]=useState(true);
 const [menuView,setMenuView]=useState<'root'|'sp'>('root');
 const [worldsList,setWorldsList]=useState<{id:string;name:string}[]>([]);
 const [menuMode,setMenuMode]=useState<string|null>(null);
 const [chatOpen,setChatOpen]=useState(false),[chatText,setChatText]=useState(''),[chatMsgs,setChatMsgs]=useState<any[]>([]);
 const chatLast=useRef(0);
 const wsRef=useRef<WebSocket|null>(null);
 const [wsOn,setWsOn]=useState(false);
 useEffect(()=>{
   let closed=false;
   try{
     const proto=location.protocol==='https:'?'wss':'ws';
     const ws=new WebSocket(proto+'://'+location.host+'/ws?token='+encodeURIComponent(token));
     wsRef.current=ws;
     ws.onopen=()=>{if(!closed)setWsOn(true)};
     ws.onclose=()=>{if(!closed)setWsOn(false)};
     ws.onerror=()=>{};
     ws.onmessage=ev=>{let m:any;try{m=JSON.parse(ev.data)}catch{return}
       if(m.t==='chat'){if(Array.isArray(m.messages))setChatMsgs(m.messages.slice(-30));if(m.message)setChatMsgs(v=>[...v,m.message].slice(-30))}
       if(m.t==='players')setOnline(m.players||[]);
     };
   }catch{}
   return()=>{closed=true;try{wsRef.current?.close()}catch{};wsRef.current=null};
 },[token]);
 const [settingsOpen,setSettingsOpen]=useState(false),[volume,setVolume]=useState(()=>Number(localStorage.getItem('ms_volume')??70));
 const [uiScale,setUiScale]=useState(()=>Number(localStorage.getItem('ms_ui')??100));
 useEffect(()=>{localStorage.setItem('ms_ui',String(uiScale));try{(document.documentElement as any).style.zoom=String(uiScale/100)}catch{}},[uiScale]);
 const [skills,setSkills]=useState<{miner:number;warrior:number;farmer:number}>({miner:0,warrior:0,farmer:0});
 const [skillPoints,setSkillPoints]=useState(0);
 useEffect(()=>{api<any>('/game/skills',token).then(d=>{setSkills(d.skills||{miner:0,warrior:0,farmer:0});setSkillPoints(d.available||0)}).catch(()=>{})},[token]);
 const respecSkills=async()=>{try{const r=await api<any>('/game/skills/respec',token,{method:'POST',body:'{}'});setSkills(r.skills||{miner:0,warrior:0,farmer:0});setSkillPoints(r.available||0);setHint('Zresetowano umiej\u0119tno\u015Bci (-50 MCOIN)');onRefresh()}catch(e){setHint((e as Error).message)}};
 const spendSkill=async(tree:string)=>{try{const r=await api<any>('/game/skills/spend',token,{method:'POST',body:JSON.stringify({tree})});setSkills(r.skills||skills);setSkillPoints(r.available||0);sfx('level')}catch(e){setHint((e as Error).message)}};
 const [tut,setTut]=useState<Record<string,boolean>>(()=>{try{return JSON.parse(localStorage.getItem('ms_tut')||'{}')}catch{return {}}});
 const markTut=(k:string)=>setTut(t=>{if(t[k])return t;const n={...t,[k]:true};localStorage.setItem('ms_tut',JSON.stringify(n));return n});
 useEffect(()=>{sfxScale=volume/70;localStorage.setItem('ms_volume',String(volume));if(rainNode)rainNode.g.gain.value=sfxMuted?0:.02*sfxScale},[volume]);
 useEffect(()=>{let alive=true;const tick=()=>{if(wsRef.current&&wsRef.current.readyState===1)return;api<{messages:any[];last:number}>('/game/chat?since='+chatLast.current,token).then(d=>{if(!alive)return;if(d.messages&&d.messages.length)setChatMsgs(v=>[...v,...d.messages].slice(-30));if(d.last)chatLast.current=d.last}).catch(()=>{})};tick();const id=window.setInterval(tick,3500);return()=>{alive=false;window.clearInterval(id)}},[token]);
 const sendChat=async()=>{const text=chatText.trim();if(!text)return;setChatText('');if(wsRef.current&&wsRef.current.readyState===1){wsRef.current.send(JSON.stringify({t:'chat',text,name:user.minecraftUsername||'Wędrowiec'}));return}try{await api('/game/chat',token,{method:'POST',body:JSON.stringify({text,name:user.minecraftUsername||'Wędrowiec'})})}catch(e){setHint((e as Error).message)}};
 const [equipped,setEquipped]=useState<Record<string,string|null>>({helmet:null,chest:null,legs:null,boots:null});
 const [crops,setCrops]=useState<{x:number;y:number;t:number}[]>([]);
 const weatherRef=useRef<{kind:'clear'|'rain'|'snow';until:number;intensity:number;target:number}>({kind:'clear',until:performance.now()+30000,intensity:0,target:0});
 const lastStep=useRef(0),wildSeq=useRef(0),lastSpawn=useRef(0);
 useEffect(()=>{const id=window.setInterval(()=>ambientNote(),14000);return()=>window.clearInterval(id)},[]);
 const setWeather=(kind:'clear'|'rain'|'snow',until:number)=>{
   const w=weatherRef.current; w.kind=kind; w.until=until; w.target=kind==='clear'?0:1;
   setRainSound(kind!=='clear');
   setHint(kind==='clear'?'Pogoda się poprawia':kind==='rain'?'Zaczyna padać deszcz':'Zaczyna padać śnieg');
 };
 const forceWeather=()=>{
   const order:('clear'|'rain'|'snow')[]=['clear','rain','snow'];
   const next=order[(order.indexOf(weatherRef.current.kind)+1)%3];
   setWeather(next,performance.now()+120000);
 };
 const [coords,setCoords]=useState(initial),[blocks,setBlocks]=useState<WorldBlock[]>([]),[removed,setRemoved]=useState<{x:number;y:number}[]>([]),[fills,setFills]=useState<WorldBlock[]>([]);
 const [selected,setSelected]=useState(0),[bagOpen,setBagOpen]=useState(false);
 const [target,setTarget]=useState<{x:number;y:number}|null>(null),[hint,setHint]=useState(''),[joyVisual,setJoyVisual]=useState({x:0,y:0}),[fullscreen,setFullscreen]=useState(false);
 const [slots,setSlots]=useState<(InvSlot|null)[]>(()=>{try{const v=JSON.parse(localStorage.getItem('ms_slots2')||'null');return Array.isArray(v)&&v.length===36?v:Array(36).fill(null)}catch{return Array(36).fill(null)}});
 const [done,setDone]=useState<string[]>([]),[rep,setRep]=useState<Record<string,number>>({}),[recipes,setRecipes]=useState<string[]>([]),[npc,setNpc]=useState<typeof NPCS[number]|null>(null);
 const [openedChests,setOpenedChests]=useState<string[]>([]),[craftOpen,setCraftOpen]=useState(false),[furnaceOpen,setFurnaceOpen]=useState(false),[alchemyOpen,setAlchemyOpen]=useState(false),[cryptOpen,setCryptOpen]=useState(false),[building,setBuilding]=useState<Building|null>(null),[chestSlots,setChestSlots]=useState<ChestSlot[]>([]),[chestName,setChestName]=useState(''),[chestId,setChestId]=useState<string|null>(null),[chestNote,setChestNote]=useState(''),[mapOpen,setMapOpen]=useState(false),[profileOpen,setProfileOpen]=useState(false),[shopOpen,setShopOpen]=useState(false),[marketOpen,setMarketOpen]=useState(false),[marketList,setMarketList]=useState<any[]>([]),[marketNote,setMarketNote]=useState(''),[wallet,setWallet]=useState<Wallet>({livicoins:0,capes:[],cape:null}),[mapUnlocked,setMapUnlocked]=useState(false);
 const lvl=levelStats(user.level),hpMax=lvl.maxHp+skillEffects(skills).hp;
 const [hunger,setHunger]=useState(Math.max(0,Math.min(100,user.hunger??100)));
 const hungerRef=useRef(hunger);hungerRef.current=hunger;
 const lastHunger=useRef(0),lastStarve=useRef(0);
 const [hp,setHp]=useState(Math.max(1,Math.min(user.health||100,hpMax))),[online,setOnline]=useState<PlayerMarker[]>([]),[dead,setDead]=useState(false),[hurt,setHurt]=useState(0);
 const hpRef=useRef(hp),onlineRef=useRef<PlayerMarker[]>([]),openedRef=useRef<string[]>([]),mobsRef=useRef<MobState[]>(MOB_SPAWNS.map(spawnMob)),effectsRef=useRef<FloatEffect[]>([]);
 const walletRef=useRef<Wallet>({livicoins:0,capes:[],cape:null}),dayRef=useRef(0.25),dayOffset=useRef(0),lightRef=useRef(1.5),swingRef=useRef(0),hurtRef=useRef(0),lastAttack=useRef(0),deadRef=useRef(false),lastSave=useRef(0),lastHud=useRef(0),lastHpSync=useRef(0),lastRegen=useRef(0),lastPresence=useRef(0);
 const pointer=useRef<{point:{x:number;y:number};timer:number|null;interact?:{chest:any;building:any;npc:any;entry:boolean}}|null>(null);
 walletRef.current=wallet;hpRef.current=hp; onlineRef.current=online; openedRef.current=openedChests;
 useEffect(()=>{api<{blocks:WorldBlock[];removed:{x:number;y:number}[];fills?:WorldBlock[];crops?:{x:number;y:number;t:number}[];mode:string|null}>('/game/world',token).then(d=>{setBlocks(d.blocks);setRemoved(d.removed);setFills(d.fills||[]);setCrops(d.crops||[]);setWorldMode(d.mode||null)}).catch(()=>{})},[token]);
 const loadWallet=()=>api<any>('/game/wallet',token).then(d=>setWallet({livicoins:d.livicoins,capes:d.capes,cape:d.cape,emailVerified:d.emailVerified,email:d.email,stock:d.stock})).catch(()=>{});useEffect(()=>{loadWallet()},[token]);const sendCode=async()=>{try{const r=await api<any>('/game/email/send-code',token,{method:'POST'});if(r.already){setWallet(w=>({...w,emailVerified:true}));return 'E-mail jest już potwierdzony.'}return r.message}catch(e){return (e as Error).message}};const verifyCode=async(code:string)=>{try{await api<any>('/game/email/verify',token,{method:'POST',body:JSON.stringify({code})});setWallet(w=>({...w,emailVerified:true}));return 'E-mail potwierdzony! Możesz kupić pelerynę.'}catch(e){return (e as Error).message}};const marketLoad=async()=>{try{const r=await api<any>('/game/market',token);setMarketList(r.listings||[])}catch(e){setMarketNote((e as Error).message)}};
 const openMarket=()=>{setMarketOpen(true);setMarketNote('');void marketLoad()};
 const marketSell=async(itemKey:string,qty:number,price:number)=>{try{const r=await api<any>('/game/market/sell',token,{method:'POST',body:JSON.stringify({itemKey,qty,price,name:user.minecraftUsername||'Gracz'})});applySlots(r.invSlots);setMarketList(r.listings||[]);sfx('craft');onRefresh();setMarketNote('Wystawiono na targ')}catch(e){setMarketNote((e as Error).message)}};
 const marketBuy=async(id:number)=>{try{const r=await api<any>('/game/market/buy',token,{method:'POST',body:JSON.stringify({id})});applySlots(r.invSlots);setMarketList(r.listings||[]);sfx('craft');onRefresh();setMarketNote('Kupiono za '+r.paid+' MCOIN')}catch(e){setMarketNote((e as Error).message)}};
 const exchange=async(n:number)=>{try{const r=await api<any>('/game/livicoin/exchange',token,{method:'POST',body:JSON.stringify({amount:n})});setWallet(w=>({...w,livicoins:r.livicoins}));onRefresh();return r.message}catch(e){return (e as Error).message}};const buyCape=async(c:string)=>{try{const r=await api<any>('/game/cape/buy',token,{method:'POST',body:JSON.stringify({cape:c})});setWallet(w=>({...w,livicoins:r.livicoins,capes:r.capes,cape:r.cape,stock:r.stock}));return r.message}catch(e){return (e as Error).message}};const equipCape=async(c:string|null)=>{try{const r=await api<any>('/game/cape/equip',token,{method:'POST',body:JSON.stringify({cape:c})});setWallet(w=>({...w,cape:r.cape}))}catch(e){setHint((e as Error).message)}};
 useEffect(()=>{api<{done:string[];recipes:string[];chests?:string[];mapUnlocked?:boolean;rep?:Record<string,number>}>('/game/progress',token).then(d=>{setDone(d.done);setRecipes(d.recipes);setOpenedChests(d.chests||[]);setMapUnlocked(!!d.mapUnlocked);setRep(d.rep||{})}).catch(()=>{})},[token]);
 useEffect(()=>{
  let alive=true;
  const tick=()=>{
   const p=pos.current;
   if(wsRef.current&&wsRef.current.readyState===1){wsRef.current.send(JSON.stringify({t:'presence',x:p.x,y:p.y,zone:zoneAt(p.x,p.y),name:user.minecraftUsername||'Wędrowiec',level:user.level}));return}
   api('/game/presence',token,{method:'POST',body:JSON.stringify({x:p.x,y:p.y,zone:zoneAt(p.x,p.y),name:user.minecraftUsername||'Wędrowiec',level:user.level})}).catch(()=>{});
   api<{players:PlayerMarker[]}>('/game/players',token).then(d=>{if(alive)setOnline(d.players||[])}).catch(()=>{});
  };
  tick();const id=window.setInterval(tick,5000);
  return()=>{alive=false;clearInterval(id)};
 },[token]);
 const marksRef=useRef<Record<string,boolean>>({});
 useEffect(()=>{marksRef.current=Object.fromEntries(NPCS.map(n=>[n.id,QUESTS.some(q=>q.npc===n.id&&!done.includes(q.key)&&(!q.after||done.includes(q.after)))]))},[done]);
 const craft=async(key:string,times:number,station:'inventory'|'table')=>{
  try{
    const r=await api<any>('/game/craft',token,{method:'POST',body:JSON.stringify({recipe:key,times,station,px:pos.current.x,py:pos.current.y,slots,grid:invRef.current.grid,held:invRef.current.held})});
    applyInv(r);
    if(r.discovered)setRecipes(v=>[...v,r.recipe]);
    sfx('craft');
    setTimeout(()=>onRefresh(),0);
    return {ok:true,message:(r.discovered?'Odkryto recepturę: ':'Wytworzono: ')+r.name+(r.qty>1?' x'+r.qty:''),slots:r.slots,grid:r.grid,held:r.held};
  }catch(e:any){
    const d=e&&e.data;
    if(d&&Array.isArray(d.slots))applyInv(d);
    return {ok:false,message:(e as Error).message};
  }
 };
 const sell=async(itemKey:string,qty:number)=>{
   try{
     const r=await api<any>('/game/sell',token,{method:'POST',body:JSON.stringify({itemKey,qty})});
     applySlots(r.invSlots);onRefresh();sfx('craft');
     return 'Sprzedano za '+r.earned+' MCOIN (masz '+r.total+')';
   }catch(e){return (e as Error).message}
 };
 const turnIn=async(key:string)=>{try{const r=await api<any>('/game/quest/turnin',token,{method:'POST',body:JSON.stringify({key})});setDone(v=>[...v,key]);if(r.rep)setRep(r.rep);applySlots(r.invSlots);if(r.mapUnlocked)setMapUnlocked(true);setRecipes(v=>[...new Set([...v,...r.reward.recipes])]);onRefresh();return 'Zadanie ukończone! +'+r.reward.xp+' XP, +'+r.reward.mcoins+' MCOIN'+(r.reward.recipes.length?' i nowa receptura!':'')}catch(e){return (e as Error).message}};
 const count=(key:string|null)=>key?inventory.find(i=>i.itemKey===key)?.quantity||0:0;
 const name=(key:string|null)=>inventory.find(i=>i.itemKey===key)?.itemName||BLOCKS.find(b=>b.key===key)?.name||'Pusty slot';
 const serverSlots=useRef(''),slotsReady=useRef(false);
 const [invReady,setInvReady]=useState(false);
 const invRef=useRef<{grid:(InvSlot|null)[];held:InvSlot|null}>({grid:Array(9).fill(null),held:null});
 const [invExtra,setInvExtra]=useState<{grid:(InvSlot|null)[];held:InvSlot|null}>({grid:Array(9).fill(null),held:null});
 const applySlots=(next:unknown)=>{if(!Array.isArray(next)||next.length!==36)return;setSlots(next as (InvSlot|null)[]);serverSlots.current=JSON.stringify(next)};
 const applyInv=(r:any)=>{ if(Array.isArray(r.slots))applySlots(r.slots); if(Array.isArray(r.grid))invRef.current.grid=r.grid; if(r.held!==undefined)invRef.current.held=r.held||null; setInvExtra({grid:invRef.current.grid,held:invRef.current.held}); serverSlots.current=JSON.stringify({slots:r.slots,grid:invRef.current.grid,held:invRef.current.held}); };
 const onInvState=(grid:(InvSlot|null)[],held:InvSlot|null)=>{ invRef.current={grid,held}; setInvExtra({grid,held}); };
 const saveSlots=(next:(InvSlot|null)[])=>{};
 useEffect(()=>{let alive=true;api<any>('/game/inventory',token).then(d=>{if(alive&&Array.isArray(d.slots)){applyInv(d);setEquipped(d.equipped||{helmet:null,chest:null,legs:null,boots:null});setCryptOpen(!!d.cryptOpen);slotsReady.current=true;setInvReady(true)}}).catch(()=>{});return()=>{alive=false}},[token]);
 useEffect(()=>{
  const json=JSON.stringify(slots);
  localStorage.setItem('ms_slots2',json);
  localStorage.setItem('ms_slots_uid',String(user.id));
  if(!slotsReady.current)return;
  const payload=JSON.stringify({slots,grid:invRef.current.grid,held:invRef.current.held});
  if(payload===serverSlots.current)return;
  const id=window.setTimeout(()=>{serverSlots.current=payload;api('/game/inventory',token,{method:'PUT',body:payload}).catch((e:any)=>{const d=e&&e.data;if(d&&Array.isArray(d.slots))applyInv(d)})},400);
  return()=>window.clearTimeout(id);
 },[slots,invExtra,token]);
 
 const selectedKey=slots[selected]&&count(slots[selected]!.k)>0?slots[selected]!.k:null;
 lightRef.current=blocks.some(b=>b.blockKey==='torch'&&Math.abs(b.x-pos.current.x)+Math.abs(b.y-pos.current.y)<=6)?5:2.5;/* połowa boku widocznego kwadratu: 1,5 → 3×3, 3 → 6×6 */const weaponDmg=Math.round(((WEAPON_DAMAGE as any)[selectedKey||'fist']||1)+lvl.dmg);
 const remSet=useMemo(()=>new Set(removed.map(b=>b.x+','+b.y)),[removed]);
 const holeAt=(x:number,y:number)=>remSet.has(x+','+y);
 const resAt=(x:number,y:number)=>remSet.has(x+','+y)?null:resourceAt(x,y);
 const blocked=(x:number,y:number)=>{if(!cryptOpen&&x===CRYPT_GATE.x&&y===CRYPT_GATE.y)return true;const t=tileAt(x,y);return t==='water'||t==='bank'||t==='house'||t==='minewall'||t==='mineentry'||t==='mineexit'||t==='farm'||t==='intwall'||(!!resAt(x,y)&&resAt(x,y)!=='flower')||blocks.some(b=>b.x===x&&b.y===y)||CHESTS.some((c:any)=>c.x===x&&c.y===y)||NPCS.some(n=>n.x===x&&n.y===y)};
 const mobBlocked=(x:number,y:number)=>{const rx=Math.round(x),ry=Math.round(y),t=tileAt(rx,ry);if(remSet.has(rx+','+ry))return true;return t==='water'||t==='bank'||t==='house'||t==='minewall'||t==='mineentry'||t==='intwall'||!!resAt(rx,ry)||blocks.some(b=>b.x===rx&&b.y===ry)||CHESTS.some((c:any)=>c.x===rx&&c.y===ry)||NPCS.some(n=>n.x===rx&&n.y===ry)};
 const cellAt=(clientX:number,clientY:number)=>{const c=canvas.current;if(!c)return null;const r=c.getBoundingClientRect(),sx=(clientX-r.left)*c.width/r.width,sy=(clientY-r.top)*c.height/r.height,camX=(pos.current.x+.5)*32-c.width/2,camY=(pos.current.y+.5)*32-c.height/2;return{x:Math.floor((sx+camX)/32),y:Math.floor((sy+camY)/32)}};
 const addEffect=(x:number,y:number,text:string,color:string)=>effectsRef.current.push({x,y,text,color,born:performance.now()});
 const savePos=async(x:number,y:number)=>{pos.current={x,y};setCoords({x,y});onMove(x,y);try{await api('/game/position',token,{method:'PUT',body:JSON.stringify({x,y})})}catch{}};
 const syncHp=(value:number)=>{const now=performance.now();if(now-lastHpSync.current>1400){lastHpSync.current=now;api('/game/player/state',token,{method:'PUT',body:JSON.stringify({health:value,hunger:hungerRef.current,energy:user.energy})}).catch(()=>{})}};
 const enterMine=()=>{if(isMine(pos.current.x,pos.current.y)){setHint('Już jesteś w kopalni');return}const d=mineDoor();if(Math.abs(pos.current.x-d.x)+Math.abs(pos.current.y-d.y)>7){setHint('Podejdź do wejścia kopalni');return}savePos(MINE_SPAWN.x,MINE_SPAWN.y);setTarget(null);setHint('Kopalnia: wchodzisz coraz głębiej. Uważaj na potwory i szukaj skrzyń!')};
 const exitMine=()=>{if(!isMine(pos.current.x,pos.current.y))return;savePos(MINE_RETURN.x,MINE_RETURN.y);setTarget(null);setHint('Wróciłeś do wioski.')};
 const openChest=async(ch:any)=>{try{const r=await api<{slots:ChestSlot[];name:string;seeded:boolean;mcoins:number;xp:number}>('/game/chest/get',token,{method:'POST',body:JSON.stringify({id:ch.id,px:pos.current.x,py:pos.current.y})});setChestId(ch.id);setChestName(r.name);setChestSlots(r.slots);setChestNote(r.seeded&&(r.mcoins||r.xp)?'+'+r.mcoins+' MCOIN, +'+r.xp+' XP':'');if(r.seeded)setOpenedChests(v=>v.includes(ch.id)?v:[...v,ch.id]);onRefresh()}catch(e){setHint((e as Error).message)}};
  const chestSort=async()=>{if(!chestId)return;try{const r=await api<any>('/game/chest/sort',token,{method:'POST',body:JSON.stringify({id:chestId,px:pos.current.x,py:pos.current.y})});setChestSlots(r.slots)}catch(e){setChestNote((e as Error).message)}};
 const chestTakeAll=async()=>{if(!chestId)return;try{const r=await api<any>('/game/chest/takeall',token,{method:'POST',body:JSON.stringify({id:chestId,px:pos.current.x,py:pos.current.y})});setChestSlots(r.slots);applySlots(r.invSlots);setChestNote(r.moved>0?'Zabrano '+r.moved+' sztuk':'Ekwipunek pełny');onRefresh()}catch(e){setChestNote((e as Error).message)}};
 const chestDeposit=async()=>{if(!chestId)return;const key=selectedKey;if(!key){setChestNote('Wybierz przedmiot na pasku podręcznym');return}try{const r=await api<{slots:ChestSlot[]}>('/game/chest/deposit',token,{method:'POST',body:JSON.stringify({id:chestId,itemKey:key,qty:Math.min(64,count(key)),px:pos.current.x,py:pos.current.y})});setChestSlots(r.slots);setChestNote('');applySlots((r as any).invSlots);onRefresh()}catch(e){setChestNote((e as Error).message)}};
  const chestWithdraw=async(slot:number,qty:number)=>{if(!chestId)return;try{const r=await api<{slots:ChestSlot[]}>('/game/chest/withdraw',token,{method:'POST',body:JSON.stringify({id:chestId,slot,qty,px:pos.current.x,py:pos.current.y})});setChestSlots(r.slots);setChestNote('');applySlots((r as any).invSlots);onRefresh()}catch(e){setChestNote((e as Error).message)}};
 useEffect(()=>{api<any>('/game/worlds',token).then(d=>{setWorldsList(d.worlds||[]);setMenuMode(d.mode||null)}).catch(()=>{})},[token]);
 const enterWorld=async(msg?:string)=>{
   try{
     const d=await api<any>('/game/world',token);
     setBlocks(d.blocks);setRemoved(d.removed);setFills(d.fills||[]);setCrops(d.crops||[]);
     setChoosingWorld(false);keys.current={};sfx('level');
     setHint(msg||'Witaj w świecie!');
   }catch(e){setHint((e as Error).message)}
 };
 const menuCreate=async()=>{try{const r=await api<any>('/game/worlds/new',token,{method:'POST',body:JSON.stringify({name:''})});setWorldsList(r.worlds||[]);await enterWorld('Utworzono nowy świat')}catch(e){setHint((e as Error).message)}};
 const menuSelect=async(id:string)=>{try{await api('/game/worlds/select',token,{method:'POST',body:JSON.stringify({id})});await enterWorld()}catch(e){setHint((e as Error).message)}};
 const menuDelete=async(id:string)=>{try{const r=await api<any>('/game/worlds/delete',token,{method:'POST',body:JSON.stringify({id})});setWorldsList(r.worlds||[]);setHint('Usunięto świat')}catch(e){setHint((e as Error).message)}};
 const menuMp=async()=>{try{await api('/game/worlds/mode',token,{method:'POST',body:JSON.stringify({mode:'mp'})});await enterWorld('Dołączono do świata wieloosobowego')}catch(e){setHint((e as Error).message)}};
 const chooseWorld=async(mode:string)=>{
   try{
     await api('/game/world/mode',token,{method:'POST',body:JSON.stringify({mode})});
     const d=await api<{blocks:WorldBlock[];removed:{x:number;y:number}[];fills?:WorldBlock[]}>('/game/world',token);
     setBlocks(d.blocks);setRemoved(d.removed);setFills(d.fills||[]);
     setWorldMode(mode);setChoosingWorld(false);keys.current={};setHint(mode==='public'?'Świat publiczny: budowle i dziury są wspólne':'Twój własny świat: tylko Ty widzisz zmiany');
   }catch(e){setHint((e as Error).message)}
 };
 const farmTile=()=>({x:Math.round(pos.current.x+direction.current.x),y:Math.round(pos.current.y+direction.current.y)});
 const cropAt=(x:number,y:number)=>crops.find(c=>c.x===x&&c.y===y);
 const cropAction=async()=>{
   const {x,y}=farmTile();
   try{
     if(cropAt(x,y)){
       const r=await api<any>('/game/crop/harvest',token,{method:'POST',body:JSON.stringify({x,y})});
       applySlots(r.invSlots);setCrops(r.crops||[]);setHint('Zebrano pszenicę (+2, nasiona)');sfx('craft');onRefresh();
     }else{
       const r=await api<any>('/game/crop/plant',token,{method:'POST',body:JSON.stringify({x,y})});
       applySlots(r.invSlots);setCrops(r.crops||[]);setHint('Posadzono pszenicę');sfx('place');
     }
   }catch(e){setHint((e as Error).message)}
 };
 const equip=async(slot:string,itemKey:string|null)=>{
   try{
     const r=await api<any>('/game/equip',token,{method:'POST',body:JSON.stringify({slot,itemKey})});
     setEquipped(r.equipped||{});sfx('craft');
     setHint(itemKey?'Założono: '+name(itemKey):'Zdjęto pancerz');
   }catch(e){setHint((e as Error).message)}
 };
 const doorReturn=useRef({x:12,y:14});const nearbyTable=()=>blocks.some(b=>b.blockKey==='crafting_table'&&Math.abs(b.x-pos.current.x)+Math.abs(b.y-pos.current.y)<=2);
 const nearbyFurnace=()=>blocks.some(b=>b.blockKey==='furnace'&&Math.abs(b.x-pos.current.x)+Math.abs(b.y-pos.current.y)<=2);
 const nearCrypt=()=>Math.abs(pos.current.x-CRYPT_GATE.x)+Math.abs(pos.current.y-CRYPT_GATE.y)<=2;
 const openCrypt=async()=>{
   try{
     const r=await api<any>('/game/crypt/open',token,{method:'POST'});
     applySlots(r.invSlots);setCryptOpen(true);sfx('level');
     setHint('Krypta otwarta! Uwa\u017Caj na stra\u017Cnik\u00F3w.');
     const room={x:CRYPT_GATE.x,y:CRYPT_GATE.y-5}, types=['zombie','skeleton','creeper','spider'];
     for(let i=0;i<4;i++){
       const wt=types[i],wd:any=(MOB_TYPES as any)[wt];
       const x=room.x+(i%2),y=room.y+Math.floor(i/2);
       mobsRef.current.push({id:'crypt-'+(++wildSeq.current),type:wt,name:wd.name,x,y,sx:x,sy:y,hp:wd.hp,maxHp:wd.hp,dmg:wd.dmg,speed:wd.speed,xp:wd.xp,alive:true,respawn:0,nextAttack:0,hit:0,dirX:0,dirY:1});
     }
   }catch(e){setHint((e as Error).message)}
 };
 const nearbyAlchemy=()=>blocks.some(b=>b.blockKey==='alchemy_table'&&Math.abs(b.x-pos.current.x)+Math.abs(b.y-pos.current.y)<=2);
 const brew=async(potion:string)=>{try{const r=await api<any>('/game/brew',token,{method:'POST',body:JSON.stringify({potion,px:pos.current.x,py:pos.current.y})});applySlots(r.invSlots);sfx('craft');onRefresh();return 'Uwarzono: '+r.name}catch(e){return (e as Error).message}};
 const smelt=async(ore:string,count:number)=>{
   try{
     const r=await api<any>('/game/furnace',token,{method:'POST',body:JSON.stringify({ore,count,px:pos.current.x,py:pos.current.y,slots,grid:invRef.current.grid,held:invRef.current.held})});
     applyInv(r); markTut('craft'); sfx('craft'); onRefresh();
     return {ok:true,message:'Wytopiono: '+(ITEMS[r.item]?.[0]||r.item)+' x'+r.smelted};
   }catch(e:any){ const d=e&&e.data; if(d&&Array.isArray(d.slots))applyInv(d); return {ok:false,message:(e as Error).message}; }
 };
 const openBuilding=(b:Building)=>{const d=buildingDoor(b);if(!d)return;if(Math.abs(pos.current.x-d.x)+Math.abs(pos.current.y-d.y)>5.5){setHint('Podejdź do drzwi budynku');return}doorReturn.current={x:d.x,y:d.y+1};const sp=interiorSpawn(b);savePos(sp.x,sp.y);setTarget(null);setHint('Wszedłeś do: '+b.name)};const exitBuilding=()=>{const b=interiorAt(pos.current.x,pos.current.y);const d=b?buildingDoor(b):null;const r=d?{x:d.x,y:d.y+1}:doorReturn.current;savePos(r.x,r.y);setTarget(null);setHint('Wyszedłeś na zewnątrz.')};
 const lastLevel=useRef(user.level);
 useEffect(()=>{ if(user.level>lastLevel.current){ lastLevel.current=user.level; sfx('level'); setHint('Poziom '+user.level+'! Więcej HP, szybsze kopanie i obrażenia.'); } else lastLevel.current=user.level; },[user.level]);
 const hurtPlayer=(dmg:number)=>{if(deadRef.current)return;hurtRef.current=performance.now();setHurt(hurtRef.current);const next=Math.max(0,hpRef.current-dmg);hpRef.current=next;setHp(next);addEffect(pos.current.x,pos.current.y,'-'+dmg,'#ff6b6b');syncHp(next);if(next<=0){deadRef.current=true;setDead(true);window.setTimeout(()=>{pos.current={...SPAWN};setCoords({...SPAWN});hpRef.current=hpMax;setHp(hpMax);deadRef.current=false;setDead(false);setHint('Zginąłeś! Odrodziłeś się we wsi.');api('/game/position',token,{method:'PUT',body:JSON.stringify(SPAWN)}).catch(()=>{});api('/game/player/state',token,{method:'PUT',body:JSON.stringify({health:100,hunger:user.hunger,energy:user.energy})}).catch(()=>{});onRefresh()},1900)}};
 const attackMob=async(m:MobState)=>{if(!m.alive||deadRef.current)return;const dist=Math.abs(m.x-pos.current.x)+Math.abs(m.y-pos.current.y);if(dist>3.6){setHint('Podejdź bliżej, aby zaatakować');return}const now=performance.now();if(now-lastAttack.current<300)return;lastAttack.current=now;swingRef.current=now;sfx('hit');try{const r=await api<any>('/game/combat/attack',token,{method:'POST',body:JSON.stringify({mobId:m.id,mobType:m.type,mx:m.x,my:m.y,px:pos.current.x,py:pos.current.y,weapon:selectedKey||'fist'})});m.hp=r.hp;m.hit=performance.now();addEffect(m.x,m.y,'-'+r.damage+(r.crit?'!':''),r.crit?'#ffe066':'#fff');applySlots(r.invSlots);if(r.killed){m.alive=false;m.respawn=performance.now()+25000;addEffect(m.x,m.y,'Pokonany!','#a8e879');setHint(r.loot?.length?'Łup: '+r.loot.map((l:any)=>l.itemName+' x'+l.quantity).join(', '):'Potwór pokonany! +'+r.xp+' XP');onRefresh()}}catch(e){setHint((e as Error).message)}};
 const nearestMob=()=>{let best:MobState|null=null,bd=4;for(const m of mobsRef.current){if(!m.alive)continue;const d=Math.abs(m.x-pos.current.x)+Math.abs(m.y-pos.current.y);if(d<bd){bd=d;best=m}}return best};
 const interactNearest=()=>{const p=pos.current;if(isInterior(p.x,p.y)){const ib=interiorAt(p.x,p.y);const ic=CHESTS.find((c:any)=>c.x!==undefined&&Math.abs(c.x-p.x)+Math.abs(c.y-p.y)<=3);if(ic){openChest(ic);return true}if(ib){const ex=interiorExit(ib);if(Math.abs(ex.x-p.x)+Math.abs(ex.y-p.y)<=1.6){exitBuilding();return true}const inpc=NPCS.find(n=>n.id===ib.npc);if(inpc){setNpc(inpc);return true}}return false}const chest=CHESTS.find((c:any)=>c.x!==undefined&&Math.abs(c.x-p.x)+Math.abs(c.y-p.y)<=3);if(chest){openChest(chest);return true}const b=BUILDINGS.find((b:any)=>{const d=buildingDoor(b);return d&&Math.abs(d.x-p.x)+Math.abs(d.y-p.y)<=5});if(b){openBuilding(b);return true}if(isMine(p.x,p.y)){if(Math.abs(MINE_EXIT.x-p.x)+Math.abs(MINE_EXIT.y-p.y)<=1.6){exitMine();return true}return false}const d=mineDoor();if(Math.abs(d.x-p.x)+Math.abs(d.y-p.y)<=7){enterMine();return true}return false};
 const FOOD_KEYS=['apple','bread','wheat','golden_apple','rotten_flesh','cod','salmon','tropical_fish'];
 const casting=useRef(0);
 const doFish=()=>{
   if(performance.now()<casting.current)return;
   casting.current=performance.now()+3200;
   setHint('Zarzuci\u0142e\u015B w\u0119dk\u0119... czekaj');
   window.setTimeout(async()=>{
     try{
       const r=await api<any>('/game/fish',token,{method:'POST',body:JSON.stringify({px:pos.current.x,py:pos.current.y})});
       applySlots(r.invSlots);sfx('craft');onRefresh();
       setHint('Z\u0142owiono: '+r.name+' x'+r.qty);
       addEffect(pos.current.x,pos.current.y,'+'+r.qty+' '+r.name,'#7ec8e8');
     }catch(e){setHint((e as Error).message)}
   },3000);
 };
 const eat=async(k:string)=>{
   try{
     const r=await api<any>('/game/eat',token,{method:'POST',body:JSON.stringify({itemKey:k})});
     applySlots(r.invSlots);markTut('eat');hungerRef.current=r.hunger;setHunger(r.hunger);sfx('craft');
     setHint('Zjedzono: '+name(k)+' · głód '+r.hunger+'/100');onRefresh();
   }catch(e){setHint((e as Error).message)}
 };
 const speedUntil=useRef(0);const usePotion=async(key:string)=>{try{const r=await api<any>('/game/potion/use',token,{method:'POST',body:JSON.stringify({itemKey:key})});applySlots(r.invSlots);if(r.effect==='heal'){hpRef.current=hpMax;setHp(hpMax);setHint('Mikstura leczenia: zdrowie 100%')}else{speedUntil.current=performance.now()+r.duration;setHint('Mikstura szybkości: 60 s')}onRefresh()}catch(e){setHint((e as Error).message)}};const primaryAction=()=>{if(deadRef.current)return;if(FOOD_KEYS.includes(selectedKey||'')){eat(selectedKey!);return}if(selectedKey==='bed'){const now=performance.now();dayOffset.current+=1440000-((now+dayOffset.current)%1440000);setHint('Przespałeś noc — jest ranek');return;}if(selectedKey==='potion_heal'||selectedKey==='potion_speed'){usePotion(selectedKey);return}if(selectedKey==='fishing_rod'){doFish();return}const m=nearestMob();if(m){attackMob(m);return}if(interactNearest())return;doMine({x:Math.round(pos.current.x+direction.current.x),y:Math.round(pos.current.y+direction.current.y)})};
 const miningRef=useRef(false);
 const particlesRef=useRef<{x:number;y:number;vx:number;vy:number;born:number;color:string}[]>([]);
 const spawnParticles=(x:number,y:number,key:string)=>{
   const color=key==='block-stone'?'#8a8a8a':key==='block-wood'?'#a07a3a':key==='sand'?'#e0d090':key==='cobblestone'?'#777777':key==='gravel'?'#9a9a92':'#7a5a3a';
   for(let i=0;i<10;i++)particlesRef.current.push({x:x+.15+Math.random()*.7,y:y+.15+Math.random()*.7,vx:(Math.random()-.5)*.05,vy:-Math.random()*.07,born:performance.now(),color});
 };
 const [mining,setMining]=useState<{x:number;y:number;start:number;end:number}|null>(null);
 const mineRef=useRef<{x:number;y:number;start:number;end:number;timer:number}|null>(null);
 const isStoneTarget=(r:string|null,blk:WorldBlock|undefined)=>(!!r&&['stone','coal_ore','iron_ore','gold_ore','emerald_ore','diamond_ore'].includes(r))||(!!blk&&blk.blockKey==='block-stone');
 const mineTimeFor=(p:{x:number;y:number})=>{
   const fill=fills.find(f=>f.x===p.x&&f.y===p.y);
   const blk=fill||blocks.find(b=>b.x===p.x&&b.y===p.y);
   if(blk){ const r=null; const base=BLOCK_HARDNESS[blk.blockKey]||1; const power=isStoneTarget(r,blk)?(TOOL_POWER[selectedKey||'']||1):1; return base/power/(lvl.mine*skillEffects(skills).mine); }
   if(remSet.has(p.x+','+p.y))return 0;
   const r=resourceAt(p.x,p.y);
   if(r){ const base=RESOURCE_HARDNESS[r]||1; const power=isStoneTarget(r,undefined)?(TOOL_POWER[selectedKey||'']||1):1; return base/power; }
   const t=tileAt(p.x,p.y);
   if(!TILE_DROPS[t])return 0;
   return HARDNESS[t]||0.6;
 };
 const stopMine=()=>{ const m=mineRef.current; if(m)window.clearTimeout(m.timer); mineRef.current=null; setMining(null); };
 const startMine=(p:{x:number;y:number})=>{
   if(Math.abs(p.x-pos.current.x)+Math.abs(p.y-pos.current.y)>3){setHint('Za daleko – kopać można w promieniu 3 kratek');return}
   const dur=mineTimeFor(p);
   if(!dur){setHint('Nie ma tu czego kopać');return}
   stopMine();
   const start=performance.now(), ms=Math.max(150,dur*1000), end=start+ms;
   const timer=window.setTimeout(()=>{ mineRef.current=null; setMining(null); doMine(p); }, ms);
   mineRef.current={x:p.x,y:p.y,start,end,timer};
   setMining({x:p.x,y:p.y,start,end});
 };
 const canMineAt=(p:{x:number;y:number})=>{
   if(fills.some(b=>b.x===p.x&&b.y===p.y))return true;
   if(blocks.some(b=>b.x===p.x&&b.y===p.y))return true;
   if(remSet.has(p.x+','+p.y))return false;
   if(resourceAt(p.x,p.y))return true;
   return !!TILE_DROPS[tileAt(p.x,p.y)];
 };
 const doMine=async(p:{x:number;y:number})=>{
  if(Math.abs(p.x-pos.current.x)+Math.abs(p.y-pos.current.y)>3){setHint('Za daleko – kopać można w promieniu 3 kratek');return}
  if(!canMineAt(p)){setHint('Nie ma tu czego kopać');return}
  if(miningRef.current)return;
  miningRef.current=true;
  try{
   const r=await api<{name:string;qty:number;invSlots?:unknown}>('/game/world/mine',token,{method:'POST',body:JSON.stringify({...p,px:pos.current.x,py:pos.current.y})});
   setBlocks(v=>v.filter(b=>b.x!==p.x||b.y!==p.y));
   setRemoved(v=>[...v.filter(b=>b.x!==p.x||b.y!==p.y),p]);
   applySlots(r.invSlots);markTut('mine');sfx('mine');spawnParticles(p.x,p.y,r.blockKey||'');onRefresh();setHint('+'+r.qty+' '+r.name);addEffect(p.x,p.y,'+'+r.qty+' '+r.name,'#a8e879');
  }catch(e){setHint((e as Error).message)}
  finally{miningRef.current=false}
 };
  const doPlace=async(p:{x:number;y:number})=>{if(crops.some(c=>c.x===p.x&&c.y===p.y)){setHint('Coś tu rośnie');return}if(!selectedKey){setHint('Wybierz blok na pasku podręcznym');return}if(Math.abs(p.x-pos.current.x)+Math.abs(p.y-pos.current.y)>3){setHint('Za daleko – budować można w promieniu 3 kratek');return}if(Math.round(pos.current.x)===p.x&&Math.round(pos.current.y)===p.y){setHint('Nie możesz postawić bloku pod sobą');return}if(blocked(p.x,p.y)){setHint('Nie można budować na tym polu');return}if(!count(selectedKey)){setHint('Nie masz już tego bloku');return}if(blocks.some(b=>b.x===p.x&&b.y===p.y)){setHint('To miejsce jest zajęte');return}try{const r=await api<{invSlots?:unknown;fill?:boolean}>('/game/world/place',token,{method:'POST',body:JSON.stringify({...p,itemKey:selectedKey,px:pos.current.x,py:pos.current.y})});applySlots(r.invSlots);setRemoved(v=>v.filter(b=>b.x!==p.x||b.y!==p.y));if(r.fill)setFills(v=>[...v.filter(b=>b.x!==p.x||b.y!==p.y),{...p,blockKey:selectedKey}]);else setBlocks(v=>[...v,{...p,blockKey:selectedKey}]);sfx('place');spawnParticles(p.x,p.y,selectedKey);onRefresh();setHint('Postawiono: '+name(selectedKey))}catch(e){setHint((e as Error).message)}};
 const onWorldDown=(e:React.PointerEvent<HTMLCanvasElement>)=>{
  if(choosingWorld||bagOpen||building||chestId||deadRef.current)return;
  const p=cellAt(e.clientX,e.clientY);if(!p)return;
  setTarget(p);
  if(e.button===2){e.preventDefault();doPlace(p);return}
  const mob=mobsRef.current.find(m=>m.alive&&Math.abs(m.x-p.x)<1.4&&Math.abs(m.y-p.y)<1.4);
  if(mob){attackMob(mob);return}
  const chest=CHESTS.find((c:any)=>c.x===p.x&&c.y===p.y);
  const b=buildingAt(p.x,p.y);
  const n=isInterior(pos.current.x,pos.current.y)?(()=>{const ib=interiorAt(pos.current.x,pos.current.y);const s0=ib&&interiorNpcSpot(ib);const n0=ib&&NPCS.find(q=>q.id===ib.npc);return n0&&s0&&s0.x===p.x&&s0.y===p.y?n0:undefined})():NPCS.find(n=>n.x===p.x&&n.y===p.y);
  const entry=tileAt(p.x,p.y)==='mineentry';
  if(chest||b||n||entry){pointer.current={point:p,timer:null,interact:{chest,building:b,npc:n,entry}};return}
  startMine(p);
  pointer.current={point:p,timer:null};
  e.currentTarget.setPointerCapture(e.pointerId);
 };
 const onWorldMove=(e:React.PointerEvent<HTMLCanvasElement>)=>{
  const st=pointer.current;if(!st)return;
  const p=cellAt(e.clientX,e.clientY);if(!p)return;
  if(p.x===st.point.x&&p.y===st.point.y)return;
  st.point=p;setTarget(p);
 };
 const onWorldUp=()=>{
  const st=pointer.current;if(!st)return;
  if(st.timer)window.clearInterval(st.timer);
  if(!st.interact)stopMine();
  if(st.interact){
   const {chest,building:b,npc:n,entry}=st.interact;
   if(chest)openChest(chest);
   else if(b)openBuilding(b);
   else if(entry)enterMine();
   else if(n)Math.abs(n.x-pos.current.x)+Math.abs(n.y-pos.current.y)>5?setHint('Podejdź bliżej: '+n.name):setNpc(n);
  }
  pointer.current=null;
 };
  const joystickMove=(e:React.PointerEvent<HTMLDivElement>)=>{const r=e.currentTarget.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.max(1,Math.hypot(dx,dy)),mag=Math.min(1,len/(r.width*.34));joy.current={x:dx/len*mag,y:dy/len*mag};setJoyVisual(joy.current)};
 const joystickStart=(e:React.PointerEvent<HTMLDivElement>)=>{e.currentTarget.setPointerCapture(e.pointerId);joystickMove(e)};
 const joystickEnd=()=>{joy.current={x:0,y:0};setJoyVisual({x:0,y:0})};
 useEffect(()=>{const end=()=>{joy.current={x:0,y:0};setJoyVisual({x:0,y:0});keys.current={}};window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end);window.addEventListener('blur',end);return()=>{window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);window.removeEventListener('blur',end)}},[]);
 const toggleFullscreen=async()=>{try{if(!document.fullscreenElement){const el=canvas.current?.closest('.mmo-shell') as HTMLElement|null;if(el)await el.requestFullscreen();else await document.documentElement.requestFullscreen();setFullscreen(true)}else{await document.exitFullscreen();setFullscreen(false)}}catch{setHint('Pełny ekran nie jest dostępny')}};
 useEffect(()=>{const onFs=()=>setFullscreen(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',onFs);return()=>document.removeEventListener('fullscreenchange',onFs)},[]);
 useEffect(()=>{const down=(e:KeyboardEvent)=>{const tag=(e.target as any)?.tagName;if(tag==='INPUT'||tag==='TEXTAREA')return;if(choosingWorld)return;const k=e.key.toLowerCase();if(k==='t'){e.preventDefault();setChatOpen(true);return}if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){e.preventDefault();keys.current[k]=true}if(k>='1'&&k<='9'&&!bagOpen)setSelected(Number(k)-1);if(k==='e'){e.preventDefault();setBagOpen(v=>!v)}if(k==='f'||k===' '){e.preventDefault();primaryAction()}if(k==='p'){e.preventDefault();forceWeather()}if(k==='escape'){setBagOpen(false);setNpc(null);setBuilding(null);setChestId(null);setChatOpen(false);setSettingsOpen(false)}};const up=(e:KeyboardEvent)=>{keys.current[e.key.toLowerCase()]=false};window.addEventListener('keydown',down);window.addEventListener('keyup',up);return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up)}},[choosingWorld,bagOpen,selectedKey,openedChests,building,chestId]);
 useEffect(()=>{
  const c=canvas.current,ctx=c?.getContext('2d');if(!c||!ctx)return;let raf=0,last=0;
  const frame=(time:number)=>{
   const rect=c.getBoundingClientRect();if(rect.width>0&&(c.width!==Math.round(rect.width)||c.height!==Math.round(rect.height))){c.width=Math.round(rect.width);c.height=Math.round(rect.height)}
   const dt=Math.min((time-last)/16.67,2);last=time;
   {
     const w=weatherRef.current;
     if(time>w.until){
       const r=Math.random();
       const snowy=biome(pos.current.x,pos.current.y)==='snowy'||biome(pos.current.x,pos.current.y)==='cherry';
       const kind= r<.16 ? 'rain' : (r<.22&&snowy) ? 'snow' : 'clear';
       setWeather(kind,time+(120+Math.random()*180)*1000);
     }
     w.intensity+=((w.target||0)-w.intensity)*Math.min(1,.02*dt);
   }
   const ps=particlesRef.current;
   for(let i=ps.length-1;i>=0;i--){const q=ps[i];q.x+=q.vx*dt;q.y+=q.vy*dt;q.vy+=.004*dt;if(time-q.born>700)ps.splice(i,1)}
   if(!Number.isFinite(pos.current.x)||!Number.isFinite(pos.current.y))pos.current={...SPAWN};
   const k=keys.current,j=joy.current;let dx=j.x+(k.d||k.arrowright?1:0)-(k.a||k.arrowleft?1:0),dy=j.y+(k.s||k.arrowdown?1:0)-(k.w||k.arrowup?1:0),len=Math.hypot(dx,dy);
   if(len>.08&&time-lastStep.current>420){lastStep.current=time;sfx('step')}
   if(len>1){dx/=len;dy/=len}
   if(!deadRef.current&&blocked(Math.round(pos.current.x),Math.round(pos.current.y))){const bx=Math.round(pos.current.x),by=Math.round(pos.current.y);let f:any=null;for(let r=1;r<=6&&!f;r++)for(let ddy=-r;ddy<=r&&!f;ddy++)for(let ddx=-r;ddx<=r;ddx++){if(Math.max(Math.abs(ddx),Math.abs(ddy))===r&&!blocked(bx+ddx,by+ddy)){f={x:bx+ddx,y:by+ddy};break}}if(f)pos.current=f}
    if(len>.08&&!deadRef.current){
    const bounds=boundsFor(pos.current.x,pos.current.y);
    const nx=pos.current.x+dx*(performance.now()<speedUntil.current?.115:.075)*dt,ny=pos.current.y+dy*(performance.now()<speedUntil.current?.115:.075)*dt;
    if(!blocked(Math.round(nx),Math.round(pos.current.y))&&!holeAt(Math.round(nx),Math.round(pos.current.y)))pos.current.x=Math.max(bounds.minX,Math.min(bounds.maxX,nx));
    if(!blocked(Math.round(pos.current.x),Math.round(ny))&&!holeAt(Math.round(pos.current.x),Math.round(ny)))pos.current.y=Math.max(bounds.minY,Math.min(bounds.maxY,ny));
    direction.current=Math.abs(dx)>Math.abs(dy)?{x:Math.sign(dx),y:0}:{x:0,y:Math.sign(dy)};
   }
   const px=pos.current.x,py=pos.current.y,inMine=isMine(px,py);
   // prosta AI potworów: budzą się, gdy podejdziesz, i gonią Cię po kopalni
   if(!deadRef.current){
    const night=dayRef.current>0.25&&dayRef.current<0.75;
    const eqPts=ARMOR_SLOTS.reduce((acc,sl)=>acc+(equipped[sl]&&ARMOR[equipped[sl]]?ARMOR[equipped[sl]].points:0),0);
    const armorReduce=Math.min(.6,eqPts*.02);
    if(night&&!inMine&&time-lastSpawn.current>9000&&mobsRef.current.filter(w=>w.id.startsWith('wild-')).length<6){
      lastSpawn.current=time;
      for(let tries=0;tries<12;tries++){
        const ang=Math.random()*Math.PI*2, dist=6+Math.random()*4;
        const wx=Math.round(px+Math.cos(ang)*dist), wy=Math.round(py+Math.sin(ang)*dist);
        if(mobBlocked(wx,wy))continue;
        const pool=['zombie','skeleton','spider','creeper','enderman'];
        const wt=pool[Math.floor(Math.random()*pool.length)], wd:any=(MOB_TYPES as any)[wt];
        mobsRef.current.push({id:'wild-'+(++wildSeq.current),type:wt,name:wd.name,x:wx,y:wy,sx:wx,sy:wy,hp:wd.hp,maxHp:wd.hp,dmg:wd.dmg,speed:wd.speed,xp:wd.xp,alive:true,respawn:0,nextAttack:0,hit:0,dirX:0,dirY:1});
        break;
      }
    }
    if(!night&&mobsRef.current.some(w=>w.id.startsWith('wild-'))){
      mobsRef.current=mobsRef.current.filter(w=>!w.id.startsWith('wild-'));
    }
    for(const m of mobsRef.current){
     if(!m.alive){if(m.respawn&&time>m.respawn){m.alive=true;m.hp=m.maxHp;m.x=m.sx;m.y=m.sy;m.nextAttack=0}continue}
     const def:any=(MOB_TYPES as any)[m.type]||{};
     const boss=!!def.boss;
     const hpPct=m.hp/m.maxHp, enraged=boss&&hpPct<.5, fury=boss&&hpPct<.25;
     if(!(inMine||night||boss))continue;
     const d=Math.abs(m.x-px)+Math.abs(m.y-py);
     if(d>(boss?18:10))continue;
     if(def.ranged&&d>2.2&&d<6.5){
       if(time>m.nextAttack){m.nextAttack=time+1800;m.hit=time;addEffect(m.x,m.y,'✦','#d8d4c4');hurtPlayer(Math.max(1,Math.round(m.dmg*(1-armorReduce))))}
       m.dirX=Math.sign(px-m.x)||0;m.dirY=Math.sign(py-m.y)||0;
       continue;
     }
     if(d>=.8){
      const ax=Math.sign(px-m.x)||0,ay=Math.sign(py-m.y)||0,step=m.speed*5*dt*(fury?1.8:enraged?1.3:1);
      const mx=m.x+ax*step,my=m.y+ay*step;
      if(!mobBlocked(mx,m.y))m.x=mx;
      if(!mobBlocked(m.x,my))m.y=my;
      m.dirX=ax;m.dirY=ay;
     }
     if(d<1.5&&time>m.nextAttack){
       m.nextAttack=time+(boss?(fury?550:enraged?700:900):1150);m.hit=time;
       hurtPlayer(Math.max(1,Math.round(m.dmg*(1-armorReduce)*(fury?1.5:enraged?1.25:1))));
       if(boss)addEffect(m.x,m.y,fury?'FURIA!':enraged?'FAZA II':'CIOS!',fury?'#ff3a2a':'#ff9a2a');
     }
    }
   }
   effectsRef.current=effectsRef.current.filter(e=>time-e.born<950);
   if(time-lastHunger.current>30000){lastHunger.current=time;const h=Math.max(0,hungerRef.current-1);hungerRef.current=h;setHunger(h);if(Math.floor(h)%5===0)syncHp(hpRef.current)}
   if(hungerRef.current<=0&&!deadRef.current&&time-lastStarve.current>8000){lastStarve.current=time;hurtPlayer(1)}
   if(time-lastRegen.current>5000){lastRegen.current=time;if(!deadRef.current&&hungerRef.current>=30&&hpRef.current<hpMax){const nv=Math.min(hpMax,hpRef.current+3);hpRef.current=nv;setHp(nv)}}
   const camX=px*32-c.width/2,camY=py*32-c.height/2;
   drawScene(ctx,c,{camX,camY,time,remSet,blocks,fills,crops,cryptOpen,weather:weatherRef,mine:mineRef,particles:particlesRef.current,target,walking:len>.08,dir:direction.current,name:user.minecraftUsername||'Wędrowiec',marks:marksRef.current,px,py,skin:skinImage(user.minecraftUsername||'Steve'),cape:walletRef.current.cape?capeImage(walletRef.current.cape):null,mobs:mobsRef.current,chests:CHESTS,players:(onlineRef.current||[]).filter(p=>zoneAt(p.x,p.y)===zoneAt(px,py)),effects:effectsRef.current,swingAt:swingRef.current,hurtAt:hurtRef.current,light:lightRef.current,day:dayRef.current});
   dayRef.current=((time+dayOffset.current)/1440000)%1;if(time-lastHud.current>450){setCoords({x:Math.round(px),y:Math.round(py)});lastHud.current=time}
   if(len>.08&&time-lastSave.current>1300){onMove(Math.round(px),Math.round(py));lastSave.current=time}
   if(time-lastPresence.current>6000){lastPresence.current=time;api('/game/presence',token,{method:'POST',body:JSON.stringify({x:Math.round(px),y:Math.round(py),zone:zoneAt(px,py)})}).catch(()=>{})}
   raf=requestAnimationFrame(frame);
  };
  raf=requestAnimationFrame(frame);return()=>cancelAnimationFrame(raf);
 },[blocks,fills,crops,cryptOpen,removed,remSet,target,user.minecraftUsername,onMove,token]);
 const inMine=isMine(coords.x,coords.y);
 const nearDoor=!inMine&&Math.abs(pos.current.x-mineDoor().x)+Math.abs(pos.current.y-mineDoor().y)<=7;
 const nearExit=inMine&&Math.abs(pos.current.x-MINE_EXIT.x)+Math.abs(pos.current.y-MINE_EXIT.y)<=1.6;
 const nearbyChest=CHESTS.find((c:any)=>c.x!==undefined&&Math.abs(c.x-pos.current.x)+Math.abs(c.y-pos.current.y)<=3);
 const nearbyBuilding=BUILDINGS.find((b:any)=>{const d=buildingDoor(b);return !!d&&Math.abs(d.x-pos.current.x)+Math.abs(d.y-pos.current.y)<=5.5});
 return <section className="mmo-shell rpg2d-shell">
  <div className="mmo-topline"><div><span className="mmo-zone-dot"/>{inMine?'KOPALNIA GŁĘBIN':'ZIELONE DOLINY'} <small>• {inMine?'NIEBEZPIECZNE PODZIEMIA':'WIOSKA WĘDROWCÓW'}</small></div><div className="mmo-coords"><Users size={12}/> {online.length} ONLINE　X: {coords.x}　Y: {coords.y}</div></div>
  <div className="mmo-scene rpg2d-scene">
   <div className="mc-hud">
    <div className="mc-hud-player"><b>{user.minecraftUsername||'Wędrowiec'}</b><span>♥ {Math.round(hp)}/{hpMax}</span><i><em style={{width:Math.max(0,Math.min(100,hp/hpMax*100))+'%'}}/></i></div>
    <div className="mc-hud-bars"><span>♥ {Math.round(hp)} HP</span><span>🍗 {hunger}</span><span>⚡ {user.energy}</span><span>★ {user.experience} XP</span><span><Swords size={12}/> {weaponDmg} DMG</span>{inMine?<span className="mine-tag"><Pickaxe size={12}/> KOPALNIA • POZIOM {mineLevelAt(coords.x,coords.y)}</span>:null}</div>
   </div>
   <button className="market-toggle" onClick={openMarket} title="Targ graczy"><Coins size={16}/></button><button className="shop-toggle" onClick={()=>setShopOpen(true)} title="Sklep"><ShoppingBag size={16}/></button><button className="profile-toggle" onClick={()=>setProfileOpen(true)} title="Profil"><UserRound size={16}/></button><button className="logout-toggle" onClick={onLogout} title="Wyloguj"><LogOut size={16}/></button><button className="fullscreen-toggle" onClick={toggleFullscreen} title="Pełny ekran">{fullscreen?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
   <canvas ref={canvas} width={960} height={540} className="mmo-canvas rpg2d-canvas" onPointerDown={onWorldDown} onPointerMove={onWorldMove} onPointerUp={onWorldUp} onPointerCancel={onWorldUp} onContextMenu={e=>e.preventDefault()}/>
   <div className="scene-vignette"/>
   <div className="joystick-area" onPointerDown={joystickStart} onPointerMove={e=>{if(e.buttons)joystickMove(e)}} onPointerUp={joystickEnd} onPointerCancel={joystickEnd}><div className="joy-ring"><div className="joy-knob" style={{transform:`translate(${joyVisual.x*27}px,${joyVisual.y*27}px)`}}/></div></div>
   <div className="scene-help">WSAD / JOYSTICK · LPM = KOP · PPM = POSTAW · F = AKCJA</div>
   <div className="context-actions">
    {nearExit?<button className="context-button" onClick={exitMine}><DoorOpen size={16}/> WYJDŹ Z KOPALNI</button>:null}
    {nearDoor?<button className="context-button" onClick={enterMine}><Pickaxe size={16}/> WEJDŹ DO KOPALNI</button>:null}
    {(()=>{const {x,y}=farmTile();const c=cropAt(x,y);if(!c&&tileAt(x,y)!=='farm')return null;const ripe=c&&Date.now()-c.t>=CROP_GROW_MS;return <button className="context-button" onClick={cropAction}><Utensils size={16}/> {c?(ripe?'ZBIERZ PSZENICĘ':'PSZENICA ROŚNIE'):'POSADŹ PSZENICĘ'}</button>})()}
 {nearCrypt()&&!cryptOpen?<button className="context-button" onClick={openCrypt}><DoorOpen size={16}/> OTW\u00D3RZ KRIPT\u0118</button>:null}
 {nearbyAlchemy()?<button className="context-button" onClick={()=>setAlchemyOpen(true)}><Sparkles size={16}/> ALCHEMIA</button>:null}
 {nearbyFurnace()?<button className="context-button" onClick={()=>setFurnaceOpen(true)}><Flame size={16}/> PIEC</button>:null}
 {nearbyTable()?<button className="context-button" onClick={()=>setCraftOpen(true)}><Package size={16}/> STÓŁ RZEMIEŚLNICZY</button>:null}
    {nearbyChest?<button className="context-button chest" onClick={()=>openChest(nearbyChest)}><Package size={16}/> OTWÓRZ SKRZYNIĘ</button>:null}
    {isInterior(coords.x,coords.y)?<button className="context-button" onClick={exitBuilding}><DoorOpen size={16}/> WYJDŹ Z BUDYNKU</button>:null}{!isInterior(coords.x,coords.y)&&nearbyBuilding?<button className="context-button" onClick={()=>openBuilding(nearbyBuilding)}><DoorOpen size={16}/> WEJDŹ DO: {nearbyBuilding.name}</button>:null}
   </div>
   <button className="bag-open" onClick={()=>{markTut('bag');setBagOpen(true)}}><Backpack size={17}/> EKWIPUNEK</button>
    <button className="map-open" onClick={()=>mapUnlocked?setMapOpen(true):setHint('Mapę dostaniesz za pierwsze zadanie od burmistrza')}><Map size={17}/> MAPA{mapUnlocked?'':' 🔒'}</button>
   <button className="action-button build-button" onPointerDown={e=>{e.preventDefault();doPlace(target||{x:Math.round(pos.current.x+direction.current.x),y:Math.round(pos.current.y+direction.current.y)})}} title="Postaw blok"><BrickWall size={20}/><small>STAWIAJ</small></button>
   <button className="action-button" onPointerDown={e=>{e.preventDefault();primaryAction()}} title="Atak / interakcja / wydobycie"><Crosshair size={22}/><small>AKCJA</small></button>
  </div>
  <div className="mmo-hotbar-wrap"><div className="hotbar-caption"><span className="sfx-toggle" onClick={()=>setSettingsOpen(true)} title="Ustawienia">⚙</span><span className="sfx-toggle" onClick={()=>{sfxMuted=!sfxMuted;if(rainNode)rainNode.g.gain.value=sfxMuted?0:.02*sfxScale;setHint(sfxMuted?'Dźwięk wyłączony':'Dźwięk włączony')}}>{sfxMuted?'🔇':'🔊'}</span><span><Package size={13}/> PASEK PODRĘCZNY</span><span>{selectedKey&&(WEAPON_DAMAGE as any)[selectedKey]?'BROŃ: '+weaponDmg+' DMG':'WYBIERZ SLOT 1–9'}</span></div><div className="mmo-hotbar">{slots.slice(0,9).map((s0,i)=>{const key=s0&&count(s0.k)>0?s0:null;return <button key={i} className={'hot-slot '+(selected===i?'chosen':'')} onClick={()=>setSelected(i)}><small>{i+1}</small><b className="hot-slot-texture">{key?<TextureIcon itemKey={key.k} itemName={name(key.k)} size={30}/>:<span className="empty-slot-plus">+</span>}</b><span>{key?key.n:''}</span>{key&&DURABILITY[key.k]&&<span className="dura"><i style={{width:Math.max(0,Math.min(100,100*((key.d??DURABILITY[key.k])/DURABILITY[key.k])))+'%'}}/></span>}</button>})}</div><div className="selected-item">{selectedKey?name(selectedKey):'Pusty slot'} <span>{selectedKey?'ILOŚĆ: '+count(selectedKey):'Przeciągnij przedmiot w ekwipunku (E)'}</span></div></div>
  {choosingWorld&&<div className="menu-screen">
    <div className="menu-box">
      <small className="menu-kicker">MINESTARS</small>
      <h1 className="menu-title">Wybierz świat gry</h1>
      {menuView==='root'?<>
        <p className="menu-text">Jeden gracz i własne światy albo wspólny świat ze wszystkimi.</p>
        <button className="menu-btn" onClick={()=>setMenuView('sp')}>
          <b>TRYB JEDNOOSOBOWY</b><small>Własne światy—twórz ich, ile chcesz, i wracaj do każdego</small>
        </button>
        <button className="menu-btn" onClick={menuMp}>
          <b>TRYB WIELOOSOBOWY</b><small>Jeden wspólny świat: bloki i dziury widzą wszyscy gracze</small>
        </button>
        {menuMode&&<small className="menu-last">Ostatnio grałeś: {menuMode==='mp'?'świat wieloosobowy':'tryb jednoosobowy'}</small>}
      </>:<>
        <p className="menu-text">Twoje światy ({worldsList.length})</p>
        <div className="menu-worlds">
          {worldsList.map(w=><div className="menu-world" key={w.id}>
            <b>{w.name}</b>
            <button className="menu-small" onClick={()=>menuSelect(w.id)}>GRAJ</button>
            <button className="menu-small del" onClick={()=>menuDelete(w.id)} disabled={worldsList.length<=1}>USUŃ</button>
          </div>)}
        </div>
        <div className="menu-row">
          <button className="menu-btn compact" onClick={menuCreate}><b>+ NOWY ŚWIAT</b><small>od zera</small></button>
          <button className="menu-small" onClick={()=>setMenuView('root')}>WRÓĆ</button>
        </div>
      </>}
    </div>
  </div>}
  {chatOpen&&<div className="chat-panel">
    <div className="chat-log">{chatMsgs.slice(-8).map(m=><div key={m.id}><b>{m.name}:</b> {m.text}</div>)}{!chatMsgs.length&&<i>Brak wiadomości. Napisz i wciśnij Enter.</i>}</div>
    <input autoFocus value={chatText} maxLength={140} placeholder="Czat... (Enter wyślij, Esc zamknij)"
      onChange={e=>setChatText(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();sendChat()}if(e.key==='Escape'){e.preventDefault();setChatOpen(false)}}}/>
  </div>}
  {settingsOpen&&<div className="mmo-modal-bg" onClick={()=>setSettingsOpen(false)}><div className="inv settings-panel" onClick={ev=>ev.stopPropagation()}>
    <div className="inv-head"><div><small>USTAWIENIA</small><h2>Dźwięk</h2></div><button onClick={()=>setSettingsOpen(false)} aria-label="Zamknij">×</button></div>
    <label className="setting-row">Skala UI <input type="range" min={80} max={130} value={uiScale} onChange={e=>setUiScale(Number(e.target.value))}/> <b>{uiScale}%</b></label>
    <label className="setting-row">Głośność <input type="range" min={0} max={100} value={volume} onChange={e=>setVolume(Number(e.target.value))}/> <b>{volume}%</b></label>
    <div className="setting-row"><button className="inv-close" onClick={()=>{sfxMuted=!sfxMuted;if(rainNode)rainNode.g.gain.value=sfxMuted?0:.02*sfxScale;setHint(sfxMuted?'Dźwięk wyłączony':'Dźwięk włączony')}}>{sfxMuted?'WŁĄCZ DŹWIĘK':'WYCISZ'}</button></div>
    <p className="inv-foot"><span>Klawisz T otwiera czat.</span></p>
  </div></div>}
  {!(tut.mine&&tut.craft&&tut.eat&&tut.bag)&&<div className="tut-panel"><b>PIERWSZE KROKI</b>
    <span className={tut.mine?'done':''}>Wykop blok—przytrzymaj LPM</span>
    <span className={tut.craft?'done':''}>Wytwórz przedmiot w siatce</span>
    <span className={tut.eat?'done':''}>Zjedz coś (wybierz jedzenie i F)</span>
    <span className={tut.bag?'done':''}>Otwórz ekwipunek (E)</span>
  </div>}
  {hint&&<div className="game-hint" onAnimationEnd={()=>setHint('')}>{hint}</div>}
  {bagOpen&&invReady&&<Inventory nick={user.minecraftUsername} cape={wallet.cape} inventory={inventory} slots={slots} setSlots={setSlots} selected={selected} onSelect={setSelected} recipes={recipes} onCraft={craft} onClose={()=>setBagOpen(false)} onSaveSlots={saveSlots} station="inventory" initialGrid={invExtra.grid} initialHeld={invExtra.held} onState={onInvState} equipped={equipped} onEquip={equip} hasTable={count('crafting_table')>0||blocks.some(b=>b.blockKey==='crafting_table'&&Math.abs(b.x-pos.current.x)+Math.abs(b.y-pos.current.y)<=5)}/>}
  {npc&&<NpcDialog npc={npc} inventory={inventory} done={done} recipes={recipes} rep={rep} onTurn={turnIn} onSell={sell} onBuy={async(k:string)=>{try{const r=await api<any>('/game/npc/buy',token,{method:'POST',body:JSON.stringify({itemKey:k})});onRefresh();return r.message}catch(e){return (e as Error).message}}} onClose={()=>setNpc(null)}/>}
  
  {profileOpen&&<ProfileModal user={user} wallet={wallet} skills={skills} points={skillPoints} onSpend={spendSkill} onRespec={respecSkills} onClose={()=>setProfileOpen(false)}/>}
   {marketOpen&&<MarketModal inventory={inventory} mcoins={user.mcoins} userId={user.id} listings={marketList} note={marketNote} onSell={marketSell} onBuy={marketBuy} onClose={()=>setMarketOpen(false)}/>}
  {shopOpen&&<ShopModal user={user} wallet={wallet} onExchange={exchange} onBuyCape={buyCape} onSendCode={sendCode} onVerify={verifyCode} onClose={()=>setShopOpen(false)}/>}
   {mapOpen&&<WorldMap px={pos.current.x} py={pos.current.y} onClose={()=>setMapOpen(false)}/>}
   {alchemyOpen&&invReady&&<AlchemyModal inventory={inventory} onBrew={brew} onClose={()=>setAlchemyOpen(false)}/>}
 {furnaceOpen&&invReady&&<FurnaceModal slots={slots} onSmelt={smelt} onClose={()=>setFurnaceOpen(false)}/>}
 {craftOpen&&invReady&&<CraftingModal inventory={inventory} slots={slots} setSlots={setSlots} onCraft={craft} onClose={()=>setCraftOpen(false)} onSaveSlots={saveSlots} station="table" initialGrid={invExtra.grid} initialHeld={invExtra.held} onState={onInvState}/>}
   {chestId&&<ChestModal name={chestName} slots={chestSlots} note={chestNote} onDeposit={chestDeposit} onWithdraw={chestWithdraw} onSort={chestSort} onTakeAll={chestTakeAll} onClose={()=>setChestId(null)}/>}
  {dead&&<div className="death-overlay"><Skull size={54}/><h2>ZGINĄŁEŚ</h2><p>Za chwilę odrodzisz się we wsi…</p></div>}
 </section>;
}
function App(){
 const [token,setToken]=useState(localStorage.getItem('ms_token')||''),[data,setData]=useState<Overview|null>(null),[tab,setTab]=useState<Tab>('world'),[loading,setLoading]=useState(true),[error,setError]=useState(''),[code,setCode]=useState(''),[linkOpen,setLinkOpen]=useState(false),[busy,setBusy]=useState(false),[toast,setToast]=useState('');
 const refresh=useCallback(async(t:string)=>{const d=await api<{user:User;inventory:Item[]}>('/game/state',t);setData(prev=>prev?{...prev,user:d.user,inventory:d.inventory}:prev)},[]);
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
