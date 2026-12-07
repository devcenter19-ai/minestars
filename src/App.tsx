import { useCallback, useEffect, useRef, useState } from 'react';
import { SkinViewer, IdleAnimation } from 'skinview3d';
import { Activity, Apple, Backpack, Check, ChevronRight, Coins, Compass, Crown, Gem, Heart, Home, LockKeyhole, LogOut, Mail, Map, Package, Pickaxe, ScrollText, Settings, Shield, ShoppingBag, Sparkles, Swords, UserRound, Utensils, Zap, Maximize2, Minimize2, ArrowUp } from 'lucide-react';

type User={id:number;email:string;minecraftUsername:string|null;mcoins:number;level:number;experience:number;health:number;hunger:number;energy:number;x:number;y:number};
type Item={itemKey:string;itemName:string;rarity:string;quantity:number};
type Quest={id:string;title:string;description:string;reward:number;progress:number;total:number;done:boolean;claimed:boolean};
type Product={id:number;productKey:string;name:string;description:string;price:number;rarity:string;itemKey:string};
type Overview={user:User;inventory:Item[];quests:Quest[];products:Product[]};
type Tab='world'|'profile'|'quests'|'shop'|'settings';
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
 iron_sword:'iron_sword',diamond_sword:'diamond_sword',oak_leaves:'oak_leaves'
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
 return <span className="mc-item-texture" style={{width:size,height:size}} data-fallback={(itemName||itemKey).slice(0,1).toUpperCase()}>
  {!failed&&<img src={TEXTURE_BASE+texture+'.png'} alt={itemName||itemKey} onError={()=>setFailed(true)} draggable={false}/>}
 </span>;
}

type WorldBlock={x:number;y:number;blockKey:string};
const BLOCKS=[{key:'block-dirt',name:'Ziemia',texture:'dirt'},{key:'block-stone',name:'Kamień',texture:'stone'},{key:'block-wood',name:'Deski dębowe',texture:'oak_planks'}];
function World({user,token,inventory,onMove,onRefresh}:{user:User;token:string;inventory:Item[];onMove:(x:number,y:number)=>void;onRefresh:()=>void}){
 const canvas=useRef<HTMLCanvasElement>(null),pos=useRef({x:user.x,y:user.y}),joy=useRef({x:0,y:0}),keys=useRef<Record<string,boolean>>({}),direction=useRef({x:0,y:1});
 const [coords,setCoords]=useState({x:user.x,y:user.y}),[blocks,setBlocks]=useState<WorldBlock[]>([]),[removed,setRemoved]=useState<{x:number;y:number}[]>([]);
 const [selected,setSelected]=useState(0),[bagOpen,setBagOpen]=useState(false),[inventoryFilter,setInventoryFilter]=useState<'all'|'blocks'|'items'>('all');
 const [target,setTarget]=useState<{x:number;y:number}|null>(null),[hint,setHint]=useState(''),[joyVisual,setJoyVisual]=useState({x:0,y:0}),[fullscreen,setFullscreen]=useState(false);
 const [hotbar,setHotbar]=useState<(string|null)[]>(()=>{try{return JSON.parse(localStorage.getItem('ms_hotbar')||'null')||['block-dirt','block-stone','block-wood',null,null,null,null,null,null]}catch{return ['block-dirt','block-stone','block-wood',null,null,null,null,null,null]}});
 const lastSave=useRef(0),lastHud=useRef(0),pointer=useRef<{point:{x:number;y:number};timer:number|null;mined:boolean}|null>(null);
 useEffect(()=>{pos.current={x:user.x,y:user.y};setCoords({x:user.x,y:user.y})},[user.x,user.y]);
 useEffect(()=>{api<{blocks:WorldBlock[];removed:{x:number;y:number}[]}>('/game/world',token).then(d=>{setBlocks(d.blocks);setRemoved(d.removed)}).catch(()=>{})},[token]);
 useEffect(()=>{localStorage.setItem('ms_hotbar',JSON.stringify(hotbar))},[hotbar]);
 const count=(key:string|null)=>key?inventory.find(i=>i.itemKey===key)?.quantity||0:0;
 const name=(key:string|null)=>inventory.find(i=>i.itemKey===key)?.itemName||BLOCKS.find(b=>b.key===key)?.name||'Pusty slot';
 const selectedKey=hotbar[selected];
 const isBlock=(item:Item)=>item.itemKey.startsWith('block-')||['dirt','stone','cobblestone','sand','gravel','wood','oak_planks'].some(k=>item.itemKey.toLowerCase().includes(k));
 const visibleInventory=inventory.filter(item=>inventoryFilter==='all'||(inventoryFilter==='blocks'?isBlock(item):!isBlock(item)));
 const hash=(x:number,y:number)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n)};
 const tileAt=(x:number,y:number)=>{
  const riverX=24+Math.round(Math.sin(y*.12)*3);
  if(Math.abs(x-riverX)<2)return 'water';
  if(Math.abs(x-riverX)===2)return 'bank';
  if((x>7&&x<17&&y>7&&y<15)||Math.abs(y-19)<1&&x>10&&x<33)return 'path';
  if(x>9&&x<15&&y>9&&y<13)return 'village';
  if(hash(x,y)>.965)return 'flower';
  return 'grass';
 };
 const treeAt=(x:number,y:number)=>hash(x+311,y-97)>.91&&tileAt(x,y)==='grass';
 const blocked=(x:number,y:number)=>{const t=tileAt(x,y);return t==='water'||t==='bank'||treeAt(x,y)||(x>=9&&x<=14&&y>=9&&y<=12);};
 const cellAt=(clientX:number,clientY:number)=>{const c=canvas.current;if(!c)return null;const r=c.getBoundingClientRect(),sx=(clientX-r.left)*c.width/r.width,sy=(clientY-r.top)*c.height/r.height,camX=pos.current.x*32-c.width/2,camY=pos.current.y*32-c.height/2;return{x:Math.floor((sx+camX)/32),y:Math.floor((sy+camY)/32)}};
 const doMine=async(p:{x:number;y:number})=>{try{await api('/game/world/mine',token,{method:'POST',body:JSON.stringify(p)});setBlocks(v=>v.filter(b=>b.x!==p.x||b.y!==p.y));setRemoved(v=>[...v,p]);onRefresh();setHint('Zebrano surowiec')}catch(e){setHint((e as Error).message)}};
 const doPlace=async(p:{x:number;y:number})=>{if(!selectedKey){setHint('Wybierz blok na pasku podręcznym');return}if(!count(selectedKey)){setHint('Nie masz już tego bloku');return}if(blocks.some(b=>b.x===p.x&&b.y===p.y)){setHint('To miejsce jest zajęte');return}try{await api('/game/world/place',token,{method:'POST',body:JSON.stringify({...p,itemKey:selectedKey})});setBlocks(v=>[...v,{...p,blockKey:selectedKey}]);onRefresh();setHint('Postawiono: '+name(selectedKey))}catch(e){setHint((e as Error).message)}};
 const onWorldDown=(e:React.PointerEvent<HTMLCanvasElement>)=>{if(bagOpen)return;const p=cellAt(e.clientX,e.clientY);if(!p)return;pointer.current={point:p,timer:window.setTimeout(()=>{if(pointer.current){pointer.current.mined=true;doMine(p)}},420),mined:false};setTarget(p);e.currentTarget.setPointerCapture(e.pointerId)};
 const onWorldUp=()=>{const p=pointer.current;if(!p)return;if(p.timer)window.clearTimeout(p.timer);if(!p.mined)doPlace(p.point);pointer.current=null};
 const joystickMove=(e:React.PointerEvent<HTMLDivElement>)=>{const r=e.currentTarget.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.max(1,Math.hypot(dx,dy)),mag=Math.min(1,len/(r.width*.34));joy.current={x:dx/len*mag,y:dy/len*mag};setJoyVisual(joy.current)};
 const joystickStart=(e:React.PointerEvent<HTMLDivElement>)=>{e.currentTarget.setPointerCapture(e.pointerId);joystickMove(e)};
 const joystickEnd=()=>{joy.current={x:0,y:0};setJoyVisual({x:0,y:0})};
 const toggleFullscreen=async()=>{try{if(!document.fullscreenElement){const el=canvas.current?.closest('.mmo-shell') as HTMLElement|null;if(el)await el.requestFullscreen();else await document.documentElement.requestFullscreen();setFullscreen(true)}else{await document.exitFullscreen();setFullscreen(false)}}catch{setHint('Pełny ekran nie jest dostępny')}};
 useEffect(()=>{const onFs=()=>setFullscreen(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',onFs);return()=>document.removeEventListener('fullscreenchange',onFs)},[]);
 useEffect(()=>{const down=(e:KeyboardEvent)=>{const k=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){e.preventDefault();keys.current[k]=true}if(k>='1'&&k<='9'&&!bagOpen)setSelected(Number(k)-1);if(k==='e'){e.preventDefault();setBagOpen(v=>!v)}if(k==='escape')setBagOpen(false)};const up=(e:KeyboardEvent)=>{keys.current[e.key.toLowerCase()]=false};window.addEventListener('keydown',down);window.addEventListener('keyup',up);return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up)}},[bagOpen]);
 useEffect(()=>{
  const c=canvas.current,ctx=c?.getContext('2d');if(!c||!ctx)return;let raf=0,last=0;
  const frame=(time:number)=>{
   const dt=Math.min((time-last)/16.67,2);last=time;
   const k=keys.current,j=joy.current;let dx=j.x+(k.d||k.arrowright?1:0)-(k.a||k.arrowleft?1:0),dy=j.y+(k.s||k.arrowdown?1:0)-(k.w||k.arrowup?1:0),len=Math.hypot(dx,dy);
   if(len>1){dx/=len;dy/=len}
   if(len>.08){const nx=pos.current.x+dx*.075*dt,ny=pos.current.y+dy*.075*dt;if(!blocked(Math.round(nx),Math.round(pos.current.y)))pos.current.x=Math.max(2,Math.min(126,nx));if(!blocked(Math.round(pos.current.x),Math.round(ny)))pos.current.y=Math.max(2,Math.min(126,ny));direction.current=Math.abs(dx)>Math.abs(dy)?{x:Math.sign(dx),y:0}:{x:0,y:Math.sign(dy)}}
   const px=pos.current.x,py=pos.current.y,camX=px*32-c.width/2,camY=py*32-c.height/2,minX=Math.floor(camX/32)-1,minY=Math.floor(camY/32)-1;
   ctx.clearRect(0,0,c.width,c.height);ctx.imageSmoothingEnabled=false;
   for(let gy=0;gy<Math.ceil(c.height/32)+2;gy++)for(let gx=0;gx<Math.ceil(c.width/32)+2;gx++){
    const wx=minX+gx,wy=minY+gy,sx=gx*32-(camX%32),sy=gy*32-(camY%32),tile=tileAt(wx,wy),v=hash(wx,wy);
    if(tile==='water'){ctx.fillStyle=v>.5?'#397f91':'#347587';ctx.fillRect(sx,sy,33,33);ctx.fillStyle='#78bdba88';ctx.fillRect(sx+5+(v*13),sy+8,9,2);ctx.fillRect(sx+18,sy+23,7,2)}
    else if(tile==='bank'){ctx.fillStyle='#b9a36e';ctx.fillRect(sx,sy,33,33);ctx.fillStyle='#d2bd85';ctx.fillRect(sx+4,sy+5,4,3)}
    else if(tile==='path'){ctx.fillStyle=v>.5?'#b99b68':'#ad8e5e';ctx.fillRect(sx,sy,33,33);if(v>.55){ctx.fillStyle='#d0b47c';ctx.fillRect(sx+8,sy+10,3,3);ctx.fillRect(sx+22,sy+24,4,3)}}
    else {ctx.fillStyle=v>.5?'#719b58':'#6d9554';ctx.fillRect(sx,sy,33,33);ctx.fillStyle='#8eb66a';ctx.fillRect(sx+((v*19)|0),sy+((v*23)|0),3,2);if(tile==='flower'){ctx.fillStyle=v>.5?'#f0d47a':'#e9a6b0';ctx.fillRect(sx+13,sy+11,5,5);ctx.fillStyle='#e7d8a0';ctx.fillRect(sx+14,sy+12,3,3)}}
    if(treeAt(wx,wy)){ctx.fillStyle='#503d2c';ctx.fillRect(sx+13,sy+15,8,15);ctx.fillStyle='#315b3b';ctx.fillRect(sx+4,sy+3,24,20);ctx.fillStyle='#477c48';ctx.fillRect(sx+7,sy,18,18);ctx.fillStyle='#6b9b52';ctx.fillRect(sx+10,sy+4,7,5);ctx.fillStyle='#253f30';ctx.fillRect(sx+4,sy+18,5,4)}
    if(tile==='village'){ctx.fillStyle='#a88b58';ctx.fillRect(sx,sy,33,33);ctx.fillStyle='#d0b37a';ctx.fillRect(sx+4,sy+5,25,24)}
   }
   blocks.forEach(b=>{const sx=b.x*32-camX,sy=b.y*32-camY;if(sx<-40||sy<-40||sx>c.width+40||sy>c.height+40)return;ctx.fillStyle=b.blockKey==='block-stone'?'#929b9b':b.blockKey==='block-wood'?'#986c43':'#9a7048';ctx.fillRect(sx+2,sy+2,28,28);ctx.strokeStyle='#403b30';ctx.strokeRect(sx+2,sy+2,28,28);ctx.fillStyle='#ffffff22';ctx.fillRect(sx+4,sy+4,24,3)});
   // Small village buildings are drawn above the ground, with roofs and doors.
   const drawHouse=(x:number,y:number,w:number,h:number,roof:string)=>{const sx=x*32-camX,sy=y*32-camY;if(sx>c.width||sy>c.height||sx+w*32<0||sy+h*32<0)return;ctx.fillStyle='#d7c49a';ctx.fillRect(sx+4,sy+12,w*32-8,h*32-10);ctx.fillStyle=roof;ctx.fillRect(sx,sy,w*32,18);ctx.fillStyle='#6a4934';ctx.fillRect(sx+w*16-7,sy+h*32-17,14,19);ctx.fillStyle='#9ac5ca';ctx.fillRect(sx+12,sy+25,9,9);ctx.fillRect(sx+w*32-23,sy+25,9,9)};
   drawHouse(10,8,4,4,'#a94f3f');drawHouse(20,25,3,3,'#80604a');
   if(target){const sx=target.x*32-camX,sy=target.y*32-camY;ctx.strokeStyle='#f6e5a0';ctx.lineWidth=2;ctx.strokeRect(sx+2,sy+2,28,28)}
   const cx=c.width/2,cy=c.height/2,walking=len>.08,step=walking?Math.sin(time*.018)*3:0;
   // Pixel-art adventurer viewed from above: hair, face, tunic, arms and moving boots.
   ctx.fillStyle='#0005';ctx.beginPath();ctx.ellipse(cx,cy+12,11,6,0,0,Math.PI*2);ctx.fill();
   ctx.fillStyle='#4b3024';ctx.fillRect(cx-8,cy-12,16,14);ctx.fillRect(cx-7,cy-18,14,8);
   ctx.fillStyle='#e8b88b';ctx.fillRect(cx-6,cy-10,12,10);
   ctx.fillStyle='#344f83';ctx.fillRect(cx-8,cy,16,13);
   ctx.fillStyle='#e0b07f';ctx.fillRect(cx-12,cy+1,4,9);ctx.fillRect(cx+8,cy+1,4,9);
   ctx.fillStyle='#46362e';ctx.fillRect(cx-7,cy+11+step,5,7);ctx.fillRect(cx+2,cy+11-step,5,7);
   ctx.fillStyle='#fff';ctx.fillRect(cx-4,cy-6,2,2);ctx.fillRect(cx+2,cy-6,2,2);
   ctx.fillStyle='#fff';ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.shadowColor='#000';ctx.shadowBlur=3;ctx.fillText(user.minecraftUsername||'Wędrowiec',cx,cy-25);ctx.shadowBlur=0;
   if(time-lastHud.current>450){setCoords({x:Math.round(px),y:Math.round(py)});lastHud.current=time}
   if(len>.08&&time-lastSave.current>1300){onMove(Math.round(px),Math.round(py));lastSave.current=time}
   raf=requestAnimationFrame(frame);
  };
  raf=requestAnimationFrame(frame);return()=>cancelAnimationFrame(raf);
 },[blocks,target,removed,user.minecraftUsername,onMove]);
 return <section className="mmo-shell rpg2d-shell">
  <div className="mmo-topline"><div><span className="mmo-zone-dot"/> ZIELONE DOLINY <small>• WIOSKA WĘDROWCÓW</small></div><div className="mmo-coords">X: {coords.x}　Y: {coords.y}</div></div>
  <div className="mmo-scene rpg2d-scene"><div className="mc-hud"><div className="mc-hud-player"><b>{user.minecraftUsername||'Wędrowiec'}</b><span>♥ {user.health}%</span><i><em style={{width:Math.max(0,Math.min(100,user.health))+'%'}}/></i></div><div className="mc-hud-bars"><span>♥ {user.health}</span><span>🍗 {user.hunger}</span><span>⚡ {user.energy}</span><span>★ {user.experience} XP</span></div></div><button className="fullscreen-toggle" onClick={toggleFullscreen} title="Pełny ekran">{fullscreen?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button><canvas ref={canvas} width={960} height={540} className="mmo-canvas rpg2d-canvas" onPointerDown={onWorldDown} onPointerUp={onWorldUp} onPointerCancel={onWorldUp}/><div className="scene-vignette"/><div className="joystick-area" onPointerDown={joystickStart} onPointerMove={e=>{if(e.buttons)joystickMove(e)}} onPointerUp={joystickEnd} onPointerCancel={joystickEnd}><div className="joy-ring"><div className="joy-knob" style={{transform:\`translate(\${joyVisual.x*27}px,\${joyVisual.y*27}px)\`}}/></div></div><div className="scene-help">WSAD / JOYSTICK • PRZYTRZYMAJ, ABY ZBIERAĆ</div><button className="bag-open" onClick={()=>setBagOpen(true)}><Backpack size={17}/> EKWIPUNEK</button><button className="action-button" onPointerDown={e=>{e.preventDefault();const p={x:Math.round(pos.current.x+direction.current.x),y:Math.round(pos.current.y+direction.current.y)};pointer.current={point:p,timer:window.setTimeout(()=>{if(pointer.current){pointer.current.mined=true;doMine(p)}},420),mined:false}}} onPointerUp={e=>{e.preventDefault();onWorldUp()}} onPointerLeave={onWorldUp}><Pickaxe size={22}/><small>AKCJA</small></button></div>
  <div className="mmo-hotbar-wrap"><div className="hotbar-caption"><span><Package size={13}/> PASEK PODRĘCZNY</span><span>WYBIERZ SLOT 1–9</span></div><div className="mmo-hotbar">{hotbar.map((key,i)=><button key={i} className={'hot-slot '+(selected===i?'chosen':'')} onClick={()=>setSelected(i)}><small>{i+1}</small><b className="hot-slot-texture">{key?<TextureIcon itemKey={key} itemName={name(key)} size={30}/>:<span className="empty-slot-plus">+</span>}</b><span>{key?count(key):''}</span></button>)}</div><div className="selected-item">{selectedKey?name(selectedKey):'Pusty slot'} <span>{selectedKey?'ILOŚĆ: '+count(selectedKey):'Otwórz ekwipunek, aby przypisać przedmiot'}</span></div></div>
  {hint&&<div className="game-hint" onAnimationEnd={()=>setHint('')}>{hint}</div>}
  {bagOpen&&<div className="mmo-modal-bg" onClick={()=>setBagOpen(false)}><div className="mmo-inventory" onClick={e=>e.stopPropagation()}><div className="mmo-modal-head"><div><small>POSTAĆ / PRZEDMIOTY</small><h2>Ekwipunek</h2></div><button onClick={()=>setBagOpen(false)}>×</button></div><div className="inventory-tabs"><button className={inventoryFilter==='all'?'active':''} onClick={()=>setInventoryFilter('all')}>WSZYSTKIE</button><button className={inventoryFilter==='blocks'?'active':''} onClick={()=>setInventoryFilter('blocks')}>BLOKI</button><button className={inventoryFilter==='items'?'active':''} onClick={()=>setInventoryFilter('items')}>PRZEDMIOTY</button></div><div className="mc-inventory-layout"><div className="mc-equipment"><div className="mc-avatar-preview"><div className="mc-avatar-head"/><div className="mc-avatar-body"/><div className="mc-avatar-legs"/></div><div className="mc-equip-slots"><span>🪖<small>Hełm</small></span><span>🛡️<small>Napierśnik</small></span><span>👖<small>Spodnie</small></span><span>👢<small>Buty</small></span></div></div><div className="inventory-grid">{visibleInventory.map(item=><button key={item.itemKey} className="inventory-item" onClick={()=>{const next=[...hotbar];next[selected]=item.itemKey;setHotbar(next);setBagOpen(false);setHint('Przypisano '+item.itemName+' do slotu '+(selected+1))}}><TextureIcon itemKey={item.itemKey} itemName={item.itemName} size={38}/><strong>{item.itemName}</strong><small>x{item.quantity}</small><em>PRZYPISZ DO SLOTU {selected+1}</em></button>)}{!visibleInventory.length&&<p className="empty">Brak przedmiotów w tej kategorii.</p>}</div></div><div className="inventory-bottom"><span>Wybierz przedmiot, aby przypisać go do zaznaczonego slotu.</span><button className="inventory-close" onClick={()=>setBagOpen(false)}>ZAMKNIJ</button></div></div></div>}
 </section>;
}
function App(){
 const [token,setToken]=useState(localStorage.getItem('ms_token')||''),[data,setData]=useState<Overview|null>(null),[tab,setTab]=useState<Tab>('world'),[loading,setLoading]=useState(true),[error,setError]=useState(''),[code,setCode]=useState(''),[linkOpen,setLinkOpen]=useState(false),[busy,setBusy]=useState(false),[toast,setToast]=useState('');
 const refresh=useCallback(async(t:string)=>{const d=await api<Overview>('/game/overview',t);setData(d)},[]);
 useEffect(()=>{if(!token){setLoading(false);return}api('/game/overview',token).then(setData).catch(()=>{localStorage.removeItem('ms_token');setToken('')}).finally(()=>setLoading(false))},[token]);
 const flash=(s:string)=>{setToast(s);window.setTimeout(()=>setToast(''),2800)};
 const login=(t:string)=>{localStorage.setItem('ms_token',t);setToken(t);setLoading(true)};
 const logout=()=>{localStorage.removeItem('ms_token');setToken('');setData(null)};
 const move=useCallback((x:number,y:number)=>{if(!token)return;api('/game/position',token,{method:'PUT',body:JSON.stringify({x,y})}).catch(()=>{})},[token]);
 const claim=async(q:Quest)=>{try{const r=await api<{reward:number}>('/quests/'+q.id+'/claim',token,{method:'POST'});await refresh(token);flash('Odebrano '+r.reward+' MCOIN!')}catch(e){flash((e as Error).message)}};
 const buy=async(p:Product)=>{try{const r=await api<{message:string}>('/shop/'+p.id+'/buy',token,{method:'POST'});await refresh(token);flash(r.message)}catch(e){flash((e as Error).message)}};
 const link=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);try{const r=await api<{minecraftUsername:string}>('/link/minecraft',token,{method:'POST',body:JSON.stringify({code})});await refresh(token);setLinkOpen(false);setCode('');flash('Połączono: '+r.minecraftUsername)}catch(e){flash((e as Error).message)}finally{setBusy(false)}};
 if(loading)return <div className="loading">MINESTARS <span>ŁADOWANIE ŚWIATA…</span></div>;
 if(!token||!data)return <Auth onLogin={login}/>;
 const u=data.user;
 const nav:[Tab,string,any][]=[['world','Świat',Map],['profile','Profil',UserRound],['quests','Zadania',ScrollText],['shop','Sklep',ShoppingBag],['settings','Ustawienia',Settings]];
 return <div className="layout"><aside className="sidebar"><div className="logo"><span className="logo-icon"><Sparkles/></span>MINE<span>STARS</span></div><div className="nav-label">TWOJA PRZYGODA</div><nav>{nav.map(([id,label,Icon])=><button key={id} className={tab===id?'nav active':'nav'} onClick={()=>setTab(id)}><Icon size={18}/>{label}</button>)}</nav><div className="side-bottom"><div className="server"><i/> Serwer Minecraft <b>ONLINE</b></div><button className="nav logout" onClick={logout}><LogOut size={17}/> Wyloguj się</button><small>MINЕSTARS RPG • v2.0</small></div></aside>
 <main className="main"><header className="top"><div><span className="eyebrow">MINESTARS / {nav.find(n=>n[0]===tab)?.[1].toUpperCase()}</span><h1>{tab==='world'?'Twój świat':nav.find(n=>n[0]===tab)?.[1]}</h1></div><div className="top-right"><div className="coins"><Coins size={17}/><b>{u.mcoins.toLocaleString('pl-PL')}</b><span>MCOIN</span></div><div className="user-chip"><span>{(u.minecraftUsername||u.email).slice(0,1).toUpperCase()}</span><b>{u.minecraftUsername||u.email}</b></div></div></header>
 <div className="content">
 {tab==='world'&&<><div className="welcome"><div><span className="eyebrow">WITAJ W MINESTARS</span><h2>Witaj, <em>{u.minecraftUsername||'Wędrowcze'}</em></h2><p>Eksploruj świat, zbieraj przedmioty i rozwijaj swoją postać.</p></div><div className="level">POZIOM <b>{u.level}</b></div></div><World user={u} token={token} inventory={data.inventory} onMove={move} onRefresh={()=>refresh(token)}/><div className="stats">{[[Heart,'Zdrowie',u.health,'#e87878'],[Utensils,'Głód',u.hunger,'#e9b46b'],[Zap,'Energia',u.energy,'#d7c66c'],[Activity,'Doświadczenie',u.experience,'#9bdb70']].map(([Icon,label,val,color]:any)=><div className="stat" key={label}><Icon style={{color}}/><span>{label}</span><b>{val}{label==='Doświadczenie'?' XP':'%'}</b><div><i style={{width:Math.min(100,Number(val))+'%',background:color}}/></div></div>)}</div><div className="section-title"><h3>Szybki dostęp</h3></div><div className="quick"><button onClick={()=>setTab('profile')}><UserRound/> Profil postaci <ChevronRight/></button><button onClick={()=>setTab('quests')}><ScrollText/> Zadania <ChevronRight/></button><button onClick={()=>setTab('shop')}><ShoppingBag/> Sklep MCOIN <ChevronRight/></button></div></>}
 {tab==='profile'&&<><div className="profile-grid"><section className="profile-hero"><div className="eyebrow">TWOJA POSTAĆ</div>{u.minecraftUsername?<Skin nick={u.minecraftUsername}/>:<div className="no-skin"><UserRound size={60}/><p>Połącz konto Minecraft, aby zobaczyć skin.</p></div>}<h2>{u.minecraftUsername||'Niepołączona postać'}</h2><span>POZIOM {u.level} • WĘDROWIEC</span></section><section className="panel"><div className="eyebrow">STATYSTYKI</div><h2>Postęp postaci</h2>{[['Zdrowie',u.health,Heart],['Głód',u.hunger,Utensils],['Energia',u.energy,Zap],['Doświadczenie',u.experience,Activity]].map(([label,val,Icon]:any)=><div className="profile-stat" key={label}><span><Icon size={16}/>{label}</span><b>{val}{label==='Doświadczenie'?' XP':'%'}</b><div><i style={{width:Math.min(100,Number(val))+'%'}}/></div></div>)}<div className="wallet"><Coins/><div><small>PORTFEL</small><b>{u.mcoins.toLocaleString('pl-PL')} MCOIN</b></div></div></section></div><section className="panel inventory"><div className="section-title"><h3><Backpack/> Ekwipunek</h3><span>{data.inventory.length} typów przedmiotów</span></div><div className="items">{data.inventory.length?data.inventory.map(i=><div className={'item '+i.rarity} key={i.itemKey}><TextureIcon itemKey={i.itemKey} itemName={i.itemName} size={42}/><b>{i.itemName}</b><span>x{i.quantity}</span></div>):<p className="empty">Twój ekwipunek jest pusty. Wykonuj zadania lub odwiedź sklep.</p>}</div></section></>}
 {tab==='quests'&&<><div className="intro"><span className="eyebrow">ZDOBYWAJ NAGRODY</span><h2>Twoje zadania</h2><p>Ukończ cele i odbierz MCOIN na zakupy w sklepie.</p></div><div className="quest-list">{data.quests.map(q=><article className="quest" key={q.id}><div className="quest-icon"><Crown/></div><div className="quest-body"><h3>{q.title}</h3><p>{q.description}</p><div className="progress"><i style={{width:Math.min(100,q.progress/q.total*100)+'%'}}/></div><small>{q.progress} / {q.total}</small></div><div className="quest-action"><b><Coins size={15}/>{q.reward}</b>{q.claimed?<span className="claimed"><Check size={14}/> ODEBRANO</span>:q.done?<button className="primary" onClick={()=>claim(q)}>Odbierz</button>:<span className="in-progress">W TRAKCIE</span>}</div></article>)}</div></>}
 {tab==='shop'&&<><div className="intro"><span className="eyebrow">WYDAWAJ MCOIN</span><h2>Sklep MineStars</h2><p>Kosmetyczne dodatki i przedmioty dla Twojej postaci.</p></div><div className="shop-grid">{data.products.map(p=><article className="product" key={p.id}><div className={'product-art '+p.rarity}><TextureIcon itemKey={p.itemKey} itemName={p.name} size={64}/></div><span className="rarity-label">{p.rarity.toUpperCase()}</span><h3>{p.name}</h3><p>{p.description}</p><div className="product-buy"><b><Coins size={16}/>{p.price} MCOIN</b><button className="primary" disabled={u.mcoins<p.price} onClick={()=>buy(p)}>Kup</button></div></article>)}</div></>}
 {tab==='settings'&&<><div className="intro"><span className="eyebrow">KONTO I BEZPIECZEŃSTWO</span><h2>Ustawienia</h2><p>Zarządzaj kontem i połączeniem z Minecraft.</p></div><section className="panel setting"><div><b>Konto MineStars</b><span>{u.email}</span></div><span className="tag good">AKTYWNE</span></section><section className="panel setting"><div><b>Konto Minecraft</b><span>{u.minecraftUsername||'Nie połączono konta'}</span></div><button className="primary" onClick={()=>setLinkOpen(true)}>{u.minecraftUsername?'Zmień powiązanie':'Połącz konto'}</button></section><section className="panel setting"><div><b>Sesja</b><span>Wyloguj się z tego urządzenia.</span></div><button className="danger" onClick={logout}><LogOut size={16}/> Wyloguj</button></section></>}
 </div><footer>© MINESTARS • TWOJA PRZYGODA, TWOJE ZASADY</footer></main>
 {linkOpen&&<div className="modal-backdrop" onClick={()=>setLinkOpen(false)}><form className="modal" onSubmit={link} onClick={e=>e.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setLinkOpen(false)}>×</button><div className="logo-icon"><Shield/></div><h2>Połącz konto Minecraft</h2><p>Wejdź na serwer, wpisz <code>/zajmij</code> i przepisz otrzymany kod.</p><input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="KOD Z SERWERA" maxLength={32} required/><button className="primary wide" disabled={busy}>{busy?'Sprawdzanie…':'Połącz konto'}</button></form></div>}
 {toast&&<div className="toast">{toast}</div>}
 </div>;
}
export default App;

/* Stardew-like top-down pixel RPG scene */
.rpg2d-shell{border-color:#796342;background:#1e2119;box-shadow:0 16px 42px #0008}
.rpg2d-scene{background:#719857}
.rpg2d-canvas{image-rendering:pixelated;cursor:crosshair;touch-action:none}
.rpg2d-shell:fullscreen{width:100vw;height:100vh;border:0;border-radius:0;display:flex;flex-direction:column;background:#171c18}
.rpg2d-shell:fullscreen .rpg2d-scene{flex:1;min-height:0}
.rpg2d-shell:fullscreen .rpg2d-canvas{width:100%;height:100%;aspect-ratio:auto;object-fit:contain}
@media(max-width:650px){.rpg2d-canvas{min-height:300px;aspect-ratio:4/3}.rpg2d-scene .scene-help{font-size:7px;max-width:145px;text-align:right}.rpg2d-shell .joystick-area{width:96px;height:96px;left:12px;bottom:12px}.rpg2d-shell .joy-ring{width:64px;height:64px}}
