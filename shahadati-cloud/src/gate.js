// خدماتي (/khadamaty/) is open only to supervisors, managers and the main admin.
// The check runs here, before the page leaves the server. The academy keeps its token in localStorage, which a page
// request cannot carry, so POST /khadamaty/session copies it into an HttpOnly cookie limited to /khadamaty.
// It is the same session: logging out, a password reset or a suspension closes خدماتي too.

const COOKIE = 'khd', DIR = '/khadamaty', DAYS = 30;
const PUBLIC = /^\/khadamaty\/(sw\.js|manifest\.webmanifest|icons\/[a-z0-9-]+\.png)$/; // needed before login; no content in them
export const mayEnter = u => !!u && (u.role === 'admin' || u.role === 'manager' || u.kind === 'supervisor');

// GitHub Pages decodes %xx and collapses slashes, so compare the path the way it will read it.
export function isGated(pathname) {
  if (PUBLIC.test(pathname)) return false;
  let p = pathname; try { p = decodeURIComponent(p); } catch (e) {}
  return p.split(/[/\\]+/).some(s => s.toLowerCase() === 'khadamaty');
}

const PRIVATE = { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };
const reply = (status, data, extra) => new Response(JSON.stringify(data), { status, headers: { ...PRIVATE, 'Content-Type': 'application/json; charset=utf-8', ...extra } });

// whois(token) -> user or null; next() -> the page itself
export async function gate(req, u, whois, next) {
  if (u.pathname === DIR) return new Response(null, { status: 302, headers: { ...PRIVATE, Location: DIR + '/' + u.search } });
  if (u.pathname === DIR + '/session') {
    if (req.method !== 'POST') return reply(405, { error: 'method' });
    const m = /^Bearer\s+([\w-]{20,100})$/.exec(req.headers.get('Authorization') || '');
    const user = m && await whois(m[1]);
    if (!user) return reply(401, { error: 'login_required' });
    if (!mayEnter(user)) return reply(403, { error: 'forbidden' });
    return reply(200, { ok: true }, { 'Set-Cookie': `${COOKIE}=${m[1]}; Path=${DIR}; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` });
  }
  const c = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{20,100})(?:;|$)`).exec(req.headers.get('Cookie') || '');
  const user = c && await whois(c[1]);
  if (mayEnter(user)) {
    const r = await next(), h = new Headers(r.headers);
    for (const k in PRIVATE) h.set(k, PRIVATE[k]);
    return new Response(r.body, { status: r.status, headers: h });
  }
  const status = user ? 403 : 401;
  if (!/(\/|\.html)$/.test(u.pathname)) return new Response('Login required', { status, headers: PRIVATE });
  return new Response(req.method === 'HEAD' ? null : LOGIN, { status, headers: { ...PRIVATE, 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY' } });
}

const LOGIN = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>خدماتي</title><meta name="robots" content="noindex"><meta name="theme-color" content="#071634">
<link rel="icon" href="/khadamaty/icons/icon-192.png"><link rel="manifest" href="/khadamaty/manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}[hidden]{display:none!important}
body{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;background:linear-gradient(150deg,#071634,#0b2a6b);color:#0d1a33;font:400 16px/1.6 Cairo,system-ui,sans-serif;padding:max(16px,env(safe-area-inset-top)) 16px max(20px,env(safe-area-inset-bottom))}
button,input{font:inherit;color:inherit}button{cursor:pointer}
:focus-visible{outline:3px solid #4d8dff;outline-offset:2px}
nav{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%;max-width:1040px;margin:0 auto}
nav a{color:#fff;font-weight:600;font-size:14px;min-height:44px;display:inline-flex;align-items:center;text-underline-offset:4px}
.lg{display:flex}.lg button{min-width:44px;min-height:44px;border:0;background:none;color:#c3d2f0;font-weight:600;font-size:14px;border-radius:10px}.lg [aria-pressed=true]{color:#fff;text-decoration:underline;text-underline-offset:6px}
main{width:100%;max-width:420px;margin:auto;padding:20px 0}
.id{display:flex;align-items:center;gap:14px;color:#fff;margin-bottom:18px}.id img{width:56px;height:56px}
h1{font-size:28px;font-weight:800;line-height:1.3}.id p{color:#c3d2f0;font-size:14px}
form{background:#fff;border-radius:18px;padding:22px}
.who{font-size:15px;color:#56657f;margin-bottom:16px}
label{display:block;font-weight:700;font-size:14px;margin-bottom:6px}
input{width:100%;height:50px;border:1px solid #8492ab;border-radius:12px;padding:0 14px;background:#fff;direction:ltr;text-align:start;margin-bottom:14px}
.pw{position:relative}.pw input{padding-right:84px}.pw button{position:absolute;right:4px;top:3px;height:44px;min-width:72px;border:0;background:none;color:#0b48c4;font-weight:700;font-size:14px}
#go{width:100%;min-height:52px;border:0;border-radius:12px;background:#1565ff;color:#fff;font-weight:800}#go:hover{background:#0b48c4}#go:disabled{background:#56657f;cursor:progress}
#msg{background:#ffe4ea;color:#9f1034;border-radius:12px;padding:10px 14px;font-size:14px;font-weight:600;margin-bottom:14px}
.new{margin-top:16px;font-size:14px;color:#56657f}.new a{color:#0b48c4;font-weight:700}
</style></head><body>
<nav><a href="/" data-t="back"></a><div class="lg" role="group" aria-label="Language"><button data-l="ar" lang="ar" aria-label="العربية">ع</button><button data-l="fr" aria-label="Français">FR</button><button data-l="en" aria-label="English">EN</button></div></nav>
<main><div class="id"><img src="/brand/khadamaty.svg" alt=""><div><h1 data-t="name"></h1><p data-t="sub"></p></div></div>
<form id="f" novalidate><p class="who" data-t="who"></p><div id="msg" role="alert" hidden></div>
<label for="e" data-t="email"></label><input id="e" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false">
<label for="p" data-t="pass"></label><div class="pw"><input id="p" type="password" autocomplete="current-password"><button type="button" id="eye" aria-pressed="false"></button></div>
<button id="go" data-t="go"></button><p class="new"><span data-t="no"></span> <a href="/#signup" data-t="ask"></a></p></form></main>
<script>
var X={ar:{name:'خدماتي',sub:'خدمات ما بعد البيع، كوندور موبايل',back:'العودة إلى الأكاديمية',who:'الدخول مخصص للسوبرفايزر والمديرين، بنفس حساب الأكاديمية.',email:'البريد الإلكتروني',pass:'كلمة السر',go:'تسجيل الدخول',wait:'جارٍ الدخول…',show:'إظهار',hide:'إخفاء',no:'ليس لديك حساب؟',ask:'اطلب حساب سوبرفايزر',empty:'اكتب البريد وكلمة السر.',bad_credentials:'البريد أو كلمة السر غير صحيحة.',locked:'محاولات كثيرة خاطئة. أعد المحاولة بعد 15 دقيقة.',forbidden:'هذا الحساب ليس حساب سوبرفايزر أو مدير، لذلك لا يمكنه دخول خدماتي.',pending:'حسابك في انتظار موافقة الإدارة.',rejected:'لم تتم الموافقة على هذا الحساب. تواصل مع الإدارة.',suspended:'هذا الحساب موقوف. تواصل مع الإدارة.',cookie:'المتصفح يمنع ملفات الارتباط (cookies). فعّلها ثم أعد المحاولة.',net:'تعذّر الاتصال بالخادم. تحقق من الإنترنت وأعد المحاولة.'},
fr:{name:'Khadamaty',sub:'Service après-vente Condor Mobile',back:'Retour à l’académie',who:'Accès réservé aux superviseurs et aux responsables, avec le même compte que l’académie.',email:'E-mail',pass:'Mot de passe',go:'Se connecter',wait:'Connexion…',show:'Afficher',hide:'Masquer',no:'Pas de compte ?',ask:'Demander un compte superviseur',empty:'Saisissez l’e-mail et le mot de passe.',bad_credentials:'E-mail ou mot de passe incorrect.',locked:'Trop d’essais incorrects. Réessayez dans 15 minutes.',forbidden:'Ce compte n’est ni superviseur ni responsable : il ne peut pas ouvrir Khadamaty.',pending:'Votre compte attend la validation de la direction.',rejected:'Ce compte n’a pas été validé. Contactez la direction.',suspended:'Ce compte est suspendu. Contactez la direction.',cookie:'Le navigateur bloque les cookies. Activez-les puis réessayez.',net:'Serveur injoignable. Vérifiez votre connexion et réessayez.'},
en:{name:'Khadamaty',sub:'Condor Mobile after-sales service',back:'Back to the academy',who:'For supervisors and managers only, with the same account as the academy.',email:'Email',pass:'Password',go:'Log in',wait:'Logging in…',show:'Show',hide:'Hide',no:'No account?',ask:'Request a supervisor account',empty:'Enter your email and password.',bad_credentials:'Wrong email or password.',locked:'Too many wrong attempts. Try again in 15 minutes.',forbidden:'This account is not a supervisor or manager account, so it cannot open Khadamaty.',pending:'Your account is waiting for management approval.',rejected:'This account was not approved. Contact management.',suspended:'This account is suspended. Contact management.',cookie:'The browser is blocking cookies. Allow them and try again.',net:'Could not reach the server. Check your connection and try again.'}};
var $=function(i){return document.getElementById(i)},K='shahadati.auth',L='ar',M='',busy=false;
function get(s,k){try{return s.getItem(k)}catch(e){return null}}function put(s,k,v){try{v===null?s.removeItem(k):s.setItem(k,v)}catch(e){}}
function draw(){var t=X[L],r=document.documentElement;r.lang=L;r.dir=L==='ar'?'rtl':'ltr';document.title=t.name+' · '+t.go;
 document.querySelectorAll('[data-t]').forEach(function(n){n.textContent=t[n.dataset.t]});document.querySelectorAll('[data-l]').forEach(function(n){n.setAttribute('aria-pressed',n.dataset.l===L)});
 $('go').textContent=busy?t.wait:t.go;$('go').disabled=busy;$('eye').textContent=$('p').type==='password'?t.show:t.hide;$('msg').hidden=!M;$('msg').textContent=M?t[M]||t.net:''}
function say(m){M=m;busy=false;draw()}
var q=new URLSearchParams(location.search).get('lang')||get(localStorage,'shahadati.lang');if(X[q])L=q;
document.querySelectorAll('[data-l]').forEach(function(n){n.onclick=function(){L=n.dataset.l;put(localStorage,'shahadati.lang',L);draw()}});
$('eye').onclick=function(){var s=$('p').type==='password';$('p').type=s?'text':'password';this.setAttribute('aria-pressed',s);draw()};
/* opens the page itself once the server accepts the account; one reload only, so blocked cookies cannot loop */
async function enter(token){var r=await fetch('/khadamaty/session',{method:'POST',headers:{Authorization:'Bearer '+token}});
 if(r.ok){if(Date.now()-get(sessionStorage,'khd.try')<15000){put(sessionStorage,'khd.try',null);say('cookie');return 200}put(sessionStorage,'khd.try',String(Date.now()));location.reload();return 200}return r.status}
$('f').onsubmit=async function(ev){ev.preventDefault();if(busy)return;var e=$('e').value.trim(),p=$('p').value;if(!e||!p)return say('empty');M='';busy=true;draw();put(sessionStorage,'khd.try',null);
 try{var r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:p})}),j=await r.json();
  if(!r.ok)return say(j.error);if(j.status!=='approved')return say(j.status);
  put(localStorage,K,JSON.stringify({token:j.token,user:j.user}));var s=await enter(j.token);if(s!==200)say(s===403?'forbidden':'net')}catch(x){say('net')}};
(async function(){var a=null;try{a=JSON.parse(get(localStorage,K)||'null')}catch(e){}
 if(!a||!a.token)return draw();busy=true;draw();try{var s=await enter(a.token);if(s!==200)say(s===403?'forbidden':'')}catch(e){say('net')}})();
</script></body></html>`;
