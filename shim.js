/* Baradicto: conexión con Supabase, entrada con Google, grupos y avisos al móvil */
(function(){
const CFG=window.CFG||{};
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const configured=CFG.url&&!/PEGA_AQUI/.test(CFG.url)&&CFG.anon&&!/PEGA_AQUI/.test(CFG.anon);
const sb=configured&&window.supabase?window.supabase.createClient(CFG.url,CFG.anon,{auth:{persistSession:true,autoRefreshToken:true}}):null;
let session=null,started=false,profile=null,group=null,groups=[];
const LS={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};

/* ---------- datos: imita la API que usa la app ---------- */
const listeners=new Map();const timers={};
function bump(col){if(!col)return;clearTimeout(timers[col]);timers[col]=setTimeout(()=>{(listeners.get(col)||new Set()).forEach(f=>f())},120)}
function listen(col,f){if(!listeners.has(col))listeners.set(col,new Set());listeners.get(col).add(f);f();return()=>listeners.get(col).delete(f)}
function refetchAll(){listeners.forEach((set)=>set.forEach(f=>f()))}
const snap=(id,data)=>({id,exists:data!==undefined,data:()=>data,metadata:{fromCache:false,hasPendingWrites:false}});
const newId=()=>(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2)).replace(/-/g,'').slice(0,20);
function toErr(e){const m=String(e?.message||'');const code=e?.code==='42501'||/row-level security|permission/i.test(m)?'permission_denied':/not_found/.test(m)?'invalid_argument':'unavailable';const x=new Error(m||code);x.code=code;return x}
function docRef(path){
  const p=path.split('/'),col=p.slice(0,-1).join('/'),id=p[p.length-1];
  const ref={id,path,
    async get(){const{data,error}=await sb.from('docs').select('data').eq('group_id',group.id).eq('col',col).eq('id',id).maybeSingle();if(error)throw toErr(error);return snap(id,data?data.data:undefined)},
    async set(d){const{error}=await sb.from('docs').upsert({group_id:group.id,col,id,data:d,updated_at:new Date().toISOString()});if(error)throw toErr(error);bump(col)},
    async update(d){const{error}=await sb.rpc('doc_merge',{p_group:group.id,p_col:col,p_id:id,p_patch:d});if(error)throw toErr(error);bump(col)},
    async delete(){const{error}=await sb.from('docs').delete().eq('group_id',group.id).eq('col',col).eq('id',id);if(error)throw toErr(error);bump(col)},
    onSnapshot(next,onErr){return listen(col,async()=>{try{next(await ref.get())}catch(e){onErr&&onErr(e)}})},
    collection(sub){return collRef(path+'/'+sub)}};
  return ref;
}
function collRef(col,opt){
  opt=opt||{};
  const q={path:col,
    orderBy(field,dir){return collRef(col,{...opt,desc:dir==='desc'})},
    limit(n){return collRef(col,{...opt,lim:n})},
    where(){return q},
    doc(id){return docRef(col+'/'+(id||newId()))},
    async add(d){const r=docRef(col+'/'+newId());await r.set(d);return r},
    async get(){let qq=sb.from('docs').select('id,data').eq('group_id',group.id).eq('col',col).order('created_at',{ascending:!opt.desc});if(opt.lim)qq=qq.limit(opt.lim);
      const{data,error}=await qq;if(error)throw toErr(error);const docs=(data||[]).map(r=>snap(r.id,r.data));return{docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false,hasPendingWrites:false},docChanges:()=>[]}},
    onSnapshot(next,onErr){return listen(col,async()=>{try{next(await q.get())}catch(e){onErr&&onErr(e)}})}};
  return q;
}
const db={doc:docRef,collection:p=>collRef(p)};
const user={
  id:async()=>session?.user?.id||null,
  me:async()=>{const u=session?.user;const em=u?.email||'';return{id:u?.id||null,name:profile?.name||'',email:em,avatarUrl:'',color:'',isOwner:false,canEdit:true}},
  isOwner:async()=>false,canEdit:async()=>true,can:async()=>true};
const sample=async(prompt)=>{const{data,error}=await sb.functions.invoke('cronica',{body:{prompt}});if(error||!data?.text){const x=new Error('ia');x.code=error?'unavailable':'unavailable';throw x}return{text:data.text}};
window.claude={use:async name=>name==='db'?db:name==='user'?user:name==='sample'?sample:null};

/* ---------- pantalla de entrada ---------- */
const G_ICON='<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
function gate(inner){window.hideSplash?.();$('#gate').hidden=false;$('#gate').innerHTML=`<div style="width:min(420px,100%)"><img src="icons/icon-192.png" alt=""><h1>Baradicto</h1><div class="box">${inner}</div></div>`}
function showLogin(msg){
  gate(`<h2>Bienvenido</h2><p class="muted">Organiza las pachangas con tus amigos: partidos, equipos, votos y tabla.</p>
  <button class="pri" id="gGoogle" style="width:100%;margin-top:12px;display:flex;gap:10px;align-items:center;justify-content:center;background:#fff;color:#1f1f1f;border-color:#dadce0">${G_ICON} Entrar con Google</button>
  <p class="err" id="gErr">${esc(msg||'')}</p>
  <button class="sm" id="gPassBtn">Entrar con contraseña</button>
  <p class="muted" style="margin-top:8px">Al entrar aceptas la <a href="privacy.html">política de privacidad</a>.</p>`);
}
function showPass(msg){
  gate(`<h2>Entrar con contraseña</h2><p class="muted">Solo para la cuenta de revisión de Google Play.</p>
  <form id="gPass"><label for="gPE">Correo</label><input id="gPE" type="email" autocomplete="username" required><label for="gPP">Contraseña</label><input id="gPP" type="password" autocomplete="current-password" required><button class="pri">Entrar</button><p class="err" id="gErr">${esc(msg||'')}</p></form>
  <button class="sm" id="gBack">Volver</button>`);
}
function showName(msg){
  const g=(session?.user?.user_metadata?.full_name||session?.user?.user_metadata?.name||'').split(' ')[0];
  gate(`<h2>¿Cómo te llamamos?</h2><p class="muted">Es el nombre que verán tus compañeros en la carta y en la tabla. Puede ser tu mote.</p>
  <form id="gName"><label for="gN">Tu nombre</label><input id="gN" maxlength="24" required value="${esc(g)}" autocomplete="nickname"><button class="pri">Seguir</button><p class="err" id="gErr">${esc(msg||'')}</p></form>`);
}
function showGroups(msg){
  const list=groups.map(x=>`<button class="pick" data-g="${esc(x.id)}" style="width:100%;margin:4px 0;justify-content:space-between;display:flex"><span>${esc(x.name)}</span><span class="muted">${x.is_owner?'Admin':''}</span></button>`).join('');
  gate(`<h2>Hola, ${esc(profile?.name||'')}</h2>
  ${groups.length?`<p class="muted">Tus grupos:</p>${list}<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">`:'<p class="muted">Todavía no estás en ningún grupo.</p>'}
  <form id="gJoin"><label for="gJ">Unirme a un grupo</label><input id="gJ" class="code" inputmode="numeric" maxlength="7" required placeholder="000000" autocomplete="off"><button class="pri">Unirme</button></form>
  <form id="gNew" style="margin-top:14px"><label for="gG">O crea tu grupo</label><input id="gG" maxlength="40" required placeholder="Nombre del grupo"><input id="gC" maxlength="40" required placeholder="¿De qué ciudad es? (p. ej. Pamplona)" style="margin-top:8px" autocomplete="address-level2"><button>Crear grupo</button></form>
  <p class="err" id="gErr">${esc(msg||'')}</p>
  ${group?'<button class="sm" id="gClose">Volver al grupo</button>':''}<button class="sm" id="gOut">Cerrar sesión</button>`);
}
document.addEventListener('submit',async e=>{
  const f=e.target;if(!['gJoin','gPass','gName','gNew'].includes(f.id))return;e.preventDefault();e.stopImmediatePropagation();
  const btn=f.querySelector('button');btn.disabled=true;
  try{
    if(f.id==='gPass'){const{data,error}=await sb.auth.signInWithPassword({email:$('#gPE').value.trim().toLowerCase(),password:$('#gPP').value});if(error)return showPass('Correo o contraseña incorrectos.');session=data.session;afterAuth()}
    if(f.id==='gName'){const n=$('#gN').value.trim();if(!n)return;const{error}=await sb.from('profiles').upsert({user_id:session.user.id,name:n});if(error)return showName('No se pudo guardar. Inténtalo otra vez.');profile={name:n};afterAuth()}
    if(f.id==='gJoin'){const c=$('#gJ').value.replace(/\D/g,'');if(c.length!==6)return showGroups('El código tiene 6 cifras.');const{data,error}=await sb.rpc('join_group',{p_code:c});if(error||!data)return showGroups('No hay ningún grupo con ese código.');LS.set('grupo',data);afterAuth()}
    if(f.id==='gNew'){const cityQ=$('#gC').value.trim();const geo=await window.geoCity(cityQ);if(!geo)return showGroups('No encuentro esa ciudad. Prueba a escribirla de otra forma.');const{data,error}=await sb.rpc('create_group',{p_name:$('#gG').value.trim()});if(error||!data)return showGroups('No se pudo crear el grupo.');
      try{await sb.from('docs').upsert({group_id:data.id,col:'config',id:'liga',data:{city:geo.city,lat:geo.lat,lon:geo.lon},updated_at:new Date().toISOString()})}catch(e){}LS.set('grupo',data.id);afterAuth()}
  }finally{btn.disabled=false}
},true);
document.addEventListener('click',async e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.id==='gGoogle'){const{error}=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});if(error)showLogin('No se pudo abrir Google.')}
  if(t.id==='gPassBtn')showPass();
  if(t.id==='gBack')showLogin();
  if(t.id==='gClose')$('#gate').hidden=true;
  if(t.id==='gOut'){await sb.auth.signOut();location.reload()}
  if(t.classList.contains('pick')){if(group&&t.dataset.g===group.id){$('#gate').hidden=true;return}LS.set('grupo',t.dataset.g);location.reload()}
},true);

/* ---------- elegir tu ficha al entrar en un grupo (solo una vez) ---------- */
const normN=x=>String(x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
async function ensurePlayer(g){
  const{data,error}=await sb.from('docs').select('id,data').eq('group_id',g.id).eq('col','players');if(error)throw error;
  const uid=session.user.id;if((data||[]).some(r=>r.data?.uid===uid))return true;
  const free=(data||[]).filter(r=>!r.data?.uid).map(r=>({id:r.id,name:r.data?.name||'',photo:r.data?.photo||'',tier:r.data?.look?.tier||''}));
  if(!free.length){const{error:e2}=await sb.rpc('create_my_player',{g:g.id,n:profile?.name||''});if(e2)throw e2;return true}
  const me=normN(profile?.name);free.sort((a,b)=>(normN(b.name)===me)-(normN(a.name)===me)||a.name.localeCompare(b.name));
  showPick(g,free);return false}
function showPick(g,free,msg){
  const ok=p=>typeof p==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p);
  const tierCls=t=>({gold:'',silver:'silver',bronze:'bronze',motm:'motm',dead:'dead'})[t]??'silver';
  const card=x=>`<button type="button" class="fut pickp ${tierCls(x.tier)}" data-p="${esc(x.id)}" data-n="${esc(x.name)}" aria-label="Soy ${esc(x.name)}"><div class="sh"></div><div class="rt"><div class="ovr na">—</div><div class="lb">MEDIA</div></div><div class="av">${ok(x.photo)?`<img src="${x.photo}" alt="">`:`<span class="ini">${esc((x.name||'?').trim().charAt(0).toUpperCase())}</span>`}</div><div class="nm">${esc(x.name)}</div><span class="pkok">Toca otra vez para confirmar</span></button>`;
  gate(`<h2>Elige tu jugador</h2><p class="muted">Si el administrador ya te había creado, busca tu carta y tócala dos veces para confirmar. Solo se elige ahora: después no se puede cambiar.</p>
  <div id="pkList" class="cards pkcards">${free.map(card).join('')}</div>
  <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
  <form id="gMine"><h3 style="margin:0 0 4px">¿No estás aquí?</h3><p class="muted" style="margin:0 0 10px">Crea ahora tu perfil: escribe tu nombre y entra al grupo.</p><label for="gMN">Tu nombre</label><input id="gMN" maxlength="24" required value="${esc(profile?.name||'')}"><button class="pri" style="margin-top:8px;width:100%">Crear mi perfil</button></form>
  <p class="err" id="gErr">${esc(msg||'')}</p><button class="sm" id="gBackG">Volver</button>`);
  pickCtx={g,free}}
let pickCtx=null;
document.addEventListener('click',async e=>{const t=e.target.closest('button');if(!t||!pickCtx)return;
  if(t.id==='gBackG'){pickCtx=null;group=null;return showGroups()}
  if(!t.classList.contains('pickp'))return;
  if(t.dataset.sure!=='1'){document.querySelectorAll('.pickp').forEach(b=>{b.dataset.sure='';b.classList.remove('sel')});t.dataset.sure='1';t.classList.add('sel');return}
  t.disabled=true;const{data,error}=await sb.rpc('claim_player',{g:pickCtx.g.id,p:t.dataset.p});
  if(error||!data)return showPick(pickCtx.g,pickCtx.free.filter(x=>x.id!==t.dataset.p),'Esa ficha ya la ha cogido otra persona.');
  pickCtx=null;afterAuth()},true);
document.addEventListener('submit',async e=>{if(e.target.id!=='gMine')return;e.preventDefault();e.stopImmediatePropagation();const n=$('#gMN').value.trim();if(!n||!pickCtx)return;
  if(pickCtx.free.some(x=>normN(x.name)===normN(n)))return showPick(pickCtx.g,pickCtx.free,'Ya hay una ficha con ese nombre. Si eres tú, tócala arriba; si no, pon otro nombre o mote.');
  const{error}=await sb.rpc('create_my_player',{g:pickCtx.g.id,n});if(error)return showPick(pickCtx.g,pickCtx.free,'No se pudo crear. Inténtalo otra vez.');pickCtx=null;afterAuth()},true);

async function loadGroups(){const{data,error}=await sb.rpc('my_groups');if(error)throw error;groups=data||[]}
async function afterAuth(){
  try{
    if(!profile){const{data}=await sb.from('profiles').select('name,prefs').eq('user_id',session.user.id).maybeSingle();profile=data}
    if(!profile)return showName();
    await loadGroups();
  }catch(e){return showLogin('No se puede conectar. Revisa tu conexión.')}
  const want=LS.get('grupo');const g=groups.find(x=>x.id===want)||(groups.length===1?groups[0]:null);
  if(!g)return showGroups();
  if(started){if(g.id!==group.id){LS.set('grupo',g.id);location.reload()}else $('#gate').hidden=true;return}
  group=g;LS.set('grupo',g.id);
  try{if(!(await ensurePlayer(g)))return}catch(e){return showLogin('No se puede conectar. Revisa tu conexión.')}
  window.GRP={id:g.id,name:g.name,code:g.code,isOwner:!!g.is_owner};
  {const ps=pushState();if((ps==='default'||ps==='ios')&&!LS.get('pushAsked')){await askPush(ps);}}
  $('#gate').hidden=true;
  started=true;
  sb.channel('docs-'+g.id).on('postgres_changes',{event:'*',schema:'public',table:'docs',filter:'group_id=eq.'+g.id},pl=>bump((pl.new&&pl.new.col)||(pl.old&&pl.old.col))).subscribe();
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refetchAll()});
  pushBar();
  startApp();
}

/* ---------- cuenta ---------- */
function acct(){
  let el=$('#acct');if(!el){el=document.createElement('div');el.id='acct';$('main').after(el)}
  el.innerHTML=`<div>Has entrado como ${esc(session?.user?.email||'')}</div><button class="sm" id="aGroups">Mis grupos</button>${group.is_owner?'':'<button class="sm" id="aLeave">Salir de este grupo</button>'}<button class="sm" id="aOut">Cerrar sesión</button><button class="sm" id="aDel">Borrar mi cuenta</button> · <a href="privacy.html">Privacidad</a>`;
  $('#aGroups').onclick=()=>showGroups();
  if($('#aLeave'))$('#aLeave').onclick=async ev=>{const b=ev.currentTarget;if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='¿Seguro? Toca otra vez para salir';return}await sb.rpc('leave_group',{g:group.id});LS.set('grupo','');location.reload()};
  $('#aOut').onclick=async()=>{await sb.auth.signOut();location.reload()};
  $('#aDel').onclick=async ev=>{const b=ev.currentTarget;if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='¿Seguro? Se borra tu cuenta y tu foto. Toca otra vez';b.style.color='var(--bad)';return}
    const{error}=await sb.rpc('delete_my_account');if(error){b.textContent='No se pudo borrar. Inténtalo más tarde';return}await sb.auth.signOut();location.reload()};
}

/* ---------- avisos al móvil ---------- */
const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function b64(s){const p='='.repeat((4-s.length%4)%4);const r=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from([...r].map(c=>c.charCodeAt(0)))}
async function saveSub(sub){const j=sub.toJSON();await sb.from('push_subs').upsert({endpoint:j.endpoint,user_id:session.user.id,sub:j})}
async function subscribe(){
  const perm=await Notification.requestPermission();if(perm!=='granted')return false;
  const reg=await navigator.serviceWorker.ready;
  const sub=(await reg.pushManager.getSubscription())||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(CFG.vapid)});
  await saveSub(sub);return true;
}
async function pushBar(){
  let el=$('#pushBar');if(!el){el=document.createElement('div');el.id='pushBar';el.className='wrap';el.style.paddingTop='14px';$('main').before(el)}
  const dismissed=(()=>{try{return localStorage.getItem('pushDismiss')==='1'}catch(e){return false}})();
  const hide=()=>{el.innerHTML='';try{localStorage.setItem('pushDismiss','1')}catch(e){}};
  if(!('serviceWorker' in navigator)||!CFG.vapid)return;
  if(isIOS&&!standalone){if(!dismissed){el.innerHTML=`<div class="notice">Para recibir avisos en el iPhone: toca Compartir, luego «Añadir a pantalla de inicio», y abre Baradicto desde el icono. <button class="sm" id="pX">Vale</button></div>`;$('#pX').onclick=hide}return}
  if(!('PushManager' in window)||!('Notification' in window))return;
  if(Notification.permission==='granted'){try{const reg=await navigator.serviceWorker.ready;const s=await reg.pushManager.getSubscription();if(s)await saveSub(s);else await subscribe()}catch(e){}return}
  if(Notification.permission==='denied'||dismissed)return;
  el.innerHTML=`<div class="notice row" style="justify-content:space-between"><span>Activa los avisos para enterarte de pachangas, equipos y puntuaciones aunque tengas la app cerrada.</span><span class="row"><button class="sm pri" id="pOn">Activar avisos</button><button class="sm" id="pX">Ahora no</button></span></div>`;
  $('#pOn').onclick=async()=>{try{if(await subscribe()){el.innerHTML='<div class="notice">¡Listo! Te llegarán los avisos al móvil.</div>';setTimeout(()=>el.innerHTML='',3000)}else el.innerHTML=''}catch(e){el.innerHTML='<div class="notice">No se pudieron activar los avisos en este móvil.</div>'}};
  $('#pX').onclick=hide;
}

/* ---------- arranque ---------- */
function askPush(ps){return new Promise(res=>{
  const done=()=>{LS.set('pushAsked','1');res()};
  gate(ps==='ios'?`<h2>🔔 Activa las notificaciones</h2><p class="muted">Para que te avisen de partidos, equipos y votaciones, en iPhone hay que abrir Baradicto desde la pantalla de inicio:</p><ol style="padding-left:20px;line-height:1.6"><li>En Safari, toca <b>Compartir</b></li><li>Elige <b>Añadir a pantalla de inicio</b></li><li>Abre Baradicto desde el icono y actívalas</li></ol><button class="pri" id="pkOk" style="width:100%">Entendido</button>`
    :`<h2>🔔 Activa las notificaciones</h2><p class="muted">Te avisaremos cuando se cree un partido, cuando falte gente, cuando se hagan los equipos y cuando toque votar. Puedes elegir cuáles en tu perfil.</p><button class="pri" id="pkOn" style="width:100%">Activar notificaciones</button><button class="sm" id="pkNo" style="width:100%;margin-top:8px">Ahora no</button><p class="err" id="pkErr"></p>`);
  const on=$('#pkOn'),no=$('#pkNo'),ok=$('#pkOk');
  if(ok)ok.onclick=done;if(no)no.onclick=done;
  if(on)on.onclick=async()=>{on.disabled=true;on.textContent='Activando…';let r=false;try{r=await subscribe()}catch(e){}
    if(r||Notification.permission!=='default')return done();on.disabled=false;on.textContent='Activar notificaciones';$('#pkErr').textContent='No se han podido activar. Puedes hacerlo luego desde tu perfil.'};
})}
function pushState(){if(!('serviceWorker' in navigator)||!CFG.vapid)return'none';if(isIOS&&!standalone)return'ios';if(!('PushManager' in window)||!('Notification' in window))return'none';return Notification.permission}
window.geoCity=async q=>{if(!q)return null;try{const r=await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=es&format=json&name='+encodeURIComponent(q));const j=await r.json();const x=j.results&&j.results[0];return x?{city:x.name+(x.admin1&&x.admin1!==x.name?', '+x.admin1:''),lat:+x.latitude.toFixed(4),lon:+x.longitude.toFixed(4)}:null}catch(e){return null}};
let presCh=null;
window.Shim={groups:()=>showGroups(),
  avatarAll:async av=>{try{const uid=session?.user?.id;if(!uid)return;for(const g of groups){if(g.id===group?.id)continue;const{data}=await sb.from('docs').select('id').eq('group_id',g.id).eq('col','players').eq('data->>uid',uid);for(const r of data||[])await sb.rpc('doc_merge',{p_group:g.id,p_col:'players',p_id:r.id,p_patch:{avatar:av}})}}catch(e){}},
  myGroups:()=>groups.map(x=>({id:x.id,name:x.name,code:x.code,owner:!!x.is_owner,cur:x.id===group?.id})),
  switchGroup:id=>{if(!groups.some(x=>x.id===id))return;LS.set('grupo',id);location.reload()},
  groupPlayers:async gid=>{const{data,error}=await sb.from('docs').select('id,name:data->>name,uid:data->>uid,seen:data->>seen').eq('group_id',gid).eq('col','players');if(error)return null;return data||[]},
  presence:(pid,cb)=>{if(!sb||!group||!session)return;try{presCh&&sb.removeChannel(presCh)}catch(e){}
    presCh=sb.channel('online-'+group.id,{config:{presence:{key:session.user.id}}});
    const upd=()=>{const st=presCh.presenceState();const ids=new Set();for(const k in st)for(const m of st[k])if(m.pid)ids.add(m.pid);cb([...ids])};
    presCh.on('presence',{event:'sync'},upd).on('presence',{event:'join'},upd).on('presence',{event:'leave'},upd).on('broadcast',{event:'typing'},m=>{try{window.Shim._onTyping&&window.Shim._onTyping(m.payload||{})}catch(e){}})
      .subscribe(async status=>{if(status==='SUBSCRIBED')await presCh.track({pid,at:Date.now()})});
    document.addEventListener('visibilitychange',async()=>{try{if(document.visibilityState==='visible')await presCh.track({pid,at:Date.now()});else await presCh.untrack()}catch(e){}})},
  typing:pid=>{try{presCh&&presCh.send({type:'broadcast',event:'typing',payload:{pid,at:Date.now()}})}catch(e){}},
  onTyping:cb=>{window.Shim._onTyping=cb},
  info:()=>({email:session?.user?.email||'',push:pushState(),off:profile?.prefs?.off||[]}),
  upload:async(blob,ext)=>{const path=group.id+'/'+newId()+'.'+ext;const{error}=await sb.storage.from('chat').upload(path,blob,{contentType:blob.type||undefined,upsert:false});if(error)throw error;return path},
  signUrls:async paths=>{if(!paths.length)return{};const{data,error}=await sb.storage.from('chat').createSignedUrls(paths,60*60*6);if(error)return{};const o={};(data||[]).forEach(x=>{if(x.signedUrl)o[x.path]=x.signedUrl});return o},
  setPrefs:async off=>{profile={...profile,prefs:{...(profile?.prefs||{}),off}};try{await sb.from('profiles').update({prefs:profile.prefs}).eq('user_id',session.user.id)}catch(e){}},
  enablePush:async()=>{try{const ok=await subscribe();const el=$('#pushBar');if(ok&&el)el.innerHTML='';return ok}catch(e){return false}},
  rename:async n=>{try{await sb.from('profiles').update({name:n}).eq('user_id',session.user.id);profile={...profile,name:n}}catch(e){}},
  removeMember:async(uid,pid)=>{const{error}=await sb.rpc('remove_member',{g:group.id,u:uid,p:pid});return !error},
  logout:async()=>{await sb.auth.signOut();location.reload()},
  leave:async()=>{await sb.rpc('leave_group',{g:group.id});LS.set('grupo','');location.reload()},
  deleteAccount:async()=>{const{error}=await sb.rpc('delete_my_account');if(error)return false;await sb.auth.signOut();location.reload()},
  boot:async()=>{
  if('serviceWorker' in navigator){const had=!!navigator.serviceWorker.controller;let rl=false;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!rl){rl=true;location.reload()}});
    navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(reg=>{reg.update().catch(()=>{});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reg.update().catch(()=>{})})}).catch(()=>{})}
  if(!sb){let n=0;try{n=+sessionStorage.getItem('rl')||0}catch(e){}
    if(n<2){try{sessionStorage.setItem('rl',n+1)}catch(e){}setTimeout(()=>location.reload(),n?1500:300);return}
    try{sessionStorage.setItem('rl',0)}catch(e){}
    gate(`<h2>No se ha podido cargar</h2><p class="muted">Parece un problema de conexión. Comprueba que tienes internet y vuelve a intentarlo.</p><button class="pri" onclick="location.reload()">Reintentar</button>`);return}
  try{sessionStorage.setItem('rl',0)}catch(e){}
  const{data}=await sb.auth.getSession();session=data.session;
  sb.auth.onAuthStateChange((_e,s)=>{session=s});
  if(session)afterAuth();else showLogin();
}};
})();
