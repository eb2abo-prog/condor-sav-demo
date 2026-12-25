/* Khadamaty SAV demo: data shared by the customer app (index.html) and the service-point desk (staff.html).
   Everything lives in this browser's localStorage. A real deployment replaces this file with calls to a server. */
(function(){
'use strict';
const KEY='khd_store9',MINE='khd_mine9';
const STAGES=['dep','diag','appr','rep','qc','ready','out'];
const MODELS=[['Nova 80 Pro',1],['GT 80 PRO',1.25],['80 PRO',1.15],['80 Air 5G',1.35],['Nova 80',.9],['Nova 80i',.75],['Nova 80A',.7],['Nova 70 Pro',.85],['Pad 10',1.1]];
const TXT={
 ar:{st:{dep:'مُستلَم',diag:'قيد التشخيص',appr:'بانتظار الموافقة',apprOk:'تمت الموافقة',rep:'قيد الإصلاح',qc:'مراقبة الجودة',ready:'جاهز للاستلام',out:'سُلّم للزبون'},
  iss:['الشاشة','البطارية','منفذ الشحن','الكاميرا الخلفية','الزجاج الخلفي','البرمجيات']},
 fr:{st:{dep:'Reçu',diag:'Diagnostic en cours',appr:'Accord attendu',apprOk:'Devis accepté',rep:'En réparation',qc:'Contrôle qualité',ready:'Prêt à retirer',out:'Remis au client'},
  iss:['Écran','Batterie','Connecteur de charge','Caméra arrière','Vitre arrière','Logiciel']}};
/* 69 wilayas (codes 59-69 per the 2026 numbering). Third value: demo home-pickup fee zone. */
const WILAYAS=[['أدرار','Adrar',3],['الشلف','Chlef',1],['الأغواط','Laghouat',1],['أم البواقي','Oum El Bouaghi',1],['باتنة','Batna',1],['بجاية','Béjaïa',1],['بسكرة','Biskra',0],['بشار','Béchar',2],['البليدة','Blida',1],['البويرة','Bouira',0],['تمنراست','Tamanrasset',3],['تبسة','Tébessa',1],['تلمسان','Tlemcen',2],['تيارت','Tiaret',1],['تيزي وزو','Tizi Ouzou',1],['الجزائر','Alger',1],['الجلفة','Djelfa',0],['جيجل','Jijel',1],['سطيف','Sétif',0],['سعيدة','Saïda',2],['سكيكدة','Skikda',1],['سيدي بلعباس','Sidi Bel Abbès',2],['عنابة','Annaba',1],['قالمة','Guelma',1],['قسنطينة','Constantine',1],['المدية','Médéa',1],['مستغانم','Mostaganem',2],['المسيلة',"M'Sila",0],['معسكر','Mascara',2],['ورقلة','Ouargla',2],['وهران','Oran',2],['البيض','El Bayadh',2],['إليزي','Illizi',3],['برج بوعريريج','Bordj Bou Arreridj',0],['بومرداس','Boumerdès',1],['الطارف','El Tarf',1],['تندوف','Tindouf',3],['تيسمسيلت','Tissemsilt',1],['الوادي','El Oued',1],['خنشلة','Khenchela',1],['سوق أهراس','Souk Ahras',1],['تيبازة','Tipaza',1],['ميلة','Mila',1],['عين الدفلى','Aïn Defla',1],['النعامة','Naâma',2],['عين تموشنت','Aïn Témouchent',2],['غرداية','Ghardaïa',2],['غليزان','Relizane',2],['تيميمون','Timimoun',3],['برج باجي مختار','Bordj Badji Mokhtar',3],['أولاد جلال','Ouled Djellal',0],['بني عباس','Béni Abbès',3],['عين صالح','In Salah',3],['عين قزام','In Guezzam',3],['تقرت','Touggourt',2],['جانت','Djanet',3],['المغير',"El M'Ghair",1],['المنيعة','El Menia',2],['آفلو','Aflou',1],['بريكة','Barika',0],['القنطرة','El Kantara',0],['بئر العاتر','Bir El Ater',1],['العريشة','El Aricha',2],['قصر الشلالة','Ksar Chellala',1],['عين وسارة','Aïn Oussera',0],['مسعد','Messaad',0],['قصر البخاري','Ksar El Boukhari',1],['بوسعادة','Bou Saâda',-1],['الأبيض سيدي الشيخ','El Abiodh Sidi Cheikh',2]];
const FEES={'-1':0,0:400,1:500,2:700,3:900};
const now=()=>new Date(new Date().toLocaleString('en-US',{timeZone:'Africa/Algiers'}));
/* n working days from today (Friday is closed) */
const at=(n,h,m)=>{const d=now(),step=n<0?-1:1;let k=Math.abs(n);while(k>0||d.getDay()===5){d.setDate(d.getDate()+step);if(d.getDay()!==5&&k>0)k--}d.setHours(h,m||0,0,0);return d.getTime()};
/* seeded "past" events must stay in the past whatever the time of day */
const ago=(n,h,m)=>Math.min(at(n,h,m),now().getTime()-6e4);

function seed(){
  const T=(n,name,m,iss,war,stage,h,x)=>Object.assign({id:'SAV-'+n,name,phone:'05 50 00 00 '+String(n).slice(-2),model:m,iss,war,imei:'3567891045'+n,stage,hist:h,est:at(2,15),seed:true},x);
  return {v:1,day:now().toDateString(),dirty:false,
  tickets:[
   T(24819,'Yacine M.',5,[5],true,'dep',{dep:ago(0,8,40)},{note:'',est:at(2,15)}),
   T(24818,'Nadia K.',1,[2,1],false,'appr',{dep:ago(-1,16,20),diag:ago(-1,16,45),appr:ago(-1,16,55)},{imei:'356789104529032',qs:'wait',quote:[{i:2,a:2100},{i:1,a:3900}],est:at(3,15)}),
   T(24817,'Karim B.',0,[0],true,'rep',{dep:ago(-3,10,12),diag:ago(-2,14,40),rep:ago(-1,9,5)},{imei:'356789104524471',est:at(1,15),used:true}),
   T(24816,'Amina S.',4,[1],true,'ready',{dep:ago(-4,9,30),diag:ago(-4,11),rep:ago(-2,13,45),qc:ago(-1,10,15),ready:ago(-1,10,20)},{imei:'356789104522208',code:'4821',est:at(-1,15),used:true}),
   T(24815,'Sofiane D.',3,[3],false,'diag',{dep:ago(-2,11,5),diag:ago(-1,15,10)},{est:at(1,15)}),
   T(24814,'Lina H.',2,[4],false,'appr',{dep:ago(-3,9,50),diag:ago(-3,15),appr:ago(-2,9,30)},{qs:'ok',okAt:ago(-1,18,5),quote:[{i:4,a:3200}],est:at(1,15)}),
   T(24813,'Omar T.',6,[0],true,'rep',{dep:ago(-8,10),diag:ago(-7,9,20),rep:ago(-6,14)},{est:at(-2,15),used:true}),
   T(24812,'Meriem A.',0,[1],false,'qc',{dep:ago(-2,8,30),diag:ago(-2,10),appr:ago(-2,10,20),rep:ago(-1,9),qc:ago(-1,14,30)},{qs:'ok',okAt:ago(-2,12),quote:[{i:1,a:3200}],est:at(0,16),used:true}),
   T(24811,'Rachid Z.',7,[2],true,'out',{dep:ago(-9,9),diag:ago(-9,14),rep:ago(-8,10),qc:ago(-7,9,30),ready:ago(-7,9,45),out:ago(-6,11,15)},{code:'7306',est:at(-6,15),used:true})],
  reqs:[
   {id:'RDV-3108',kind:'rdv',name:'Walid F.',phone:'05 50 00 00 31',model:1,iss:0,when:at(1,9,30),state:'new',at:ago(0,8,5),seed:true},
   {id:'EXP-41207',kind:'exp',name:'Samia L.',phone:'05 50 00 00 41',model:3,wil:19,state:'new',at:ago(-1,17,30),seed:true}],
  parts:[
   {id:'p1',ar:'شاشة Nova 80 Pro',fr:'Écran Nova 80 Pro',iss:0,m:0,q:12,min:4},
   {id:'p2',ar:'شاشة GT 80 PRO',fr:'Écran GT 80 PRO',iss:0,m:1,q:2,min:3},
   {id:'p3',ar:'شاشة 80 Air 5G',fr:'Écran 80 Air 5G',iss:0,m:3,q:5,min:2},
   {id:'p4',ar:'بطارية Nova 80',fr:'Batterie Nova 80',iss:1,m:4,q:3,min:4},
   {id:'p5',ar:'بطارية GT 80 PRO',fr:'Batterie GT 80 PRO',iss:1,m:1,q:6,min:3},
   {id:'p6',ar:'منفذ شحن Type-C',fr:'Connecteur Type-C',iss:2,m:null,q:9,min:5},
   {id:'p7',ar:'كاميرا خلفية 80 Air 5G',fr:'Caméra arrière 80 Air 5G',iss:3,m:3,q:4,min:2},
   {id:'p8',ar:'زجاج خلفي 80 PRO',fr:'Vitre arrière 80 PRO',iss:4,m:2,q:0,min:2}]};
}
let mem=null,persists=true;
function load(){
  let d=null;
  try{d=JSON.parse(localStorage.getItem(KEY))}catch(e){}
  if(!d&&!persists)d=mem;
  /* untouched sample data is regenerated each day so its dates stay current */
  if(!d||d.v!==1||(!d.dirty&&d.day!==now().toDateString())){d=seed();write(d)}
  return d;
}
function write(d){mem=d;try{localStorage.setItem(KEY,JSON.stringify(d));persists=true}catch(e){persists=false}}
function save(d){d.dirty=true;write(d)}
/* change(fn): load, mutate, save. Returns whatever fn returns; a returned {err} aborts the save. */
function change(fn){const d=load();const r=fn(d);if(r&&r.err)return r;save(d);return r}
const find=(d,id)=>d.tickets.find(t=>t.id===id)||null;
const get=id=>find(load(),id);
const rnd=(a,b)=>a+Math.floor(Math.random()*(b-a));

function partsFor(d,t){return t.iss.map(i=>d.parts.find(p=>p.iss===i&&(p.m===null||p.m===t.model))).filter(Boolean)}
/* move a ticket to a stage; starting a repair takes the needed parts out of stock once */
function move(id,stage){return change(d=>{
  const t=find(d,id);if(!t)return{err:'none'};
  if(stage==='rep'&&!t.used){
    const ps=partsFor(d,t),miss=ps.find(p=>p.q<1);if(miss)return{err:'stock',part:miss};
    ps.forEach(p=>p.q--);t.used=true;
  }
  if(stage==='ready'&&!t.code)t.code=String(rnd(1000,10000));
  t.stage=stage;t.hist[stage]=now().getTime();return t})}
function quote(id,lines){return change(d=>{const t=find(d,id);if(!t)return{err:'none'};t.quote=lines;t.qs='wait';t.war=false;t.stage='appr';t.hist.appr=now().getTime();return t})}
function answer(id,ok){return change(d=>{const t=find(d,id);if(!t||t.stage!=='appr'||t.qs!=='wait')return{err:'state'};
  t.okAt=now().getTime();
  if(ok)t.qs='ok';else{t.qs='no';t.stage='ready';t.hist.ready=t.okAt;t.code=t.code||String(rnd(1000,10000))}
  return t})}
function addTicket(x){return change(d=>{
  const n=Math.max(...d.tickets.map(t=>+t.id.slice(4)))+1;const s=now().getTime();
  const t=Object.assign({id:'SAV-'+n,stage:'dep',hist:{dep:s},est:at(3,15)},x);d.tickets.unshift(t);
  if(x.req){const r=d.reqs.find(r=>r.id===x.req);if(r){r.state='done';r.ticket=t.id}}
  return t})}
function addReq(x){return change(d=>{
  if(x.kind==='rdv'&&taken(d,x.when))return{err:'taken'};
  let id;do{id=x.kind==='rdv'?'RDV-'+rnd(1000,10000):'EXP-'+rnd(10000,100000)}while(d.reqs.some(r=>r.id===id));
  const r=Object.assign({id,state:'new',at:now().getTime()},x);d.reqs.unshift(r);
  try{localStorage.setItem(MINE,JSON.stringify([id,...mine()].slice(0,20)))}catch(e){}
  return r})}
const taken=(d,when)=>d.reqs.some(r=>r.kind==='rdv'&&r.state==='new'&&r.when===when);
function mine(){try{return JSON.parse(localStorage.getItem(MINE))||[]}catch(e){return[]}}
const total=t=>(t.quote||[]).reduce((s,l)=>s+l.a,0);
const late=t=>!['ready','out'].includes(t.stage)&&t.est<now().getTime();
const stKey=t=>t.stage==='appr'&&t.qs==='ok'?'apprOk':t.stage;
const chip=t=>({dep:'c-a',diag:'c-a',appr:t.qs==='ok'?'c-ok':'c-w',rep:'c-a',qc:'c-a',ready:'c-ok',out:'c-n'})[t.stage];
const p2=n=>String(n).padStart(2,'0');
const fmtDate=ms=>{const d=new Date(ms);return `${p2(d.getDate())}/${p2(d.getMonth()+1)}/${d.getFullYear()}`};
const fmtTime=ms=>{const d=new Date(ms);return `${p2(d.getDate())}/${p2(d.getMonth()+1)} · ${p2(d.getHours())}:${p2(d.getMinutes())}`};
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const luhn=s=>{let sum=0;for(let i=0;i<s.length;i++){let d=+s[s.length-1-i];if(i%2){d*=2;if(d>9)d-=9}sum+=d}return sum%10===0};
/* called when another tab changes the data */
function onRemote(fn){addEventListener('storage',e=>{if(e.key===KEY||e.key===null)fn(e.oldValue)})}
function reset(){try{localStorage.removeItem(MINE)}catch(e){}write(seed())}
window.KS={STAGES,MODELS,TXT,WILAYAS,now,load,write,change,get,move,quote,answer,addTicket,addReq,mine,total,late,stKey,chip,partsFor,
  taken:when=>taken(load(),when),fee:c=>FEES[WILAYAS[c-1][2]],fmtDate,fmtTime,esc,luhn,onRemote,reset,
  issues:(t,L)=>t.iss.map(i=>TXT[L].iss[i]).join(L==='ar'?' + ':' + '),phoneOk:v=>/^0[567]\d{8}$/.test(v.replace(/[\s.-]/g,'').replace(/^(\+|00)213/,'0'))};
})();
