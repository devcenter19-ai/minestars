import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { drawScene } from './draw.js';
import { initAds } from './ads';
import { AdGateOverlay } from './AdGate';
import { NPCS, QUESTS, RECIPES, ITEMS, CRYPT_GATE, BOSS_GATE, levelStats, SKILL_MAX, SKILL_TREES, skillEffects, ARMOR, ARMOR_SLOTS, CROP_GROW_MS, SELL_PRICE, RARITY_PRICE, biome, DURABILITY, HARDNESS, RESOURCE_HARDNESS, BLOCK_HARDNESS, TOOL_POWER, TILE_DROPS, SIZE, tileAt, resourceAt, mineDurationMs, levelFromXp, seasonInfo, ENCHANTS, SMELT, upgradeCost, upgradeLevel, PARTY_MAX, GUILD_MAX, canEnchant, enchantCost, repairCost, enchantLevel, DIALOGUE, matchShape, CHESTS, BUILDINGS, MOB_TYPES, MOB_SPAWNS, WEAPON_DAMAGE, isMine, zoneAt, zoneInfo, xpProgress, boundsFor, MINE_SPAWN, MINE_EXIT, MINE_RETURN, mineDoor, buildingAt, buildingDoor, PLACES, VILLAGES, isInterior, interiorAt, interiorSpawn, interiorExit, interiorNpcSpot, mineLevelAt, SPAWN_POINT, CROPS, cropDef, TEMPLES, templeAt, ISLANDS, isWaterTile, islandAt, ANIMAL_TYPES, ANIMAL_SPEED, SWIM_SPEED_MULT, BOAT_SPEED_MULT, DAY_MS, worldClock, weatherAt, playerMaxHp, npcPosAt, clockPhase, npcPhaseLabel, repLevel, XP_BOTTLE_XP, COMPOST_LEVELS, isLitAt, isMountType, mountSpeedMult, ARENAS, arenaAt, ARENA_GATE, ARENA_CENTER, ARENA_SPAWN, ARENA_EXIT, ARENA_ENTER_RADIUS, ARENA_WAVES, ARENA_WAVE_NAMES, ARENA_REWARD, ARENA_ROUND_MS } from './shared/game.js';
import { SkinViewer, IdleAnimation } from 'skinview3d';
import { BrickWall, Activity, Apple, Backpack, Check, ChevronRight, Coins, Compass, Crown, Gem, Heart, Home, LockKeyhole, LogOut, Mail, Map, Package, Pickaxe, ScrollText, Settings, Shield, ShoppingBag, Sparkles, Swords, UserRound, Utensils, Zap, Maximize2, Minimize2, ArrowUp, ArrowRight, HardHat, Shirt, Sword, Footprints, DoorOpen, Skull, Users, Crosshair, Flame } from 'lucide-react';

type User={id:number;email:string;minecraftUsername:string|null;mcoins:number;level:number;experience:number;health:number;hunger:number;energy:number;x:number;y:number;spawnX?:number|null;spawnY?:number|null;respawnX?:number|null;respawnY?:number|null};
type InvSlot={k:string;n:number;d?:number;e?:Record<string,number>;u?:number;nm?:string};
type Item={itemKey:string;itemName:string;rarity:string;quantity:number};
type Quest={id:string;title:string;description:string;reward:number;progress:number;total:number;done:boolean;claimed:boolean};
type Product={id:number;productKey:string;name:string;description:string;price:number;rarity:string;itemKey:string};
type Overview={user:User;inventory:Item[];quests:Quest[];products:Product[]};
type Wallet={livicoins:number;capes:string[];cape:string|null;emailVerified?:boolean;email?:string;stock?:number};
type Tab='world'|'profile'|'quests'|'shop'|'settings';


type Building=typeof BUILDINGS[number];
type MobState={id:string;type:string;name:string;x:number;y:number;sx:number;sy:number;hp:number;maxHp:number;dmg:number;speed:number;xp:number;alive:boolean;respawn:number;nextAttack:number;hit:number;dirX:number;dirY:number;tel?:number;telDmg?:number;kbX?:number;kbY?:number};
type AnimalState={id:string;type:string;x:number;y:number;hp:number;maxHp:number;alive:boolean;owner:string|null;tame:boolean;baby:boolean;name?:string|null;collar?:boolean;hit?:number;saddle?:boolean;mountedBy?:string|null};
type PlayerMarker={id:number;x:number;y:number;zone:string;username:string|null;level:number};
type FloatEffect={x:number;y:number;text:string;color:string;born:number;kind?:string};
const spawnMob=(s:any):MobState=>{
 const d=(MOB_TYPES as any)[s.type]||(MOB_TYPES as any).zombie;
 return{id:s.id,type:s.type,name:d.name,x:s.x,y:s.y,sx:s.x,sy:s.y,hp:d.hp,maxHp:d.hp,dmg:d.dmg,speed:d.speed,xp:d.xp,alive:true,respawn:0,nextAttack:0,hit:0,dirX:0,dirY:1};
};
/* Stała minimapa: teren (68x68 kratek), zadania, bossowie, handlarze, gracze, zwierzęta, świątynie, wyspy. */
const MiniMap=({px,py,online,mobs,animals,theme}:{px:number;py:number;online:PlayerMarker[];mobs:MobState[];animals:AnimalState[];theme:string})=>{
 const ref=useRef<HTMLCanvasElement>(null);
 const R=34,S=3,mine=isMine(px,py);const npcPhase=clockPhase();
 useEffect(()=>{
  const c=ref.current,g=c?.getContext('2d');if(!c||!g||mine)return;
  const n=R*2+1;c.width=n*S;c.height=n*S;
  g.fillStyle='#0b100d';g.fillRect(0,0,c.width,c.height);
  const cx=Math.round(px),cy=Math.round(py);
  const colMap:Record<string,string>={grass:'#6fae3a',flower:'#7fbf45',path:'#c98f4e',water:'#4a3fd6',bank:'#5e9a3a',sand:'#dbd3a0',snow:'#eef3fb',savanna:'#c9b458',swamp:'#4f7a4a',cherry:'#e8a8c4',cave:'#55555b',house:'#7a4e26',farm:'#8a5a2a',mineentry:'#2b2118',templewall:'#8a6a34',templedoor:'#e8c860',templetrap:'#c94a3a',templefloor:'#a88a4f',arenawall:'#8a6a44',arenadoor:'#c9a24a',arenafloor:'#d8b070'};
  for(let yy=-R;yy<=R;yy++)for(let xx=-R;xx<=R;xx++){
   const wx=cx+xx,wy=cy+yy;
   if(wx<0||wy<0||wx>=SIZE||wy>=SIZE)continue;
   const t=islandAt(wx,wy)||tileAt(wx,wy);
   g.fillStyle=colMap[t]||'#5a8a3a';
   g.fillRect((xx+R)*S,(yy+R)*S,S,S);
  }
  g.strokeStyle='#ffffff55';g.strokeRect(0.5,0.5,c.width-1,c.height-1);
  const M=(x:number,y:number,col:string,r=2)=>{g.fillStyle=col;g.beginPath();g.arc((x-cx+R)*S+S/2,(y-cy+R)*S+S/2,r,0,7);g.fill();};
  for(const n of NPCS){const sp=npcPosAt(n,Date.now());if(sp.indoors)continue;if(Math.abs(sp.x-cx)<=R&&Math.abs(sp.y-cy)<=R)M(sp.x,sp.y,(n as any).trader?'#4a9ae8':'#ffd24a',2)}
  for(const m of mobs||[]){if(!m.alive)continue;if(Math.abs(m.x-cx)>R||Math.abs(m.y-cy)>R)continue;const isBoss=(MOB_TYPES as any)[m.type]?.boss;M(m.x,m.y,isBoss?'#ff3a2a':(m.id.startsWith('raid-')?'#ff8a2a':'#e06a4a'),isBoss?4:2)}
  for(const a of animals||[]){if(!a.alive)continue;if(Math.abs(a.x-cx)>R||Math.abs(a.y-cy)>R)continue;M(a.x,a.y,a.tame||a.owner?'#a8e879':'#ffffff',2)}
  for(const p of online||[]){if(p.zone==='mine')continue;if(((p as any).hiddenUntil||0)>Date.now())continue;if(Math.abs(p.x-cx)>R||Math.abs(p.y-cy)>R)continue;M(p.x,p.y,'#ffffff',2)}
  for(const t of TEMPLES){const tx=Math.round(t.x+t.w/2),ty=Math.round(t.y+t.h/2);if(Math.abs(tx-cx)<=R&&Math.abs(ty-cy)<=R)M(tx,ty,'#e8c860',3)}
  for(const isl of ISLANDS){if(Math.abs(isl.x-cx)<=R&&Math.abs(isl.y-cy)<=R)M(isl.x,isl.y,'#7ec8e8',2)}
  g.fillStyle='#ff3a2a';g.beginPath();g.arc(R*S+S/2,R*S+S/2,3,0,7);g.fill();g.strokeStyle='#fff';g.beginPath();g.arc(R*S+S/2,R*S+S/2,4,0,7);g.stroke();
 },[px,py,mine,online,mobs,animals,theme,npcPhase]);
 if(mine)return null;
 return <div className="minimap-wrap"><canvas ref={ref} className="minimap-canvas" aria-label="Minimapa"/><button className="minimap-open" onClick={()=>{try{window.dispatchEvent(new CustomEvent('ms-open-map'))}catch{}}} aria-label="Otwórz mapę">⛶</button></div>;
};
const API=String(import.meta.env.VITE_API_URL||'').replace(/\/+$/,'');
/* Adres WS: przy zdalnym API (VITE_API_URL, np. w aplikacji Android) łączymy się z tym samym hostem. */
function wsBaseUrl(){ if(!API)return (location.protocol==='https:'?'wss':'ws')+'://'+location.host; try{const u=new URL(API,location.href);return (u.protocol==='https:'?'wss:':'ws:')+'//'+u.host}catch{return (location.protocol==='https:'?'wss':'ws')+'://'+location.host} }
// Współdzielone trwające zapytania GET. React StrictMode montuje efekty dwukrotnie,
// więc bez tego każde wejście do gry wysyłało podwójne /overview, /inventory itd.
const inflightGet=new globalThis.Map<string,Promise<any>>();
async function api<T=any>(path:string,token?:string,options:RequestInit={}):Promise<T>{
 const method=(options.method||'GET').toUpperCase();
 const run=async():Promise<T>=>{
  const res=await fetch(API+'/api'+path,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...options.headers}});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){const err:any=new Error(data.error||'Wystąpił błąd.');err.data=data;throw err;}
  return data as T;
 };
 if(method!=='GET')return run();
 const key=token+'|'+path;
 const hit=inflightGet.get(key);
 if(hit)return hit as Promise<T>;
 const p=run().finally(()=>inflightGet.delete(key));
 inflightGet.set(key,p);
 return p;
}
function Skin({nick}:{nick:string}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{if(!ref.current)return;const viewer=new SkinViewer({canvas:ref.current,width:300,height:330,skin:API+'/api/skins/'+encodeURIComponent(nick)});viewer.controls.enableRotate=true;viewer.controls.enableZoom=false;viewer.animation=new IdleAnimation();viewer.camera.position.set(28,18,38);return()=>viewer.dispose()},[nick]);
 return <canvas ref={ref} className="skin-view"/>;
}
function Auth({onLogin}:{onLogin:(token:string)=>void}){
 const [mode,setMode]=useState<'login'|'register'>('login'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError('');try{const d=await api<{token:string}>('/auth/'+mode,undefined,{method:'POST',body:JSON.stringify({email,password})});onLogin(d.token)}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 return <main className="auth"><div className="auth-card"><div className="logo"><span className="logo-icon"><Sparkles/></span> MINE<span>STARS</span></div><div className="eyebrow">TWOJA PRZYGODA ZACZYNA SIĘ TUTAJ</div><h1>{mode==='login'?'Witaj ponownie':'Stwórz konto'}</h1><p>Zaloguj się, wejdź do świata i rozwijaj swoją postać.</p><form onSubmit={submit}><label>E-mail<div className="field"><Mail/><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="ty@example.com"/></div></label><label>Hasło<div className="field"><LockKeyhole/><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} placeholder="Minimum 8 znaków"/></div></label>{error&&<div className="error">{error}</div>}<button className="primary wide" disabled={busy}>{busy?'Ładowanie…':mode==='login'?'Zaloguj się':'Utwórz konto'}<ChevronRight/></button></form><div className="switch">{mode==='login'?'Nie masz konta?':'Masz już konto?'} <button onClick={()=>{setMode(mode==='login'?'register':'login');setError('')}}>{mode==='login'?'Zarejestruj się':'Zaloguj się'}</button></div><small>Bezpieczne logowanie • MineStars RPG</small></div></main>;
}

let audioCtx:any=null, sfxMuted=false, sfxScale=1;
const SFX_FILES:Record<string,string>={mine:'mine',place:'place',craft:'craft',hit:'hit',level:'level',step:'step',swing:'swing',eat:'eat',splash:'splash',sleep:'sleep',click:'click',snow:'snow'};
const sfxBuffers:Record<string,AudioBuffer|null>={};
function loadSfx(kind:string){
  if(kind in sfxBuffers)return;
  sfxBuffers[kind]=null;
  try{
    const C=audioCtx||(audioCtx=new (window.AudioContext||(window as any).webkitAudioContext)());
    fetch('/audio/'+SFX_FILES[kind]+'.wav').then(r=>r.arrayBuffer()).then(b=>C.decodeAudioData(b)).then(buf=>{sfxBuffers[kind]=buf}).catch(()=>{});
  }catch{}
}
function sfx(kind:string){
  try{
    if(sfxMuted)return;
    const C=audioCtx||(audioCtx=new (window.AudioContext||(window as any).webkitAudioContext)());
    if(SFX_FILES[kind]){
      loadSfx(kind);
      const buf=sfxBuffers[kind];
      if(buf){
        const src=C.createBufferSource(), g=C.createGain();
        src.buffer=buf; g.gain.value=.3*sfxScale;
        src.connect(g); g.connect(C.destination); src.start();
        return;
      }
    }
    const cfg:any={step:[95,.03,'triangle'],swing:[320,.09,'sawtooth'],eat:[160,.12,'square'],splash:[520,.16,'sine'],sleep:[140,.3,'sine'],click:[440,.04,'square'],snow:[700,.08,'triangle']}[kind]||[200,.05,'sine'];
    const o=C.createOscillator(), g=C.createGain();
    o.type=cfg[2]; o.frequency.value=cfg[0]; g.gain.value=.05*sfxScale;
    o.connect(g); g.connect(C.destination); o.start();
    g.gain.exponentialRampToValueAtTime(.0001,C.currentTime+cfg[1]);
    o.stop(C.currentTime+cfg[1]);
  }catch{}
}
let musicSrc:any=null,musicGain:any=null,musicKey='';
function stopMusic(fade=0.8){
  try{
    if(!musicSrc||!musicGain)return;
    const g=musicGain,s=musicSrc,C=audioCtx;musicSrc=null;musicGain=null;
    g.gain.cancelScheduledValues(C.currentTime);
    g.gain.setValueAtTime(g.gain.value,C.currentTime);
    g.gain.linearRampToValueAtTime(0,C.currentTime+fade);
    window.setTimeout(()=>{try{s.stop()}catch{}},fade*1000+60);
  }catch{}
}
async function setMusic(key:string){
  if(sfxMuted||(key===musicKey&&musicSrc))return;
  try{
    const C=audioCtx||(audioCtx=new (window.AudioContext||(window as any).webkitAudioContext)());
    if(C.state==='suspended')await C.resume();
    const res=await fetch('/music/'+key+'.wav');
    if(!res.ok)return;
    const buf=await C.decodeAudioData(await res.arrayBuffer());
    if(sfxMuted)return;
    stopMusic(1.2);
    const src=C.createBufferSource();src.buffer=buf;src.loop=true;
    const g=C.createGain();g.gain.value=0;src.connect(g);g.connect(C.destination);src.start();
    g.gain.linearRampToValueAtTime(.09*sfxScale,C.currentTime+1.5);
    musicSrc=src;musicGain=g;musicKey=key;
  }catch{musicKey='';}
}
const toggleMute=()=>{sfxMuted=!sfxMuted;if(rainNode)rainNode.g.gain.value=sfxMuted?0:.02*sfxScale;if(sfxMuted){stopMusic(.3);musicKey=''}};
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
const AMBIENT_SCALES:Record<string,number[]>={
  snowy:[392,440,523.25,587.33,659.25],
  desert:[261.63,311.13,349.23,392,466.16],
  swamp:[196,233.08,261.63,293.66,349.23],
  cherry:[440,523.25,587.33,659.25,783.99],
  dark_forest:[220,261.63,293.66,329.63,392],
  mine:[130.81,155.56,174.61,196,233.08],
};
function ambientNote(zoneKey='plains',inMine=false){
  try{
    if(sfxMuted)return;
    const C=audioCtx||(audioCtx=new (window.AudioContext||(window as any).webkitAudioContext)());
    const key=inMine?'mine':zoneKey;
    const scale=AMBIENT_SCALES[key]||[261.63,293.66,329.63,392,440,523.25];
    const f=scale[Math.floor(Math.random()*scale.length)]*(Math.random()<.3?2:1);
    const o=C.createOscillator(), g=C.createGain();
    o.type=inMine?'sine':'triangle'; o.frequency.value=f; g.gain.value=(inMine?.008:.012)*sfxScale;
    o.connect(g); g.connect(C.destination); o.start();
    const len=inMine?2.8:1.6;
    g.gain.exponentialRampToValueAtTime(.0001,C.currentTime+len); o.stop(C.currentTime+len+.1);
  }catch{}
}
const TEXTURE_BASE='/textures/';
const TEXTURE_BY_KEY:Record<string,string>={
 saddle:'leather', 'block-dirt':'dirt','block-stone':'stone','block-wood':'oak_planks',
 dirt:'dirt',grass:'grass_block_top',grass_block:'grass_block_top',stone:'stone',
 cobblestone:'cobblestone',wood:'oak_planks',planks:'oak_planks',oak_log:'oak_log',
 oak_planks:'oak_planks',leaves:'oak_leaves',fishing_rod:'fishing_rod',cod:'cod',salmon:'salmon',tropical_fish:'tropical_fish',alchemy_table:'brewing_stand',crypt_key:'tripwire_hook',sand:'sand',gravel:'gravel',
 coal_ore:'coal_ore',iron_ore:'iron_ore',gold_ore:'gold_ore',diamond_ore:'diamond_ore',
 diamond:'diamond',iron_ingot:'iron_ingot',gold_ingot:'gold_ingot',stick:'stick',
 apple:'apple',bread:'bread',torch:'torch',chest:'crafting_table_front',crafting_table:'crafting_table_front',furnace:'furnace_front',bed:'bed',coal:'coal',magma_cream:'magma_cream',glowstone_dust:'glowstone_dust',relic:'ender_pearl',
 wooden_pickaxe:'wooden_pickaxe',stone_pickaxe:'stone_pickaxe',iron_pickaxe:'iron_pickaxe',
 diamond_pickaxe:'diamond_pickaxe',wooden_sword:'wooden_sword',stone_sword:'stone_sword',
 iron_sword:'iron_sword',diamond_sword:'diamond_sword',oak_leaves:'oak_leaves',bone:'bone',string:'string',gunpowder:'gunpowder',slime_ball:'slime_ball',rotten_flesh:'rotten_flesh',leather:'leather',emerald:'emerald',golden_apple:'golden_apple',arrow:'arrow',wheat:'wheat',recipe_book:'book',map:'map',ender_pearl:'ender_pearl',potion_heal:'potion_bottle_drinkable',potion_speed:'potion_bottle_drinkable',flower:'poppy',bow:'bow',shield:'shield',mithril_pickaxe:'mithril_pickaxe',mithril_sword:'mithril_sword',mithril_helmet:'mithril_helmet',mithril_chestplate:'mithril_chestplate',mithril_leggings:'mithril_leggings',mithril_boots:'mithril_boots',frost_shard:'diamond',boss_key:'tripwire_hook'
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
 if(!textureCache[key]){const img=new Image();img.src=API+'/api/skins/'+encodeURIComponent(nick);textureCache[key]=img;}
 return textureCache[key];
}
function TextureIcon({itemKey,itemName,size=32}:{itemKey:string;itemName?:string;size?:number}){
 const [failed,setFailed]=useState(false),texture=textureName(itemKey,itemName);
 return <span className={'mc-item-texture'+(itemKey==='potion_heal'?' potion-heal':itemKey==='potion_speed'?' potion-speed':'')} style={{width:size,height:size}} data-fallback={(itemName||itemKey).slice(0,1).toUpperCase()}>
  {!failed&&<img src={TEXTURE_BASE+texture+'.png'} alt={itemName||itemKey} loading="eager" decoding="async" onError={()=>setFailed(true)} draggable={false}/>}
 </span>;
}

type WorldBlock={x:number;y:number;blockKey:string;text?:string};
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
  const sameMeta=(a:InvSlot,b:InvSlot)=>!dur||((a.e||null)===b.e)&&(!a.u||a.u===b.u);
  if (!dur) for (const s of arr) {
    if (left <= 0) break;
    if (s && s.k === item.k && s.n < INV_MAX && (!item.nm||(s.nm||null)===(item.nm||null))) {
      const add = Math.min(INV_MAX - s.n, left);
      s.n += add;
      left -= add;
    }
  }
  while (left > 0) {
    const free = arr.findIndex(v => !v);
    if (free < 0) break;
    const take = dur ? 1 : Math.min(INV_MAX, left);
    const base:InvSlot={ k: item.k, n: dur?1:take, ...(dur?{d:item.d??dur}:{}), ...(item.u?{u:item.u}:{}) , ...(item.e?{e:item.e}:{}) , ...(item.nm?{nm:item.nm}:{}) };
    arr[free] = base;
    left -= take;
  }
  if (left > 0) return dur ? { k: item.k, n: left, ...(item.d!==undefined?{d:item.d}:{}) , ...(item.u?{u:item.u}:{}) , ...(item.e?{e:item.e}:{}) , ...(item.nm?{nm:item.nm}:{}) } : { k: item.k, n: left, ...(item.nm?{nm:item.nm}:{}) };
  return null;
}
const cloneSlot=(s:InvSlot|null):InvSlot|null=>s?{k:s.k,n:s.n,...(s.d!==undefined?{d:s.d}:{}) , ...(s.e?{e:{...s.e}}:{}), ...(s.u?{u:s.u}:{}) , ...(s.nm?{nm:s.nm}:{} )} : null;

// Zachowanie slotów jak w Minecrafcie: LPM cały stos / zamiana, PPM połowa / jedna sztuka.
function invClickSlot(cursor: InvSlot | null, slot: InvSlot | null, right: boolean): { cursor: InvSlot | null; slot: InvSlot | null } {
  const cp = (s: InvSlot | null): InvSlot | null => cloneSlot(s);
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
  if (!cursor) return { cursor: cloneSlot(cell), cell: null };
  if (!cell) return { cursor: cursor.n > 1 ? cloneSlot({...cursor,n:cursor.n-1}) : null, cell: cloneSlot({...cursor,n:1}) };
  if (cell.k === cursor.k && cell.n < INV_MAX) return { cursor: cursor.n > 1 ? cloneSlot({...cursor,n:cursor.n-1}) : null, cell: cloneSlot({...cell,n:cell.n+1}) };
  return { cursor: cloneSlot(cell), cell: cloneSlot(cursor) };
}

function Inventory({nick,cape,inventory,slots,setSlots,recipes,onCraft,onClose,station,initialGrid,initialHeld,onState,equipped,onEquip}:{nick:string|null;cape:string|null;inventory:Item[];slots:(InvSlot|null)[];setSlots:(s:(InvSlot|null)[])=>void;recipes:string[];onCraft:(key:string,times:number,station:'inventory'|'table')=>Promise<{ok:boolean;message:string;slots?:(InvSlot|null)[];grid?:(InvSlot|null)[];held?:InvSlot|null}>;onClose:()=>void;station:'inventory'|'table';initialGrid:(InvSlot|null)[];initialHeld:InvSlot|null;onState:(grid:(InvSlot|null)[],held:InvSlot|null)=>void;equipped:Record<string,string|null>;onEquip:(slot:string,itemKey:string|null)=>void}){
 const table=station==='table';
 const [cursor,setCursor]=useState<InvSlot|null>(initialHeld||null),[grid,setGrid]=useState<(InvSlot|null)[]>(initialGrid&&initialGrid.length===9?initialGrid:Array(9).fill(null));
 const [pos,setPos]=useState({x:0,y:0}),[note,setNote]=useState(''),[bookOpen,setBookOpen]=useState(false);
 const [busy,setBusy]=useState(false),[hover,setHover]=useState(-1),[tip,setTip]=useState<{x:number;y:number;i:number}|null>(null);
 const press=useRef<{i:number;moved:boolean;used:Set<number>}|null>(null);
 const slotsRef=useRef<(InvSlot|null)[]>(slots);slotsRef.current=slots;
 const gridRef=useRef<(InvSlot|null)[]>(grid);gridRef.current=grid;
 const releaseRef=useRef<()=>void>(()=>{});
 const moveRef=useRef<(ev:PointerEvent)=>void>(()=>{});
 const cursorRef=useRef<InvSlot|null>(null);cursorRef.current=cursor;
 const lastTap=useRef({i:-1,t:0});
 useEffect(()=>{if(!cursor)return;const mv=(ev:PointerEvent)=>setPos({x:ev.clientX,y:ev.clientY});window.addEventListener('pointermove',mv);return()=>window.removeEventListener('pointermove',mv)},[cursor]);
 useEffect(()=>{onState(grid,cursor)},[grid,cursor]);
 const nm=(k:string)=>ITEMS[k]?.[0]||inventory.find(i=>i.itemKey===k)?.itemName||k;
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
 const placeOneGrid=(i:number)=>{
  const cur=cursorRef.current;if(!cur)return false;
  const arr=(gridRef.current||[]).map(s=>s?cloneSlot(s):null);
  const s0=arr[i];
  if(s0&&s0.k!==cur.k)return false;
  if(s0&&s0.n>=INV_MAX)return false;
  arr[i]=s0?cloneSlot({...s0,n:s0.n+1}):cloneSlot({...cur,n:1});
  gridRef.current=arr;setGrid(arr);
  const rest=cur.n-1;
  commit(rest>0?cloneSlot({...cur,n:rest}):null);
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
  const btn=el&&el.closest?el.closest('[data-slot],[data-grid],[data-armor]') as HTMLElement|null:null;
  if(!btn)return;
  if(btn.dataset.armor){
    if(p.moved)return;
    const cur=cursorRef.current,slot=btn.dataset.armor;
    if(cur&&(ARMOR as any)[cur.k]&&(ARMOR as any)[cur.k].slot===slot){p.moved=true;onEquip(slot,cur.k);}
    return;
  }
  if(btn.dataset.grid!==undefined){
    const gi=Number(btn.dataset.grid);if(!Number.isFinite(gi))return;
    if(!p.moved){p.moved=true;p.used.add(p.i);const c=cursorRef.current;if(c&&c.n>1)placeOne(p.i);}
    const key=1000+gi;
    if(p.used.has(key))return;
    if(placeOneGrid(gi))p.used.add(key);
    return;
  }
  const i=Number(btn.dataset.slot);if(!Number.isFinite(i))return;
  if(!p.moved){if(i===p.i)return;p.moved=true;p.used.add(p.i);const c=cursorRef.current;if(c&&c.n>1)placeOne(p.i);}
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
 const sortSlots=()=>{
  const head=slots.slice(0,9), main=slots.slice(9).filter((s):s is InvSlot=>!!s)
    .sort((x,y)=>(ITEMS[x.k]?.[0]||x.k).localeCompare(ITEMS[y.k]?.[0]||y.k,'pl'));
  setSlots([...head,...main,...Array(27-main.length).fill(null)].slice(0,36));
  setNote('Posortowano plecak');
 };
 const fillRecipe=(rec:typeof RECIPES[number])=>{
  const avail:{[k:string]:number}={};
  slots.forEach(s=>{if(s)avail[s.k]=(avail[s.k]||0)+s.n});
  for(const [k,n] of Object.entries(rec.in))if((avail[k]||0)<n){setNote('Brakuje składników');return}
  const g:(InvSlot|null)[]=Array(9).fill(null);
  const shape=(rec as any).shape as string[]|undefined, map=(rec as any).map as Record<string,string>|undefined;
  if(shape){
    if(!table&&(shape.length>2||shape[0].length>2)){setNote('Potrzebujesz stołu rzemieślniczego');return}
    shape.forEach((row,r)=>[...row].forEach((ch,c)=>{if(ch!=='.'&&map?.[ch])g[r*3+c]={k:map[ch],n:1}}));
  } else {
    let cell=0;for(const [k,n] of Object.entries(rec.in))g[cell++]={k,n};
  }
  const arr=slots.map(s=>cloneSlot(s));
  for(const [k,n] of Object.entries(rec.in)){
    let left=n;
    for(let i=0;i<arr.length&&left>0;i++){const s=arr[i];if(!s||s.k!==k)continue;const take=Math.min(s.n,left);s.n-=take;left-=take;if(s.n<=0)arr[i]=null}
  }
  setSlots(arr);setGrid(g);setNote(table?'Uzupełniono siatkę':'Uzupełniono siatkę');
 };
 // Shift+klik: pasek <-> plecak (jak w Minecrafcie).
 const quickMove=(i:number)=>{
  const sl=slotsRef.current,s0=sl[i];if(!s0)return;
  const arr=sl.map(x=>cloneSlot(x));arr[i]=null;
  const [a,b]=i<9?[9,36]:[0,9];
  const sub=arr.slice(a,b);
  const rest=invAdd(sub,cloneSlot(s0)!);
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
  commit(cur?cloneSlot({...cur,n:total}):{k,n:total},arr);
 };
 const slotDown=(ev:React.PointerEvent,i:number)=>{
  ev.preventDefault();setPos({x:ev.clientX,y:ev.clientY});
  if(ev.shiftKey){quickMove(i);return}
  if(ev.button===2){
    const res=invClickSlot(cursorRef.current,slotsRef.current[i],true);
    commit(res.cursor,slotsRef.current.map((s,j)=>j===i?res.slot:s));
    return;
  }
  press.current={i,moved:false,used:new Set(),at:Date.now()} as any;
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
      setGrid(g=>g.map((v,j)=>j===i?cloneSlot({...cursor,n:base+put}):v));
      setCursor(cursor.n-put>0?cloneSlot({...cursor,n:cursor.n-put}):null);
      return;
    }
    const c=grid[i];if(!c)return;
    const arr=slots.map(s=>cloneSlot(s));
    if(!invAdd(arr,cloneSlot(c)!)){setSlots(arr);setCellAt(i,null)}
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
    const arr=slots.map(s=>cloneSlot(s));
    const a=arr[hover],b=arr[h];
    arr[hover]=b;arr[h]=a;setSlots(arr);
  };
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[hover,slots]);
 const gridCount=(k:string)=>grid.reduce((a,c)=>a+(c&&c.k===k?c.n:0),0);
 const match=matchShape(grid.map(c=>c?c.k:null),table);
 const maxBatches=match?Math.max(0,Math.min(...Object.entries(match.in).map(([k,need])=>Math.floor(gridCount(k)/need)))):0;
 const takeResult=(shift:boolean)=>{
  if(!match||busy||maxBatches<1)return;
  const batches=shift?maxBatches:1;
  setBusy(true);
  void onCraft(match.key,batches,station).then(r=>{ setNote(r.message); if(r.ok){ if(r.slots)setSlots(r.slots); if(r.grid)setGrid(r.grid); setCursor(r.held||null); } setBusy(false); }).catch(()=>setBusy(false));
 };
 const bookCount=slots.reduce((a,s)=>a+(s&&s.k==='recipe_book'?s.n:0),0);
 const cells=table?[0,1,2,3,4,5,6,7,8]:[0,1,3,4];
 const ArmorSlot=({slot,icon,label}:{slot:string;icon:React.ReactNode;label:string})=>{
  const k=equipped[slot];
  return <button className={'inv-slot armor-slot'+(k?' has':'')} data-armor={slot} title={k?nm(k):label}
    onClick={()=>{
      const cur=cursorRef.current;
      if(cur&&ARMOR[cur.k]&&ARMOR[cur.k].slot===slot){onEquip(slot,cur.k);return}
      if(!cur&&k){onEquip(slot,null)}
    }}>{k?<TextureIcon itemKey={k} itemName={nm(k)} size={30}/>:icon}</button>;
 };
 const Slot=({i}:{i:number})=>{const s0=slots[i];return <button className={'inv-slot'+(s0?' has '+(ITEMS[s0.k]?.[1]||''):'')} title={s0?nm(s0.k):'Pusty slot'} data-slot={i} onPointerDown={ev=>slotDown(ev,i)} onPointerEnter={ev=>{setHover(i);setTip({x:ev.clientX,y:ev.clientY,i})}} onPointerLeave={()=>setTip(null)} onPointerUp={ev=>{const p=press.current;if(p&&p.i===i&&ev.pointerType!=='mouse'&&Date.now()-((p as any).at||0)>450){setTip({x:ev.clientX,y:ev.clientY,i});if(ev.cancelable)ev.preventDefault();}}} onContextMenu={e=>e.preventDefault()}>{s0&&<TextureIcon itemKey={s0.k} itemName={nm(s0.k)} size={30}/>}{s0&&<span className="qty">{s0.n}</span>}{s0&&DURABILITY[s0.k]&&<span className="dura"><i style={{width:Math.max(0,Math.min(100,100*((s0.d??DURABILITY[s0.k])/DURABILITY[s0.k])))+'%'}}/></span>}{i<9&&<small className="num">{i+1}</small>}</button>};
 const craftGrid=<div className={'inv-craft-grid'+(table?' big':'')}>{cells.map(i=><button key={i} className={'inv-slot'+(grid[i]?' has':'')} data-grid={i} onPointerDown={ev=>gridDown(ev,i)} onContextMenu={e=>e.preventDefault()}>{grid[i]&&<TextureIcon itemKey={grid[i]!.k} itemName={nm(grid[i]!.k)} size={26}/>}{grid[i]&&<span className="qty">{grid[i]!.n}</span>}</button>)}</div>;
 const resultButton=<button className={'inv-slot result '+((match&&maxBatches>0)?'ready':'')} onPointerDown={ev=>{ev.preventDefault();takeResult(ev.shiftKey)}} onContextMenu={e=>e.preventDefault()} disabled={busy} title="Wytwórz (Shift = wszystko)">{match?<TextureIcon itemKey={String(match.out[0])} itemName={nm(String(match.out[0]))} size={28}/>:<b className="qmark">?</b>}{match&&<span className="qty">{match.out[1]}</span>}</button>;
 return <div className="mmo-modal-bg" onClick={onClose} onContextMenu={e=>e.preventDefault()}><div className="inv" onClick={ev=>ev.stopPropagation()}>
  <div className="inv-head"><div><small>{table?'STÓŁ RZEMIEŚLNICZY':'POSTAĆ / PRZEDMIOTY'}</small><h2>{table?'Crafting':'Ekwipunek'}</h2></div><button className="inv-sort" onClick={sortSlots} title="Sortuj plecak">SORT</button>{bookCount>0&&<button className="inv-book" onClick={()=>setBookOpen(v=>!v)} title="Księga receptur">KSIĘGA</button>}<button onClick={onClose} aria-label="Zamknij">×</button></div>
  {table
   ? <div className="inv-craft-row" style={{margin:'14px 0',justifyContent:'center'}}>{craftGrid}<ArrowRight className="inv-arrow"/>{resultButton}</div>
   : <div className="inv-top">
      <div className="inv-equip">
       <div className="inv-col"><ArmorSlot slot="helmet" icon={<HardHat/>} label="Hełm"/><ArmorSlot slot="chest" icon={<Shirt/>} label="Napierśnik"/><ArmorSlot slot="legs" icon={<PantsIcon/>} label="Spodnie"/></div>
       <InvAvatar nick={nick} cape={cape}/>
       <div className="inv-col" style={{justifyContent:'center'}}><ArmorSlot slot="boots" icon={<Footprints/>} label="Buty"/></div>
      </div>
      <div className="inv-craft"><h3>Crafting</h3><div className="inv-craft-row">{craftGrid}<ArrowRight className="inv-arrow"/>{resultButton}</div></div>
     </div>}
  <div className="inv-grid">{Array.from({length:27},(_,i)=><Slot key={i+9} i={i+9}/>)}</div>
  <div className="inv-grid inv-hotbar">{Array.from({length:9},(_,i)=><Slot key={i} i={i}/>)}</div>
  {cursor&&<div className="drag-ghost" style={{left:pos.x,top:pos.y}}><TextureIcon itemKey={cursor.k} itemName={nm(cursor.k)} size={34}/><span>{cursor.n}</span></div>}
  {tip&&slots[tip.i]&&(()=>{const it=slots[tip.i]!,k=it.k,dur=DURABILITY[k],dmg=(WEAPON_DAMAGE as any)[k],arm=(ARMOR as any)[k];return <div className="inv-tip" style={{left:tip.x+14,top:tip.y+14}}>
    <b>{it.nm||nm(k)}</b>
    <small className="tip-rarity">{ITEMS[k]?.[1]||'common'}{it.n>1?' · ×'+it.n:''}</small>
    {dmg?<small>Obrażenia: <b>{dmg}</b>{k==='bow'?' · dystans 2–9':''}</small>:null}
    {arm?<small>Pancerz: <b>+{arm.points}</b></small>:null}
    {dur?<small>Trwałość: <b>{it.d??dur}</b>/{dur}</small>:null}
    {k==='bow'?<small>Amunicja: strzały</small>:null}
    {k==='shield'?<small>Shift = blok (−65% obrażeń)</small>:null}
    {it.u?<small className="tip-upg">Ulepszenie: <b>+{it.u}</b></small>:null}
    {it.e&&Object.keys(it.e).length?<small className="tip-ench">{Object.entries(it.e).map(([ek,ev])=>ENCHANTS[ek]?.name+' '+ev).join(' · ')}</small>:null}
  </div>})()}
  {note&&<div className="inv-note">{note}</div>}
  {bookCount>0&&bookOpen&&<div className="inv-recipes"><b>KSIĘGA RECEPTUR</b>{RECIPES.filter(r=>recipes.includes(r.key)).map(r=><button key={r.key} className="recipe-row" onClick={()=>fillRecipe(r)}>{nm(String(r.out[0]))} — {Object.entries(r.in).map(([k,v])=>v+'× '+nm(k)).join(' + ')}</button>)}</div>}
  <div className="inv-foot"><span>LPM: cały stos / zamiana · PPM: połowa / jedna sztuka · Shift: pasek ↔ plecak · Dwuklik: zbierz wszystko · 1-9: zamień z paskiem. Zawartość siatki zostaje zapisana.</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
 </div></div>;
}
function FurnaceModal({slots,onSmelt,queue,onRefreshQueue,onClose}:{slots:(InvSlot|null)[];onSmelt:(ore:string,count:number,fuel?:string)=>Promise<{ok:boolean;message:string}>;queue?:{smeltQ:any[];brewQ:any[]};onRefreshQueue?:()=>Promise<void>;onClose:()=>void}){
 const [note,setNote]=useState(''),[busy,setBusy]=useState(false),[fuel,setFuel]=useState<'coal'|'charcoal'>('coal');
 const count=(k:string)=>slots.reduce((a,s)=>a+(s&&s.k===k?s.n:0),0);
 const coal=count(fuel);
 useEffect(()=>{ if(!onRefreshQueue)return; onRefreshQueue(); const id=window.setInterval(()=>{onRefreshQueue()},2000); return()=>window.clearInterval(id); },[onRefreshQueue]);
 const opts=Object.entries(SMELT).map(([ore,out])=>({ore,out}));
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={ev=>ev.stopPropagation()}>
  <div className="inv-head"><div><small>PIEC</small><h2>Wytapianie</h2></div><button onClick={onClose} aria-label="Zamknij">×</button></div>
  <p className="inv-foot"><span>Paliwo ({fuel==='coal'?'węgiel':'węgiel drzewny'}): <b>{coal}</b> · 1 szt. = 4 sztuki wytopu · potrzebny piec w pobliżu</span>
   {' '}<select value={fuel} onChange={e=>setFuel(e.target.value as any)}><option value="coal">Węgiel</option><option value="charcoal">Węgiel drzewny</option></select></p>
  {opts.map(o=>{const have=count(o.ore);return <div className="loot-line" key={o.ore}>
    <TextureIcon itemKey={o.ore} itemName={ITEMS[o.ore]?.[0]} size={30}/>
    <b>{ITEMS[o.ore]?.[0]||o.ore} → {ITEMS[o.out]?.[0]||o.out}</b>
    <span>masz: {have}</span>
    <button className="inv-close" disabled={busy||have<1||coal<1} onClick={async()=>{setBusy(true);const r=await onSmelt(o.ore,Math.min(64,have),fuel);setNote(r.message);setBusy(false);if(onRefreshQueue)onRefreshQueue()}}>WYTOP (KOLEJKA)</button>
  </div>})}
  {queue&&queue.smeltQ.length>0&&<div className="inv-note"><b>Kolejka pieca ({queue.smeltQ.length}):</b>{queue.smeltQ.slice(0,6).map((j:any,i:number)=><div key={j.id||i} className="loot-line"><span>{ITEMS[j.outItem]?.[0]||j.outItem}</span><span style={{flex:1,height:8,background:'#2a2a2a',borderRadius:4,overflow:'hidden',display:'inline-block'}}><em style={{display:'block',height:'100%',background:'#e8a13a',width:Math.round((j.progress||0)*100)+'%'}}/></span><span>{Math.round((j.progress||0)*100)}%</span></div>)}</div>}
  {note&&<div className="inv-note">{note}</div>}
 </div></div>;
}
const NPC_SHOP_UI:{key:string;price:number}[]=[{key:'potion_heal',price:40},{key:'potion_speed',price:55}];
function NpcDialog({npc,inventory,done,recipes,rep,onTurn,onBuy,onSell,onClose,onLoadOffers}:{npc:typeof NPCS[number];inventory:Item[];done:string[];recipes:string[];rep:Record<string,number>;onTurn:(k:string)=>Promise<string>;onBuy:(k:string,offerId?:number)=>Promise<string>;onSell:(k:string,q:number,npc:string)=>Promise<string>;onClose:()=>void;onLoadOffers?:(npcId:string)=>Promise<{offers:any[];fixed:any[]}>}){
 const [note,setNote]=useState('');
 const [topic,setTopic]=useState<string|null>(null);
 const [offers,setOffers]=useState<any[]>([]),[fixed,setFixed]=useState<any[]>([]),[meta,setMeta]=useState<any>(null);
 useEffect(()=>{ let alive=true; if((npc as any).trader&&onLoadOffers){ onLoadOffers(npc.id).then(d=>{ if(!alive)return; setOffers(d.offers||[]); setFixed(d.fixed||[]); setMeta(d as any); }).catch(()=>{}); } return()=>{alive=false}; },[npc.id]);
 const talk=(DIALOGUE as any)[npc.id];
 const have=(k:string)=>inventory.find(i=>i.itemKey===k)?.quantity||0;
 const list=QUESTS.filter(q=>q.npc===npc.id&&(!q.after||done.includes(q.after)));
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv npc" onClick={e=>e.stopPropagation()}>
  <div className="inv-head"><div><small>MIESZKANIEC</small><h2>{npc.name}</h2></div><button onClick={onClose}>×</button></div>
  <p className="npc-rep">Reputacja: <b>{rep[npc.id]||0}</b>{meta&&meta.level?<span> · {meta.level}{meta.discount?(' (zniżka '+meta.discount+'%)'):''}</span>:null}</p>
  <p className="npc-say">„{npc.say}”</p>
  {talk&&<div className="npc-q"><b>Porozmawiajmy</b>
    <div className="npc-topics">{talk.topics.map((x:any)=><button key={x.q} className="menu-small" onClick={()=>setTopic(x.q===topic?null:x.q)}>{x.q}</button>)}</div>
    {topic&&<p className="npc-topic">{talk.topics.find((x:any)=>x.q===topic)?.a}</p>}
  </div>}
  {list.map(q=>{const d=done.includes(q.key),ok=Object.entries(q.need).every(([k,n])=>have(k)>=n);return <div className={'npc-q'+(d?' done':'')} key={q.key}><b>{q.title}</b><p>{q.text}</p><ul>{Object.entries(q.need).map(([k,n])=><li key={k} className={have(k)>=n?'ok':''}>{ITEMS[k]?.[0]||k}: {Math.min(have(k),n)}/{n}</li>)}</ul><div className="npc-rew">+{q.reward.xp} XP · {q.reward.mcoins} MCOIN{q.reward.recipes.length?' · nowa receptura':''}</div>{d?<span className="npc-done">✔ Ukończone</span>:<button className="inv-close" disabled={!ok} onClick={async()=>setNote(await onTurn(q.key))}>ODDAJ</button>}</div>})}
  {npc.id==='joniczka'&&<div className="npc-q"><b>Sklep z miksturami</b><p>Mikstury kupisz po poznaniu receptury (wykonuj moje zadania).</p>{NPC_SHOP_UI.map(s=>{const known=recipes.includes(s.key);return <div key={s.key} className="loot-line"><TextureIcon itemKey={s.key} itemName={ITEMS[s.key]?.[0]} size={30}/><b>{ITEMS[s.key]?.[0]||s.key}</b><span>{s.price} MCOIN</span><button className="inv-close" disabled={!known} onClick={async()=>setNote(await onBuy(s.key))}>{known?'KUP':'🔒'}</button></div>})}</div>}
  {(npc as any).trader&&<div className="npc-q"><b>Handel — kupno</b><p>Oferty dnia i stały asortyment handlarza.</p>
    {offers.map((o:any,i:number)=><div key={'d'+i} className="loot-line"><TextureIcon itemKey={o.key} itemName={o.name||ITEMS[o.key]?.[0]} size={28}/><b>{o.name||ITEMS[o.key]?.[0]||o.key}</b><span>{o.price} MCOIN{o.qty>1?' x'+o.qty:''}{o.discount?' -'+o.discount+'%':''}</span>{o.locked?<span className="npc-lock">🔒 reputacja {o.minRep}</span>:<button className="inv-close" onClick={async()=>setNote(await onBuy(o.key,i))}>KUP</button>}</div>)}
    {fixed.map((o:any,i:number)=><div key={'f'+i} className="loot-line"><TextureIcon itemKey={o.key} itemName={o.name||ITEMS[o.key]?.[0]} size={28}/><b>{o.name||ITEMS[o.key]?.[0]||o.key}</b><span>{o.price} MCOIN{o.qty>1?' x'+o.qty:''}</span><button className="inv-close" onClick={async()=>setNote(await onBuy(o.key))}>KUP</button></div>)}
    {!offers.length&&!fixed.length&&<p className="npc-say">Handlarz nie ma dziś niczego w ofercie.</p>}
  </div>}
   {!list.length&&npc.id!=='joniczka'&&!(npc as any).trader&&<p>Nie mam teraz dla Ciebie zadań. Pogadaj z innymi mieszkańcami!</p>}
    {(npc as any).trader&&<div className="npc-q">
    <b>Sprzedaż surowców</b>
    <p>Handlarz kupi wszystko, co masz w plecaku—po cenach zależnych od rzadkości.</p>
    {inventory.filter(i=>i.quantity>0&&(SELL_PRICE[i.itemKey]??RARITY_PRICE[i.rarity]??0)>0).slice(0,10).map(i=>{
      const price=SELL_PRICE[i.itemKey]??RARITY_PRICE[i.rarity]??1;
      return <div className="loot-line" key={i.itemKey}>
        <TextureIcon itemKey={i.itemKey} itemName={i.itemName} size={28}/>
        <b>{i.itemName}</b>
        <span>{price} MCOIN/szt. · masz {i.quantity}</span>
        <button className="inv-close" onClick={async()=>setNote(await onSell(i.itemKey,Math.min(64,i.quantity),npc.id))}>SPRZEDAJ</button>
      </div>;
    })}
  </div>}
  {note&&<div className="inv-note">{note}</div>}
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
const MAP_COLORS:Record<string,string>={grass:'#6fae3a',flower:'#7fbf45',path:'#c98f4e',water:'#4a3fd6',bank:'#5e9a3a',sand:'#dbd3a0',snow:'#eef3fb',savanna:'#c9b458',swamp:'#4f7a4a',cherry:'#e8a8c4',cave:'#55555b',house:'#7a4e26',farm:'#8a5a2a',mineentry:'#2b2118',templewall:'#8a6a34',templedoor:'#e8c860',templefloor:'#a88a4f',arenawall:'#8a6a44',arenadoor:'#c9a24a',arenafloor:'#d8b070'};
function ProfileModal({user,wallet,skills,points,achievements,rankings,onSpend,onRespec,onTravel,onClose}:{user:User;wallet:Wallet;skills:{miner:number;warrior:number;farmer:number};points:number;achievements:any[];rankings:any;onSpend:(tree:string)=>Promise<void>;onRespec:()=>Promise<void>;onTravel?:(dest:string)=>Promise<void>;onClose:()=>void}){
  const nick=user.minecraftUsername;
  const lvl=levelStats(user.level),hpMax=playerMaxHp(user.level,skills),hunger=user.hunger,xp=xpProgress(user.experience||0);
  return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={e=>e.stopPropagation()}>
   <div className="inv-head"><div><small>TWOJA POSTAĆ</small><h2>{nick||'Wędrowiec'}</h2></div><button onClick={onClose}>×</button></div>
   <div className="profile-box"><InvAvatar nick={nick} cape={wallet.cape}/><div className="profile-stats">
    <span>Poziom: <b>{user.level}</b></span><span>XP: <b>{xp.max?'MAX':xp.into+'/'+xp.need}</b></span><span>Zdrowie: <b>{hpMax} HP</b></span><span>Głód: <b>{hunger}%</b></span><span>Energia: <b>{user.energy}%</b></span><span>Kopanie: <b>+{Math.round((lvl.mine*skillEffects(skills).mine-1)*100)}%</b></span><span>Obrażenia: <b>+{(lvl.dmg+skillEffects(skills).dmg).toFixed(1)}</b></span>
    <span><Coins size={13}/> MCOIN: <b>{user.mcoins.toLocaleString('pl-PL')}</b></span>
    <span><img className="livi-ico" src={TEXTURE_BASE+'livi.png'} alt=""/> LiviCoin: <b>{wallet.livicoins}</b></span>
   </div></div>
   <div className="inv-recipes skill-trees">
     <b>UMIEJĘTNOŚCI · punkty: {points}</b><button className="menu-small" onClick={onRespec} title="Reset umiej\u0119tno\u015Bci za 25 MCOIN">RESPEC 25</button> <span className="tag-lead">Szybka podróż: 15 MCOIN</span> <button className="menu-small" onClick={()=>onTravel&&onTravel('green')}>WIES</button><button className="menu-small" onClick={()=>onTravel&&onTravel('desert')}>PUSTYNIA</button><button className="menu-small" onClick={()=>onTravel&&onTravel('snow')}>SNIEG</button><button className="menu-small" onClick={()=>onTravel&&onTravel('cherry')}>WISNIA</button><button className="menu-small" onClick={()=>onTravel&&onTravel('swamp')}>BAGNA</button><button className="menu-small" onClick={()=>onTravel&&onTravel('savanna')}>SAWANNA</button><button className="menu-small" onClick={()=>onTravel&&onTravel('jungle')}>DZUNGLA</button><button className="menu-small" onClick={()=>onTravel&&onTravel('mine')}>KOPALNIA</button>
     {Object.entries(SKILL_TREES).map(([k,t])=><div className="skill-row" key={k}>
       <span>{t.name} <b>{skills[k as keyof typeof skills]}/{SKILL_MAX}</b></span>
       <small>{t.desc}</small>
       <button className="inv-close" disabled={points<1||skills[k as keyof typeof skills]>=SKILL_MAX} onClick={()=>onSpend(k)}>+</button>
     </div>)}
   </div>
   <div className="inv-recipes"><b>OSIĄGNIĘCIA · {achievements.filter((a:any)=>a.done).length}/{achievements.length}</b>
      {achievements.map((a:any)=><div className="ach-row" key={a.key}><span className={a.done?'ach-on':'ach-off'}>{a.done?'✔':'○'}</span><b>{a.name}</b><small>{a.desc}</small></div>)}
    </div>
    <div className="inv-recipes"><b>RANKING</b>
      <div className="rank-cols">
        <div><small>Poziom</small>{(rankings?.level||[]).map((r:any,i:number)=><div className="rank-row" key={i}><span>{i+1}.</span> {r.name||'—'} <b>Lv {levelFromXp(r.experience||0)}</b></div>)}{!(rankings?.level||[]).length&&<div className="rank-row">Brak danych.</div>}</div>
        <div><small>MCOIN</small>{(rankings?.coins||[]).map((r:any,i:number)=><div className="rank-row" key={i}><span>{i+1}.</span> {r.name||'—'} <b>{Number(r.mcoins||0).toLocaleString('pl-PL')}</b></div>)}{!(rankings?.coins||[]).length&&<div className="rank-row">Brak danych.</div>}</div>
      </div>
    </div>
    <div className="inv-foot"><span>{wallet.cape?'Noszona peleryna: Home':'Brak peleryny'}</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
  </div></div>;
}
function AlchemyModal({inventory,onBrew,onRefreshQueue,queue,onClose}:{inventory:Item[];onBrew:(p:string,count?:number)=>Promise<string>;onRefreshQueue?:()=>Promise<void>;queue?:{smeltQ:any[];brewQ:any[]};onClose:()=>void}){
 const [note,setNote]=useState(''),[busy,setBusy]=useState(false),[cnt,setCnt]=useState(1);
 useEffect(()=>{ if(!onRefreshQueue)return; onRefreshQueue(); const id=window.setInterval(()=>{onRefreshQueue()},2000); return()=>window.clearInterval(id); },[onRefreshQueue]);
 const count=(k:string)=>inventory.find(i=>i.itemKey===k)?.quantity||0;
 const opts=[{key:'potion_heal',need:{flower:3,apple:1}},{key:'potion_speed',need:{flower:2,slime_ball:1}}];
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={ev=>ev.stopPropagation()}>
  <div className="inv-head"><div><small>STÓŁ ALCHEMICZNY</small><h2>Warzenie</h2></div><button onClick={onClose} aria-label="Zamknij">×</button></div>
  {opts.map(o=>{const ok=Object.entries(o.need).every(([k,n])=>count(k)>=n);return <div className="loot-line" key={o.key}>
    <TextureIcon itemKey={o.key} itemName={ITEMS[o.key]?.[0]} size={30}/>
    <b>{ITEMS[o.key]?.[0]||o.key}</b>
    <span>{Object.entries(o.need).map(([k,n])=>n+'× '+(ITEMS[k]?.[0]||k)+' ('+Math.min(count(k),n)+'/'+n+')').join(' + ')}</span>
    <span>Sztuk: <input type="number" min={1} max={16} value={cnt} onChange={e=>setCnt(Math.max(1,Math.min(16,Math.floor(Number(e.target.value))||1)))} style={{width:52,padding:4}}/></span>
    <button className="inv-close" disabled={busy||!ok} onClick={async()=>{setBusy(true);setNote(await onBrew(o.key,cnt));setBusy(false);if(onRefreshQueue)onRefreshQueue()}}>WARZ (KOLEJKA)</button>
  </div>})}
  {queue&&queue.brewQ.length>0&&<div className="inv-note"><b>Kolejka destylatora ({queue.brewQ.length}):</b>{queue.brewQ.slice(0,6).map((j:any,i:number)=><div key={j.id||i} className="loot-line"><span>{ITEMS[j.outItem]?.[0]||j.outItem}</span><span style={{flex:1,height:8,background:'#2a2a2a',borderRadius:4,overflow:'hidden',display:'inline-block'}}><em style={{display:'block',height:'100%',background:'#7ec8e8',width:Math.round((j.progress||0)*100)+'%'}}/></span><span>{Math.round((j.progress||0)*100)}%</span></div>)}</div>}
  {note&&<div className="inv-note">{note}</div>}
 </div></div>;
}
function MarketModal({inventory,mcoins,userId,listings,note,onSell,onBuy,onCancel,onClose}:{inventory:Item[];mcoins:number;userId:number;listings:any[];note:string;onSell:(k:string,q:number,p:number)=>Promise<void>;onBuy:(id:number)=>Promise<void>;onCancel:(id:number)=>Promise<void>;onClose:()=>void}){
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
       {l.sellerId===String(userId)?<button className="inv-close" onClick={()=>onCancel(l.id)}>ANULUJ</button>:<button className="inv-close" disabled={mcoins<l.price} onClick={()=>onBuy(l.id)}>KUP</button>}
     </div>)}
     {!listings.length&&<p>Nikt nic nie wystawił.</p>}
   </div>
  </div>
  {note&&<div className="inv-note">{note}</div>}
 </div></div>;
}
function ShopModal({user,wallet,daily,history,onExchange,onBuyCape,onBuyDaily,onSendCode,onVerify,onClose}:{user:User;wallet:Wallet;daily:any;history:any[];onExchange:(n:number)=>Promise<string>;onBuyCape:(c:string)=>Promise<string>;onBuyDaily:(id:number)=>Promise<string>;onSendCode:()=>Promise<string>;onVerify:(c:string)=>Promise<string>;onClose:()=>void}){
  const [n,setN]=useState(1),[note,setNote]=useState(''),[code,setCode]=useState('');
  const max=Math.floor(user.mcoins/500),owned=wallet.capes.includes('home');
  return <div className="mmo-modal-bg" onClick={onClose}><div className="inv shop-modal" onClick={e=>e.stopPropagation()}>
   <div className="inv-head"><div><small>SKLEP</small><h2>Sklep LiviCoin</h2></div><button onClick={onClose}>×</button></div>
   <div className="shop-bal"><span><Coins size={14}/> {user.mcoins.toLocaleString('pl-PL')} MCOIN</span><span><img className="livi-ico" src={TEXTURE_BASE+'livi.png'} alt=""/> {wallet.livicoins} LiviCoin</span></div>
   <div className="npc-q"><b>Wymiana walut</b><p>500 MCOIN = 1 LiviCoin</p>
    <div className="exch"><button className="inv-close" onClick={()=>setN(v=>Math.max(1,v-1))}>−</button><b>{n}</b><button className="inv-close" onClick={()=>setN(v=>Math.min(Math.max(1,max),v+1))}>+</button><span>= {(n*500).toLocaleString('pl-PL')} MCOIN</span>
    <button className="inv-close" disabled={max<1||n>max} onClick={async()=>setNote(await onExchange(n))}>WYMIEŃ</button></div></div>
   {!wallet.emailVerified&&<div className="npc-q"><b>Potwierdź e-mail</b><p>Kod do peleryny wyślemy na {wallet.email}. Najpierw potwierdź, że to Twój adres.</p><div className="exch"><button className="inv-close" onClick={async()=>setNote(await onSendCode())}>WYŚLIJ KOD</button><input className="code-input" value={code} maxLength={6} inputMode="numeric" placeholder="000000" onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,''))}/><button className="inv-close" disabled={code.length!==6} onClick={async()=>{const m=await onVerify(code);setNote(m);setCode('')}}>POTWIERDŹ</button></div></div>}
   <div className="npc-q"><b>Oferty dnia</b><p>Trzy przedmioty z rabatem—każda oferta raz dziennie ({(daily?.date||'')}).</p>
     {(daily?.offers||[]).map((o:any)=>{const bought=(daily.bought||[]).includes(o.id);return <div className="loot-line" key={o.id}>
       <TextureIcon itemKey={o.key} itemName={ITEMS[o.key]?.[0]} size={28}/>
       <b>{ITEMS[o.key]?.[0]||o.key}{o.qty>1?' ×'+o.qty:''}</b>
       <span>−{o.discount}% · {o.price} MCOIN</span>
       <button className="inv-close" disabled={bought||user.mcoins<o.price} onClick={async()=>setNote(await onBuyDaily(o.id))}>{bought?'KUPIONE':'KUP'}</button>
     </div>})}
    </div>
    <div className="npc-q"><b>Ostatnie transakcje</b>
     {!history.length&&<p>Brak zapisanych operacji.</p>}
     {history.slice(0,8).map((h:any,i:number)=><div className="loot-line" key={i}><b className={h.amount<0?'neg':'pos'}>{h.amount>0?'+':''}{h.amount} MCOIN</b><span>{h.reason}</span></div>)}
    </div>
    <div className="npc-q"><b>Peleryna Home</b><p>Prawdziwa peleryna Minecraft. Po zakupie odbierzesz ją na minecraft.net, a noszona będzie widoczna na Twojej postaci.</p>
    <div className="loot-line"><img className="cape-img" src={TEXTURE_BASE+'pele_home.png'} alt="Peleryna Home"/><b>Peleryna Home</b><span><img className="livi-ico" src={TEXTURE_BASE+'livi.png'} alt=""/> 50</span>
    <button className="inv-close" disabled={owned||wallet.livicoins<50||!wallet.emailVerified||wallet.stock===0} onClick={async()=>setNote(await onBuyCape('home'))}>{owned?'ZAKUPIONA':wallet.stock===0?'BRAK':'KUP'}</button></div></div>
   {note&&<div className="inv-note">{note}</div>}
   <div className="inv-foot"><span>Po zakupie odbierz pelerynę na minecraft.net.</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
  </div></div>;
}
function RepairModal({slots,onRepair,onUpgrade,onName,queue,onRefreshQueue,onClose}:{slots:(InvSlot|null)[];onRepair:(i:number)=>Promise<string>;onUpgrade:(i:number)=>Promise<string>;onName?:(i:number,nm:string)=>Promise<string>;queue?:{smeltQ:any[];brewQ:any[]};onRefreshQueue?:()=>Promise<void>;onClose:()=>void}){
 const [note,setNote]=useState(''),[nm,setNm]=useState(''),[pick,setPick]=useState(0);
 useEffect(()=>{ if(!onRefreshQueue)return; onRefreshQueue(); const id=window.setInterval(()=>{onRefreshQueue()},4000); return()=>window.clearInterval(id); },[onRefreshQueue]);
 const named=slots.map((s,i)=>({s,i})).filter(x=>x.s&&DURABILITY[x.s.k]);
 const rows=slots.map((s,i)=>({s,i})).filter(x=>x.s&&DURABILITY[x.s.k]&&repairCost(x.s)&&repairCost(x.s)!.missing>0);
 const upg=slots.map((s,i)=>({s,i})).filter(x=>x.s&&upgradeCost(x.s));
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={e=>e.stopPropagation()}>
  <div className="inv-head"><div><small>KOWADŁO</small><h2>Naprawa</h2></div><button onClick={onClose}>×</button></div>
  <b>Naprawa</b>
  {!rows.length&&<p className="npc-say">Nic nie wymaga naprawy. Zużyte narzędzia i zbroje pojawią się tutaj.</p>}
  {rows.map(({s,i})=>{const c=repairCost(s!)!;return <div className="loot-line" key={i}>
    <TextureIcon itemKey={s!.k} itemName={ITEMS[s!.k]?.[0]} size={30}/>
    <b>{ITEMS[s!.k]?.[0]||s!.k}</b>
    <span>{s!.d??DURABILITY[s!.k]}/{DURABILITY[s!.k]} · {c.iron} żelaza + {c.mcoins} MCOIN</span>
    <button className="inv-close" onClick={async()=>setNote(await onRepair(i))}>NAPRAW</button>
  </div>})}
  <b style={{display:'block',marginTop:'12px'}}>Ulepszanie (maks. +3)</b>
  {!upg.length&&<p className="npc-say">Brak przedmiotów do ulepszenia.</p>}
  {upg.map(({s,i})=>{const c=upgradeCost(s!)!;return <div className="loot-line" key={'u'+i}>
    <TextureIcon itemKey={s!.k} itemName={ITEMS[s!.k]?.[0]} size={30}/>
    <b>{ITEMS[s!.k]?.[0]||s!.k} <span className="tag-lead">+{s!.u||0}</span></b>
    <span>→ +{c.level} · {c.iron} żelaza + {c.mcoins} MCOIN</span>
    <button className="inv-close" onClick={async()=>setNote(await onUpgrade(i))}>ULEPSZ</button>
  </div>})}
  <b style={{display:'block',marginTop:'12px'}}>Nazwij przedmiot (kowadło, wymaga kartki „label”)</b>
  {!named.length&&<p className="npc-say">Brak narzędzi/zbroi do nazwania.</p>}
  {named.length>0&&<div className="loot-line"><select value={pick} onChange={e=>setPick(Number(e.target.value))}>{named.map(({s,i})=><option key={i} value={i}>{(s as any)?.nm||ITEMS[s!.k]?.[0]||s!.k}</option>)}</select><input value={nm} onChange={e=>setNm(e.target.value.slice(0,24))} placeholder="Nowa nazwa (1–24)" style={{flex:1,padding:6,borderRadius:4,border:'1px solid #7a5f36'}}/><button className="inv-close" disabled={!onName||!nm.trim()} onClick={async()=>{const r=await onName!(pick,nm.trim());setNote(r);setNm('')}}>NAZWIJ</button></div>}
  {queue&&((queue.smeltQ||[]).length>0||(queue.brewQ||[]).length>0)&&<div className="inv-note">Kolejka: piec {(queue.smeltQ||[]).length} · destylator {(queue.brewQ||[]).length} — produkcja w tle.</div>}
  {note&&<div className="inv-note">{note}</div>}
  <div className="inv-foot"><span>Naprawa przywraca pełną trwałość. Ulepszenie daje +1 obrażeń/pancerza lub +5% kopania.</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
 </div></div>;
}
function EnchantModal({slots,onEnchant,onClose}:{slots:(InvSlot|null)[];onEnchant:(i:number,k:string)=>Promise<string>;onClose:()=>void}){
 const [note,setNote]=useState('');
 const options=slots.map((s,i)=>({s,i})).filter(x=>x.s&&DURABILITY[x.s.k]&&(canEnchant(x.s.k,'sharp')||canEnchant(x.s.k,'eff')||canEnchant(x.s.k,'prot')));
 const [pick,setPick]=useState(0);
 const cur=options[pick];
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={e=>e.stopPropagation()}>
  <div className="inv-head"><div><small>STÓŁ ZAKLĘĆ</small><h2>Zaklinanie</h2></div><button onClick={onClose}>×</button></div>
  {!options.length&&<p className="npc-say">Potrzebujesz miecza, kilofa lub zbroi.</p>}
  {options.length?<div className="npc-q"><b>Wybierz przedmiot</b>
    <select value={pick} onChange={e=>setPick(Number(e.target.value))}>{options.map((o,k)=><option key={o.i} value={k}>{(ITEMS[o.s!.k]?.[0]||o.s!.k)+((o.s!.e&&Object.keys(o.s!.e).length)?' (zaklęty)':'')}</option>)}</select>
  </div>:null}
  {cur&&<div className="npc-q"><b>{ITEMS[cur.s!.k]?.[0]||cur.s!.k}</b>
    {Object.entries(ENCHANTS).filter(([k])=>canEnchant(cur.s!.k,k)).map(([k,en])=>{const lvl=enchantLevel(cur.s!,k);const cost=enchantCost(k,lvl);return <div className="loot-line" key={k}>
      <TextureIcon itemKey={cur.s!.k} itemName={ITEMS[cur.s!.k]?.[0]} size={28}/>
      <b>{en.name} {lvl}/{en.max}</b><span>{en.desc} · koszt: {lvl>=en.max?'MAX':cost+' 💎'}</span>
      <button className="inv-close" disabled={lvl>=en.max} onClick={async()=>setNote(await onEnchant(cur.i,k))}>{lvl>=en.max?'MAX':'ZAKLINAJ'}</button>
    </div>})}
  </div>}
  {note&&<div className="inv-note">{note}</div>}
  <div className="inv-foot"><span>Zaklęcia zostają na przedmiocie—także po naprawie.</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
 </div></div>;
}
function SocialModal({social,online,me,meLevel,onCreateParty,onInviteParty,onKickParty,onRespondParty,onLeaveParty,onCreateGuild,onInviteGuild,onKickGuild,onRespondGuild,onLeaveGuild,onFriendAdd,onFriendRemove,onClose}:{social:any;online:PlayerMarker[];me:number;meLevel:number;onCreateParty:()=>Promise<string>;onInviteParty:(id:number)=>Promise<string>;onKickParty:(id:number)=>Promise<string>;onRespondParty:(accept:boolean)=>Promise<string>;onLeaveParty:()=>Promise<string>;onCreateGuild:(name:string,tag:string)=>Promise<string>;onInviteGuild:(id:number)=>Promise<string>;onKickGuild:(id:number)=>Promise<string>;onRespondGuild:(id:string,accept:boolean)=>Promise<string>;onLeaveGuild:()=>Promise<string>;onFriendAdd:(id:number)=>Promise<string>;onFriendRemove:(id:number)=>Promise<string>;onClose:()=>void}){
 const [tab,setTab]=useState<'party'|'guild'|'friends'>('party');
 const [note,setNote]=useState('');
 const [gName,setGName]=useState(''),[gTag,setGTag]=useState('');
 const [inviteTo,setInviteTo]=useState(0);
 const p=social?.party,g=social?.guild;
 const partyCandidates=online.filter(o=>o.id!==me&&!(p&&p.members.some((m:any)=>Number(m.id)===o.id)));
 const guildCandidates=online.filter(o=>o.id!==me&&!(g&&g.members.some((m:any)=>Number(m.id)===o.id)));
 const levelOf=(id:any)=>Number(id)===me?meLevel:online.find(o=>o.id===Number(id))?.level;
 const row=(m:any,leader:boolean,kick?:()=>Promise<string>)=><div className="social-row" key={m.id}>
   <span className={'dot '+(m.online?'on':'off')}/><b>{m.name}</b>{leader?<span className="tag-lead">LIDER</span>:null}
   <small>Lv {levelOf(m.id)||'?'}</small>{kick?<button className="menu-small" onClick={async()=>setNote(await kick())}>WYRZUĆ</button>:null}
 </div>;
 const inviteRow=(fn:(id:number)=>Promise<string>,list:PlayerMarker[])=><div className="loot-line"><b>Zaproś</b>
   <select value={inviteTo} onChange={e=>setInviteTo(Number(e.target.value))}>{list.map(o=><option key={o.id} value={o.id}>{o.username||('Gracz #'+o.id)}</option>)}</select>
   <button className="inv-close" disabled={!inviteTo} onClick={async()=>setNote(await fn(inviteTo))}>WYŚLIJ</button>
 </div>;
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={e=>e.stopPropagation()}>
  <div className="inv-head"><div><small>SPOŁECZNOŚĆ</small><h2>Grupa</h2></div><button onClick={onClose} aria-label="Zamknij">×</button></div>
  <div className="npc-topics"><button className={'menu-small'+(tab==='party'?' is-on':'')} onClick={()=>setTab('party')}>PARTIA</button><button className={'menu-small'+(tab==='guild'?' is-on':'')} onClick={()=>setTab('guild')}>GILDIA</button><button className={'menu-small'+(tab==='friends'?' is-on':'')} onClick={()=>setTab('friends')}>ZNAJOMI</button></div>
  {tab==='party'&&<div className="npc-q">
    {!p&&<><b>Nie masz partii</b><p>Partia to do {PARTY_MAX} graczy—wspólne wyprawy i czat grupowy.</p><button className="inv-close" onClick={async()=>setNote(await onCreateParty())}>UTWÓRZ PARTIĘ</button></>}
    {p&&<><b>Partia ({p.members.length}/{PARTY_MAX})</b>
      {p.members.map((m:any)=>row(m,p.leader===String(m.id),String(m.id)===String(me)||p.leader!==String(me)?undefined:()=>onKickParty(Number(m.id))))}
      {partyCandidates.length?inviteRow(onInviteParty,partyCandidates):<p>Brak innych graczy online.</p>}
      <button className="menu-small" onClick={async()=>setNote(await onLeaveParty())}>OPUŚĆ PARTIĘ</button></>}
  </div>}
  {social?.partyInvite&&<div className="npc-q"><b>Zaproszenie do partii</b><p>Od: {social.partyInvite.fromName}</p><div className="npc-topics"><button className="inv-close" onClick={async()=>setNote(await onRespondParty(true))}>PRZYJMIJ</button><button className="menu-small" onClick={async()=>setNote(await onRespondParty(false))}>ODRZUĆ</button></div></div>}
  {tab==='guild'&&<div className="npc-q">
    {!g&&<><b>Nie masz gildii</b><p>Gildia to stała grupa do {GUILD_MAX} graczy z własnym tagiem i czatem.</p>
      <div className="social-form"><label>Nazwa <input value={gName} maxLength={24} onChange={e=>setGName(e.target.value)} placeholder="Zielone Wilki"/></label><label>Tag <input value={gTag} maxLength={5} onChange={e=>setGTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))} placeholder="ZW"/></label><button className="inv-close" onClick={async()=>setNote(await onCreateGuild(gName,gTag))}>ZAŁÓŻ</button></div></>}
    {g&&<><b>[{g.tag}] {g.name}</b><p>Lider: {g.members.find((m:any)=>m.role==='leader')?.name} · {g.members.length}/{GUILD_MAX}</p>
      {g.members.map((m:any)=>row(m,m.role==='leader',g.owner===String(me)&&String(m.id)!==String(me)?()=>onKickGuild(Number(m.id)):undefined))}
      {guildCandidates.length?inviteRow(onInviteGuild,guildCandidates):<p>Brak innych graczy online.</p>}
      <button className="menu-small" onClick={async()=>setNote(await onLeaveGuild())}>OPUŚĆ GILDIE</button></>}
  </div>}
  {tab==='friends'&&<div className="npc-q"><b>Znajomi ({(social?.friends||[]).length})</b>
    {!(social?.friends||[]).length&&<p>Dodaj gracza, który jest online—znajomi widzą swój status.</p>}
    {(social?.friends||[]).map((f:any)=><div className="social-row" key={f.id}><span className={'dot '+(f.online?'on':'off')}/><b>{f.name}</b><small>{f.online?'online':'offline'}{f.level?' · Lv '+f.level:''}</small><button className="menu-small" onClick={async()=>setNote(await onFriendRemove(Number(f.id)))}>USUŃ</button></div>)}
    {online.filter(o=>o.id!==me&&!(social?.friends||[]).some((f:any)=>Number(f.id)===o.id)).length?<div className="loot-line"><b>Dodaj</b><select id="friend-add">{online.filter(o=>o.id!==me&&!(social?.friends||[]).some((f:any)=>Number(f.id)===o.id)).map(o=><option key={o.id} value={o.id}>{o.username||('Gracz #'+o.id)}</option>)}</select><button className="inv-close" onClick={async()=>{const el=document.getElementById('friend-add') as HTMLSelectElement|null;setNote(await onFriendAdd(Number(el?.value)))}}>DODAJ</button></div>:null}
  </div>}
  {(social?.guildInvites||[]).length?<div className="npc-q"><b>Zaproszenia do gildii</b>{social.guildInvites.map((gi:any)=><div className="loot-line" key={gi.id}><b>[{gi.tag}] {gi.name}</b><button className="inv-close" onClick={async()=>setNote(await onRespondGuild(gi.id,true))}>PRZYJMIJ</button><button className="menu-small" onClick={async()=>setNote(await onRespondGuild(gi.id,false))}>ODRZUĆ</button></div>)}</div>:null}
  {note&&<div className="inv-note">{note}</div>}
  <div className="inv-foot"><span>Zaproszenia wymagają, by druga osoba była online.</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
 </div></div>;
}
function DuelModal({state,online,me,onChallenge,onRespond,onAttack,onForfeit,onClose}:{state:any;online:PlayerMarker[];me:number;onChallenge:(id:number,w:number)=>Promise<string>;onRespond:(id:string,accept:boolean)=>Promise<string>;onAttack:()=>Promise<string>;onForfeit:()=>Promise<string>;onClose:()=>void}){
 const [wager,setWager]=useState(50),[note,setNote]=useState('');
 const d=state?.duel,p=state?.pending,r=state?.recent;
 const pct=(v:number,m:number)=>Math.max(0,Math.min(100,100*(v/(m||1))));
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={e=>e.stopPropagation()}>
  <div className="inv-head"><div><small>PvP</small><h2>Pojedynki</h2></div><button onClick={onClose}>×</button></div>
  {p&&<div className="npc-q"><b>Wyzwanie: {p.fromName}</b><p>Stawka: {p.wager} MCOIN. Wygrany bierze 90% puli.</p>
    <div className="npc-topics"><button className="inv-close" onClick={async()=>setNote(await onRespond(p.id,true))}>PRZYJMIJ</button>
    <button className="menu-small" onClick={async()=>setNote(await onRespond(p.id,false))}>ODRZUĆ</button></div></div>}
  {d?<div className="npc-q"><b>Pojedynek z {d.opponent}</b>
    <div className="duel-bars">
      <div><small>Ty</small><div className="duel-hp"><i style={{width:pct(d.hp,d.max)+'%'}}/></div><span>{d.hp}/{d.max}</span></div>
      <div><small>{d.opponent}</small><div className="duel-hp foe"><i style={{width:pct(d.oppHp,d.oppMax)+'%'}}/></div><span>{d.oppHp}/{d.oppMax}</span></div>
    </div>
    <p>Stawka: {d.wager} MCOIN · do końca: {Math.max(0,Math.ceil((d.until-Date.now())/1000))} s</p>
    <div className="npc-topics"><button className="inv-close" onClick={async()=>setNote(await onAttack())}>ATAK</button>
    <button className="menu-small" onClick={async()=>setNote(await onForfeit())}>PODDAJ SIĘ</button></div></div>
  :<div className="npc-q"><b>Wybierz przeciwnika</b><p>Stawka: 10–500 MCOIN. Walka trwa 90 s albo do zera HP.</p>
    <label>Stawka <input type="number" min={10} max={500} value={wager} onChange={e=>setWager(Math.max(10,Math.min(500,Number(e.target.value)||10)))}/></label>
    {!online.length&&<p>Nikogo innego nie ma online.</p>}
    {online.map(o=><div className="loot-line" key={o.id}><b>{o.username||('Gracz #'+o.id)}</b><span>Lv {o.level}</span><button className="inv-close" onClick={async()=>setNote(await onChallenge(o.id,wager))}>WYZWIJ</button></div>)}
  </div>}
  {r&&!d&&<div className="npc-q"><b>Ostatni pojedynek</b><p>{r.winner==='me'?'Wygrana':r.winner==='them'?'Przegrana':'Koniec'}{r.prize?' · +'+r.prize+' MCOIN':''} ({r.result})</p></div>}
  {note&&<div className="inv-note">{note}</div>}
  <div className="inv-foot"><span>HP liczy serwer. Atak zużywa wybraną broń z paska.</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
 </div></div>;
}
function ArenaModal({data,note,onStart,onEnter,onLeave,onRefresh,onClose}:{data:any;note:string;onStart:()=>Promise<void>;onEnter:()=>Promise<void>;onLeave:()=>Promise<void>;onRefresh:()=>void;onClose:()=>void}){
  const a=data?.arena||{},waves=data?.waves||[],now=Date.now();
  const inRound=Number(a.round)>0, cd=Math.max(0,Math.ceil(((a.cooldownUntil||0)-now)/1000));
  return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={e=>e.stopPropagation()}>
   <div className="inv-head"><div><small>ARENA</small><h2>Koloseum Piasków</h2></div><button onClick={onClose} aria-label="Zamknij">×</button></div>
   <p className="npc-say">Trzy fale potworów, a na końcu Mistrz Koloseum. Nagroda za pełne przejście: {a.reward?.mcoins||ARENA_REWARD.mcoins} MCOIN, {a.reward?.xp||ARENA_REWARD.xp} XP i Żeton Mistrza.</p>
   <div className="npc-q"><b>Postęp</b>
    <p>Fala: {inRound?a.round:'—'}/{(ARENA_WAVES||[]).length} · żywych potworów: {a.alive||0}{a.roundName?' · '+a.roundName:''}</p>
    {cd>0?<p>Arena odpoczywa: {Math.floor(cd/60)}:{String(cd%60).padStart(2,'0')}</p>:null}
    <div className="npc-topics">
     {!inRound?<button className="inv-close" onClick={()=>{void onStart()}}>ROZPOCZNIJ FALĘ I</button>:null}
     {!inRound?<button className="menu-small" onClick={()=>{void onEnter()}}>PRZEJDŹ NA ARENĘ</button>:<button className="menu-small" onClick={()=>{void onLeave()}}>OPUŚĆ ARENĘ</button>}
     <button className="menu-small" onClick={onRefresh}>ODŚWIEŻ</button>
    </div>
   </div>
   <div className="inv-recipes"><b>FALE</b>
    {waves.map((w:any)=><div className="loot-line" key={w.round}>
      <b>{w.round}.</b><span style={{flex:1}}>{w.name}</span>
      <small>{(w.types||[]).map((t:string)=>(MOB_TYPES as any)[t]?.name||t).join(', ')}</small>
    </div>)}
   </div>
   {note&&<div className="inv-note">{note}</div>}
   <div className="inv-foot"><span>Wejście i wyjście przenosi postać. Moby fali należą tylko do Ciebie.</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
  </div></div>;
}
function QuestJournal({inventory,done,dailies,journal,onTurn,onClaim,onClose}:{inventory:Item[];done:string[];dailies:any;journal?:{at:number;kind:string;text:string}[];onTurn:(k:string)=>Promise<string>;onClaim:(key:string,kind:'daily'|'weekly')=>Promise<string>;onClose:()=>void}){
 const [note,setNote]=useState('');
 const have=(k:string)=>inventory.find(i=>i.itemKey===k)?.quantity||0;
 const active=QUESTS.filter(q=>!done.includes(q.key)&&(!q.after||done.includes(q.after)));
 return <div className="mmo-modal-bg" onClick={onClose}><div className="inv" onClick={e=>e.stopPropagation()}>
  <div className="inv-head"><div><small>ZADANIA</small><h2>Dziennik wypraw</h2></div><button onClick={onClose} aria-label="Zamknij">×</button></div>
  {dailies&&<div className="npc-q"><b>Zadania dnia · seria: {dailies.streak?.count||0} dni</b>
    {dailies.daily.map((q:any)=><div className="daily-row" key={q.key}>
      <span className="daily-name">{q.name}</span>
      <small>{q.progress}/{q.goal} · {q.reward.mcoins} MCOIN + {q.reward.xp} XP</small>
      <div className="daily-bar"><i style={{width:Math.min(100,100*q.progress/q.goal)+'%'}}/></div>
      <button className="inv-close" disabled={q.claimed||q.progress<q.goal} onClick={async()=>setNote(await onClaim(q.key,'daily'))}>{q.claimed?'ODEBRANE':'ODBIERZ'}</button>
    </div>)}
      <div className="daily-row weekly"><span className="daily-name">{dailies.weekly.name}</span>
      <small>{dailies.weekly.progress}/{dailies.weekly.goal} · {dailies.weekly.reward.mcoins} MCOIN + {dailies.weekly.reward.xp} XP</small>
      <div className="daily-bar"><i style={{width:Math.min(100,100*dailies.weekly.progress/dailies.weekly.goal)+'%'}}/></div>
      <button className="inv-close" disabled={dailies.weekly.claimed||dailies.weekly.progress<dailies.weekly.goal} onClick={async()=>setNote(await onClaim(dailies.weekly.key,'weekly'))}>{dailies.weekly.claimed?'ODEBRANE':'ODBIERZ'}</button>
    </div>
  </div>}
  {!active.length&&<p className="npc-say">Brak aktywnych zadań. Pogadaj z mieszkańcami—mają znak „!” nad głową.</p>}
  {active.map(q=>{const ready=Object.entries(q.need).every(([k,n])=>have(k)>=n);return <div className="npc-q" key={q.key}>
    <b>{q.title}</b><p>{q.text}</p>
    <ul>{Object.entries(q.need).map(([k,n])=><li key={k} className={have(k)>=n?'ok':''}>{ITEMS[k]?.[0]||k}: {Math.min(have(k),n)}/{n}</li>)}</ul>
    <div className="npc-rew">+{q.reward.xp} XP · {q.reward.mcoins} MCOIN{q.reward.recipes.length?' · receptura':''}</div>
    <button className="inv-close" disabled={!ready} onClick={async()=>{setNote(await onTurn(q.key))}}>ODDAJ</button>
  </div>})}
  {note&&<div className="inv-note">{note}</div>}
  {journal&&journal.length>0&&<div className="inv-recipes"><b>DZIENNIK WYPRAW · {journal.length}</b>
    {journal.slice().reverse().slice(0,40).map((j,i)=><div className="loot-line" key={j.at+'-'+i}>
      <b>{j.kind==='arena'?'⚔':j.kind==='quest'?'📜':'✦'}</b>
      <span style={{flex:1}}>{j.text}</span>
      <small>{new Date(j.at).toLocaleDateString('pl-PL')}</small>
    </div>)}
  </div>}
  <div className="inv-foot"><span>Postęp liczony z plecaka—oddaj przedmioty, żeby odebrać nagrodę.</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
 </div></div>;
}
function WorldMap({px,py,marks:questMarks,onClose}:{px:number;py:number;marks?:{x:number;y:number;name:string;color:string}[];onClose:()=>void}){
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
    (questMarks||[]).forEach(q=>mark(q.x,q.y,q.name,q.color));
    PLACES.forEach(p=>mark(p.x,p.y,p.name,p.color));
    const sx=R*S,sy=R*S;g.fillStyle='#fff';g.beginPath();g.arc(sx,sy,6,0,7);g.fill();g.fillStyle='#e03a3a';g.beginPath();g.arc(sx,sy,4,0,7);g.fill();
    g.strokeStyle='#ffffff55';g.strokeRect(0.5,0.5,c.width-1,c.height-1);
  },[cx,cy,mine,questMarks]);
  return <div className="mmo-modal-bg" onClick={onClose}><div className="inv map-modal" onClick={e=>e.stopPropagation()}>
   <div className="inv-head"><div><small>MAPA ŚWIATA • PROMIEŃ 124</small><h2>Mapa okolicy</h2></div><button onClick={onClose}>×</button></div>
   {mine?<p className="loot-empty">W kopalni mapa nie działa. Wyjdź na powierzchnię.</p>:<div className="map-wrap"><canvas ref={ref} className="map-canvas"/></div>}
   <div className="inv-foot"><span>Czerwona kropka = Ty. X: {cx} Y: {cy}</span><button className="inv-close" onClick={onClose}>ZAMKNIJ</button></div>
  </div></div>;
}
const SPAWN=SPAWN_POINT;
function startPos(u:{x:number;y:number}){
 const x=Number(u.x),y=Number(u.y);
 if(!Number.isFinite(x)||!Number.isFinite(y))return {...SPAWN};
 if(isInterior(x,y)){const t=tileAt(Math.round(x),Math.round(y));return t==='intwall'?{...SPAWN}:{x,y}}if(isMine(x,y)){const t=tileAt(Math.round(x),Math.round(y));return t==='minewall'?{...MINE_SPAWN}:{x,y}}
 if(x<2||y<2||x>SIZE-3||y>SIZE-3)return {...SPAWN};
 const t=tileAt(Math.round(x),Math.round(y));return t==='water'||t==='bank'||t==='house'||t==='mineentry'||!!resourceAt(Math.round(x),Math.round(y))?{...SPAWN}:{x,y}
}
function BossRespawnChip(){
 const [,force]=useState(0);
 useEffect(()=>{const id=window.setInterval(()=>force(v=>v+1),1000);return()=>window.clearInterval(id)},[]);
 const list=((window as any).__msMobs||[]) as MobState[];
 const bosses=list.filter(m=>(m.type==='guardian'||m.type==='frost_guardian')&&!m.alive&&m.respawn>Date.now());
 if(!bosses.length)return null;
 const b=bosses[0],left=Math.max(0,Math.ceil((b.respawn-Date.now())/1000));
 const mm=Math.floor(left/60),ss=String(left%60).padStart(2,'0');
 return <div className="daily-chip" title="Czas respawnu bossa">BOSS: {MOB_TYPES[b.type]?.name||b.type} za {mm}:{ss}</div>;
}
function World({user,token,inventory,onMove,onRefresh,onLogout}:{user:User;token:string;inventory:Item[];onMove:(x:number,y:number)=>void;onRefresh:()=>void;onLogout:()=>void}){
 const initial=startPos(user);
 const canvas=useRef<HTMLCanvasElement>(null),pos=useRef(initial),joy=useRef({x:0,y:0}),keys=useRef<Record<string,boolean>>({}),direction=useRef({x:0,y:1});
 const [choosingWorld,setChoosingWorld]=useState(true);
 const [menuView,setMenuView]=useState<'root'|'sp'>('root');
 const [worldsList,setWorldsList]=useState<{id:string;name:string}[]>([]);
 const [menuMode,setMenuMode]=useState<string|null>(null);
 const [chatOpen,setChatOpen]=useState(false),[chatText,setChatText]=useState(''),[chatMsgs,setChatMsgs]=useState<any[]>([]),[chatChannel,setChatChannel]=useState<'zone'|'party'|'guild'>('zone');
 const chatLast=useRef(0);
 const wsRef=useRef<WebSocket|null>(null);
 const hiddenUntilRef=useRef(0);
 const [adLeft,setAdLeft]=useState(0);
 const hurtPlayerRef=useRef<(d:number)=>void>(()=>{});
 const servMobTelSeen=useRef(new Set<string>());
 const [wsOn,setWsOn]=useState(false);
 useEffect(()=>{
   let closed=false;
   try{
     const ws=new WebSocket(wsBaseUrl()+'/ws?token='+encodeURIComponent(token)+'&zone='+encodeURIComponent(zoneAt(pos.current.x,pos.current.y)));
     wsRef.current=ws;
     ws.onopen=()=>{if(!closed)setWsOn(true)};
     ws.onclose=()=>{if(!closed)setWsOn(false)};
     ws.onerror=()=>{};
     ws.onmessage=ev=>{let m:any;try{m=JSON.parse(ev.data)}catch{return}
       if(m.t==='chat'){if(Array.isArray(m.messages))setChatMsgs(m.messages.slice(-30));if(m.message)setChatMsgs(v=>[...v,m.message].slice(-30))}
       if(m.t==='players')setOnline(m.players||[]);
        if(m.t==='mobs'){
          const map=new globalThis.Map<string,any>((mobsRef.current||[]).map(x=>[x.id,x]));
          for(const sm of (m.mobs||[])){
            const def=(MOB_TYPES as any)[sm.type]||{};
            const cur=map.get(sm.id) as MobState|undefined;
            const base:MobState=cur||{id:sm.id,type:sm.type,name:def.name||sm.type,x:sm.x,y:sm.y,sx:sm.x,sy:sm.y,hp:sm.hp,maxHp:sm.maxHp,dmg:def.dmg||1,speed:def.speed||.008,xp:def.xp||0,alive:sm.alive,respawn:Number(sm.respawn||0),nextAttack:0,hit:0,dirX:0,dirY:1};
            base.x=sm.x;base.y=sm.y;base.hp=sm.hp;base.maxHp=sm.maxHp;base.alive=sm.alive;base.kbX=sm.kbX||0;base.kbY=sm.kbY||0;
            base.hit = sm.hit && (Date.now()-sm.hit)<180 ? performance.now() : (sm.hit||0);
            const telKey=String(sm.id)+':'+Number(sm.tel||0);
            if(sm.tel && sm.tel>Date.now() && !servMobTelSeen.current.has(telKey)){ servMobTelSeen.current.add(telKey); base.tel=performance.now()+Math.max(0,sm.tel-Date.now()); } else { base.tel=0; }
            base.telDmg=sm.telDmg||0;
            if(!cur)map.set(sm.id,base);
          }
          const serverIds=new Set((m.mobs||[]).map((s:any)=>s.id));
          mobsRef.current=[...map.values()].filter(x=>serverIds.has(x.id)||x.id.startsWith('wild-'));
        }
        if(m.t==='mobhit'){ const mm=(mobsRef.current||[]).find(x=>x.id===m.mobId); if(mm){mm.hit=performance.now();mm.tel=0;} if(String(m.uid)===String(user.id)&&Number(m.dmg)>0) hurtPlayerRef.current(Number(m.dmg)); }
        if(m.t==='world'&&Number.isFinite(Number(m.now))){
          worldClockRef.current={t:Number(m.t),day:Number(m.day||0),night:!!m.night,now:Number(m.now||Date.now())};
          const kind=(m.weather==='rain'||m.weather==='snow')?m.weather:'clear';
          const w=weatherRef.current; w.until=Number(m.weatherUntil||(Date.now()+60000)); w.kind=kind; w.target=kind==='clear'?0:1; setRainSound(kind!=='clear');
        }
        if(m.t==='animals'){ animalsRef.current=Array.isArray(m.animals)?m.animals:[]; setAnimals(animalsRef.current); }
        if(m.t==='raid'){ setRaidBanner(String(m.message||'Rajd na wioskę! Broń mieszkańców!')); }
        if(m.t==='raid-won'){ setRaidBanner('Rajd odparty! +'+(m.reward?.mcoins||6)+' MCOIN, +'+(m.reward?.xp||40)+' XP'); sfx('level'); }
        (window as any).__msMobs=mobsRef.current;
        if(m.t==='hurt'&&Number.isFinite(Number(m.health))){ hpRef.current=Number(m.health); setHp(Number(m.health)); }
        if(m.t==='died'){ hpRef.current=0; setHp(0); handleDeathRef.current(); }
        if(m.t==='pos-reject'&&m.x!=null&&m.y!=null){ pos.current.x=Number(m.x); pos.current.y=Number(m.y); setCoords({x:Number(m.x),y:Number(m.y)}); setHint(String(m.error||'Serwer odrzucił pozycję.')); }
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
 const respecSkills=async()=>{try{const r=await api<any>('/game/skills/respec',token,{method:'POST',body:'{}'});setSkills(r.skills||{miner:0,warrior:0,farmer:0});setSkillPoints(r.available||0);setHint('Zresetowano umiej\u0119tno\u015Bci (-25 MCOIN)');onRefresh()}catch(e){setHint((e as Error).message)}};
 const spendSkill=async(tree:string)=>{try{const r=await api<any>('/game/skills/spend',token,{method:'POST',body:JSON.stringify({tree})});setSkills(r.skills||skills);setSkillPoints(r.available||0);sfx('level')}catch(e){setHint((e as Error).message)}};
 const [tut,setTut]=useState<Record<string,boolean>>(()=>{try{return JSON.parse(localStorage.getItem('ms_tut')||'{}')}catch{return {}}});
 const markTut=(k:string)=>setTut(t=>{if(t[k])return t;const n={...t,[k]:true};localStorage.setItem('ms_tut',JSON.stringify(n));return n});
 const currentTutStep = (!tut.move)?'move':(!tut.mine?'mine':(!tut.craft?'craft':(!tut.eat?'eat':(!tut.bag?'bag':''))));
 const [spawnPoint,setSpawnPoint]=useState<{x:number;y:number}>(()=>{ const sx=(user as any).spawnX, sy=(user as any).spawnY; return (sx!=null&&sy!=null&&Number.isFinite(sx)&&Number.isFinite(sy))?{x:sx,y:sy}:{...((user as any).respawnX!=null&&(user as any).respawnY!=null?{x:(user as any).respawnX,y:(user as any).respawnY}:{x:12,y:14})}; });
 const bedRef=useRef<{x:number;y:number}|null>(null);
 useEffect(()=>{ bedRef.current=spawnPoint; },[spawnPoint]);
 useEffect(()=>{ if((user as any).spawnX!=null&&(user as any).spawnY!=null) setSpawnPoint({x:(user as any).spawnX,y:(user as any).spawnY}); },[(user as any).spawnX,(user as any).spawnY]);
 useEffect(()=>{sfxScale=volume/70;localStorage.setItem('ms_volume',String(volume));if(rainNode)rainNode.g.gain.value=sfxMuted?0:.02*sfxScale},[volume]);
 useEffect(()=>{let alive=true;const tick=()=>{if(wsRef.current&&wsRef.current.readyState===1)return;api<{messages:any[];last:number}>('/game/chat?since='+chatLast.current+'&zone='+zoneAt(pos.current.x,pos.current.y),token).then(d=>{if(!alive)return;if(d.messages&&d.messages.length)setChatMsgs(v=>[...v,...d.messages].slice(-30));if(d.last)chatLast.current=d.last}).catch(()=>{})};tick();const id=window.setInterval(tick,3500);return()=>{alive=false;window.clearInterval(id)}},[token]);
 const sendChat=async()=>{const text=chatText.trim();if(!text)return;if(hiddenUntilRef.current>Date.now()){setHint('Reklama: jesteś ukryty — czat niedostępny przez chwilę');return}if(chatChannel!=='zone'&&!(wsRef.current&&wsRef.current.readyState===1)){setHint('Czat grupowy wymaga połączenia z serwerem');return}setChatText('');if(wsRef.current&&wsRef.current.readyState===1){wsRef.current.send(JSON.stringify({t:'chat',text,channel:chatChannel,name:user.minecraftUsername||'Wędrowiec',zone:zoneAt(pos.current.x,pos.current.y)}));return}try{await api('/game/chat',token,{method:'POST',body:JSON.stringify({text,name:user.minecraftUsername||'Wędrowiec',zone:zoneAt(pos.current.x,pos.current.y)})})}catch(e){setHint((e as Error).message)}};
 const [equipped,setEquipped]=useState<Record<string,string|null>>({helmet:null,chest:null,legs:null,boots:null});
 const [crops,setCrops]=useState<{x:number;y:number;t:number;crop?:string}[]>([]);
 const weatherRef=useRef<{kind:'clear'|'rain'|'snow';until:number;intensity:number;target:number}>({kind:'clear',until:performance.now()+30000,intensity:0,target:0});const worldClockRef=useRef<{t:number;day:number;night:boolean;now:number}>({t:.25,day:0,night:false,now:Date.now()});const animalsRef=useRef<AnimalState[]>([]);const [animals,setAnimals]=useState<AnimalState[]>([]);const [raidBanner,setRaidBanner]=useState<string>('');
 const [templesOpen,setTemplesOpen]=useState<Record<string,boolean>>({}); const templesOpenRef=useRef<Record<string,boolean>>({}); templesOpenRef.current=templesOpen;
 const [queueView,setQueueView]=useState<{smeltQ:any[];brewQ:any[]}>({smeltQ:[],brewQ:[]}); const queueViewRef=useRef(queueView); queueViewRef.current=queueView;
 const [animalTarget,setAnimalTarget]=useState<AnimalState|null>(null); const [animalTag,setAnimalTag]=useState('');
 const lastStep=useRef(0);
 useEffect(()=>{const id=window.setInterval(()=>ambientNote(biome(pos.current.x,pos.current.y),zoneAt(pos.current.x,pos.current.y)==='mine'),14000);return()=>window.clearInterval(id)},[]);
useEffect(()=>{const pick=()=>{const x=pos.current.x,y=pos.current.y;if(zoneAt(x,y)==='mine')return 'mine';const b=biome(x,y);if(b==='snowy')return 'snowy';if(['desert','badlands','savanna'].includes(b))return 'desert';if(['forest','dark_forest','jungle','cherry','swamp'].includes(b))return 'forest';return 'plains'};const id=window.setInterval(()=>{void setMusic(pick())},3000);return()=>window.clearInterval(id)},[]);
 const setWeather=(kind:'clear'|'rain'|'snow',until:number)=>{
   const w=weatherRef.current; w.kind=kind; w.until=until; w.target=kind==='clear'?0:1;
   setRainSound(kind!=='clear');
   setHint(kind==='clear'?'Pogoda się poprawia':kind==='rain'?'Zaczyna padać deszcz':'Zaczyna padać śnieg');
 };
 const forceWeather=()=>{setHint('Pogod\u0119 ustawia serwer (jeden zegar \u015Bwiata).');};
 const [coords,setCoords]=useState(initial),[blocks,setBlocks]=useState<WorldBlock[]>([]),[removed,setRemoved]=useState<{x:number;y:number}[]>([]),[fills,setFills]=useState<WorldBlock[]>([]);
 const [selected,setSelected]=useState(0),[bagOpen,setBagOpen]=useState(false);
 const [target,setTarget]=useState<{x:number;y:number}|null>(null),[hint,setHint]=useState(''),[joyVisual,setJoyVisual]=useState({x:0,y:0}),[fullscreen,setFullscreen]=useState(false);
 const [slots,setSlots]=useState<(InvSlot|null)[]>(()=>Array(36).fill(null));
 const [done,setDone]=useState<string[]>([]),[rep,setRep]=useState<Record<string,number>>({}),[recipes,setRecipes]=useState<string[]>([]),[npc,setNpc]=useState<typeof NPCS[number]|null>(null);
 const [openedChests,setOpenedChests]=useState<string[]>([]),[craftOpen,setCraftOpen]=useState(false),[furnaceOpen,setFurnaceOpen]=useState(false),[repairOpen,setRepairOpen]=useState(false),[enchantOpen,setEnchantOpen]=useState(false),[alchemyOpen,setAlchemyOpen]=useState(false),[cryptOpen,setCryptOpen]=useState(false),[bossOpen,setBossOpen]=useState(false),[building,setBuilding]=useState<Building|null>(null),[chestSlots,setChestSlots]=useState<ChestSlot[]>([]),[chestName,setChestName]=useState(''),[chestId,setChestId]=useState<string|null>(null),[chestNote,setChestNote]=useState(''),[mapOpen,setMapOpen]=useState(false),[journalOpen,setJournalOpen]=useState(false),[duelOpen,setDuelOpen]=useState(false),[socialOpen,setSocialOpen]=useState(false),[social,setSocial]=useState<any>({party:null,guild:null,partyInvite:null,guildInvites:[]}),[dailies,setDailies]=useState<any>(null),[duelState,setDuelState]=useState<any>({pending:null,duel:null,recent:null}),[daily,setDaily]=useState<any>({offers:[],bought:[]}),[history,setHistory]=useState<any[]>([]),[achievements,setAchievements]=useState<any[]>([]),[rankings,setRankings]=useState<any>({}),[profileOpen,setProfileOpen]=useState(false),[shopOpen,setShopOpen]=useState(false),[marketOpen,setMarketOpen]=useState(false),[marketList,setMarketList]=useState<any[]>([]),[marketNote,setMarketNote]=useState(''),[wallet,setWallet]=useState<Wallet>({livicoins:0,capes:[],cape:null}),[mapUnlocked,setMapUnlocked]=useState(false),[arenaOpen,setArenaOpen]=useState(false),[arenaData,setArenaData]=useState<any>(null),[journal,setJournal]=useState<{at:number;kind:string;text:string}[]>([]);
 const lvl=levelStats(user.level),hpMax=playerMaxHp(user.level,skills);
 const [hunger,setHunger]=useState(Math.max(0,Math.min(100,user.hunger??100)));
 const hungerRef=useRef(hunger);hungerRef.current=hunger;
 const lastHunger=useRef(0),lastStarve=useRef(0);
 const [hp,setHp]=useState(Math.max(1,Math.min(user.health||100,hpMax))),[online,setOnline]=useState<PlayerMarker[]>([]),[dead,setDead]=useState(false),[hurt,setHurt]=useState(0);
 const drawLookRef=useRef<{equipped:Record<string,string|null>;held:string|null}>({equipped:{helmet:null,chest:null,legs:null,boots:null},held:null});const hpRef=useRef(hp),onlineRef=useRef<PlayerMarker[]>([]),openedRef=useRef<string[]>([]),mobsRef=useRef<MobState[]>([]),effectsRef=useRef<FloatEffect[]>([]);
 const shiftRef=useRef(false),shieldSelected=useRef(false),lastMineTick=useRef(0),walletRef=useRef<Wallet>({livicoins:0,capes:[],cape:null}),dayRef=useRef(0.25),dayOffset=useRef(0),lightRef=useRef(1.5),swingRef=useRef(0),hurtRef=useRef(0),lastAttack=useRef(0),deadRef=useRef(false),lastSave=useRef(0),lastHud=useRef(0),lastHpSync=useRef(0),lastRegen=useRef(0),lastPresence=useRef(0);
 const pointer=useRef<{point:{x:number;y:number};timer:number|null;interact?:{chest:any;building:any;npc:any;entry:boolean};chestAt?:number;chestPoint?:{x:number;y:number}}|null>(null);
 const pinch=useRef<Record<number,{x:number;y:number}>>({}),pinchDist=useRef(0),zoomStart=useRef(1),zoomRef=useRef(1);
 const applyZoom=(z:number)=>{zoomRef.current=Math.max(1,Math.min(1.7,z));const c=canvas.current;if(c){c.style.transformOrigin='50% 50%';c.style.transform='scale('+zoomRef.current+')'}};
 walletRef.current=wallet;hpRef.current=hp; onlineRef.current=online; openedRef.current=openedChests;
 useEffect(()=>{api<{blocks:WorldBlock[];removed:{x:number;y:number}[];fills?:WorldBlock[];crops?:{x:number;y:number;t:number}[];mode:string|null}>('/game/world',token).then(d=>{setBlocks(d.blocks);setRemoved(d.removed);setFills(d.fills||[]);setCrops(d.crops||[])}).catch(()=>{})},[token]);
 const loadWallet=()=>api<any>('/game/wallet',token).then(d=>setWallet({livicoins:d.livicoins,capes:d.capes,cape:d.cape,emailVerified:d.emailVerified,email:d.email,stock:d.stock})).catch(()=>{});useEffect(()=>{loadWallet()},[token]);const sendCode=async()=>{try{const r=await api<any>('/game/email/send-code',token,{method:'POST'});if(r.already){setWallet(w=>({...w,emailVerified:true}));return 'E-mail jest już potwierdzony.'}return r.message}catch(e){return (e as Error).message}};const verifyCode=async(code:string)=>{try{await api<any>('/game/email/verify',token,{method:'POST',body:JSON.stringify({code})});setWallet(w=>({...w,emailVerified:true}));return 'E-mail potwierdzony! Możesz kupić pelerynę.'}catch(e){return (e as Error).message}};const marketLoad=async()=>{try{const r=await api<any>('/game/market',token);setMarketList(r.listings||[])}catch(e){setMarketNote((e as Error).message)}};
 const openMarket=()=>{setMarketOpen(true);setMarketNote('');void marketLoad()};
 const loadShop=async()=>{try{const [d,h]=await Promise.all([api<any>('/game/daily'),api<any>('/wallet/history')]);setDaily(d);setHistory(h.transactions||[])}catch{}};
 const openShop=()=>{setShopOpen(true);void loadShop()};
 const loadMeta=async()=>{try{const [a,r]=await Promise.all([api<any>('/game/achievements'),api<any>('/game/rankings')]);setAchievements(a.achievements||[]);setRankings(r)}catch{}};
 const travelTo=async(dest:string)=>{try{const r=await api<any>('/game/travel',token,{method:'POST',body:JSON.stringify({dest})});pos.current={x:Number(r.x),y:Number(r.y)};setCoords({x:Number(r.x),y:Number(r.y)});setHint('Szybka podróż (15 MCOIN).');onRefresh()}catch(e){setHint((e as Error).message)}};
 const openProfile=()=>{setProfileOpen(true);void loadMeta()};
 useEffect(()=>{const f=()=>{if(mapUnlocked)setMapOpen(true);else setHint('Mapę dostaniesz za pierwsze zadanie od burmistrza')};window.addEventListener('ms-open-map',f as any);return()=>window.removeEventListener('ms-open-map',f as any)},[mapUnlocked]);
 const loadDuel=async()=>{try{const d=await api<any>('/game/duel/state',token);setDuelState(d)}catch{}};
 const loadSocial=async()=>{try{const d=await api<any>('/game/social',token);setSocial(d)}catch{}};
 const loadDailies=async()=>{try{setDailies(await api<any>('/game/dailies',token))}catch{}};
 useEffect(()=>{void loadDailies();const id=window.setInterval(()=>{void loadDailies()},60000);return()=>window.clearInterval(id)},[token]);
 const claimDaily=async(key:string,kind:'daily'|'weekly')=>{try{const r=await api<any>('/game/dailies/claim',token,{method:'POST',body:JSON.stringify({key,kind})});await loadDailies();onRefresh();return r.message}catch(e){return (e as Error).message}};
 const friendAdd=(id:number)=>socialPost('/game/friends/add',{target:id});
 const friendRemove=(id:number)=>socialPost('/game/friends/remove',{target:id});
 const loadChannelLog=async(c:'zone'|'party'|'guild')=>{if(c==='zone')return;try{const d=await api<any>('/game/social/chat?channel='+c,token);setChatMsgs(v=>{const ids=new Set(v.map((m:any)=>m.id));const add=(d.messages||[]).filter((m:any)=>!ids.has(m.id));return [...v,...add].slice(-60)})}catch{}};
 const switchChat=(c:'zone'|'party'|'guild')=>{setChatChannel(c);void loadChannelLog(c)};
 useEffect(()=>{void loadSocial();const id=window.setInterval(()=>{void loadSocial()},4000);return()=>window.clearInterval(id)},[token]);
 const socialPost=async(path:string,body?:any)=>{try{const r=await api<any>(path,token,{method:'POST',body:JSON.stringify(body||{})});await loadSocial();return r.message||'Gotowe'}catch(e){return (e as Error).message}};
 const partyCreate=()=>socialPost('/game/party/create');
 const partyInvite=(id:number)=>socialPost('/game/party/invite',{target:id});
 const partyKick=(id:number)=>socialPost('/game/party/kick',{target:id});
 const partyRespond=(accept:boolean)=>socialPost('/game/party/respond',{accept});
 const partyLeave=()=>socialPost('/game/party/leave');
 const guildCreate=(name:string,tag:string)=>socialPost('/game/guild/create',{name,tag});
 const guildInvite=(id:number)=>socialPost('/game/guild/invite',{target:id});
 const guildKick=(id:number)=>socialPost('/game/guild/kick',{target:id});
 const guildRespond=(id:string,accept:boolean)=>socialPost('/game/guild/respond',{id,accept});
 const guildLeave=()=>socialPost('/game/guild/leave');
 useEffect(()=>{const id=window.setInterval(()=>{void loadDuel()},2500);void loadDuel();return()=>window.clearInterval(id)},[token]);
 const duelChallenge=async(target:number,wager:number)=>{try{const r=await api<any>('/game/duel/challenge',token,{method:'POST',body:JSON.stringify({target,wager})});return r.message}catch(e){return (e as Error).message}};
 const duelRespond=async(id:string,accept:boolean)=>{try{const r=await api<any>('/game/duel/respond',token,{method:'POST',body:JSON.stringify({id,accept})});await loadDuel();return r.message}catch(e){return (e as Error).message}};
 const duelAttack=async()=>{const d=duelState?.duel;if(!d)return 'Brak pojedynku.';try{const r=await api<any>('/game/duel/attack',token,{method:'POST',body:JSON.stringify({id:d.id,weapon:selectedKey||'fist'})});await loadDuel();return r.ended?(r.winner==='me'?'Wygrana! +'+r.prize+' MCOIN':'Pojedynek zakończony'):('Cios: '+r.damage+(r.crit?' krytyczny!':''))}catch(e){return (e as Error).message}};
 const duelForfeit=async()=>{const d=duelState?.duel;if(!d)return 'Brak pojedynku.';try{const r=await api<any>('/game/duel/forfeit',token,{method:'POST',body:JSON.stringify({id:d.id})});await loadDuel();return r.message||'Poddano pojedynek'}catch(e){return (e as Error).message}};
 const buyDaily=async(id:number)=>{try{const r=await api<any>('/game/daily/buy',token,{method:'POST',body:JSON.stringify({id})});applySlots(r.invSlots);await loadShop();onRefresh();markHidden();return r.message}catch(e){return (e as Error).message}};
 const marketSell=async(itemKey:string,qty:number,price:number)=>{try{const r=await api<any>('/game/market/sell',token,{method:'POST',body:JSON.stringify({itemKey,qty,price,name:user.minecraftUsername||'Gracz'})});applySlots(r.invSlots);setMarketList(r.listings||[]);sfx('craft');onRefresh();setMarketNote('Wystawiono na targ')}catch(e){setMarketNote((e as Error).message)}};
 const marketBuy=async(id:number)=>{try{const r=await api<any>('/game/market/buy',token,{method:'POST',body:JSON.stringify({id})});applySlots(r.invSlots);setMarketList(r.listings||[]);sfx('craft');onRefresh();setMarketNote('Kupiono za '+r.paid+' MCOIN')}catch(e){setMarketNote((e as Error).message)}};
 const marketCancel=async(id:number)=>{try{const r=await api<any>('/game/market/cancel',token,{method:'POST',body:JSON.stringify({id})});applySlots(r.invSlots);setMarketList(r.listings||[]);onRefresh();setMarketNote('Oferta anulowana')}catch(e){setMarketNote((e as Error).message)}};
 const exchange=async(n:number)=>{try{const r=await api<any>('/game/livicoin/exchange',token,{method:'POST',body:JSON.stringify({amount:n})});setWallet(w=>({...w,livicoins:r.livicoins}));onRefresh();markHidden();return r.message}catch(e){return (e as Error).message}};const buyCape=async(c:string)=>{try{const r=await api<any>('/game/cape/buy',token,{method:'POST',body:JSON.stringify({cape:c})});setWallet(w=>({...w,livicoins:r.livicoins,capes:r.capes,cape:r.cape,stock:r.stock}));markHidden();return r.message}catch(e){return (e as Error).message}};const equipCape=async(c:string|null)=>{try{const r=await api<any>('/game/cape/equip',token,{method:'POST',body:JSON.stringify({cape:c})});setWallet(w=>({...w,cape:r.cape}))}catch(e){setHint((e as Error).message)}};
 useEffect(()=>{api<{done:string[];recipes:string[];chests?:string[];mapUnlocked?:boolean;rep?:Record<string,number>;journal?:{at:number;kind:string;text:string}[]}>('/game/progress',token).then(d=>{setDone(d.done);setRecipes(d.recipes);setOpenedChests(d.chests||[]);setMapUnlocked(!!d.mapUnlocked);setRep(d.rep||{});setJournal(Array.isArray(d.journal)?d.journal:[])}).catch(()=>{})},[token]);
 useEffect(()=>{
  let alive=true;
  const tick=()=>{
   const p=pos.current;
   if(wsRef.current&&wsRef.current.readyState===1){wsRef.current.send(JSON.stringify({t:'presence',x:p.x,y:p.y,zone:zoneAt(p.x,p.y),name:user.minecraftUsername||'Wędrowiec',level:user.level,hiddenUntil:hiddenUntilRef.current>Date.now()?hiddenUntilRef.current:0}));return}
   api('/game/presence',token,{method:'POST',body:JSON.stringify({x:p.x,y:p.y,zone:zoneAt(p.x,p.y),name:user.minecraftUsername||'Wędrowiec',level:user.level,hiddenUntil:hiddenUntilRef.current>Date.now()?hiddenUntilRef.current:0})}).catch(()=>{});
   api<{players:PlayerMarker[]}>('/game/players',token).then(d=>{if(alive)setOnline(d.players||[])}).catch(()=>{});
  };
  tick();const id=window.setInterval(tick,1000);
  return()=>{alive=false;clearInterval(id)};
 },[token]);
 const marksRef=useRef<Record<string,boolean>>({});
 useEffect(()=>{marksRef.current=Object.fromEntries(NPCS.map(n=>[n.id,QUESTS.some(q=>q.npc===n.id&&!done.includes(q.key)&&(!q.after||done.includes(q.after)))]))},[done]);
 const craft=async(key:string,times:number,station:'inventory'|'table')=>{
  try{
    const r=await api<any>('/game/craft',token,{method:'POST',body:JSON.stringify({recipe:key,times,station,px:pos.current.x,py:pos.current.y,slots,grid:invRef.current.grid,held:invRef.current.held})});
    applyInv(r);markTut('craft');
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
 const sell=async(itemKey:string,qty:number,npc='')=>{
   try{
     const r=await api<any>('/game/sell',token,{method:'POST',body:JSON.stringify({itemKey,qty,npc})});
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
 useEffect(()=>{let alive=true;api<any>('/game/inventory',token).then(d=>{if(alive&&Array.isArray(d.slots)){applyInv(d);setEquipped(d.equipped||{helmet:null,chest:null,legs:null,boots:null});setCryptOpen(!!d.cryptOpen);setBossOpen(!!d.bossOpen);setTemplesOpen(d.templesOpen||{});slotsReady.current=true;setInvReady(true)}}).catch(()=>{});return()=>{alive=false}},[token]);
 useEffect(()=>{
  
  
   if(!slotsReady.current)return;
  const payload=JSON.stringify({slots,grid:invRef.current.grid,held:invRef.current.held});
  if(payload===serverSlots.current)return;
  const id=window.setTimeout(()=>{serverSlots.current=payload;api('/game/inventory',token,{method:'PUT',body:payload}).catch((e:any)=>{const d=e&&e.data;if(d&&Array.isArray(d.slots))applyInv(d)})},400);
  return()=>window.clearTimeout(id);
 },[slots,invExtra,token]);
 
 const selectedKey=slots[selected]&&count(slots[selected]!.k)>0?slots[selected]!.k:null;shieldSelected.current=selectedKey==='shield';drawLookRef.current={equipped:equipped,held:selectedKey};
 lightRef.current=(isLitAt(pos.current.x,pos.current.y,blocks)||isLitAt(pos.current.x,pos.current.y,fills))?5:2.5;/* połowa boku widocznego kwadratu: 1,5 → 3×3, 3 → 6×6 */const weaponDmg=Math.round(((WEAPON_DAMAGE as any)[selectedKey||'fist']||1)+lvl.dmg+skillEffects(skills).dmg+enchantLevel(slots[selected],'sharp')+upgradeLevel(slots[selected]));
 const remSet=useMemo(()=>new Set(removed.map(b=>b.x+','+b.y)),[removed]);
 const fillSet=useMemo(()=>new Set(fills.map(b=>b.x+','+b.y)),[fills]);
 const holeAt=(x:number,y:number)=>remSet.has(x+','+y)&&!fillSet.has(x+','+y);
 const resAt=(x:number,y:number)=>remSet.has(x+','+y)||fillSet.has(x+','+y)?null:resourceAt(x,y);
 const treeAbove=(x:number,y:number)=>resAt(x,y+1)==='tree'&&tileAt(x,y+1)!=='cave';
 const npcAtPost=(x:number,y:number)=>NPCS.find(n=>{const sp=npcPosAt(n,Date.now());return !sp.indoors&&sp.x===Math.round(x)&&sp.y===Math.round(y)});
 const blocked=(x:number,y:number)=>{if(!cryptOpen&&x===CRYPT_GATE.x&&y===CRYPT_GATE.y)return true;if(!bossOpen&&x===BOSS_GATE.x&&y===BOSS_GATE.y)return true;const tt=tileAt(x,y);if(tt==='templedoor'){const tm=templeAt(x,y);if(!tm||!templesOpenRef.current[tm.id])return true}const t=tt;return t==='house'||t==='minewall'||t==='mineentry'||t==='mineexit'||t==='farm'||t==='intwall'||t==='intfurnace'||t==='intanvil'||t==='inttable'||t==='intbed'||t==='intbar'||t==='intbarrel'||t==='intfireplace'||t==='intcauldron'||t==='templewall'||t==='arenawall'||t==='arenadoor'||(!!resAt(x,y)&&resAt(x,y)!=='flower')||treeAbove(x,y)||blocks.some(b=>b.x===x&&b.y===y)||fills.some(b=>b.x===x&&b.y===y)||CHESTS.some((c:any)=>c.x===x&&c.y===y)||!!npcAtPost(x,y)};
 const mobBlocked=(x:number,y:number)=>{const rx=Math.round(x),ry=Math.round(y),t=tileAt(rx,ry);if(remSet.has(rx+','+ry)&&!fillSet.has(rx+','+ry))return true;return t==='water'||t==='bank'||t==='house'||t==='minewall'||t==='mineentry'||t==='intwall'||t==='templewall'||t==='templedoor'||t==='arenawall'||t==='arenadoor'||!!resAt(rx,ry)||blocks.some(b=>b.x===rx&&b.y===ry)||fills.some(b=>b.x===rx&&b.y===ry)||CHESTS.some((c:any)=>c.x===rx&&c.y===ry)||!!npcAtPost(rx,ry)};
 const cellAt=(clientX:number,clientY:number)=>{const c=canvas.current;if(!c)return null;const r=c.getBoundingClientRect(),sx=(clientX-r.left)*c.width/r.width,sy=(clientY-r.top)*c.height/r.height,camX=(pos.current.x+.5)*32-c.width/2,camY=(pos.current.y+.5)*32-c.height/2;return{x:Math.floor((sx+camX)/32),y:Math.floor((sy+camY)/32)}};
 const addEffect=(x:number,y:number,text:string,color:string)=>effectsRef.current.push({x,y,text,color,born:performance.now()});
 const savePos=async(x:number,y:number)=>{pos.current={x,y};setCoords({x,y});onMove(x,y);try{await api('/game/position',token,{method:'PUT',body:JSON.stringify({x,y})})}catch{}};
 const syncHp=(_value?:number)=>{const now=performance.now();if(now-lastHpSync.current>1400){lastHpSync.current=now;api('/game/player/state',token,{method:'PUT',body:JSON.stringify({hunger:hungerRef.current,energy:user.energy})}).then((d:any)=>{if(d&&d.serverHp&&Number.isFinite(d.health)){hpRef.current=d.health;setHp(d.health)}}).catch(()=>{})}};
 const enterMine=()=>{if(isMine(pos.current.x,pos.current.y)){setHint('Już jesteś w kopalni');return}const d=mineDoor();if(Math.abs(pos.current.x-d.x)+Math.abs(pos.current.y-d.y)>7){setHint('Podejdź do wejścia kopalni');return}savePos(MINE_SPAWN.x,MINE_SPAWN.y);setTarget(null);setHint('Kopalnia: wchodzisz coraz głębiej. Uważaj na potwory i szukaj skrzyń!')};
 const exitMine=()=>{if(!isMine(pos.current.x,pos.current.y))return;savePos(MINE_RETURN.x,MINE_RETURN.y);api('/game/respawn',token,{method:'PUT',body:JSON.stringify({x:MINE_RETURN.x,y:MINE_RETURN.y})}).catch(()=>{});setTarget(null);setHint('Wróciłeś do wioski.')};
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
 const farmTile=()=>({x:Math.round(pos.current.x+direction.current.x),y:Math.round(pos.current.y+direction.current.y)});
 const cropAt=(x:number,y:number)=>crops.find(c=>c.x===x&&c.y===y);
 const cropAction=async()=>{
   const {x,y}=farmTile();
   try{
     const c=cropAt(x,y);
     if(c){
       const r=await api<any>('/game/crop/harvest',token,{method:'POST',body:JSON.stringify({x,y})});
       applySlots(r.invSlots);setCrops(r.crops||[]);
       const picked=(r.picked||[]).map((p:any)=>p.name+' x'+p.quantity).join(', ');
       setHint('Zebrano: '+(picked||(ITEMS[r.crop]?.[0]||r.crop||'pszenica')));sfx('craft');onRefresh();
     }else{
       const seedKey=selectedKey&&Object.values(CROPS).some((d:any)=>d.seed===selectedKey)?selectedKey:null;
       const entry=seedKey?Object.entries(CROPS).find(([k,d]:any)=>d.seed===seedKey):null;
       const cropKey=entry?entry[0]:'wheat';
       const seedName=entry?(ITEMS[(entry[1] as any).seed]?.[0]||(entry[1] as any).seed):(ITEMS['wheat_seeds']?.[0]||'nasiona pszenicy');
       if(!seedKey&&!slots.some((sl:any)=>sl&&sl.k==='wheat_seeds')){setHint('Wybierz nasiona na pasku podręcznym (pszenica/marchew/ziemniak/burak/dynia/arbuz).');return}
       const r=await api<any>('/game/crop/plant',token,{method:'POST',body:JSON.stringify({x,y,crop:cropKey})});
       applySlots(r.invSlots);setCrops(r.crops||[]);setHint('Posadzono: '+(ITEMS[cropKey]?.[0]||cropKey)+' ('+seedName+')');sfx('place');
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
 const nearbyAnvil=()=>blocks.some(b=>b.blockKey==='anvil'&&Math.abs(b.x-pos.current.x)+Math.abs(b.y-pos.current.y)<=2);
 const nearbyEnchant=()=>blocks.some(b=>b.blockKey==='enchanting_table'&&Math.abs(b.x-pos.current.x)+Math.abs(b.y-pos.current.y)<=2);
 const nearCrypt=()=>Math.abs(pos.current.x-CRYPT_GATE.x)+Math.abs(pos.current.y-CRYPT_GATE.y)<=2;
 const nearBossGate=()=>Math.abs(pos.current.x-BOSS_GATE.x)+Math.abs(pos.current.y-BOSS_GATE.y)<=2;
 const nearTemple=()=>TEMPLES.find(t=>Math.abs(pos.current.x-t.door.x)+Math.abs(pos.current.y-t.door.y)<=3)||null;
 const nearArenaGate=()=>Math.abs(pos.current.x-ARENA_GATE.x)+Math.abs(pos.current.y-ARENA_GATE.y)<=ARENA_ENTER_RADIUS;
 const onArena=()=>!!arenaAt(Math.round(pos.current.x),Math.round(pos.current.y));
 const nearArenaAltar=()=>onArena()&&Math.abs(Math.round(pos.current.x)-ARENA_CENTER.x)+Math.abs(Math.round(pos.current.y)-ARENA_CENTER.y)<=ARENA_ENTER_RADIUS;
 const loadArena=async()=>{try{const d=await api<any>('/game/arena/state',token);setArenaData(d)}catch{}};
 const openArena=()=>{setArenaOpen(true);void loadArena()};
 const arenaEnter=async()=>{try{const r=await api<any>('/game/arena/enter',token,{method:'POST',body:JSON.stringify({px:pos.current.x,py:pos.current.y})});pos.current={x:Number(r.x),y:Number(r.y)};setCoords({x:Number(r.x),y:Number(r.y)});if(r.arena)setArenaData((v:any)=>({...(v||{}),arena:r.arena}));sfx('level');setHint('Wchodzisz do Koloseum Piask\u00F3w. Rozpocznij walk\u0119 przy o\u0142tarzu.');setTarget(null)}catch(e){setHint((e as Error).message)}};
 const arenaLeave=async()=>{try{const r=await api<any>('/game/arena/leave',token,{method:'POST'});pos.current={x:Number(r.x),y:Number(r.y)};setCoords({x:Number(r.x),y:Number(r.y)});setArenaOpen(false);setHint('Wychodzisz z Koloseum.');void loadArena()}catch(e){setHint((e as Error).message)}};
 const arenaStart=async()=>{try{const r=await api<any>('/game/arena/start',token,{method:'POST',body:JSON.stringify({px:pos.current.x,py:pos.current.y})});setArenaData((v:any)=>({...(v||{}),arena:r.arena}));sfx('level');setHint('Fala I \u2014 walcz!');onRefresh()}catch(e){setHint((e as Error).message)}};
 const openTemple=async(tm:any)=>{try{const r=await api<any>('/game/temple/open',token,{method:'POST',body:JSON.stringify({templeId:tm.id,x:tm.door.x,y:tm.door.y,px:pos.current.x,py:pos.current.y})});applySlots(r.invSlots);if(r.templesOpen)setTemplesOpen(r.templesOpen);else setTemplesOpen(v=>({...v,[tm.id]:true}));sfx('level');setHint(r.already?'Świątynia jest już otwarta.':'Otwarto świątynię: '+tm.name+'! Uważaj na pułapki.');onRefresh()}catch(e){setHint((e as Error).message)}};
 const openBoss=async()=>{try{const r=await api<any>('/game/boss/open',token,{method:'POST',body:JSON.stringify({px:pos.current.x,py:pos.current.y})});applySlots(r.invSlots);setBossOpen(true);sfx('level');setHint(r.already?'Komnata jest już otwarta.':'Komnata bossa otwarta!');onRefresh()}catch(e){setHint((e as Error).message)}};
 const openCrypt=async()=>{
   try{
     const r=await api<any>('/game/crypt/open',token,{method:'POST'});
     applySlots(r.invSlots);setCryptOpen(true);sfx('level');
     setHint('Krypta otwarta! Uwa\u017Caj na stra\u017Cnik\u00F3w.');
      // Straznikow krypty prowadzi serwer (crypt-zombie/skeleton/creeper/spider); klient rysuje lustro z WS.
   }catch(e){setHint((e as Error).message)}
 };
 const nearbyAlchemy=()=>blocks.some(b=>b.blockKey==='alchemy_table'&&Math.abs(b.x-pos.current.x)+Math.abs(b.y-pos.current.y)<=2);
 const refreshQueue=async()=>{try{const d=await api<any>('/game/queue',token);setQueueView({smeltQ:d.smeltQ||[],brewQ:d.brewQ||[]});if(Array.isArray(d.slots))applySlots(d.slots);if(Array.isArray(d.finished)&&d.finished.length){setHint('Gotowe z kolejki: '+d.finished.map((f:any)=>(ITEMS[f.outItem]?.[0]||f.outItem)+' x'+(f.qty||f.count||1)).join(', '));sfx('craft')}}catch{}};
 const nameItem=async(idx:number,nm:string)=>{try{const r=await api<any>('/game/name',token,{method:'POST',body:JSON.stringify({slot:idx,name:nm,px:pos.current.x,py:pos.current.y})});applySlots(r.invSlots);sfx('level');onRefresh();return 'Nazwano: '+r.name}catch(e){return (e as Error).message}};
 const brew=async(potion:string,count=1)=>{try{const r=await api<any>('/game/brew',token,{method:'POST',body:JSON.stringify({potion,count,px:pos.current.x,py:pos.current.y})});applySlots(r.invSlots);sfx('craft');onRefresh();refreshQueue();return (r.name||potion)+' w kolejce: '+(r.queued||count)+' szt.'}catch(e){return (e as Error).message}};
 const upgrade=async(idx:number)=>{try{const r=await api<any>('/game/upgrade',token,{method:'POST',body:JSON.stringify({slot:idx,px:pos.current.x,py:pos.current.y})});applySlots(r.invSlots);sfx('level');onRefresh();return r.message}catch(e){return (e as Error).message}};
 const repair=async(idx:number)=>{try{const r=await api<any>('/game/repair',token,{method:'POST',body:JSON.stringify({slot:idx,px:pos.current.x,py:pos.current.y})});applySlots(r.invSlots);sfx('craft');onRefresh();return r.message}catch(e){return (e as Error).message}};
 const enchant=async(idx:number,key:string)=>{try{const r=await api<any>('/game/enchant',token,{method:'POST',body:JSON.stringify({slot:idx,enchant:key,px:pos.current.x,py:pos.current.y})});applySlots(r.invSlots);sfx('level');onRefresh();return r.message}catch(e){return (e as Error).message}};
 const smelt=async(ore:string,count:number,fuel?:string)=>{
   try{
     const r=await api<any>('/game/furnace',token,{method:'POST',body:JSON.stringify({ore,count,fuel:fuel||'coal',px:pos.current.x,py:pos.current.y,slots,grid:invRef.current.grid,held:invRef.current.held})});
     applyInv(r); markTut('craft'); sfx('craft'); onRefresh(); refreshQueue();
     const n=Number(r.queued||0);
     return {ok:true,message:n>0?(ITEMS[r.item]?.[0]||r.item)+' w kolejce: '+n+' szt. (paliwo zużyte: '+r.fuel+')':'Kolejka pusta.'};
   }catch(e:any){ const d=e&&e.data; if(d&&Array.isArray(d.slots))applyInv(d); return {ok:false,message:(e as Error).message}; }
 };
 const openBuilding=(b:Building)=>{const d=buildingDoor(b);if(!d)return;if(Math.abs(pos.current.x-d.x)+Math.abs(pos.current.y-d.y)>5.5){setHint('Podejdź do drzwi budynku');return}doorReturn.current={x:d.x,y:d.y+1};const sp=interiorSpawn(b);savePos(sp.x,sp.y);setTarget(null);setHint('Wszedłeś do: '+b.name)};const exitBuilding=()=>{const b=interiorAt(pos.current.x,pos.current.y);const d=b?buildingDoor(b):null;const r=d?{x:d.x,y:d.y+1}:doorReturn.current;savePos(r.x,r.y);api('/game/respawn',token,{method:'PUT',body:JSON.stringify(r)}).catch(()=>{});setTarget(null);setHint('Wyszedłeś na zewnątrz.')};
 const lastLevel=useRef(user.level);
 useEffect(()=>{ if(user.level>lastLevel.current){ lastLevel.current=user.level; sfx('level'); setHint('Poziom '+user.level+'! Więcej HP, szybsze kopanie i obrażenia.'); } else lastLevel.current=user.level; },[user.level]);
 const handleDeathRef=useRef<()=>void>(()=>{});
 const handleDeath=()=>{ if(deadRef.current)return; deadRef.current=true; setDead(true); setHint('Zginąłeś! Odrodzenie przy łóżku jest darmowe — albo natychmiastowe za 10 MCOIN.'); }; handleDeathRef.current=handleDeath;
 const respawnNow=async()=>{ try{ const r=await api<any>('/game/player/respawn',token,{method:'POST',body:JSON.stringify({})}); const sp={x:Math.floor(Number(r.x)),y:Math.floor(Number(r.y))}; pos.current={...sp}; bedRef.current={...sp}; setSpawnPoint({...sp}); setCoords({...sp}); if(Number.isFinite(Number(r.health))){hpRef.current=Number(r.health);setHp(Number(r.health))}else{hpRef.current=hpMax;setHp(hpMax)} deadRef.current=false; setDead(false); setHint('Odrodziłeś się przy łóżku.'); onRefresh(); }catch(e){ setHint((e as Error).message); } };
 const reviveNow=async()=>{ try{ const r=await api<any>('/game/player/revive',token,{method:'POST',body:JSON.stringify({})}); if(Number.isFinite(Number(r.health))){hpRef.current=Number(r.health);setHp(Number(r.health))} deadRef.current=false; setDead(false); setHint('Natychmiastowe odrodzenie (10 MCOIN).'); onRefresh(); }catch(e){ setHint((e as Error).message); } };
 const hurtPlayer=(rawDmg:number)=>{ if(deadRef.current)return; const bs=shieldSelected.current&&shiftRef.current; const dmg=bs?Math.max(1,Math.round(rawDmg*.35)):rawDmg; if(bs)addEffect(pos.current.x,pos.current.y,'BLOK','#7ec8e8'); hurtRef.current=performance.now(); setHurt(hurtRef.current); navigator.vibrate?.(bs?10:18); /* HP liczy serwer (t:'hurt'/'died') — tu tylko feedback */ }; hurtPlayerRef.current=hurtPlayer;
 const attackMob=async(m:MobState)=>{
  if(!m.alive||deadRef.current)return;
  const weapon=selectedKey||'fist',ranged=weapon==='bow';
  const dist=Math.abs(m.x-pos.current.x)+Math.abs(m.y-pos.current.y);
  if(dist>(ranged?9:3.6)){setHint(ranged?'Z łuku strzela się na 2–9 kratek':'Podejdź bliżej, aby zaatakować');return}
  if(ranged&&dist<2){setHint('Z łuku strzela się z dystansu');return}
  const now=performance.now();if(now-lastAttack.current<(ranged?650:300))return;
  lastAttack.current=now;swingRef.current=now;sfx('hit');
  if(ranged){addEffect((m.x+pos.current.x)/2,(m.y+pos.current.y)/2,'➶','#e8e0c0');navigator.vibrate?.(12)}
  try{
    const r=await api<any>('/game/combat/attack',token,{method:'POST',body:JSON.stringify({mobId:m.id,px:pos.current.x,py:pos.current.y,weapon})});
    m.hp=r.hp;m.hit=performance.now();
    // Pozycje/odrzut mobow prowadzi serwer (lustro WS) — klient nie dociska lokalnie kb.
    addEffect(m.x,m.y,'-'+r.damage+(r.crit?'!':''),r.crit?'#ffe066':'#fff');
    navigator.vibrate?.(r.crit?30:16);
    applySlots(r.invSlots);
    if(r.killed){m.alive=false;m.respawn=performance.now()+25000;addEffect(m.x,m.y,'Pokonany!','#a8e879');navigator.vibrate?.([20,40,20]);setHint(r.loot?.length?'Łup: '+r.loot.map((l:any)=>l.itemName+' x'+l.quantity).join(', '):'Potwór pokonany! +'+r.xp+' XP');onRefresh()}
  }catch(e){setHint((e as Error).message)}
};
 const nearestMob=()=>{let best:MobState|null=null,bd=selectedKey==='bow'?9:4;for(const m of mobsRef.current){if(!m.alive)continue;const d=Math.abs(m.x-pos.current.x)+Math.abs(m.y-pos.current.y);if(d<bd){bd=d;best=m}}return best};
 const nearestAnimal=()=>{let best:AnimalState|null=null,bd=4.5;for(const a of animalsRef.current){if(!a.alive)continue;const d=Math.abs(a.x-pos.current.x)+Math.abs(a.y-pos.current.y);if(d<bd){bd=d;best=a}}return best};
 const mountedAnimal=()=>{const me=String(user.id);for(const a of animalsRef.current){if(a.alive&&a.mountedBy&&String(a.mountedBy)===me)return a}return null};
 const interactNearest=()=>{const p=pos.current;if(isInterior(p.x,p.y)){const ib=interiorAt(p.x,p.y);const ic=CHESTS.find((c:any)=>c.x!==undefined&&Math.abs(c.x-p.x)+Math.abs(c.y-p.y)<=3);if(ic){openChest(ic);return true}if(ib){const ex=interiorExit(ib);if(Math.abs(ex.x-p.x)+Math.abs(ex.y-p.y)<=1.6){exitBuilding();return true}const inpc=NPCS.find(n=>{const sp=npcPosAt(n,Date.now());return sp.indoors&&sp.building===ib.id});if(inpc){const sp=npcPosAt(inpc,Date.now());if(sp.sleeping){setHint(inpc.name+' śpi ('+npcPhaseLabel(sp.phase)+'). Wróć za dnia.');return true}setNpc(inpc);return true}}return false}const chest=CHESTS.find((c:any)=>c.x!==undefined&&Math.abs(c.x-p.x)+Math.abs(c.y-p.y)<=3);if(chest){openChest(chest);return true}const npcNear=NPCS.find(n=>{const sp=npcPosAt(n,Date.now());return !sp.indoors&&Math.abs(sp.x-p.x)+Math.abs(sp.y-p.y)<=2.2});if(npcNear){const sp=npcPosAt(npcNear,Date.now());if(sp.sleeping){setHint(npcNear.name+' śpi. Porozmawiaj za dnia.');return true}setNpc(npcNear);return true}const b=BUILDINGS.find((b:any)=>{const d=buildingDoor(b);return d&&Math.abs(d.x-p.x)+Math.abs(d.y-p.y)<=5});if(b){openBuilding(b);return true}if(isMine(p.x,p.y)){if(Math.abs(MINE_EXIT.x-p.x)+Math.abs(MINE_EXIT.y-p.y)<=1.6){exitMine();return true}return false}const d=mineDoor();if(Math.abs(d.x-p.x)+Math.abs(d.y-p.y)<=7){enterMine();return true}return false};
 const FOOD_KEYS=['apple','bread','wheat','golden_apple','rotten_flesh','cod','salmon','tropical_fish','carrot','potato','beetroot','pumpkin','melon','raw_beef','cooked_beef','raw_pork','cooked_pork','raw_chicken','cooked_chicken','mutton','cooked_mutton','cooked_cod','cooked_salmon','cake','cookie'];
 const markHidden=()=>{hiddenUntilRef.current=Date.now()+30000;setAdLeft(30);try{api('/game/presence',token,{method:'POST',body:JSON.stringify({x:Math.floor(pos.current.x),y:Math.floor(pos.current.y),zone:zoneAt(pos.current.x,pos.current.y),name:user.minecraftUsername||'Wędrowiec',level:user.level,hiddenUntil:hiddenUntilRef.current})}).catch(()=>{})}catch{}};
 const casting=useRef(0);
 const fishRef=useRef<{phase:'idle'|'cast'|'bite';until:number;timer:number}>({phase:'idle',until:0,timer:0});
 const doFish=()=>{
   const now=performance.now(), fs=fishRef.current;
   if(fs.phase==='cast')return;
   if(fs.phase==='bite'){
     if(now>fs.until){fs.phase='idle';setHint('Rybka uciekła! Zarzuć wędkę jeszcze raz.');return}
     fs.phase='idle';window.clearTimeout(fs.timer);casting.current=now+4500;
     void (async()=>{
       try{
         const r=await api<any>('/game/fish',token,{method:'POST',body:JSON.stringify({px:pos.current.x,py:pos.current.y})});
         applySlots(r.invSlots);sfx('craft');onRefresh();
         setHint('Złowiono: '+r.name+' x'+r.qty);
         addEffect(pos.current.x,pos.current.y,'+'+r.qty+' '+r.name,'#7ec8e8');
       }catch(e){setHint((e as Error).message)}
     })();
     return;
   }
   if(now<casting.current)return;
   casting.current=now+4500; fs.phase='cast';
   setHint('Zarzuciłeś wędkę... czekaj na branie');
   const wait=1400+Math.random()*2000;
   fs.timer=window.setTimeout(()=>{ fs.phase='bite'; fs.until=performance.now()+1800; setHint('Branie! Kliknij szybko, by zaciągnąć!'); sfx('hit'); navigator.vibrate?.(20); },wait) as any;
 };
 const eat=async(k:string)=>{
   try{
     const r=await api<any>('/game/eat',token,{method:'POST',body:JSON.stringify({itemKey:k})});
     applySlots(r.invSlots);markTut('eat');hungerRef.current=r.hunger;setHunger(r.hunger);sfx('craft');
     setHint('Zjedzono: '+name(k)+' · głód '+r.hunger+'/100');onRefresh();
   }catch(e){setHint((e as Error).message)}
 };
 const speedUntil=useRef(0);const usePotion=async(key:string)=>{try{const r=await api<any>('/game/potion/use',token,{method:'POST',body:JSON.stringify({itemKey:key})});applySlots(r.invSlots);if(r.effect==='xp'){setHint('Wypito butelkę doświadczenia: +'+r.xp+' XP');sfx('level');}else if(r.effect==='heal'){setHint('Mikstura leczenia użyta');syncHp();}else{speedUntil.current=performance.now()+r.duration;setHint('Mikstura szybkości: 60 s')}onRefresh()}catch(e){setHint((e as Error).message)}};const useBucket=async()=>{const tx=Math.round(pos.current.x+direction.current.x),ty=Math.round(pos.current.y+direction.current.y);try{const r=await api<any>('/game/bucket/use',token,{method:'POST',body:JSON.stringify({itemKey:selectedKey,px:Math.round(pos.current.x),py:Math.round(pos.current.y),x:tx,y:ty})});applySlots(r.invSlots);if(r.watered){setCrops(r.crops||[]);sfx('place');setHint('Podlano uprawy ('+r.watered+') — rosną szybciej!');onRefresh();return}setFills(v=>{const kept=v.filter(b=>!(r.placed&&b.x===tx&&b.y===ty));return r.placed?[...kept,{x:tx,y:ty,blockKey:'water'}]:kept});if(r.placed)sfx('place');else if(r.got)sfx('craft');setHint(r.placed?'Wylano wodę (pole wodne).':r.got?'Napełniono: '+(ITEMS[r.got]?.[0]||r.got):'Wiadro użyte.');onRefresh()}catch(e){setHint((e as Error).message)}};
 const animalInteract=async(a:AnimalState,itemKey?:string,tag?:string)=>{try{const r=await api<any>('/game/animal/interact',token,{method:'POST',body:JSON.stringify({id:a.id,itemKey:itemKey===undefined?(selectedKey||''):itemKey,tag:tag||animalTag||undefined,name:tag||animalTag||undefined})});applySlots(r.invSlots);sfx('craft');onRefresh();
  if(r.saddled||r.mounted!==undefined){const cur=animalsRef.current.map(x=>x.id===a.id?{...x,saddle:r.saddled?true:(r.mounted===false?!!x.saddle:true),mountedBy:r.mounted?String(user.id):(r.mounted===false?null:(x.mountedBy||null))}:x);animalsRef.current=cur;setAnimals(cur);}if(r.message)setHint(r.message);else if(r.got)setHint('Zdobyto: '+(ITEMS[r.got]?.[0]||r.got));else if(r.tamed!==undefined)setHint(r.tamed?'Wilk oswojony! Podąża za Tobą.':'Wilk zjadł, ale jeszcze nie zaufał.');else if(r.collar)setHint('Założono obrożę.');else if(r.name)setHint('Wilk nazywa się: '+r.name);else setHint('Zwierzę: '+((ANIMAL_TYPES as any)[a.type]?.name||a.type)+'.');}catch(e){setHint((e as Error).message)}};
 const useBed=async()=>{
   const bx=Math.round(pos.current.x),by=Math.round(pos.current.y);
   if(bx!==spawnPoint.x||by!==spawnPoint.y){setSpawnPoint({x:bx,y:by});bedRef.current={x:bx,y:by};api('/game/spawn',token,{method:'PUT',body:JSON.stringify({x:bx,y:by})}).catch(()=>{});}
   if(!worldClockRef.current.night){setHint('Dzień — łóżko zapisuje punkt odrodzenia');return}
   try{
     const r=await api<any>('/game/sleep',token,{method:'POST',body:JSON.stringify({px:pos.current.x,py:pos.current.y})});
     if(r.world)worldClockRef.current={t:Number(r.world.t),day:Number(r.world.day||0),night:!!r.world.night,now:Number(r.world.now||Date.now())};
     setHint('Przespałeś noc — nowy dzień!');sfx('level');syncHp();
   }catch(e){setHint((e as Error).message)}
 };
 const throwSnowball=async()=>{
   try{
     const r=await api<any>('/game/snowball',token,{method:'POST',body:JSON.stringify({px:pos.current.x,py:pos.current.y})});
     applySlots(r.invSlots);sfx('hit');addEffect(pos.current.x,pos.current.y,'❄','#bfe6ff');
     const m=mobsRef.current.find(mm=>mm.id===r.mobId);if(m){m.hp=r.hp;m.hit=performance.now()}
     setHint(r.killed?'Śnieżka obaliła potwora!':'Śnieżka trafiła: -'+r.damage+' (ogłuszenie)');onRefresh();
   }catch(e){setHint((e as Error).message)}
 };
 const useBoneMeal=async(x:number,y:number)=>{
   try{
     const r=await api<any>('/game/bonemeal',token,{method:'POST',body:JSON.stringify({px:Math.round(pos.current.x),py:Math.round(pos.current.y),x,y})});
     applySlots(r.invSlots);if(r.crops)setCrops(r.crops);setHint(r.message||'Mączka kostna użyta');sfx('craft');onRefresh();
   }catch(e){setHint((e as Error).message)}
 };
 const primaryAction=()=>{if(deadRef.current)return;if(selectedKey==='bucket'){const a=nearestAnimal();if(a&&a.type==='cow'){animalInteract(a,'bucket');return}useBucket();return}if(selectedKey==='water_bucket'||selectedKey==='lava_bucket'||selectedKey==='milk_bucket'){useBucket();return}if(selectedKey==='wolf_collar'||selectedKey==='dog_tag'){const a=nearestAnimal();if(a){animalInteract(a,selectedKey);return}}if(selectedKey==='saddle'){const a=nearestAnimal();if(a&&isMountType(a.type)){animalInteract(a,'saddle');return}}const naFeed=nearestAnimal();if(naFeed&&selectedKey){const defA=(ANIMAL_TYPES as any)[naFeed.type];if(defA&&(defA.breedFood===selectedKey||defA.tameFood===selectedKey)){animalInteract(naFeed,selectedKey);return}}if(!selectedKey){const ma=nearestAnimal();if(ma&&isMountType(ma.type)&&ma.saddle){animalInteract(ma,'');return}}if(FOOD_KEYS.includes(selectedKey||'')){eat(selectedKey!);return}if(selectedKey==='bed'){void useBed();return}if(selectedKey==='potion_heal'||selectedKey==='potion_speed'||selectedKey==='experience_bottle'){usePotion(selectedKey);return}if(selectedKey==='fishing_rod'){doFish();return}if(selectedKey==='snowball'){throwSnowball();return}if(selectedKey==='bone_meal'){const tx=Math.round(pos.current.x+direction.current.x),ty=Math.round(pos.current.y+direction.current.y);useBoneMeal(tx,ty);return}if(worldClockRef.current.night&&isInterior(pos.current.x,pos.current.y)){let bedNear=false;for(let dy=-2;dy<=2&&!bedNear;dy++)for(let dx=-2;dx<=2;dx++){if(tileAt(Math.round(pos.current.x)+dx,Math.round(pos.current.y)+dy)==='intbed'){bedNear=true;break}}if(bedNear){void useBed();return}}const m=nearestMob();if(m){attackMob(m);return}const maR=mountedAnimal();if(maR){animalInteract(maR,'');return}if(interactNearest())return;doMine({x:Math.round(pos.current.x+direction.current.x),y:Math.round(pos.current.y+direction.current.y)})};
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
   if(remSet.has(p.x+','+p.y)&&!fills.some(f=>f.x===p.x&&f.y===p.y))return 0;
   const chestP=CHESTS.find((c:any)=>c.x===p.x&&c.y===p.y);if(chestP)return mineDurationMs({resource:null,tile:null,blockKey:'chest',slots,level:user.level||1,skills})/1000;
   const fill=fills.find(f=>f.x===p.x&&f.y===p.y);
   const blk=fill||blocks.find(b=>b.x===p.x&&b.y===p.y);
   const res=blk?null:resourceAt(p.x,p.y);
   const tile=blk||res?null:tileAt(p.x,p.y);
   if(!blk&&!res&&!TILE_DROPS[tile!])return 0;
   return mineDurationMs({resource:res,tile,blockKey:blk?blk.blockKey:null,slots,level:user.level||1,skills})/1000;
 };
 const stopMine=()=>{ const m=mineRef.current; if(m)window.clearTimeout(m.timer); mineRef.current=null; setMining(null); };
 const releaseMine=()=>{ const m=mineRef.current; if(!m)return; const pct=(performance.now()-m.start)/(m.end-m.start); if(pct<0.35)stopMine(); };
 const startMine=(p:{x:number;y:number})=>{
   if(Math.abs(p.x-pos.current.x)+Math.abs(p.y-pos.current.y)>3){setHint('Za daleko – kopać można w promieniu 3 kratek');return}
   const dur=mineTimeFor(p);
   if(!dur){setHint('Nie ma tu czego kopać');return}
   stopMine();
   const start=performance.now(), ms=Math.max(150,dur*1000), end=start+ms;
   const timer=window.setTimeout(()=>{ mineRef.current=null; setMining(null); doMine(p); }, ms);navigator.vibrate?.(8);
   mineRef.current={x:p.x,y:p.y,start,end,timer};
   setMining({x:p.x,y:p.y,start,end});
 };
 const canMineAt=(p:{x:number;y:number})=>{
   if(fills.some(b=>b.x===p.x&&b.y===p.y))return true;
   if(blocks.some(b=>b.x===p.x&&b.y===p.y))return true;
   if(CHESTS.some((c:any)=>c.x===p.x&&c.y===p.y))return true;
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
   const r=await api<{name:string;qty:number;invSlots?:unknown;blockKey?:string}>('/game/world/mine',token,{method:'POST',body:JSON.stringify({...p,px:pos.current.x,py:pos.current.y})});
   if(r.blockKey==='chest'&&CHESTS.some((c:any)=>c.x===p.x&&c.y===p.y)){setBlocks(v=>v.filter(b=>b.x!==p.x||b.y!==p.y));setRemoved(v=>[...v.filter(b=>b.x!==p.x||b.y!==p.y),p]);applySlots(r.invSlots);markTut('mine');sfx('mine');spawnParticles(p.x,p.y,'chest');onRefresh();setHint('+1 Skrzynia');addEffect(p.x,p.y,'+1 Skrzynia','#a8e879');return}
   setBlocks(v=>v.filter(b=>b.x!==p.x||b.y!==p.y));
   setRemoved(v=>[...v.filter(b=>b.x!==p.x||b.y!==p.y),p]);
   applySlots(r.invSlots);markTut('mine');sfx('mine');spawnParticles(p.x,p.y,r.blockKey||'');onRefresh();setHint('+'+r.qty+' '+r.name);addEffect(p.x,p.y,'+'+r.qty+' '+r.name,'#a8e879');
  }catch(e){setHint((e as Error).message)}
  finally{miningRef.current=false}
 };
  const doPlace=async(p:{x:number;y:number})=>{if(crops.some(c=>c.x===p.x&&c.y===p.y)){setHint('Coś tu rośnie');return}if(!selectedKey){setHint('Wybierz blok na pasku podręcznym');return}if(Math.abs(p.x-pos.current.x)+Math.abs(p.y-pos.current.y)>3){setHint('Za daleko – budować można w promieniu 3 kratek');return}const underSelf=Math.round(pos.current.x)===p.x&&Math.round(pos.current.y)===p.y; const isHole=fillSet.has(p.x+','+p.y)||remSet.has(p.x+','+p.y); if(underSelf&&!isHole){setHint('Postaw blok pod sobą tylko na wykopanym polu (jak w Minecraft)');return} if(!underSelf&&blocked(p.x,p.y)&&!isHole){setHint('Nie można budować na tym polu');return}if(!count(selectedKey)){setHint('Nie masz już tego bloku');return}if(blocks.some(b=>b.x===p.x&&b.y===p.y)){setHint('To miejsce jest zajęte');return}try{let text='';if(selectedKey==='oak_sign'||selectedKey==='item_frame'){const t=window.prompt(selectedKey==='oak_sign'?'Tekst na tablicy (max 60 znaków):':'Etykieta ramki (max 24 znaki):','');if(t===null)return;text=String(t||'').replace(/\s+/g,' ').trim().slice(0,selectedKey==='oak_sign'?60:24)}
    const r=await api<{invSlots?:unknown;fill?:boolean}>('/game/world/place',token,{method:'POST',body:JSON.stringify({...p,itemKey:selectedKey,text:text||undefined,px:pos.current.x,py:pos.current.y})});applySlots(r.invSlots);setRemoved(v=>v.filter(b=>b.x!==p.x||b.y!==p.y));const placed={...p,blockKey:selectedKey,...(text?{text}:{})};if(r.fill)setFills(v=>[...v.filter(b=>b.x!==p.x||b.y!==p.y),placed]);else setBlocks(v=>[...v,placed]);sfx('place');spawnParticles(p.x,p.y,selectedKey);onRefresh();setHint('Postawiono: '+name(selectedKey)+(text?' — '+text:''))}catch(e){setHint((e as Error).message)}};
 const onWorldDown=(e:React.PointerEvent<HTMLCanvasElement>)=>{
  if(choosingWorld||bagOpen||building||chestId||deadRef.current)return;
  const pts=pinch.current;pts[e.pointerId]={x:e.clientX,y:e.clientY};
  if(Object.keys(pts).length===2){const a=Object.values(pts);pinchDist.current=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);zoomStart.current=zoomRef.current;return}
  const p=cellAt(e.clientX,e.clientY);if(!p)return;
  setTarget(p);
  if(e.button===2){e.preventDefault();doPlace(p);return}
  const anim=animalsRef.current.find(a=>a.alive&&Math.abs(a.x-p.x)<1.4&&Math.abs(a.y-p.y)<1.4);
  if(anim){setAnimalTarget(anim);return}
  const mob=mobsRef.current.find(m=>m.alive&&Math.abs(m.x-p.x)<1.4&&Math.abs(m.y-p.y)<1.4);
  if(mob){attackMob(mob);return}
  const chest=CHESTS.find((c:any)=>c.x===p.x&&c.y===p.y);
  const b=buildingAt(p.x,p.y);
  const n=isInterior(pos.current.x,pos.current.y)?(()=>{const ib=interiorAt(pos.current.x,pos.current.y);if(!ib)return undefined;return NPCS.find(q=>{const sp=npcPosAt(q,Date.now());return sp.indoors&&sp.building===ib.id&&sp.x===p.x&&sp.y===p.y})})():NPCS.find(q=>{const sp=npcPosAt(q,Date.now());return !sp.indoors&&sp.x===p.x&&sp.y===p.y});
  const entry=tileAt(p.x,p.y)==='mineentry';
  if(b||n||entry){pointer.current={point:p,timer:null,interact:{chest,building:b,npc:n,entry}};return}
   if(chest){pointer.current={point:p,timer:null,interact:{chest,building:b,npc:n,entry},chestAt:Date.now()};startMine(p);e.currentTarget.setPointerCapture(e.pointerId);return}
  startMine(p);
  pointer.current={point:p,timer:null};
  e.currentTarget.setPointerCapture(e.pointerId);
 };
 const onWorldMove=(e:React.PointerEvent<HTMLCanvasElement>)=>{
  if(pinch.current[e.pointerId]){pinch.current[e.pointerId]={x:e.clientX,y:e.clientY};const ids=Object.keys(pinch.current);if(ids.length===2&&pinchDist.current>0){const a=Object.values(pinch.current);const d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);applyZoom(zoomStart.current*d/pinchDist.current);return}}
  const st=pointer.current;if(!st)return;
  const p=cellAt(e.clientX,e.clientY);if(!p)return;
  if(p.x===st.point.x&&p.y===st.point.y)return;
  st.point=p;setTarget(p);
 };
 const onWorldUp=(e?:React.PointerEvent<HTMLCanvasElement>)=>{
  if(e&&pinch.current[e.pointerId]){delete pinch.current[e.pointerId];if(Object.keys(pinch.current).length<2)pinchDist.current=0}
  const st=pointer.current;if(!st)return;
  if(st.timer)window.clearInterval(st.timer);
  if(!st.interact)releaseMine();
  if(st.interact){
   const {chest,building:b,npc:n,entry}=st.interact;
   if(chest){const heldMs=(st as any).chestAt?Date.now()-(st as any).chestAt:0;const mined=mineRef.current&&((st as any).chestAt||0)>0&&(mineRef.current.start||0)>0;if(heldMs>=450||mined){if(!mineRef.current&&!remSet.has((st.point.x)+','+(st.point.y)))startMine((st as any).chestPoint||st.point);}else{stopMine();openChest(chest);}pointer.current=null;return;}
   else if(b)openBuilding(b);
   else if(entry)enterMine();
   else if(n){const sp=npcPosAt(n,Date.now());if(Math.abs(sp.x-pos.current.x)+Math.abs(sp.y-pos.current.y)>5)setHint('Podejdź bliżej: '+n.name);else if(sp.sleeping)setHint(n.name+' teraz śpi ('+npcPhaseLabel(sp.phase)+'). Porozmawiaj za dnia.');else setNpc(n);}
  }
  pointer.current=null;
 };
  const joystickMove=(e:React.PointerEvent<HTMLDivElement>)=>{const r=e.currentTarget.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.max(1,Math.hypot(dx,dy)),mag=Math.min(1,len/(r.width*.34));joy.current={x:dx/len*mag,y:dy/len*mag};setJoyVisual(joy.current)};
 const joystickStart=(e:React.PointerEvent<HTMLDivElement>)=>{e.currentTarget.setPointerCapture(e.pointerId);joystickMove(e)};
 const joystickEnd=()=>{joy.current={x:0,y:0};setJoyVisual({x:0,y:0})};
 useEffect(()=>{const end=()=>{joy.current={x:0,y:0};setJoyVisual({x:0,y:0});keys.current={}};window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end);window.addEventListener('blur',end);return()=>{window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);window.removeEventListener('blur',end)}},[]);
 const toggleFullscreen=async()=>{try{if(!document.fullscreenElement){const el=canvas.current?.closest('.mmo-shell') as HTMLElement|null;if(el)await el.requestFullscreen();else await document.documentElement.requestFullscreen();setFullscreen(true)}else{await document.exitFullscreen();setFullscreen(false)}}catch{setHint('Pełny ekran nie jest dostępny')}};
 useEffect(()=>{const onFs=()=>setFullscreen(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',onFs);return()=>document.removeEventListener('fullscreenchange',onFs)},[]);
 useEffect(()=>{const down=(e:KeyboardEvent)=>{const tag=(e.target as any)?.tagName;if(tag==='INPUT'||tag==='TEXTAREA')return;if(choosingWorld)return;const k=e.key.toLowerCase();if(k==='t'){e.preventDefault();setChatOpen(true);return}if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){e.preventDefault();keys.current[k]=true}if(k>='1'&&k<='9'&&!bagOpen)setSelected(Number(k)-1);if(k==='e'){e.preventDefault();setBagOpen(v=>!v)}if(k==='f'||k===' '){e.preventDefault();primaryAction()}if(k==='p'){e.preventDefault();forceWeather()}if(k==='escape'){setBagOpen(false);setNpc(null);setBuilding(null);setChestId(null);setChatOpen(false);setSettingsOpen(false);stopMine()}if(e.key==='Shift')shiftRef.current=true};const up=(e:KeyboardEvent)=>{keys.current[e.key.toLowerCase()]=false;if(e.key==='Shift')shiftRef.current=false};window.addEventListener('keydown',down);window.addEventListener('keyup',up);return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up)}},[choosingWorld,bagOpen,selectedKey,openedChests,building,chestId]);
 useEffect(()=>{
  const c=canvas.current,ctx=c?.getContext('2d');if(!c||!ctx)return;let raf=0,last=0;
  const frame=(time:number)=>{
   const rect=c.getBoundingClientRect();if(rect.width>0&&(c.width!==Math.round(rect.width)||c.height!==Math.round(rect.height))){c.width=Math.round(rect.width);c.height=Math.round(rect.height)}
   const dt=Math.min((time-last)/16.67,2);last=time;
       {
      const w=weatherRef.current;
      const serverKind=weatherAt(worldClockRef.current.now).kind;
      const kind=(serverKind==='rain'||serverKind==='snow')?serverKind:(w.kind==='rain'||w.kind==='snow'?w.kind:'clear');
      if(kind!==w.kind){ w.kind=kind as any; w.target=kind==='clear'?0:1; setRainSound(kind!=='clear'); }
      w.intensity+=((w.target||0)-w.intensity)*Math.min(1,.02*dt);
    }
    const ps=particlesRef.current;
   for(let i=ps.length-1;i>=0;i--){const q=ps[i];q.x+=q.vx*dt;q.y+=q.vy*dt;q.vy+=.004*dt;if(time-q.born>700)ps.splice(i,1)}
   if(!Number.isFinite(pos.current.x)||!Number.isFinite(pos.current.y))pos.current={...SPAWN};
   const k=keys.current,j=joy.current;let dx=j.x+(k.d||k.arrowright?1:0)-(k.a||k.arrowleft?1:0),dy=j.y+(k.s||k.arrowdown?1:0)-(k.w||k.arrowup?1:0),len=Math.hypot(dx,dy);
   if(len>.08&&time-lastStep.current>420){lastStep.current=time;sfx('step')}
   if(len>1){dx/=len;dy/=len}
   if(!deadRef.current&&(blocked(Math.round(pos.current.x),Math.round(pos.current.y))||holeAt(Math.round(pos.current.x),Math.round(pos.current.y)))){const bx=Math.round(pos.current.x),by=Math.round(pos.current.y);let f:any=null;for(let r=1;r<=6&&!f;r++)for(let ddy=-r;ddy<=r&&!f;ddy++)for(let ddx=-r;ddx<=r;ddx++){if(Math.max(Math.abs(ddx),Math.abs(ddy))===r&&!blocked(bx+ddx,by+ddy)&&!holeAt(bx+ddx,by+ddy)){f={x:bx+ddx,y:by+ddy};break}}if(f){pos.current=f;setCoords(f)}}
    const ride=animalsRef.current.find(a=>a.alive&&a.mountedBy&&String(a.mountedBy)===String(user.id))||null;
    if(len>.08&&!deadRef.current){
    const bounds=boundsFor(pos.current.x,pos.current.y);
    const gaugeSpeed=performance.now()<speedUntil.current?.115:.075;
    const onWater=isWaterTile(Math.round(pos.current.x),Math.round(pos.current.y));
    const hasBoat=slots.some(s=>s&&s.k==='boat'&&s.n>0);
    const swimSpeed=ride&&!onWater?gaugeSpeed*mountSpeedMult(ride.type):(onWater?(hasBoat?gaugeSpeed*BOAT_SPEED_MULT:gaugeSpeed*SWIM_SPEED_MULT):gaugeSpeed);
    const nx=pos.current.x+dx*swimSpeed*dt,ny=pos.current.y+dy*swimSpeed*dt;
    if(!blocked(Math.round(nx),Math.round(pos.current.y))&&!holeAt(Math.round(nx),Math.round(pos.current.y)))pos.current.x=Math.max(bounds.minX,Math.min(bounds.maxX,nx));
    if(!blocked(Math.round(pos.current.x),Math.round(ny))&&!holeAt(Math.round(pos.current.x),Math.round(ny)))pos.current.y=Math.max(bounds.minY,Math.min(bounds.maxY,ny));
    direction.current=Math.abs(dx)>Math.abs(dy)?{x:Math.sign(dx),y:0}:{x:0,y:Math.sign(dy)};
   }
   const px=pos.current.x,py=pos.current.y;
   if(len>.08&&!tut.move)markTut('move');
    // Serwerowe moby: klient tylko odbiera lustro pozycji z WS (t=mobs) i telegrafy ciosow.
    if(!deadRef.current){
     for(const m of mobsRef.current){
      if(!m.alive)continue;
      const def:any=(MOB_TYPES as any)[m.type]||{};
      const boss=!!def.boss;
      const hpPct=m.maxHp?m.hp/m.maxHp:0, enraged=boss&&hpPct<.5, fury=boss&&hpPct<.25;
      // Obrazenia zadaje wylacznie autorytatywny mobhit z serwera; tu tylko koniec telegrafu i efekt bossa (bez podwojnych ciosow).
       if(m.tel&&time>=m.tel){m.tel=0;if(boss)addEffect(m.x,m.y,fury?'FURIA!':enraged?'FAZA II':'CIOS!',fury?'#ff3a2a':'#ff9a2a')}
     }
    }
   effectsRef.current=effectsRef.current.filter(e=>time-e.born<950);
   if(time-lastHunger.current>30000){lastHunger.current=time;const h=Math.max(0,hungerRef.current-1);hungerRef.current=h;setHunger(h);if(Math.floor(h)%5===0)syncHp(hpRef.current)}
   if(hungerRef.current<=0&&!deadRef.current&&time-lastStarve.current>8000){lastStarve.current=time;syncHp()} /* glod rani serwer (PUT /state) */
   /* regen HP liczy serwer (PUT /state) — klient nie zmienia hp sam */
   const mm=mineRef.current;
   if(mm&&(deadRef.current||Math.abs(mm.x-pos.current.x)+Math.abs(mm.y-pos.current.y)>3.2||bagOpen||npc||chestId))stopMine();
   if(mm&&time-lastMineTick.current>220){lastMineTick.current=time;sfx('mine')}
   const camX=px*32-c.width/2,camY=py*32-c.height/2;
   drawScene(ctx,c,{camX,camY,time,remSet,blocks,fills,crops,cryptOpen,weather:weatherRef,mine:mineRef,particles:particlesRef.current,target,walking:len>.08,dir:direction.current,name:user.minecraftUsername||'Wędrowiec',marks:marksRef.current,px,py,boat:slots.some(sl=>sl&&sl.k==='boat'&&sl.n>0),skin:skinImage(user.minecraftUsername||'Steve'),cape:walletRef.current.cape?capeImage(walletRef.current.cape):null,mobs:mobsRef.current,animals:ride?animalsRef.current.map(a=>a.id===ride.id?{...a,x:px,y:py,ridden:true}:a):animalsRef.current,mount:ride?ride.type:null,chests:CHESTS,players:(onlineRef.current||[]).filter(p=>zoneAt(p.x,p.y)===zoneAt(px,py)),effects:effectsRef.current,swingAt:swingRef.current,hurtAt:hurtRef.current,light:lightRef.current,day:dayRef.current,equipped:drawLookRef.current.equipped,held:drawLookRef.current.held,apiBase:API});
   dayRef.current=worldClockRef.current.t;if(time-lastHud.current>450){setCoords({x:Math.round(px),y:Math.round(py)});lastHud.current=time}
   if(len>.08&&time-lastSave.current>1300){onMove(Math.round(px),Math.round(py));lastSave.current=time}
   if(time-lastPresence.current>1000){lastPresence.current=time;if(!(wsRef.current&&wsRef.current.readyState===1))api('/game/presence',token,{method:'POST',body:JSON.stringify({x:Math.round(px),y:Math.round(py),zone:zoneAt(px,py)})}).catch(()=>{})}
   raf=requestAnimationFrame(frame);
  };
  raf=requestAnimationFrame(frame);return()=>cancelAnimationFrame(raf);
 },[blocks,fills,crops,cryptOpen,removed,remSet,target,user.minecraftUsername,onMove,token]);
 const questMarks=QUESTS.filter(q=>!done.includes(q.key)&&(!q.after||done.includes(q.after))).map(q=>NPCS.find(n=>n.id===q.npc)).filter((n):n is typeof NPCS[number]=>!!n).map(n=>{const sp=npcPosAt(n,Date.now());if(!sp.indoors)return {x:sp.x,y:sp.y,name:'! '+n.name,color:'#ffd24a'};const b=BUILDINGS.find((b:any)=>b.id===sp.building);const d=b?buildingDoor(b):null;return {x:d?d.x:n.x,y:d?d.y:n.y,name:'! '+n.name+' (w środku)',color:'#ffd24a'};});
 const inMine=isMine(coords.x,coords.y);const zone=zoneInfo(coords.x,coords.y),xp=xpProgress(user.experience||0),season=seasonInfo();
 const nearDoor=!inMine&&Math.abs(pos.current.x-mineDoor().x)+Math.abs(pos.current.y-mineDoor().y)<=7;
 const nearExit=inMine&&Math.abs(pos.current.x-MINE_EXIT.x)+Math.abs(pos.current.y-MINE_EXIT.y)<=1.6;
 const nearbyChest=CHESTS.find((c:any)=>c.x!==undefined&&Math.abs(c.x-pos.current.x)+Math.abs(c.y-pos.current.y)<=3);
 const rideAnimal=animals.find(a=>a.alive&&a.mountedBy&&String(a.mountedBy)===String(user.id))||null;
 const nearbyBuilding=BUILDINGS.find((b:any)=>{const d=buildingDoor(b);return !!d&&Math.abs(d.x-pos.current.x)+Math.abs(d.y-pos.current.y)<=5.5});
 return <section className="mmo-shell rpg2d-shell">
  <div className="rotate-hint">Obróć telefon poziomo, żeby grać wygodniej</div>
  <div className="mmo-topline"><div><span className="mmo-zone-dot"/>{zone.name} <small>• {zone.subtitle}</small> <small className="season-tag">{season.icon} {season.name}</small></div><div className="mmo-coords"><Users size={12}/> {online.length} ONLINE　X: {coords.x}　Y: {coords.y}</div></div>
  <div className="mmo-scene rpg2d-scene">
    {(()=>{const q=dailies?.daily?.find((x:any)=>!x.claimed)||dailies?.weekly;return q?<button className="daily-chip" onClick={()=>{setJournalOpen(true);void loadDailies()}}>📜 {q.name} <b>{q.progress}/{q.goal}</b></button>:null})()}
    <BossRespawnChip/>
    {raidBanner&&<div className="raid-banner" onClick={()=>setRaidBanner('')}>{raidBanner}</div>}
   {!isMine(pos.current.x,pos.current.y)&&mapUnlocked&&<MiniMap px={coords.x} py={coords.y} online={(online||[]).filter((p:any)=>p.zone===zoneAt(coords.x,coords.y))} mobs={mobsRef.current} animals={animals} theme={''}/>}
    <div className="mc-hud">
    <div className="mc-hud-player"><b>{user.minecraftUsername||'Wędrowiec'}</b><span>♥ {Math.round(hp)}/{hpMax}</span><i><em style={{width:Math.max(0,Math.min(100,hp/hpMax*100))+'%'}}/></i></div>
    <div className="mc-hud-bars"><span>♥ {Math.round(hp)} HP</span><span>🍗 {hunger}</span><span>⚡ {user.energy}</span><span title={'Do następnego poziomu: '+(xp.max?'—':xp.need-xp.into+' XP')}>★ LV {xp.level} · {xp.max?'MAX':xp.into+'/'+xp.need} XP</span><span><Swords size={12}/> {weaponDmg} DMG</span>{inMine?<span className="mine-tag"><Pickaxe size={12}/> KOPALNIA • POZIOM {mineLevelAt(coords.x,coords.y)}</span>:null}</div>
   </div>
   <button className="market-toggle" onClick={openMarket} title="Targ graczy"><Coins size={16}/></button>
    <button className="duel-toggle" onClick={()=>{setDuelOpen(true);void loadDuel()}} title="Pojedynki PvP"><Swords size={16}/>{duelState?.pending?<i className="duel-badge"/>:null}</button>
    <button className="duel-toggle arena-toggle" onClick={openArena} title="Koloseum Piasków — fale bossów"><Crown size={16}/>{arenaData?.arena?.round>0?<i className="duel-badge"/>:null}</button>
    <button className="social-toggle" onClick={()=>{setSocialOpen(true);void loadSocial()}} title="Partia i gildia"><Users size={16}/>{(social?.partyInvite||social?.guildInvites?.length)?<i className="duel-badge"/>:null}</button><button className="shop-toggle" onClick={openShop} title="Sklep"><ShoppingBag size={16}/></button><button className="profile-toggle" onClick={openProfile} title="Profil"><UserRound size={16}/></button><button className="logout-toggle" onClick={onLogout} title="Wyloguj"><LogOut size={16}/></button><button className="fullscreen-toggle" onClick={toggleFullscreen} title="Pełny ekran">{fullscreen?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
   <canvas ref={canvas} width={960} height={540} className="mmo-canvas rpg2d-canvas" onPointerDown={onWorldDown} onPointerMove={onWorldMove} onPointerUp={onWorldUp} onPointerCancel={onWorldUp} onContextMenu={e=>e.preventDefault()}/>
   <div className="scene-vignette"/>
   <div className="joystick-area" onPointerDown={joystickStart} onPointerMove={e=>{if(e.buttons)joystickMove(e)}} onPointerUp={joystickEnd} onPointerCancel={joystickEnd}><div className="joy-ring"><div className="joy-knob" style={{transform:`translate(${joyVisual.x*27}px,${joyVisual.y*27}px)`}}/></div></div>
   <div className="scene-help">WSAD / JOYSTICK · LPM = KOP · PPM = POSTAW · F = AKCJA</div>
   <div className="context-actions">
    {nearExit?<button className="context-button" onClick={exitMine}><DoorOpen size={16}/> WYJDŹ Z KOPALNI</button>:null}
    {nearDoor?<button className="context-button" onClick={enterMine}><Pickaxe size={16}/> WEJDŹ DO KOPALNI</button>:null}
    {(()=>{const {x,y}=farmTile();const c=cropAt(x,y);if(!c&&tileAt(x,y)!=='farm')return null;const def=cropDef(((c as any)||{}).crop||'wheat');const ripe=c&&Date.now()-c.t>=(def.grow/((skillEffects(skills) as any).grow||1));const cname=c?((ITEMS[((c as any).crop||'wheat')]?.[0])||'Uprawa'):'PSZENICA';return <button className="context-button" onClick={cropAction}><Utensils size={16}/> {c?(ripe?'ZBIERZ: '+cname.toUpperCase():(cname+' ROŚNIE')):'POSADŹ (wybrane nasiona)'}</button>})()}
 {nearCrypt()&&!cryptOpen?<button className="context-button" onClick={openCrypt}><DoorOpen size={16}/> OTW\u00D3RZ KRIPT\u0118</button>:null}
  {nearBossGate()&&!bossOpen&&cryptOpen?<button className="context-button" onClick={openBoss}><DoorOpen size={16}/> KOMNATA BOSSA (KLUCZ)</button>:null}
    {(()=>{const tm=nearTemple();if(!tm||templesOpenRef.current[tm.id])return null;return <button className="context-button" onClick={()=>openTemple(tm)}><DoorOpen size={16}/> OTWÓRZ ŚWIĄTYNIĘ (KLUCZ)</button>})()}
     {nearArenaGate()&&!onArena()?<button className="context-button" onClick={arenaEnter}><Swords size={16}/> WEJDŹ DO KOLOSEUM</button>:null}
     {onArena()&&nearArenaAltar()&&!(arenaData?.arena?.round>0)?<button className="context-button" onClick={arenaStart}><Crosshair size={16}/> ROZPOCZNIJ FALE</button>:null}
     {onArena()?<button className="context-button" onClick={arenaLeave}><DoorOpen size={16}/> WYJDŹ Z KOLOSEUM</button>:null}
 {nearbyAlchemy()?<button className="context-button" onClick={()=>setAlchemyOpen(true)}><Sparkles size={16}/> ALCHEMIA</button>:null}
 {nearbyFurnace()?<button className="context-button" onClick={()=>setFurnaceOpen(true)}><Flame size={16}/> PIEC</button>:null}
     {nearbyAnvil()?<button className="context-button" onClick={()=>setRepairOpen(true)}><Settings size={16}/> KOWADŁO</button>:null}
     {nearbyEnchant()?<button className="context-button" onClick={()=>setEnchantOpen(true)}><Sparkles size={16}/> ZAKLINANIE</button>:null}
 {nearbyTable()?<button className="context-button" onClick={()=>setCraftOpen(true)}><Package size={16}/> STÓŁ RZEMIEŚLNICZY</button>:null}
    {nearbyChest?<button className="context-button chest" onClick={()=>openChest(nearbyChest)}><Package size={16}/> OTWÓRZ SKRZYNIĘ</button>:null}
    {rideAnimal?<button className="context-button" onClick={()=>animalInteract(rideAnimal,'')}><Footprints size={16}/> ZSIĄDŹ Z WIERZCHOWCA</button>:null}
    {isInterior(coords.x,coords.y)?<button className="context-button" onClick={exitBuilding}><DoorOpen size={16}/> WYJDŹ Z BUDYNKU</button>:null}{!isInterior(coords.x,coords.y)&&nearbyBuilding?<button className="context-button" onClick={()=>openBuilding(nearbyBuilding)}><DoorOpen size={16}/> WEJDŹ DO: {nearbyBuilding.name}</button>:null}
   </div>
   <button className={"bag-open"+(currentTutStep==='bag'?' tut-highlight':'')} onClick={()=>{markTut('bag');setBagOpen(true)}}><Backpack size={17}/> EKWIPUNEK</button>
    <button className="map-open" onClick={()=>mapUnlocked?setMapOpen(true):setHint('Mapę dostaniesz za pierwsze zadanie od burmistrza')}><Map size={17}/> MAPA{mapUnlocked?'':' 🔒'}</button>
    <button className="map-open journal-open" onClick={()=>{setJournalOpen(true);void loadDailies()}}><ScrollText size={17}/> DZIENNIK</button>
   <button className="action-button build-button" onPointerDown={e=>{e.preventDefault();doPlace(target||{x:Math.round(pos.current.x+direction.current.x),y:Math.round(pos.current.y+direction.current.y)})}} title="Postaw blok"><BrickWall size={20}/><small>STAWIAJ</small></button>
   <button className="action-button" onPointerDown={e=>{e.preventDefault();primaryAction()}} title="Atak / interakcja / wydobycie"><Crosshair size={22}/><small>AKCJA</small></button>
  </div>
  <div className="mmo-hotbar-wrap"><div className="hotbar-caption"><span className="sfx-toggle" onClick={()=>setSettingsOpen(true)} title="Ustawienia">⚙</span><span className="sfx-toggle" onClick={()=>{toggleMute();setHint(sfxMuted?'Dźwięk wyłączony':'Dźwięk włączony')}}>{sfxMuted?'🔇':'🔊'}</span><span><Package size={13}/> PASEK PODRĘCZNY</span><span>{rideAnimal?'WIERZCHOWIEC: '+((ANIMAL_TYPES as any)[rideAnimal.type]?.name||rideAnimal.type)+' ×'+mountSpeedMult(rideAnimal.type):(selectedKey&&(WEAPON_DAMAGE as any)[selectedKey]?'BROŃ: '+weaponDmg+' DMG':'WYBIERZ SLOT 1–9')}</span></div><div className="mmo-hotbar">{slots.slice(0,9).map((s0,i)=>{const key=s0&&count(s0.k)>0?s0:null;return <button key={i} className={'hot-slot '+(selected===i?'chosen':'')} onClick={()=>setSelected(i)}><small>{i+1}</small><b className="hot-slot-texture">{key?<TextureIcon itemKey={key.k} itemName={name(key.k)} size={30}/>:<span className="empty-slot-plus">+</span>}</b><span>{key?key.n:''}</span>{key&&DURABILITY[key.k]&&<span className="dura"><i style={{width:Math.max(0,Math.min(100,100*((key.d??DURABILITY[key.k])/DURABILITY[key.k])))+'%'}}/></span>}</button>})}</div><div className="selected-item">{selectedKey?name(selectedKey):'Pusty slot'} <span>{selectedKey?'ILOŚĆ: '+count(selectedKey):'Przeciągnij przedmiot w ekwipunku (E)'}</span></div></div>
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
    <div className="chat-channels">
      <button className={chatChannel==='zone'?'is-on':''} onClick={()=>switchChat('zone')}>STREFA</button>
      <button className={chatChannel==='party'?'is-on':''} disabled={!social?.party} onClick={()=>switchChat('party')}>PARTIA</button>
      <button className={chatChannel==='guild'?'is-on':''} disabled={!social?.guild} onClick={()=>switchChat('guild')}>GILDIA</button>
    </div>
    <div className="chat-log">{chatMsgs.filter((m:any)=>(m.channel||'zone')===chatChannel).slice(-8).map(m=><div key={m.id}><b>{m.name}:</b> {m.text}</div>)}{!chatMsgs.some((m:any)=>(m.channel||'zone')===chatChannel)&&<i>Brak wiadomości. Napisz i wciśnij Enter.</i>}</div>
    <input autoFocus value={chatText} maxLength={140} placeholder={chatChannel==='zone'?'Czat strefy... (Enter wyślij, Esc zamknij)':chatChannel==='party'?'Czat partii...':'Czat gildii...'}
      onChange={e=>setChatText(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();sendChat()}if(e.key==='Escape'){e.preventDefault();setChatOpen(false)}}}/>
  </div>}
  {settingsOpen&&<div className="mmo-modal-bg" onClick={()=>setSettingsOpen(false)}><div className="inv settings-panel" onClick={ev=>ev.stopPropagation()}>
    <div className="inv-head"><div><small>USTAWIENIA</small><h2>Dźwięk</h2></div><button onClick={()=>setSettingsOpen(false)} aria-label="Zamknij">×</button></div>
    <label className="setting-row">Skala UI <input type="range" min={80} max={130} value={uiScale} onChange={e=>setUiScale(Number(e.target.value))}/> <b>{uiScale}%</b></label>
    <label className="setting-row">Głośność <input type="range" min={0} max={100} value={volume} onChange={e=>setVolume(Number(e.target.value))}/> <b>{volume}%</b></label>
    <div className="setting-row"><button className="inv-close" onClick={()=>{toggleMute();setHint(sfxMuted?'Dźwięk wyłączony':'Dźwięk włączony')}}>{sfxMuted?'WŁĄCZ DŹWIĘK':'WYCISZ'}</button></div>
    <p className="inv-foot"><span>Klawisz T otwiera czat.</span></p>
  </div></div>}
  {currentTutStep&&<div className="tut-panel"><b>PIERWSZE KROKI</b>
    <span className={tut.move?'done':(currentTutStep==='move'?'tut-active':'')}>Porusz się (WSAD / joystick)</span>
    <span className={tut.mine?'done':(currentTutStep==='mine'?'tut-active':'')}>Wykop blok — przytrzymaj LPM na polu obok</span>
    <span className={tut.craft?'done':(currentTutStep==='craft'?'tut-active':'')}>Wytwórz przedmiot w siatce (E)</span>
    <span className={tut.eat?'done':(currentTutStep==='eat'?'tut-active':'')}>Zjedz coś (wybierz jedzenie i F)</span>
    <span className={tut.bag?'done':(currentTutStep==='bag'?'tut-active':'')}>Otwórz ekwipunek (E)</span>
  </div>}
  {hint&&<div className="game-hint" onAnimationEnd={()=>setHint('')}>{hint}</div>}
  {adLeft>0&&<AdGateOverlay seconds={adLeft} onFinish={()=>setAdLeft(0)} onSkip={()=>setAdLeft(0)}/>}
  {bagOpen&&invReady&&<Inventory nick={user.minecraftUsername} cape={wallet.cape} inventory={inventory} slots={slots} setSlots={setSlots} recipes={recipes} onCraft={craft} onClose={()=>setBagOpen(false)} station="inventory" initialGrid={invExtra.grid} initialHeld={invExtra.held} onState={onInvState} equipped={equipped} onEquip={equip}/>}
  {npc&&<NpcDialog npc={npc} inventory={inventory} done={done} recipes={recipes} rep={rep} onTurn={turnIn} onSell={sell} onLoadOffers={async(nid:string)=>{try{return await api<any>('/game/npc/offers?npcId='+encodeURIComponent(nid),token)}catch{return {offers:[],fixed:[]}}}} onBuy={async(k:string,offerId?:number)=>{try{const r=await api<any>('/game/npc/buy',token,{method:'POST',body:JSON.stringify({itemKey:k,npcId:npc.id,id:offerId})});applySlots(r.invSlots);onRefresh();markHidden();return r.message}catch(e){return (e as Error).message}}} onClose={()=>setNpc(null)}/>}
  
  {profileOpen&&<ProfileModal user={user} wallet={wallet} skills={skills} points={skillPoints} achievements={achievements} rankings={rankings} onSpend={spendSkill} onRespec={respecSkills} onTravel={travelTo} onClose={()=>setProfileOpen(false)}/>}
   {marketOpen&&<MarketModal inventory={inventory} mcoins={user.mcoins} userId={user.id} listings={marketList} note={marketNote} onSell={marketSell} onBuy={marketBuy} onCancel={marketCancel} onClose={()=>setMarketOpen(false)}/>}
   {duelOpen&&<DuelModal state={duelState} online={(online||[]).filter(p=>p.id!==user.id)} me={user.id} onChallenge={duelChallenge} onRespond={duelRespond} onAttack={duelAttack} onForfeit={duelForfeit} onClose={()=>setDuelOpen(false)}/>}
   {arenaOpen&&<ArenaModal data={arenaData} note={''} onStart={async()=>{await arenaStart();await loadArena()}} onEnter={async()=>{await arenaEnter();setArenaOpen(false)}} onLeave={async()=>{await arenaLeave()}} onRefresh={()=>{void loadArena()}} onClose={()=>setArenaOpen(false)}/>}
   {socialOpen&&<SocialModal social={social} online={(online||[])} me={user.id} meLevel={user.level} onCreateParty={partyCreate} onInviteParty={partyInvite} onKickParty={partyKick} onRespondParty={partyRespond} onLeaveParty={partyLeave} onCreateGuild={guildCreate} onInviteGuild={guildInvite} onKickGuild={guildKick} onRespondGuild={guildRespond} onLeaveGuild={guildLeave} onFriendAdd={friendAdd} onFriendRemove={friendRemove} onClose={()=>setSocialOpen(false)}/>}
  {shopOpen&&<ShopModal user={user} wallet={wallet} daily={daily} history={history} onExchange={exchange} onBuyCape={buyCape} onBuyDaily={buyDaily} onSendCode={sendCode} onVerify={verifyCode} onClose={()=>setShopOpen(false)}/>}
   {mapOpen&&<WorldMap px={pos.current.x} py={pos.current.y} marks={questMarks} onClose={()=>setMapOpen(false)}/>}
  {journalOpen&&invReady&&<QuestJournal inventory={inventory} done={done} dailies={dailies} journal={journal} onTurn={turnIn} onClaim={claimDaily} onClose={()=>setJournalOpen(false)}/>}
   {animalTarget&&<div className="mmo-modal-bg" onClick={()=>setAnimalTarget(null)}><div className="inv" onClick={ev=>ev.stopPropagation()}>
   <div className="inv-head"><div><small>ZWIERZĘ</small><h2>{animalTarget.name||(ANIMAL_TYPES as any)[animalTarget.type]?.name||animalTarget.type}</h2></div><button onClick={()=>setAnimalTarget(null)} aria-label="Zamknij">×</button></div>
   <p className="npc-say">HP: {animalTarget.hp}/{animalTarget.maxHp}{animalTarget.tame?' · oswojony':''}{animalTarget.baby?' · młode':''}</p>
   <div style={{display:'flex',gap:6,flexWrap:'wrap',margin:'8px 0'}}>
    <button className="inv-close" onClick={async()=>{await animalInteract(animalTarget);setAnimalTarget(null)}}>AKCJA WYBRANYM PRZEDMIOTEM</button>
    {animalTarget.type==='cow'&&<button className="inv-close" onClick={async()=>{await animalInteract(animalTarget,'bucket');setAnimalTarget(null)}}>UDÓJ (WIADRO)</button>}
    {animalTarget.type==='wolf'&&!animalTarget.tame&&<button className="inv-close" onClick={async()=>{await animalInteract(animalTarget,'bone');setAnimalTarget(null)}}>OSWOJ KOŚCIĄ</button>}
    {animalTarget.type==='wolf'&&animalTarget.tame&&<><button className="inv-close" onClick={async()=>{await animalInteract(animalTarget,'wolf_collar');setAnimalTarget(null)}}>ZAŁÓŻ OBROŻĘ</button><button className="inv-close" onClick={async()=>{await animalInteract(animalTarget,'bone');setAnimalTarget(null)}}>NAKARM WILKA</button></>}
    {animalTarget.type!=='wolf'&&<button className="inv-close" onClick={async()=>{const f=(ANIMAL_TYPES as any)[animalTarget.type]?.breedFood||'wheat';await animalInteract(animalTarget,f);setAnimalTarget(null)}}>NAKARM / ROZMNOŻ</button>}
    {isMountType(animalTarget.type)&&!animalTarget.saddle&&<button className="inv-close" onClick={async()=>{await animalInteract(animalTarget,'saddle');setAnimalTarget(null)}}>ZAŁÓŻ SIODŁO</button>}
    {isMountType(animalTarget.type)&&animalTarget.saddle&&<button className="inv-close" onClick={async()=>{await animalInteract(animalTarget,'');setAnimalTarget(null)}}>{String(animalTarget.mountedBy)===String(user.id)?'ZSIĄDŹ':'WSIĄDŹ'}</button>}
   </div>
   {animalTarget.type==='wolf'&&animalTarget.tame&&<div className="npc-say"><label>Imię wilka: <input value={animalTag} onChange={e=>setAnimalTag(e.target.value.slice(0,24))} placeholder="np. Wilk" style={{padding:6,borderRadius:4,border:'1px solid #7a5f36'}}/></label> <button className="inv-close" onClick={async()=>{await animalInteract(animalTarget,'dog_tag',animalTag.trim());setAnimalTarget(null)}}>NAZWIJ (DOG_TAG)</button></div>}
  </div></div>}
   {alchemyOpen&&invReady&&<AlchemyModal inventory={inventory} onBrew={brew} onRefreshQueue={refreshQueue} queue={queueView} onClose={()=>setAlchemyOpen(false)}/>}
 {furnaceOpen&&invReady&&<FurnaceModal slots={slots} onSmelt={smelt} queue={queueView} onRefreshQueue={refreshQueue} onClose={()=>setFurnaceOpen(false)}/>}
  {repairOpen&&invReady&&<RepairModal slots={slots} onRepair={repair} onUpgrade={upgrade} onName={nameItem} queue={queueView} onRefreshQueue={refreshQueue} onClose={()=>setRepairOpen(false)}/>}
  {enchantOpen&&invReady&&<EnchantModal slots={slots} onEnchant={enchant} onClose={()=>setEnchantOpen(false)}/>}
  {craftOpen&&invReady&&<Inventory nick={user.minecraftUsername} cape={wallet.cape} inventory={inventory} slots={slots} setSlots={setSlots} recipes={recipes} onCraft={craft} onClose={()=>setCraftOpen(false)} station="table" initialGrid={invExtra.grid} initialHeld={invExtra.held} onState={onInvState} equipped={equipped} onEquip={equip}/>}
   {chestId&&<ChestModal name={chestName} slots={chestSlots} note={chestNote} onDeposit={chestDeposit} onWithdraw={chestWithdraw} onSort={chestSort} onTakeAll={chestTakeAll} onClose={()=>setChestId(null)}/>}
  {dead&&<div className="death-overlay"><Skull size={54}/><h2>ZGINĄŁEŚ</h2><p>Odrodzenie przy łóżku jest darmowe. Natychmiastowe odrodzenie kosztuje 10 MCOIN.</p><div style={{display:'flex',gap:8,justifyContent:'center',flexWrap:'wrap'}}><button className="inv-close" onClick={respawnNow}>ODRODŹ PRZY ŁÓŻKU (ZA DARMO)</button><button className="inv-close" onClick={reviveNow}>ODRODŹ NATYCHMIAST (10 MCOIN)</button></div></div>}
 </section>;
}
function App(){
 const [token,setToken]=useState(localStorage.getItem('ms_token')||''),[data,setData]=useState<Overview|null>(null),[tab,setTab]=useState<Tab>('world'),[loading,setLoading]=useState(true),[error,setError]=useState(''),[code,setCode]=useState(''),[linkOpen,setLinkOpen]=useState(false),[busy,setBusy]=useState(false),[toast,setToast]=useState(''),[shopAd,setShopAd]=useState(0);
 const refresh=useCallback(async(t:string)=>{const d=await api<{user:User;inventory:Item[]}>('/game/state',t);setData(prev=>prev?{...prev,user:d.user,inventory:d.inventory}:prev)},[]);
 useEffect(()=>{ initAds().catch(()=>{}); },[]);
 useEffect(()=>{if(!token){setLoading(false);return}api('/game/overview',token).then(setData).catch(()=>{localStorage.removeItem('ms_token');setToken('')}).finally(()=>setLoading(false))},[token]);
 const flash=(s:string)=>{setToast(s);window.setTimeout(()=>setToast(''),2800)};
 const login=(t:string)=>{localStorage.setItem('ms_token',t);setToken(t);setLoading(true)};
 const logout=()=>{flushPos();localStorage.removeItem('ms_token');setToken('');setData(null)};
 const lastPos=useRef<{x:number;y:number}|null>(null);
 const move=useCallback((x:number,y:number)=>{lastPos.current={x,y}},[]);
 const flushPos=useCallback(()=>{const p=lastPos.current;if(!p||!token)return;lastPos.current=null;fetch(API+'/api/game/position',{method:'PUT',keepalive:true,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(p)}).catch(()=>{})},[token]);
 useEffect(()=>{if(!token)return;const id=window.setInterval(flushPos,4000),hide=()=>{if(document.visibilityState==='hidden')flushPos()};window.addEventListener('pagehide',flushPos);document.addEventListener('visibilitychange',hide);return()=>{clearInterval(id);window.removeEventListener('pagehide',flushPos);document.removeEventListener('visibilitychange',hide);flushPos()}},[token,flushPos]);
 const claim=async(q:Quest)=>{try{const r=await api<{reward:number}>('/quests/'+q.id+'/claim',token,{method:'POST'});await refresh(token);flash('Odebrano '+r.reward+' MCOIN!')}catch(e){flash((e as Error).message)}};
 const buy=async(p:Product)=>{try{const r=await api<{message:string}>('/shop/'+p.id+'/buy',token,{method:'POST'});await refresh(token);flash(r.message);setShopAd(30);try{api('/game/presence',token,{method:'POST',body:JSON.stringify({x:Math.round(lastPos.current?.x??12),y:Math.round(lastPos.current?.y??14),zone:'overworld',name:data?.user?.minecraftUsername||'Wędrowiec',level:data?.user?.level||1,hiddenUntil:Date.now()+30000})}).catch(()=>{})}catch{}}catch(e){flash((e as Error).message)}};
 const link=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);try{const r=await api<{minecraftUsername:string}>('/link/minecraft',token,{method:'POST',body:JSON.stringify({code})});await refresh(token);setLinkOpen(false);setCode('');flash('Połączono: '+r.minecraftUsername)}catch(e){flash((e as Error).message)}finally{setBusy(false)}};
 if(loading)return <div className="loading">MINESTARS <span>ŁADOWANIE ŚWIATA…</span></div>;
 if(!token||!data)return <Auth onLogin={login}/>;
 const u=data.user;
 const nav:[Tab,string,any][]=[['world','Świat',Map],['profile','Profil',UserRound],['quests','Zadania',ScrollText],['shop','Sklep',ShoppingBag],['settings','Ustawienia',Settings]];
 return <div className="game-only"><World user={u} token={token} inventory={data.inventory} onMove={move} onRefresh={()=>refresh(token)} onLogout={logout}/>
 {linkOpen&&<div className="modal-backdrop" onClick={()=>setLinkOpen(false)}><form className="modal" onSubmit={link} onClick={e=>e.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setLinkOpen(false)}>×</button><div className="logo-icon"><Shield/></div><h2>Połącz konto Minecraft</h2><p>Wejdź na serwer, wpisz <code>/zajmij</code> i przepisz otrzymany kod.</p><input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="KOD Z SERWERA" maxLength={32} required/><button className="primary wide" disabled={busy}>{busy?'Sprawdzanie…':'Połącz konto'}</button></form></div>}
 {toast&&<div className="toast">{toast}</div>}
  {shopAd>0&&<AdGateOverlay seconds={shopAd} onFinish={()=>setShopAd(0)} onSkip={()=>setShopAd(0)}/>}
 </div>;
}
export default App;
