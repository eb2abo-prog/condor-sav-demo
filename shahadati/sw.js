// Offline support for «كوندور أكاديمي ملتي ميديا»: the page and its pictures are cached so lessons and the tech library
// open in the shop even with a weak connection. The page itself is network-first, so updates arrive
// as soon as the device is online; the API and other sites are never cached.
const V='shahadati-v11.3';
const SHELL=['./','index.html','manifest.json','i18n/fr.js','i18n/en.js','brand/apple-touch-icon.png','brand/c-dark.png','brand/c-light.png','brand/favicon.png','brand/icon-192.png','brand/icon-512.png','brand/logo-dark.png','brand/logo-light.png','brand/maktabati.svg','brand/khadamaty.svg','brand/ph1.webp','brand/ph2.webp','brand/ph3.webp','catalog/80air-1.webp','catalog/80air-2.webp','catalog/80lite-1.webp','catalog/80lite-2.webp','catalog/80lite-3.webp','catalog/80pro-1.webp','catalog/a5.webp','catalog/gt70.webp','catalog/gt80pro-1.webp','catalog/mate70.webp','catalog/nova70.webp','catalog/nova70i.webp','catalog/nova70pro.webp','catalog/nova70s.webp','catalog/nova70se.webp','catalog/nova80-1.webp','catalog/nova80a-1.webp','catalog/nova80i-1.webp','catalog/nova80pro-1.webp','catalog/pad10.webp'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('shahadati-')&&k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!=='GET')return;
  const fonts=/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if(u.origin!==location.origin&&!fonts)return;
  if(u.pathname.startsWith(new URL('khadamaty',self.registration.scope).pathname))return; /* the after-sales demo has its own service worker */
  if(u.pathname.includes('/api/')||u.pathname.includes('/videos/'))return;
  if(u.pathname.startsWith(new URL('maktabati',self.registration.scope).pathname)){ /* the reading library: network first, its own cached copy offline */
    e.respondWith(fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r,{ignoreSearch:true})));
    return;
  }
  if(r.mode==='navigate'||u.pathname.endsWith('/')||u.pathname.endsWith('.html')){
    e.respondWith(fetch(r).then(res=>{const cp=res.clone();caches.open(V).then(c=>c.put('./',cp));return res}).catch(()=>caches.match('./').then(m=>m||caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(r).then(m=>m||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res})));
});
