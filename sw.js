// Service worker de Baradicto: funciona sin conexión lenta y recibe los avisos al móvil
const CACHE='baradicto-v157';
const SHELL=['./','index.html','shim.js','config.js','manifest.webmanifest','icons/icon-192.png','icons/crest.png','icons/icon-512.png','icons/apple-touch-icon.png','fonts/bc-800.woff2','fonts/bc-700.woff2','fonts/bc-600.woff2','fonts/b-400.woff2','fonts/b-500.woff2','fonts/b-600.woff2','fonts/b-700.woff2'];

self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});

self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  // La librería de Supabase (versión fija): se guarda y se sirve desde el móvil para que nunca falle al abrir
  if(u.origin===location.origin&&u.pathname.includes('/fonts/')){e.respondWith(caches.match(r.url).then(m=>m||fetch(r).then(res=>{if(res.ok){const c=res.clone();caches.open(CACHE).then(x=>x.put(r.url,c))}return res})));return}
  if(u.hostname==='cdn.jsdelivr.net'&&u.pathname.includes('@supabase/supabase-js@')){e.respondWith(caches.match(r.url).then(m=>m||fetch(r).then(res=>{if(res.ok){const c=res.clone();caches.open(CACHE).then(x=>x.put(r.url,c))}return res})));return}
  if(u.origin!==location.origin)return;
  // Primero la red (para tener siempre la última versión) y, si no hay conexión, la copia guardada
  e.respondWith(fetch(r.url,{cache:'no-cache',credentials:'same-origin'}).then(res=>{if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(r,copy))}return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||(r.mode==='navigate'?caches.match('index.html'):Response.error()))));
});

self.addEventListener('push',e=>{
  let d={};try{d=e.data?e.data.json():{}}catch(err){d={body:e.data&&e.data.text()}}
  e.waitUntil(self.registration.showNotification(d.title||'Baradicto',{
    body:d.body||'',icon:'icons/icon-192.png',badge:'icons/icon-192.png',tag:d.tag||undefined,data:{url:d.url||'./'}
  }));
});

self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const url=new URL((e.notification.data&&e.notification.data.url)||'./',self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{
    const tab=url.includes('#chat')?'chat':null;
    for(const c of cs){if(c.url.startsWith(self.registration.scope)&&'focus' in c){if(tab)c.postMessage({tab});return c.focus()}}
    return self.clients.openWindow(url);
  }));
});
