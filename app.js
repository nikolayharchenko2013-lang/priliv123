'use strict';
const $=s=>document.querySelector(s),ls={get:(k,d)=>{try{return JSON.parse(localStorage[k])}catch{return d}},set:(k,v)=>localStorage[k]=JSON.stringify(v)};
const REDIRECT=location.origin+location.pathname.replace(/index\.html$/,'');
const SCOPES='streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state user-library-read user-library-modify user-top-read user-read-recently-played playlist-read-private playlist-read-collaborative';
let tok=ls.get('tok'),player,device,cur,state={},tab='home',render=0;
const el=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n};
const toast=m=>{const t=$('#toast');t.textContent=m;t.className='on';clearTimeout(toast.t);toast.t=setTimeout(()=>t.className='',4000)};
const guard=f=>async(...a)=>{try{await f(...a)}catch(e){toast(e.message)}};
const btn=(text,fn)=>el('button',{className:'btn',textContent:text,onclick:guard(fn)});

async function login(){
 const id=ls.get('cid');if(!id)throw Error('Сначала вставьте Client ID');
 const v=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(64)))).replace(/[+/=]/g,'').slice(0,64);
 const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));
 const c=btoa(String.fromCharCode(...new Uint8Array(h))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
 const st=crypto.randomUUID();ls.set('pkce',{v,st});
 location.href='https://accounts.spotify.com/authorize?'+new URLSearchParams({client_id:id,response_type:'code',redirect_uri:REDIRECT,scope:SCOPES,code_challenge_method:'S256',code_challenge:c,state:st});
}
async function token(body){
 const r=await fetch('https://accounts.spotify.com/api/token',{method:'POST',body:new URLSearchParams({client_id:ls.get('cid'),...body})});
 const j=await r.json();
 if(!r.ok){if(j.error==='invalid_grant'){tok=null;delete localStorage.tok}throw Error('Вход не удался: '+(j.error_description||j.error))}
 tok={a:j.access_token,r:j.refresh_token||tok?.r,exp:Date.now()+(j.expires_in-60)*1000};ls.set('tok',tok);
}
let refreshing;
async function access(){
 if(!tok)throw Error('Подключите Spotify');
 if(Date.now()>tok.exp)await(refreshing||=token({grant_type:'refresh_token',refresh_token:tok.r}).finally(()=>refreshing=null));
 return tok.a;
}
async function api(path,method='GET',body){
 const r=await fetch('https://api.spotify.com/v1'+path,{method,headers:{Authorization:'Bearer '+await access(),...(body&&{'Content-Type':'application/json'})},body:body&&JSON.stringify(body)});
 const text=await r.text();let j=null;try{j=JSON.parse(text)}catch{}
 if(!r.ok)throw Error(r.status===429?'Лимит запросов Spotify, подождите':r.status===404&&path.includes('/player')?'Откройте Spotify, включите любой трек и повторите':`Spotify ${r.status}: ${j?.error?.message||'ошибка'}`);
 return j;
}

const art=t=>t.album?.images?.[0]?.url||'icon-180.png',names=t=>t.artists?.map(a=>a.name).join(', ')||'';
const list=tracks=>{const box=el('div');tracks.forEach((t,i)=>box.append(el('button',{className:'tr',onclick:guard(()=>play(tracks,i))},el('img',{src:art(t),loading:'lazy',alt:''}),el('div',{className:'t'},el('b',{textContent:t.name}),el('span',{textContent:names(t)})))));return box};
const clean=a=>a.map(x=>x?.item||x?.track||x).filter(t=>t?.uri?.startsWith('spotify:track:'));

async function play(tracks,i){
 player?.activateElement();
 const q=device?'?device_id='+device:'';
 await api('/me/player/play'+q,'PUT',{uris:tracks.slice(i,i+100).map(t=>t.uri)});
 show(tracks[i],false,0,tracks[i].duration_ms);setTimeout(guard(sync),800);
}
let pos=0,dur=1,stamp=0,seeking=false;
const fmt=ms=>`${ms/60000|0}:${String(ms/1000%60|0).padStart(2,'0')}`;
function show(t,paused,p,d){
 if(!t)return;const changed=cur?.uri!==t.uri;cur=t;state.paused=paused;pos=p;dur=d||1;stamp=Date.now();
 $('#mini').hidden=false;document.body.classList.toggle('playing',!paused);
 document.querySelectorAll('[data-a=toggle]').forEach(b=>b.textContent=paused?'▶':'⏸︎');
 if(changed){$('#mini img').src=$('#art').src=art(t);$('#mini b').textContent=$('#full h2').textContent=t.name;$('#mini span').textContent=$('#full p').textContent=names(t);$('#ext').href='https://open.spotify.com/track/'+(t.linked_from?.id||t.id);liked()}
 tick();
}
function tick(){if(document.hidden||!cur)return;const p=Math.min(dur,pos+(state.paused?0:Date.now()-stamp));if(!seeking)$('#seek').value=p/dur*1000;const s=$('.times').children;s[0].textContent=fmt(p);s[1].textContent=fmt(dur)}
setInterval(tick,500);
async function sync(){if(!tok)return;const s=await api('/me/player');if(!s?.item)return;state.shuffle=s.shuffle_state;state.repeat=s.repeat_state;show(s.item,!s.is_playing,s.progress_ms,s.item.duration_ms);modes()}
const modes=()=>{$('[data-a=shuffle]').classList.toggle('on',!!state.shuffle);$('[data-a=repeat]').classList.toggle('on',!!state.repeat&&state.repeat!=='off')};
setInterval(()=>{if(!document.hidden&&cur)sync().catch(()=>{})},8000);
async function liked(){const uri=cur.uri;try{const[v]=await api('/me/library/contains?uris='+encodeURIComponent(uri));if(cur.uri===uri){state.liked=v;$('[data-a=like]').textContent=v?'♥ В избранном':'♡ В избранное'}}catch(e){toast(e.message)}}

const act={
 toggle:async()=>{player?.activateElement();await api('/me/player/'+(state.paused?'play':'pause'),'PUT')},
 next:()=>api('/me/player/next','POST'),prev:()=>api('/me/player/previous','POST'),
 shuffle:()=>api('/me/player/shuffle?state='+!state.shuffle,'PUT'),
 repeat:()=>api('/me/player/repeat?state='+({off:'context',context:'track'}[state.repeat||'off']||'off'),'PUT'),
 like:async()=>{await api('/me/library?uris='+encodeURIComponent(cur.uri),state.liked?'DELETE':'PUT');await liked()}
};
const full=$('#full');
document.addEventListener('click',guard(async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.tab)return go(b.dataset.tab);const a=b.dataset.a;if(a==='close')full.classList.remove('open');else if(a){await act[a]();if(a!=='like')setTimeout(guard(sync),500)}}));
$('#seek').oninput=()=>seeking=true;
$('#seek').onchange=guard(async e=>{const ms=Math.round(e.target.value/1000*dur);try{await api('/me/player/seek?position_ms='+ms,'PUT');pos=ms;stamp=Date.now()}finally{seeking=false}});
function gesture(node,move,end){let x,y,id=null;
 node.onpointerdown=e=>{if(e.target.closest('button,input,a'))return;id=e.pointerId;x=e.clientX;y=e.clientY;node.setPointerCapture(id)};
 node.onpointermove=e=>{if(e.pointerId===id)move(e.clientY-y)};
 node.onpointerup=node.onpointercancel=e=>{if(e.pointerId!==id)return;id=null;end(e.clientX-x,e.clientY-y)};}
gesture(full,dy=>{full.classList.add('drag');full.style.transform=`translate3d(0,${Math.max(0,dy)}px,0)`},(dx,dy)=>{full.classList.remove('drag');full.style.transform='';if(dy>110)full.classList.remove('open')});
gesture($('#mini'),()=>{},guard(async(dx,dy)=>{if(Math.abs(dx)>60){await act[dx<0?'next':'prev']();setTimeout(guard(sync),500)}else if(dy<20)full.classList.add('open')}));

async function go(name){
 tab=name;const my=++render,page=el('div',{className:'page'});
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===name));
 $('#view').replaceChildren(page);$('#view').scrollTop=0;
 const h=t=>page.append(el('h2',{textContent:t})),add=(...n)=>{if(my===render)page.append(...n)};
 page.append(el('h1',{textContent:{home:'Прилив',search:'Поиск',library:'Медиатека',cloud:'SoundCloud'}[name]}));
 try{
  if(name==='cloud')return cloud(page);
  if(!tok){
   const input=el('input',{className:'field',placeholder:'Spotify Client ID',value:ls.get('cid','')});
   add(el('p',{textContent:'Создайте приложение на developer.spotify.com и добавьте в него Redirect URI:'}),el('p',{textContent:REDIRECT}),input,btn('Подключить Spotify',()=>{ls.set('cid',input.value.trim());return login()}));return;
  }
  if(name==='home'){
   const mix=el('div');
   add(btn('Собрать умный микс',()=>smart(mix)),mix);
   for(const[title,path]of[['Ваши любимые за месяц','/me/top/tracks?time_range=short_term&limit=20'],['Проверено временем','/me/top/tracks?time_range=long_term&limit=20'],['Недавно играло','/me/player/recently-played?limit=20']]){
    const d=await api(path);if(my!==render)return;h(title);add(d.items.length?list(clean(d.items)):el('small',{textContent:'Spotify пока не накопил историю'}));
   }
  }
  if(name==='search'){
   const input=el('input',{className:'field',type:'search',placeholder:'Трек или исполнитель'}),out=el('div');let timer,n=0;
   const find=guard(async(off=0)=>{const q=input.value.trim(),k=++n;if(!off)out.replaceChildren();if(!q)return;
    const{tracks}=await api(`/search?type=track&limit=10&offset=${off}&q=${encodeURIComponent(q)}`);if(k!==n)return;
    out.append(list(tracks.items.filter(Boolean)));if(!tracks.items.length&&!off)out.append('Ничего не найдено. Измените запрос.');
    if(tracks.next){const more=btn('Показать ещё',()=>{more.remove();find(off+10)});out.append(more)}});
   input.oninput=()=>{clearTimeout(timer);timer=setTimeout(find,400)};add(input,out);
  }
  if(name==='library'){
   const out=el('div'),input=el('input',{className:'field',placeholder:'Ссылка на ваш плейлист Spotify'});
   add(input,btn('Импортировать',async()=>{const id=input.value.match(/playlist[/:]([A-Za-z0-9]+)/)?.[1];if(!id)throw Error('Это не ссылка на плейлист');const p=await api('/playlists/'+id);ls.set('imp',[{id,name:p.name},...ls.get('imp',[]).filter(x=>x.id!==id)]);await openList(out,p.name,`/playlists/${id}/items`)}),
    btn('Избранное',()=>openList(out,'Избранное','/me/tracks')),btn('Выйти',()=>{delete localStorage.tok;location.reload()}),out);
   const mine=(await api('/me/playlists?limit=50')).items.filter(Boolean);if(my!==render)return;
   const all=new Map([...ls.get('imp',[]),...mine].map(p=>[p.id,p]));h('Плейлисты');
   all.forEach(p=>add(el('button',{className:'tr',onclick:guard(()=>openList(out,p.name,`/playlists/${p.id}/items`))},el('i'),el('div',{className:'t'},el('b',{textContent:p.name})))));
  }
 }catch(e){add(el('p',{textContent:e.message}),btn('Повторить',()=>go(tab)))}
}
async function openList(out,title,path,offset=0){
 const d=await api(`${path}?limit=50&offset=${offset}`);
 if(!offset)out.replaceChildren(el('h2',{textContent:title}));
 out.append(list(clean(d.items)));
 if(d.next){const more=btn('Загрузить ещё',async()=>{await openList(out,title,path,offset+50);more.remove()});out.append(more)}
 if(!offset)out.scrollIntoView({behavior:'smooth'});
}
// Recommendations: tracks by your top artists that are not already in your top or favorites
async function smart(out){
 out.textContent='Подбираю…';
 const[artists,top]=await Promise.all([api('/me/top/artists?limit=20'),api('/me/top/tracks?limit=50')]);
 if(!artists.items.length){out.textContent='Мало истории: послушайте что-нибудь в Spotify.';return}
 const seeds=artists.items.sort(()=>Math.random()-.5).slice(0,6),known=new Set(top.items.map(t=>t.uri));
 const found=await Promise.all(seeds.map(a=>api(`/search?type=track&limit=10&offset=${Math.random()*3|0}0&q=${encodeURIComponent(`artist:"${a.name}"`)}`)));
 let tracks=[...new Map(found.flatMap(f=>f.tracks.items).filter(t=>t&&!known.has(t.uri)).map(t=>[t.uri,t])).values()];
 if(tracks.length){const has=await api('/me/library/contains?uris='+encodeURIComponent(tracks.slice(0,40).map(t=>t.uri)));tracks=tracks.slice(0,40).filter((t,i)=>!has[i])}
 out.replaceChildren(el('small',{textContent:'По исполнителям: '+seeds.map(a=>a.name).join(', ')}),list(tracks.sort(()=>Math.random()-.5)));
}
function cloud(page){
 const input=el('input',{className:'field',placeholder:'Ссылка на трек или плейлист SoundCloud'}),box=el('div'),saved=el('div');
 const open=guard(async url=>{if(!/^https:\/\/(\w+\.)?soundcloud\.com\//.test(url))throw Error('Нужна ссылка вида https://soundcloud.com/…');
  if(tok&&cur&&!state.paused)await act.toggle().catch(()=>{});
  box.replaceChildren(el('iframe',{height:420,allow:'autoplay',title:'Плеер SoundCloud',src:'https://w.soundcloud.com/player/?visual=false&url='+encodeURIComponent(url)}))});
 const draw=()=>saved.replaceChildren(...ls.get('sc',[]).map(u=>el('div',{className:'tr'},el('button',{className:'t',onclick:()=>open(u)},el('b',{textContent:decodeURIComponent(u.split('?')[0].split('.com/')[1]||u)})),el('button',{textContent:'✕',ariaLabel:'Удалить',onclick:()=>{ls.set('sc',ls.get('sc',[]).filter(x=>x!==u));draw()}}))));
 page.append(input,btn('Открыть',()=>open(input.value.trim())),btn('Сохранить',()=>{const u=input.value.trim();if(!u.includes('soundcloud.com/'))throw Error('Вставьте ссылку SoundCloud');ls.set('sc',[u,...ls.get('sc',[]).filter(x=>x!==u)]);draw()}),box,saved);draw();
}
window.onSpotifyWebPlaybackSDKReady=()=>{
 player=new Spotify.Player({name:'Прилив',getOAuthToken:cb=>access().then(cb).catch(e=>toast(e.message))});
 player.addListener('ready',e=>device=e.device_id);player.addListener('not_ready',()=>device=null);
 player.addListener('player_state_changed',s=>{if(!s)return;state.shuffle=s.shuffle;state.repeat=['off','context','track'][s.repeat_mode];show(s.track_window.current_track,s.paused,s.position,s.duration);modes()});
 for(const ev of['initialization_error','account_error','authentication_error','playback_error'])player.addListener(ev,()=>{device=null;toast('Плеер в браузере недоступен. Звук пойдёт через приложение Spotify.')});
 player.connect();
};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&cur)sync().catch(()=>{})});
(async()=>{
 const q=new URLSearchParams(location.search),p=ls.get('pkce');
 if(q.has('code')||q.has('error')){history.replaceState(null,'',REDIRECT);
  if(q.get('code')&&p&&q.get('state')===p.st)await guard(token)({grant_type:'authorization_code',code:q.get('code'),redirect_uri:REDIRECT,code_verifier:p.v});else toast('Вход отменён')}
 if(tok){document.body.append(el('script',{src:'https://sdk.scdn.co/spotify-player.js'}));sync().catch(()=>{})}
 go('home');
 navigator.serviceWorker?.register('sw.js');
})();
