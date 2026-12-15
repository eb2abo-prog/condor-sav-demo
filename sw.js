/* Khadamaty SAV demo: offline app shell. Network-first for the page (always fresh when online), cache-first for static assets. */
const V='khd-v8-1';
const SHELL=['./','./index.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('khd-')&&k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request; if(r.method!=='GET')return;
  const u=new URL(r.url);
  const root=new URL('./',self.registration.scope).pathname;
  const isApp=u.origin===location.origin&&(u.pathname===root||u.pathname===root+'index.html');
  if(r.mode==='navigate'){
    if(!isApp)return; /* other pages in this repo (v6.html, shahadati/) are not handled */
    e.respondWith(fetch(r).then(res=>{const c=res.clone();caches.open(V).then(x=>x.put('./index.html',c));return res}).catch(()=>caches.match('./index.html')));
    return;
  }
  if((u.origin===location.origin&&(isApp||u.pathname.startsWith(root+'icons/')||u.pathname.endsWith('manifest.webmanifest')))||/fonts\.(googleapis|gstatic)\.com|condormobile\.dz/.test(u.host)){
    e.respondWith(caches.match(r).then(hit=>hit||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const c=res.clone();caches.open(V).then(x=>x.put(r,c))}return res})));
  }
});
