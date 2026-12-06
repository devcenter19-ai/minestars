import { useEffect, useRef, useState } from 'react';
import { SkinViewer, IdleAnimation } from 'skinview3d';
import { Activity, Backpack, LogOut, Check, ChevronRight, Coins, Heart, LogOut, Mail, LockKeyhole, Settings, ShoppingBag, Sparkles, Swords, UserRound, Utensils, Zap, ScrollText, Globe2, Shield, X, Gamepad2, MapPin, Trophy, Leaf, Pickaxe, Apple, Gem, Volume2, VolumeX, ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';

type User = { id:number; email:string; minecraftUsername:string|null; mcoins:number; level:number; experience:number; health:number; hunger:number; energy:number };
type Overview = { user:User; inventory:{itemKey:string;itemName:string;rarity:string;quantity:number}[]; quests:{id:string;title:string;description:string;reward:number;progress:number;total:number;done:boolean}[] };
const API = import.meta.env.VITE_API_URL || '';
const request = async (path:string, options:RequestInit = {}, token?:string) => {
  const response = await fetch(`${API}/api${path}`, { ...options, headers: { 'Content-Type':'application/json', ...(token?{Authorization:`Bearer ${token}`} : {}), ...options.headers } });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || 'Nie udało się wykonać operacji.');
  return data;
};

function SkinPreview({nick}:{nick:string}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const viewer = new SkinViewer({ canvas:canvas.current, width:320, height:360, skin:`https://minotar.net/skin/${encodeURIComponent(nick)}` });
    viewer.controls.enableRotate = true; viewer.controls.enableZoom = false; viewer.controls.enablePan = false;
    viewer.animation = new IdleAnimation(); viewer.camera.position.set(28, 18, 38);
    return () => viewer.dispose();
  }, [nick]);
  return <canvas ref={canvas} className="skin-canvas" aria-label={`Skin Minecraft ${nick}`} />;
}

function AuthScreen({onAuth}:{onAuth:(token:string,user:User)=>void}) {
  const [mode,setMode] = useState<'login'|'register'>('login');
  const [email,setEmail] = useState(''); const [password,setPassword] = useState('');
  const [busy,setBusy] = useState(false); const [error,setError] = useState('');
  const submit = async (e:React.FormEvent) => { e.preventDefault(); setBusy(true); setError(''); try { const data = await request(`/auth/${mode}`, {method:'POST',body:JSON.stringify({email,password})}); onAuth(data.token,data.user); } catch(err:any) { setError(err.message); } finally { setBusy(false); } };
  return <main className="auth-page"><div className="auth-glow"/><div className="auth-card"><div className="brand"><div className="brand-mark"><Sparkles size={21}/></div><span>MINE<span>STARS</span></span></div><div className="auth-eyebrow">TWOJA PRZYGODA ZACZYNA SIĘ TUTAJ</div><h1>{mode==='login'?'Witaj ponownie':'Dołącz do MineStars'}</h1><p className="muted">{mode==='login'?'Zaloguj się i wróć do swojego świata.':'Stwórz konto i rozpocznij przygodę.'}</p><form onSubmit={submit} className="auth-form"><label>Adres e-mail<div className="field"><Mail size={17}/><input type="email" placeholder="ty@example.com" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email"/></div></label><label>Hasło<div className="field"><LockKeyhole size={17}/><input type="password" placeholder="Minimum 8 znaków" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete={mode==='login'?'current-password':'new-password'}/></div></label>{error&&<div className="error-box">{error}</div>}<button className="primary-btn full" disabled={busy}>{busy?'Chwileczkę…':mode==='login'?'Zaloguj się':'Utwórz konto'}<ChevronRight size={17}/></button></form><div className="auth-switch">{mode==='login'?'Nie masz jeszcze konta?':'Masz już konto?'} <button onClick={()=>{setMode(mode==='login'?'register':'login');setError('')}}>{mode==='login'?'Zarejestruj się':'Zaloguj się'}</button></div><div className="auth-foot"><Shield size={14}/> Twoje konto jest chronione szyfrowanym hasłem</div></div><div className="auth-bottom">MINESTARS <span>•</span> TWOJA PRZYGODA, TWOJE ZASADY</div></main>;
}

const HOTBAR = [
  {name:'Miecz',icon:Swords,count:1,rarity:'rare'},
  {name:'Tarcza',icon:Shield,count:1,rarity:'common'},
  {name:'Jabłko',icon:Apple,count:8,rarity:'common'},
  {name:'Kilof',icon:Pickaxe,count:1,rarity:'uncommon'},
  {name:'Kryształ',icon:Gem,count:3,rarity:'epic'},
  {name:'Zioła',icon:Leaf,count:12,rarity:'common'},
  {name:'Puste',icon:PlusIcon,count:0,rarity:'empty'},
  {name:'Puste',icon:PlusIcon,count:0,rarity:'empty'},
];

function PlusIcon({size=20}:{size?:number}) { return <span style={{fontSize:size,color:'#657366'}}>＋</span>; }

function GameWorld({nick}:{nick:string|null}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const position = useRef({x:0,y:0});
  const keys = useRef<Record<string,boolean>>({});
  const skin = useRef<HTMLImageElement|null>(null);
  const [coords,setCoords] = useState('X: 128  Y: 96');
  useEffect(() => {
    if (nick) {
      const img = new Image(); img.crossOrigin = 'anonymous'; img.src = `https://minotar.net/skin/${encodeURIComponent(nick)}`;
      img.onload = () => { skin.current = img; }; img.onerror = () => { skin.current = null; };
    } else skin.current = null;
  }, [nick]);
  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const ctx = c.getContext('2d'); if (!ctx) return;
    const tile = 32; const mapW = 90; const mapH = 90;
    const hash = (x:number,y:number) => { const n=Math.sin(x*127.1+y*311.7)*43758.5453; return n-Math.floor(n); };
    const terrain = (x:number,y:number) => {
      const n=hash(x,y);
      if ((x>5&&x<12&&y>5&&y<12)||(x>52&&x<61&&y>35&&y<43)) return 'water';
      if (n>.91) return 'flowers';
      if (n>.84) return 'tree';
      if (n>.79) return 'stone';
      if (n>.70) return 'tallgrass';
      return 'grass';
    };
    let frame=0; let last=0; let raf=0;
    const draw = (time:number) => {
      const dt=Math.min((time-last)/16.67,2); last=time;
      const speed=2.1*dt;
      if(keys.current.ArrowUp||keys.current.w) position.current.y-=speed;
      if(keys.current.ArrowDown||keys.current.s) position.current.y+=speed;
      if(keys.current.ArrowLeft||keys.current.a) position.current.x-=speed;
      if(keys.current.ArrowRight||keys.current.d) position.current.x+=speed;
      position.current.x=Math.max(2,Math.min(mapW-3,position.current.x||45));
      position.current.y=Math.max(2,Math.min(mapH-3,position.current.y||45));
      const px=position.current.x*tile, py=position.current.y*tile;
      const cols=Math.ceil(c.width/tile)+2, rows=Math.ceil(c.height/tile)+2;
      const startX=Math.floor(px/tile-cols/2), startY=Math.floor(py/tile-rows/2);
      ctx.clearRect(0,0,c.width,c.height);
      for(let gy=0;gy<rows;gy++) for(let gx=0;gx<cols;gx++) {
        const wx=startX+gx, wy=startY+gy, type=terrain(wx,wy), sx=gx*tile-(px%tile), sy=gy*tile-(py%tile);
        const base=hash(wx*3,wy*7);
        ctx.fillStyle=type==='water'?'#397d91':type==='stone'?'#788477':type==='tree'?'#477b42':type==='flowers'?'#6a9a4c':type==='tallgrass'?'#5e9848':'#679d50';
        ctx.fillRect(sx,sy,tile+1,tile+1);
        ctx.fillStyle=type==='water'?'#68a8b2':type==='stone'?'#a0a89a':'#83b85b';
        if(type==='water'){ctx.fillRect(sx+5,sy+8,9,2);ctx.fillRect(sx+19,sy+21,7,2);}
        else {ctx.fillRect(sx+4+(base*17|0),sy+5+(hash(wx,wy+8)*18|0),3,3);}
        if(type==='tree'){
          ctx.fillStyle='#59452d';ctx.fillRect(sx+13,sy+16,8,13);
          ctx.fillStyle='#285b36';ctx.fillRect(sx+3,sy+3,26,22);
          ctx.fillStyle='#3d7540';ctx.fillRect(sx+7,sy,18,24);
          ctx.fillStyle='#70a34d';ctx.fillRect(sx+9,sy+4,5,4);
        } else if(type==='stone'){
          ctx.fillStyle='#929b8e';ctx.fillRect(sx+6,sy+9,20,15);ctx.fillStyle='#bbc2b3';ctx.fillRect(sx+9,sy+8,10,5);
        } else if(type==='flowers'){
          ctx.fillStyle='#f0d47a';ctx.fillRect(sx+8,sy+12,4,4);ctx.fillStyle='#e99caa';ctx.fillRect(sx+21,sy+20,4,4);
        } else if(type==='tallgrass'){
          ctx.fillStyle='#a5c66b';ctx.fillRect(sx+10,sy+11,2,10);ctx.fillRect(sx+16,sy+8,2,13);
        }
      }
      const cx=c.width/2, cy=c.height/2;
      // soft player shadow and top-down Minecraft-style skin sprite
      ctx.fillStyle='#23332688';ctx.fillRect(cx-10,cy+10,20,5);
      if(skin.current && skin.current.complete && skin.current.naturalWidth>0) {
        ctx.imageSmoothingEnabled=false;
        ctx.drawImage(skin.current,8,0,8,8,cx-8,cy-12,16,16);
        ctx.drawImage(skin.current,20,16,8,4,cx-6,cy+3,12,8);
      } else {
        ctx.fillStyle='#342c25';ctx.fillRect(cx-8,cy-10,16,16);
        ctx.fillStyle='#c88f68';ctx.fillRect(cx-7,cy-9,14,12);
        ctx.fillStyle='#5b3928';ctx.fillRect(cx-8,cy-12,16,5);
        ctx.fillStyle='#263c72';ctx.fillRect(cx-6,cy+4,12,8);
      }
      ctx.fillStyle='#f2f5e9';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillText(nick||'Poszukiwacz',cx,cy+29);
      frame++; if(frame%20===0) setCoords(`X: ${Math.round(position.current.x+83)}  Y: ${Math.round(position.current.y+51)}`);
      raf=requestAnimationFrame(draw);
    };
    raf=requestAnimationFrame(draw);
    const down=(e:KeyboardEvent)=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'].includes(e.key)){e.preventDefault();keys.current[e.key]=true;}};
    const up=(e:KeyboardEvent)=>{keys.current[e.key]=false;};
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);
    return()=>{cancelAnimationFrame(raf);window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);};
  },[nick]);
  const hold=(key:string,value:boolean)=>{keys.current[key]=value;};
  return <section className="world-panel">
    <div className="world-hud"><div><span className="world-kicker"><MapPin size={12}/> ZIELONA DOLINA</span><b>Leśna polana</b></div><span className="world-coords">{coords}</span></div>
    <div className="world-canvas-wrap"><canvas ref={canvas} width={960} height={600} className="world-canvas" aria-label="Świat MineStars 2D z lotu ptaka"/><div className="world-compass">N</div><div className="world-location"><span/> Bezpieczna strefa</div></div>
    <div className="world-controls">
      <span className="control-hint">PORUSZAJ SIĘ</span>
      <div className="dpad">
        <button onPointerDown={()=>hold('ArrowUp',true)} onPointerUp={()=>hold('ArrowUp',false)} onPointerLeave={()=>hold('ArrowUp',false)} aria-label="Idź w górę"><ArrowUp/></button>
        <button onPointerDown={()=>hold('ArrowLeft',true)} onPointerUp={()=>hold('ArrowLeft',false)} onPointerLeave={()=>hold('ArrowLeft',false)} aria-label="Idź w lewo"><ArrowLeft/></button>
        <button onPointerDown={()=>hold('ArrowDown',true)} onPointerUp={()=>hold('ArrowDown',false)} onPointerLeave={()=>hold('ArrowDown',false)} aria-label="Idź w dół"><ArrowDown/></button>
        <button onPointerDown={()=>hold('ArrowRight',true)} onPointerUp={()=>hold('ArrowRight',false)} onPointerLeave={()=>hold('ArrowRight',false)} aria-label="Idź w prawo"><ArrowRight/></button>
      </div>
      <span className="control-hint desktop-hint">WASD / STRZAŁKI</span>
    </div>
  </section>;
}

function App() {
  const [token,setToken] = useState(localStorage.getItem('ms_token') || '');
  const [user,setUser] = useState<User|null>(null); const [overview,setOverview] = useState<Overview|null>(null);
  const [tab,setTab] = useState('world'); const [linkOpen,setLinkOpen] = useState(false); const [code,setCode] = useState('');
  const [notice,setNotice] = useState(''); const [error,setError] = useState(''); const [busy,setBusy] = useState(false); const [loading,setLoading] = useState(true);
  const [selectedSlot,setSelectedSlot] = useState(0); const [sound,setSound] = useState(true);
  const refresh = async (t:string) => { const data = await request('/game/overview',{},t); setOverview(data); setUser(data.user); };
  useEffect(()=>{ if(!token){setLoading(false);return;} refresh(token).catch(()=>{localStorage.removeItem('ms_token');setToken('');}).finally(()=>setLoading(false)); },[]);
  const onAuth = (t:string) => { localStorage.setItem('ms_token',t);setToken(t);refresh(t).catch(e=>setError(e.message)); };
  const logout = () => { localStorage.removeItem('ms_token');setToken('');setUser(null);setOverview(null); };
  const linkAccount = async (e:React.FormEvent) => { e.preventDefault(); if(!token)return;setBusy(true);setError('');setNotice('');try{const data=await request('/link/minecraft',{method:'POST',body:JSON.stringify({code})},token);setNotice(data.message);setCode('');setLinkOpen(false);await refresh(token);}catch(err:any){setError(err.message);}finally{setBusy(false);} };
  const nav = [{id:'profile',label:'Profil',icon:UserRound},{id:'world',label:'Świat',icon:Globe2},{id:'quests',label:'Zadania',icon:ScrollText},{id:'shop',label:'Sklep',icon:ShoppingBag},{id:'settings',label:'Ustawienia',icon:Settings}];
  if(loading) return <div className="loading-screen"><div className="brand-mark"><Sparkles/></div><span>Wczytywanie świata MineStars…</span></div>;
  if(!token || !user) return <AuthScreen onAuth={onAuth}/>;
  const expPct = Math.min(100,Math.round((user.experience/1000)*100));
  const hotbar = overview?.inventory?.length ? overview.inventory.slice(0,8).map((item,i)=>({name:item.itemName,count:item.quantity,icon:HOTBAR[i]?.icon||Gem,rarity:item.rarity})) : HOTBAR;
  return <div className="game-shell">
    <header className="game-topbar"><div className="game-brand"><div className="brand-mark"><Sparkles size={17}/></div><span>MINE<span>STARS</span></span></div><div className="top-player"><span className="online-dot"/><span>{user.minecraftUsername||'Gość'}</span><b>LVL {user.level}</b></div><div className="top-wallet"><Coins size={15}/><b>{user.mcoins.toLocaleString('pl-PL')}</b><small>MC</small></div></header>
    <main className="game-main">
      {notice&&<div className="game-notice success-banner"><Check size={16}/>{notice}<button onClick={()=>setNotice('')}><X size={14}/></button></div>}
      {error&&<div className="game-notice error-banner">{error}<button onClick={()=>setError('')}><X size={14}/></button></div>}
      {tab==='world'&&<div className="world-screen">
        <div className="world-title-row"><div><span className="eyebrow">TWOJA PRZYGODA</span><h1>Świat gry</h1></div><div className="world-weather"><span>☀</span> 24°C <small>Bezchmurnie</small></div></div>
        {!user.minecraftUsername&&<div className="link-card compact-link"><div className="link-icon"><Gamepad2/></div><div className="link-copy"><b>Połącz konto Minecraft</b><span>Wpisz <code>/zajmij</code> na serwerze XYZ i podaj kod.</span></div><button className="secondary-btn" onClick={()=>setLinkOpen(true)}>Połącz</button></div>}
        <GameWorld nick={user.minecraftUsername}/>
        <div className="hotbar-panel"><div className="hotbar-heading"><b><Backpack size={14}/> EKWIPUNEK PODRĘCZNY</b><span>{overview?.inventory?.length||0} PRZEDMIOTÓW</span></div><div className="hotbar-slots">{hotbar.map((item,i)=>{const Icon=item.icon;return <button key={i} className={`hotbar-slot ${selectedSlot===i?'selected':''} rarity-${item.rarity}`} onClick={()=>setSelectedSlot(i)} title={item.name}><Icon size={21}/>{item.count>0&&<small>{item.count}</small>}</button>;})}</div><div className="selected-item-name">{hotbar[selectedSlot]?.name||'Wybierz przedmiot'}</div></div>
      </div>}
      {tab==='profile'&&<div className="inner-page"><PageIntro eyebrow="TWOJA POSTAĆ" title="Profil" desc="Postać, osiągnięcia i stan Twojego konta."/><div className="profile-hero"><div className="profile-skin">{user.minecraftUsername?<SkinPreview nick={user.minecraftUsername}/>:<div className="skin-placeholder"><UserRound size={48}/><span>Połącz konto Minecraft</span></div>}</div><div className="profile-info"><span className="level-tag">POZIOM {user.level}</span><h2>{user.minecraftUsername||'Poszukiwacz'}</h2><p>{user.email}</p><div className="profile-xp"><div><span>DOŚWIADCZENIE</span><b>{user.experience} / 1000 EXP</b></div><i><span style={{width:`${expPct}%`}}/></i></div></div></div>
        <div className="profile-stats"><Stat icon={<Heart/>} label="Zdrowie" value={user.health} unit="HP" color="red"/><Stat icon={<Utensils/>} label="Głód" value={user.hunger} unit="/ 100" color="orange"/><Stat icon={<Zap/>} label="Energia" value={user.energy} unit="/ 100" color="yellow"/></div>
        <div className="wallet-card"><div className="wallet-icon"><Coins/></div><div><span>TWÓJ PORTFEL</span><b>{user.mcoins.toLocaleString('pl-PL')} <small>MCOIN</small></b></div><div className="wallet-caption">Waluta MineStars</div></div>
        {!user.minecraftUsername&&<button className="primary-btn" onClick={()=>setLinkOpen(true)}>Połącz konto Minecraft <ChevronRight size={16}/></button>}
      </div>}
      {tab==='quests'&&<div className="inner-page"><PageIntro eyebrow="WYZWANIA I NAGRODY" title="Zadania" desc="Wykonuj misje, zdobywaj doświadczenie i MCOINY."/><div className="quest-feature"><div><span className="eyebrow">CODZIENNE WYZWANIA</span><h2>Każdy dzień to nowa przygoda</h2><p>Wykonuj aktywności w świecie MineStars i odbieraj nagrody.</p></div><Trophy size={48}/></div><div className="quest-list">{(overview?.quests||[]).map(q=><div className="quest-card" key={q.id}><div className={`quest-icon ${q.done?'done':''}`}><ScrollText/></div><div className="quest-info"><b>{q.title}</b><span>{q.description}</span><div className="quest-progress"><div><i style={{width:`${Math.min(100,q.progress/q.total*100)}%`}}/></div><small>{q.progress}/{q.total}</small></div></div><div className="quest-reward"><Coins size={15}/>{q.reward}<small>MCOIN</small></div><div className={`quest-state ${q.done?'complete':''}`}>{q.done?'WYKONANO':'W TOKU'}</div></div>)}</div></div>}
      {tab==='shop'&&<div className="inner-page"><PageIntro eyebrow="MINESTARS STORE" title="Sklep" desc="Wydawaj MCOINY na przedmioty i kosmetyczne dodatki."/><div className="shop-grid">{[{name:'Peleryna leśnego wędrowca',type:'KOSMETYCZNA',price:250,icon:Sparkles},{name:'Aura natury',type:'EFEKT POSTACI',price:400,icon:Activity},{name:'Złoty kilof',type:'NARZĘDZIE',price:600,icon:Pickaxe},{name:'Towarzysz – slime',type:'PET',price:800,icon:Gem}].map((item,i)=>{const Icon=item.icon;return <div className="shop-item" key={item.name}><div className={`shop-art shop-art-${i}`}><Icon size={34}/></div><span>{item.type}</span><b>{item.name}</b><div className="shop-price"><Coins size={15}/>{item.price} MCOIN</div><button className="secondary-btn" disabled>Kup wkrótce</button></div>;})}</div><div className="shop-balance">Dostępne saldo: <b><Coins size={15}/>{user.mcoins} MCOIN</b></div></div>}
      {tab==='settings'&&<div className="inner-page"><PageIntro eyebrow="PREFERENCJE" title="Ustawienia" desc="Dostosuj swoje doświadczenie MineStars."/><div className="settings-group"><div className="settings-heading">GRA</div><button className="setting-row" onClick={()=>setSound(!sound)}><span className="setting-icon"><Volume2/></span><span><b>Dźwięki gry</b><small>Efekty dźwiękowe i muzyka</small></span><strong>{sound?'WŁĄCZONE':'WYŁĄCZONE'}</strong>{sound?<Volume2 size={17}/>:<VolumeX size={17}/>}</button><div className="setting-row"><span className="setting-icon"><Activity/></span><span><b>Jakość grafiki</b><small>Renderowanie świata 2D</small></span><strong>WYSOKA</strong></div></div><div className="settings-group"><div className="settings-heading">KONTO</div><div className="setting-row"><span className="setting-icon"><Mail/></span><span><b>Adres e-mail</b><small>{user.email}</small></span></div><div className="setting-row"><span className="setting-icon"><Gamepad2/></span><span><b>Konto Minecraft</b><small>{user.minecraftUsername||'Niepołączone'}</small></span>{!user.minecraftUsername&&<button className="tiny-action" onClick={()=>setLinkOpen(true)}>POŁĄCZ</button>}</div><button className="setting-row logout-row" onClick={logout}><span className="setting-icon"><LogOut/></span><span><b>Wyloguj się</b><small>Zakończ bieżącą sesję</small></span><ChevronRight size={17}/></button></div><div className="settings-version">MINESTARS • WERSJA 0.2.0</div></div>}
    </main>
    <nav className="game-navbar">{nav.map(n=>{const Icon=n.icon;return <button key={n.id} className={tab===n.id?'active':''} onClick={()=>setTab(n.id)}><Icon size={19}/><span>{n.label}</span></button>;})}</nav>
    {linkOpen&&<div className="modal-backdrop" onClick={()=>setLinkOpen(false)}><div className="modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setLinkOpen(false)}><X/></button><div className="modal-symbol"><Gamepad2/></div><div className="eyebrow">POŁĄCZENIE MINECRAFT</div><h2>Połącz swoją postać</h2><p>Wejdź na serwer Minecraft XYZ i wpisz komendę <code>/zajmij</code>. Otrzymany kod wpisz poniżej.</p><form onSubmit={linkAccount}><label>Kod z serwera</label><input className="code-input" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="WPROWADŹ KOD" maxLength={32} autoComplete="one-time-code" required/>{error&&<div className="error-box">{error}</div>}<button className="primary-btn full" disabled={busy||code.trim().length<4}>{busy?'Weryfikowanie…':'Połącz konto'}<ChevronRight size={17}/></button></form><div className="modal-note"><LockKeyhole size={14}/> Kod jest jednorazowy i ważny przez 15 minut.</div></div></div>}
  </div>;
}

function PageIntro({eyebrow,title,desc}:{eyebrow:string;title:string;desc:string}){return <div className="page-intro"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{desc}</p></div>}
function Stat({icon,label,value,unit,color}:{icon:React.ReactNode;label:string;value:number;unit:string;color:string}){return <div className="stat-card"><div className={`stat-icon ${color}`}>{icon}</div><span>{label}</span><div className="stat-value">{value.toLocaleString('pl-PL')}<small>{unit}</small></div><div className="stat-bar"><i style={{width:`${Math.min(100,value/(unit==='EXP'?1000:100)*100)}%`}}/></div></div>}
export default App;
