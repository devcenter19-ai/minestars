import { useCallback, useEffect, useRef, useState } from 'react';
import { SkinViewer, IdleAnimation } from 'skinview3d';
import { Activity, Apple, Backpack, Check, ChevronRight, Coins, Compass, Crown, Gem, Heart, Home, LockKeyhole, LogOut, Mail, Map, Package, Pickaxe, ScrollText, Settings, Shield, ShoppingBag, Sparkles, Swords, UserRound, Utensils, Zap } from 'lucide-react';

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
function World({user,onMove}:{user:User;onMove:(x:number,y:number)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null),pos=useRef({x:user.x,y:user.y}),keys=useRef<Record<string,boolean>>({});
 useEffect(()=>{pos.current={x:user.x,y:user.y}},[user.x,user.y]);
 useEffect(()=>{
  const c=canvas.current,ctx=c?.getContext('2d');if(!c||!ctx)return;let raf=0,last=0,save=0;
  const keydown=(e:KeyboardEvent)=>{const k=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){e.preventDefault();keys.current[k]=true}};
  const keyup=(e:KeyboardEvent)=>{keys.current[e.key.toLowerCase()]=false};
  window.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup);
  const hash=(x:number,y:number)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n)};
  const draw=(t:number)=>{const dt=Math.min((t-last)/16.67,2);last=t;const p=pos.current,s=2.2*dt;
   if(keys.current.w||keys.current.arrowup)p.y=Math.max(2,p.y-s);if(keys.current.s||keys.current.arrowdown)p.y=Math.min(98,p.y+s);
   if(keys.current.a||keys.current.arrowleft)p.x=Math.max(2,p.x-s);if(keys.current.d||keys.current.arrowright)p.x=Math.min(98,p.x+s);
   ctx.clearRect(0,0,c.width,c.height);const tile=32,ox=p.x*tile-c.width/2,oy=p.y*tile-c.height/2;
   for(let y=0;y<Math.ceil(c.height/tile)+2;y++)for(let x=0;x<Math.ceil(c.width/tile)+2;x++){
    const wx=Math.floor(ox/tile)+x,wy=Math.floor(oy/tile)+y,n=hash(wx,wy),sx=x*tile-(ox%tile),sy=y*tile-(oy%tile);
    const water=(wx>10&&wx<17&&wy>5&&wy<12)||(wx>55&&wx<64&&wy>40&&wy<48),tree=!water&&n>.86,rock=!water&&!tree&&n>.79;
    ctx.fillStyle=water?'#397b87':'#65964d';ctx.fillRect(sx,sy,tile+1,tile+1);
    ctx.fillStyle=water?'#5e9ca4':'#79aa58';ctx.fillRect(sx+4+(n*18|0),sy+5+(hash(wx,wy+5)*18|0),3,3);
    if(tree){ctx.fillStyle='#59452d';ctx.fillRect(sx+13,sy+16,7,14);ctx.fillStyle='#285b36';ctx.fillRect(sx+3,sy+3,26,23);ctx.fillStyle='#417d43';ctx.fillRect(sx+8,sy,17,22)}
    if(rock){ctx.fillStyle='#90998c';ctx.fillRect(sx+7,sy+10,18,14);ctx.fillStyle='#b8c0b1';ctx.fillRect(sx+10,sy+8,9,5)}
    if(!tree&&!rock&&!water&&n>.67){ctx.fillStyle=n>.73?'#e7c77b':'#d99ca7';ctx.fillRect(sx+9,sy+13,4,4);ctx.fillRect(sx+21,sy+20,4,4)}
   }
   const cx=c.width/2,cy=c.height/2;ctx.fillStyle='#18251c99';ctx.fillRect(cx-10,cy+10,20,5);ctx.fillStyle='#513827';ctx.fillRect(cx-8,cy-11,16,16);ctx.fillStyle='#d2a17a';ctx.fillRect(cx-7,cy-10,14,12);ctx.fillStyle='#35251e';ctx.fillRect(cx-8,cy-12,16,5);ctx.fillStyle='#344f85';ctx.fillRect(cx-6,cy+4,12,10);ctx.fillStyle='white';ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.fillText(user.minecraftUsername||'Wędrowiec',cx,cy+29);
   save+=dt;if(save>180){save=0;onMove(Math.round(p.x),Math.round(p.y))}
   raf=requestAnimationFrame(draw);
  };raf=requestAnimationFrame(draw);
  return()=>{cancelAnimationFrame(raf);window.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup)};
 },[onMove,user.minecraftUsername]);
 const hold=(k:string,v:boolean)=>{keys.current[k]=v};
 return <section className="world-card"><div className="world-head"><div><span className="eyebrow">REGION • 01</span><h2>Zielona Dolina</h2></div><span className="online"><i/> BEZPIECZNA STREFA</span></div><canvas ref={canvas} width={960} height={540} className="world-canvas"/><div className="world-foot"><span>Współrzędne: {user.x}, {user.y}</span><span>WASD / strzałki lub sterowanie dotykowe</span></div><div className="touch"><button onPointerDown={()=>hold('w',true)} onPointerUp={()=>hold('w',false)} onPointerLeave={()=>hold('w',false)}>↑</button><div><button onPointerDown={()=>hold('a',true)} onPointerUp={()=>hold('a',false)} onPointerLeave={()=>hold('a',false)}>←</button><button onPointerDown={()=>hold('s',true)} onPointerUp={()=>hold('s',false)} onPointerLeave={()=>hold('s',false)}>↓</button><button onPointerDown={()=>hold('d',true)} onPointerUp={()=>hold('d',false)} onPointerLeave={()=>hold('d',false)}>→</button></div></div></section>;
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
 {tab==='world'&&<><div className="welcome"><div><span className="eyebrow">WITAJ W MINESTARS</span><h2>Witaj, <em>{u.minecraftUsername||'Wędrowcze'}</em></h2><p>Eksploruj świat, zbieraj przedmioty i rozwijaj swoją postać.</p></div><div className="level">POZIOM <b>{u.level}</b></div></div><World user={u} onMove={move}/><div className="stats">{[[Heart,'Zdrowie',u.health,'#e87878'],[Utensils,'Głód',u.hunger,'#e9b46b'],[Zap,'Energia',u.energy,'#d7c66c'],[Activity,'Doświadczenie',u.experience,'#9bdb70']].map(([Icon,label,val,color]:any)=><div className="stat" key={label}><Icon style={{color}}/><span>{label}</span><b>{val}{label==='Doświadczenie'?' XP':'%'}</b><div><i style={{width:Math.min(100,Number(val))+'%',background:color}}/></div></div>)}</div><div className="section-title"><h3>Szybki dostęp</h3></div><div className="quick"><button onClick={()=>setTab('profile')}><UserRound/> Profil postaci <ChevronRight/></button><button onClick={()=>setTab('quests')}><ScrollText/> Zadania <ChevronRight/></button><button onClick={()=>setTab('shop')}><ShoppingBag/> Sklep MCOIN <ChevronRight/></button></div></>}
 {tab==='profile'&&<><div className="profile-grid"><section className="profile-hero"><div className="eyebrow">TWOJA POSTAĆ</div>{u.minecraftUsername?<Skin nick={u.minecraftUsername}/>:<div className="no-skin"><UserRound size={60}/><p>Połącz konto Minecraft, aby zobaczyć skin.</p></div>}<h2>{u.minecraftUsername||'Niepołączona postać'}</h2><span>POZIOM {u.level} • WĘDROWIEC</span></section><section className="panel"><div className="eyebrow">STATYSTYKI</div><h2>Postęp postaci</h2>{[['Zdrowie',u.health,Heart],['Głód',u.hunger,Utensils],['Energia',u.energy,Zap],['Doświadczenie',u.experience,Activity]].map(([label,val,Icon]:any)=><div className="profile-stat" key={label}><span><Icon size={16}/>{label}</span><b>{val}{label==='Doświadczenie'?' XP':'%'}</b><div><i style={{width:Math.min(100,Number(val))+'%'}}/></div></div>)}<div className="wallet"><Coins/><div><small>PORTFEL</small><b>{u.mcoins.toLocaleString('pl-PL')} MCOIN</b></div></div></section></div><section className="panel inventory"><div className="section-title"><h3><Backpack/> Ekwipunek</h3><span>{data.inventory.length} typów przedmiotów</span></div><div className="items">{data.inventory.length?data.inventory.map(i=><div className={'item '+i.rarity} key={i.itemKey}><Package/><b>{i.itemName}</b><span>x{i.quantity}</span></div>):<p className="empty">Twój ekwipunek jest pusty. Wykonuj zadania lub odwiedź sklep.</p>}</div></section></>}
 {tab==='quests'&&<><div className="intro"><span className="eyebrow">ZDOBYWAJ NAGRODY</span><h2>Twoje zadania</h2><p>Ukończ cele i odbierz MCOIN na zakupy w sklepie.</p></div><div className="quest-list">{data.quests.map(q=><article className="quest" key={q.id}><div className="quest-icon"><Crown/></div><div className="quest-body"><h3>{q.title}</h3><p>{q.description}</p><div className="progress"><i style={{width:Math.min(100,q.progress/q.total*100)+'%'}}/></div><small>{q.progress} / {q.total}</small></div><div className="quest-action"><b><Coins size={15}/>{q.reward}</b>{q.claimed?<span className="claimed"><Check size={14}/> ODEBRANO</span>:q.done?<button className="primary" onClick={()=>claim(q)}>Odbierz</button>:<span className="in-progress">W TRAKCIE</span>}</div></article>)}</div></>}
 {tab==='shop'&&<><div className="intro"><span className="eyebrow">WYDAWAJ MCOIN</span><h2>Sklep MineStars</h2><p>Kosmetyczne dodatki i przedmioty dla Twojej postaci.</p></div><div className="shop-grid">{data.products.map(p=><article className="product" key={p.id}><div className={'product-art '+p.rarity}>{p.rarity==='legendary'?<Crown/>:p.rarity==='epic'?<Gem/>:<Shield/>}</div><span className="rarity-label">{p.rarity.toUpperCase()}</span><h3>{p.name}</h3><p>{p.description}</p><div className="product-buy"><b><Coins size={16}/>{p.price} MCOIN</b><button className="primary" disabled={u.mcoins<p.price} onClick={()=>buy(p)}>Kup</button></div></article>)}</div></>}
 {tab==='settings'&&<><div className="intro"><span className="eyebrow">KONTO I BEZPIECZEŃSTWO</span><h2>Ustawienia</h2><p>Zarządzaj kontem i połączeniem z Minecraft.</p></div><section className="panel setting"><div><b>Konto MineStars</b><span>{u.email}</span></div><span className="tag good">AKTYWNE</span></section><section className="panel setting"><div><b>Konto Minecraft</b><span>{u.minecraftUsername||'Nie połączono konta'}</span></div><button className="primary" onClick={()=>setLinkOpen(true)}>{u.minecraftUsername?'Zmień powiązanie':'Połącz konto'}</button></section><section className="panel setting"><div><b>Sesja</b><span>Wyloguj się z tego urządzenia.</span></div><button className="danger" onClick={logout}><LogOut size={16}/> Wyloguj</button></section></>}
 </div><footer>© MINESTARS • TWOJA PRZYGODA, TWOJE ZASADY</footer></main>
 {linkOpen&&<div className="modal-backdrop" onClick={()=>setLinkOpen(false)}><form className="modal" onSubmit={link} onClick={e=>e.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setLinkOpen(false)}>×</button><div className="logo-icon"><Shield/></div><h2>Połącz konto Minecraft</h2><p>Wejdź na serwer, wpisz <code>/zajmij</code> i przepisz otrzymany kod.</p><input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="KOD Z SERWERA" maxLength={32} required/><button className="primary wide" disabled={busy}>{busy?'Sprawdzanie…':'Połącz konto'}</button></form></div>}
 {toast&&<div className="toast">{toast}</div>}
 </div>;
}
export default App;
