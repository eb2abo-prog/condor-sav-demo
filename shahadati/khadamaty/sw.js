/* Khadamaty SAV demo: offline app shell. Network-first for the page (always fresh when online), cache-first for static assets. */
const V='khd-v9-2';
/* the pages need a login, so only public files are stored on install; each page is stored once it has been opened */
const SHELL=['./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
const PAGES=['./index.html','./staff.html','./store.js','./qr.js'];
const forget=()=>caches.open(V).then(c=>Promise.all(PAGES.map(p=>c.delete(p))));
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('khd-')&&k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request; if(r.method!=='GET')return;
  const u=new URL(r.url);
  const root=new URL('./',self.registration.scope).pathname;
  const isApp=u.origin===location.origin&&(u.pathname===root||u.pathname===root+'index.html');
  /* pages and their scripts travel together: network-first, cached copy when offline */
  const part=u.origin!==location.origin?null:isApp?'./index.html':['staff.html','store.js','qr.js'].map(f=>u.pathname===root+f?'./'+f:null).find(Boolean);
  if(r.mode==='navigate'||(part&&part.endsWith('.js'))){
    if(!part)return; /* other pages in this repo (v8.html, shahadati/) are not handled */
    e.respondWith(fetch(r).then(res=>{if(res.ok){const c=res.clone();caches.open(V).then(x=>x.put(part,c))}else if(res.status===401||res.status===403)e.waitUntil(forget()); /* logged out: no offline copy stays */return res}).catch(()=>caches.match(part)));
    return;
  }
  if((u.origin===location.origin&&(isApp||u.pathname.startsWith(root+'icons/')||u.pathname.endsWith('manifest.webmanifest')))||/fonts\.(googleapis|gstatic)\.com|condormobile\.dz/.test(u.host)){
    e.respondWith(caches.match(r).then(hit=>hit||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const c=res.clone();caches.open(V).then(x=>x.put(r,c))}return res})));
  }
});
