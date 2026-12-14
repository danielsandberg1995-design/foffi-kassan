import { createFirebase, createDemo } from './store.js';

/* ---------- Konstanter ---------- */
const CATS = [
  {id:'mat',name:'Mat & dagligvaror',color:'#2f7a4f',hint:'livsmedel, kaffe, mjölk, bröd, kött, frukt, barnmat, vanlig dryck'},
  {id:'godis',name:'Godis, snacks & läsk',color:'#e8590c',hint:'godis, choklad, chips, läsk, energidryck, glass, kakor, bullar'},
  {id:'hushall',name:'Hygien & hushåll',color:'#2f6fa8',hint:'schampo, tvål, tandkräm, deo, rakning, smink, tvättmedel, diskmedel, toalett- och hushållspapper, påsar, städ, batterier, glödlampor'},
  {id:'barn',name:'Barn',color:'#d6457f',hint:'blöjor, våtservetter, leksaker, barnkläder, nappar, barnaktiviteter'},
  {id:'klader',name:'Kläder & skor',color:'#7048c9',hint:'kläder, skor, accessoarer för vuxna'},
  {id:'sport',name:'Sport & fritid',color:'#109b7a',hint:'träningskläder, löparskor, gym, sportutrustning, avgifter för aktiviteter, friluftsliv'},
  {id:'bil',name:'Bil & drivmedel',color:'#4a5560',hint:'diesel, bensin, laddning, spolarvätska, olja, biltvätt, parkering, reservdelar, däck, verkstad'},
  {id:'restaurang',name:'Restaurang, café & take away',color:'#c98a12',hint:'restaurang, lunch ute, café, fika ute, pizza, hämtmat, snabbmat'},
  {id:'halsa',name:'Apotek & hälsa',color:'#b83250',hint:'receptfria läkemedel, plåster, vitaminer, apotek, optiker'},
  {id:'hem',name:'Hem, inredning & trädgård',color:'#9a6b3a',hint:'inredning, köksredskap, verktyg, byggvaror, växter, trädgård'},
  {id:'elektronik',name:'Elektronik & prylar',color:'#3d55c9',hint:'elektronik, kablar, laddare, hörlurar, appar, spel'},
  {id:'noje',name:'Nöje & upplevelser',color:'#9c3cbf',hint:'bio, evenemang, böcker, tidningar, Systembolaget, alkohol, lotter'},
  {id:'present',name:'Presenter',color:'#e0607e',hint:'presenter till andra, blommor till någon'},
  {id:'djur',name:'Husdjur',color:'#8a6a56',hint:'kattmat, kattsand, veterinär, djurtillbehör'},
  {id:'ovrigt',name:'Övrigt',color:'#8b928d',hint:'allt som inte passar ovan, avgifter'}
];
const CAT = Object.fromEntries(CATS.map(c=>[c.id,c]));
const EMPTY_CFG = {startMonth:null, incomes:[], costs:[], savings:[], catBudgets:{}};
const SMALL = 150;
const AIKEY = 'foffi.anthropicKey';

/* ---------- Hjälpare ---------- */
const $ = s=>document.querySelector(s);
const nf = new Intl.NumberFormat('sv-SE',{maximumFractionDigits:0});
const kr = n => (n==null||isNaN(n)) ? '–' : nf.format(Math.round(n)).replace(/−/,'-')+' kr';
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => { if(v===''||v==null) return null; const n=parseFloat(String(v).replace(/\s/g,'').replace(',','.')); return isNaN(n)?null:n; };
const sum = (a,f=x=>x) => a.reduce((s,x)=>s+(Number(f(x))||0),0);
const nowYM = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); };
const today = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
const shiftM = (m,k) => { let [y,mo]=m.split('-').map(Number); mo+=k; while(mo<1){mo+=12;y--} while(mo>12){mo-=12;y++} return y+'-'+String(mo).padStart(2,'0'); };
const mLabel = m => new Date(m+'-15').toLocaleDateString('sv-SE',{month:'long',year:'numeric'});
const dLabel = d => new Date(d+'T12:00').toLocaleDateString('sv-SE',{weekday:'long',day:'numeric',month:'short'});
const addM = (d,n) => { const x=new Date(d+'T12:00'); x.setMonth(x.getMonth()+Number(n)); return x.toISOString().slice(0,10); };
const W_OPTS = [[12,'1 år'],[24,'2 år'],[36,'3 år (reklamationsrätt)'],[60,'5 år'],[120,'10 år']];
const uid = () => Math.random().toString(36).slice(2,10);
const sleep = ms => new Promise(r=>setTimeout(r,ms));
/* Skriv till databasen men vänta max ett par sekunder – offline köas skrivningen och skickas när nätet är tillbaka. */
const write = p => Promise.race([p, sleep(2500)]);
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('on');clearTimeout(toast._t);toast._t=setTimeout(()=>el.classList.remove('on'),2600);}
const aiKey = () => { try{ return localStorage.getItem(AIKEY)||''; }catch(_){ return ''; } };
const aiOn = () => !!aiKey();
let aiMod = null;
const loadAI = async () => aiMod || (aiMod = await import('./ai.js'));

/* ---------- State ---------- */
const S = {db:null, auth:null, kind:null, user:null, authReady:false, loginErr:null, loginMsg:null, cfg:null, cfgSeen:false, months:{}, receipts:[], secrets:[], ptotals:[], me:null, uid:null, month:nowYM(), tab:location.hash.slice(1)||'oversikt', filter:'alla', rview:'kop', wq:'', dbErr:null, draft:null, aiTxt:{}, unsub:[], qa:{amount:null,cat:(()=>{try{return localStorage.getItem('foffi.lastcat')||'mat'}catch(_){return 'mat'}})(),desc:'',date:null,vis:(()=>{try{return localStorage.getItem('kassan.vis')||'private'}catch(_){return 'private'}})()}, edit:false, settingsOpen:false, openOwner:{}};
if(S.tab==='budget'){ S.tab='manad'; }
if(!['oversikt','kvitton','manad','sparande'].includes(S.tab)) S.tab='oversikt';
const cfg = () => S.cfg || EMPTY_CFG;

/* ---------- Beräkningar ---------- */
function calc(m){
  const c = cfg(), md = S.months[m]||{};
  const inc = c.incomes.map(i=>{ const v = md.inc && md.inc[i.id]!=null ? md.inc[i.id] : (i.monthly ? null : i.amount); return {...i, val:v}; });
  const costs = c.costs.map(x=>{ const has = md.var && md.var[x.id]!=null; return {...x, val: has? md.var[x.id] : x.amount, est: x.variable && !has}; });
  const sav = c.savings.map(s=>({...s, done: !!(md.sav && md.sav[s.id])}));
  const shared = S.receipts.filter(r=>r.month===m);
  const mine = S.secrets.filter(r=>r.month===m).map(r=>({...r, priv:true}));
  const rec = [...shared, ...mine];
  const byCat = {}; rec.forEach(r=>(r.items||[]).forEach(it=>{ byCat[it.cat]=(byCat[it.cat]||0)+(Number(it.amount)||0); }));
  const others = S.ptotals.filter(t=>t.month===m && t.uid!==S.uid);
  const othSum = sum(others,t=>t.sum);
  const income = sum(inc,i=>i.val), fixed = sum(costs,x=>x.val);
  const savPlan = sum(sav,s=>s.amount), savDone = sum(sav.filter(s=>s.done),s=>s.amount);
  const spent = sum(rec,r=>r.sum) + othSum;
  const small = rec.filter(r=>r.sum>0 && r.sum<SMALL);
  const left = income - fixed - savPlan - spent;
  const expectedEnd = income - fixed - savDone - spent;
  const leak = md.endBalance!=null ? expectedEnd - md.endBalance : null;
  return {shared, mine, others, othSum, md, inc, costs, sav, rec, byCat, income, fixed, savPlan, savDone, spent, small, left, expectedEnd, leak, missingInc: inc.filter(i=>i.val==null), estCosts: costs.filter(x=>x.est)};
}

/* ---------- Ikoner ---------- */
const IC = {
  oversikt:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>',
  kvitton:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/></svg>',
  manad:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  sparande:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M19 10c0-3.3-3.1-6-7-6S5 6.7 5 10c0 2 1 3.7 2.6 4.8L7 19h3l.5-2h3l.5 2h3l-.6-4.2C17.9 13.7 19 12 19 10z"/><path d="M12 4V2"/></svg>',
  budget:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  cam:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13" r="4"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'
};
const TABS = [['oversikt','Översikt'],['kvitton','Utgifter'],['manad','Månad'],['sparande','Sparande']];


/* ---------- Jultema ---------- */
const julPref = () => { try{ return localStorage.getItem('foffi.jul')||'auto'; }catch(_){ return 'auto'; } };
const julSeason = () => { const d=new Date(), m=d.getMonth()+1, day=d.getDate(); return m===12 || (m===1 && day<=6); };
const julOn = () => { const p=julPref(); return p==='on' || (p==='auto' && julSeason()); };
function applyJul(){
  const on = julOn();
  document.body.classList.toggle('jul', on);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on?'#173d2c':'#f6f3ec');
  let sn = document.getElementById('snow');
  if(on && !sn){
    sn = document.createElement('div'); sn.id='snow'; sn.setAttribute('aria-hidden','true');
    let h=''; for(let i=0;i<22;i++){ const l=Math.random()*100, dur=9+Math.random()*12, del=-Math.random()*20, sz=6+Math.random()*9, dx=(Math.random()*60-30).toFixed(0);
      h+=`<i style="left:${l.toFixed(1)}%;animation-duration:${dur.toFixed(1)}s;animation-delay:${del.toFixed(1)}s;font-size:${sz.toFixed(0)}px;--dx:${dx}px">❄</i>`; }
    sn.innerHTML=h; document.body.appendChild(sn);
  } else if(!on && sn) sn.remove();
}
function setJul(v){ try{ localStorage.setItem('foffi.jul',v); }catch(_){ } applyJul(); render(true); }
function julChip(){
  if(!julOn()) return '';
  const d=new Date(); d.setHours(12,0,0,0); const y=d.getMonth()===0?d.getFullYear()-1:d.getFullYear();
  const eve=new Date(y,11,24,12); const n=Math.round((eve-d)/864e5);
  const t = n>1?`🎅 ${n} dagar kvar till julafton`: n===1?'🎅 I morgon är det julafton!': n===0?'🎄 God jul!': (d.getMonth()===11&&d.getDate()>=31)||d.getMonth()===0?'🎆 Gott nytt år!':'🎄 God jul!';
  return `<div class="julchip">${t}</div>`;
}

/* ---------- Render ---------- */
let pendingRender=false;
function render(force){
  if(!force && document.activeElement && document.activeElement.closest && document.activeElement.closest('#view') && document.activeElement.matches('input,select')){ pendingRender=true; return; }
  pendingRender=false;
  const v = $('#view');
  if(!S.authReady){ $('#tabs').innerHTML=''; $('#mswitch').classList.add('hidden'); v.innerHTML='<div class="spinner"></div>'; return; }
  if(!S.user){ $('#tabs').innerHTML=''; $('#mswitch').classList.add('hidden'); v.innerHTML=vLogin(); return; }
  $('#mswitch').classList.toggle('hidden', S.tab==='manad' && S.edit);
  $('#mlabel').textContent = mLabel(S.month);
  $('#tabs').innerHTML = TABS.map(([k,l])=>`<button data-tab="${k}" class="${S.tab===k?'on':''}">${IC[k]}${l}</button>`).join('');
  let h = '';
  if(S.kind==='demo') h += `<div class="banner info">Demoläge – datan sparas bara i den här webbläsaren. Testa som ${S.uid==='demo-sofie'?'<a href="?demo=daniel">Daniel</a>':'<a href="?demo=sofie">Sofie</a>'}.</div>`;
  if(S.dbErr) h += `<div class="banner">${esc(S.dbErr)}</div>`;
  if(!S.cfgSeen) { v.innerHTML = h+'<div class="spinner"></div>'; return; }
  h += ({oversikt:vOverview, kvitton:vReceipts, manad:vMonth, sparande:vSavings})[S.tab]();
  v.innerHTML = h;
  drawSettings();
}
document.addEventListener('focusout',()=>setTimeout(()=>{ if(pendingRender) render(); },0));

function vLogin(){
  return `<div class="login card">
    <img class="logo" src="icons/icon-192.png" alt="">
    <h1>Foffi-kassan</h1>
    <p class="note" style="margin:0 0 18px">Logga in med kontot som Daniel har skapat åt dig.</p>
    ${S.loginErr?`<div class="banner">${esc(S.loginErr)}</div>`:''}
    ${S.loginMsg?`<div class="banner info">${esc(S.loginMsg)}</div>`:''}
    <form id="loginform">
      <input class="txt" type="email" id="lemail" autocomplete="username" placeholder="E-post" required>
      <input class="txt" type="password" id="lpw" autocomplete="current-password" placeholder="Lösenord" required>
      <button class="btn block" type="submit">Logga in</button>
    </form>
    <p><button class="linkbtn" data-act="forgot">Glömt lösenordet?</button></p>
  </div>`;
}

function vOverview(){
  const c = calc(S.month), cb = cfg().catBudgets||{};
  const chips = [];
  c.missingInc.forEach(i=>chips.push(`<button class="chip red" data-goto="manad">Fyll i ${esc(i.name)}</button>`));
  if(c.estCosts.length) chips.push(`<button class="chip" data-goto="manad">${c.estCosts.length} rörliga räkningar är uppskattade</button>`);
  cfg().savings.filter(s=>!s.setup).forEach(s=>chips.push(`<button class="chip" data-act="editbudget">${esc(s.name)}: ej uppsatt ännu</button>`));
  const leftCls = c.left<0?'neg':'';
  const tot = Math.max(c.income, c.fixed+c.savPlan+c.spent, 1);
  const seg = [[c.fixed,'#e9a27c','Fasta'],[c.savPlan,'#7fb7e6','Sparande'],[c.spent,'#f2d06b','Köp'],[Math.max(c.left,0),'#7cc79a','Kvar']];
  let h = '';
  if(!S.cfg) h += `<div class="card" style="border:2px solid var(--amber)"><h2>Kom igång</h2><p class="note" style="margin-top:-4px">Kassan är tom. Har du en exportfil från gamla kassan kan du läsa in den, annars bygger du budgeten under Månad.</p><button class="btn" data-act="import">Läs in fil</button> <button class="btn ghost" data-act="editbudget">Bygg budget</button></div>`;
  if(S.uid && !S.me?.name) h += `<div class="card" style="border:2px solid var(--green)"><h2>Vem är du?</h2><p class="note" style="margin-top:-4px">Dina egna köp är privata – bara du ser dem. Gemensamma köp, räkningar och sparande ser ni båda.</p><div class="seg"><button data-iam="Daniel">Daniel</button><button data-iam="Sofie">Sofie</button></div></div>`;
  h += julChip();
  h += `<div class="card hero">
    <div class="lbl">Kvar att röra sig med i ${esc(mLabel(S.month).split(' ')[0])}</div>
    ${c.missingInc.length?`<div class="big" style="font-size:28px">Fyll i lönerna</div><div class="sub" style="margin-bottom:6px">${c.missingInc.map(i=>esc(i.name)).join(' och ')} saknas för månaden – då räknas det ut vad som är kvar.</div>`:`<div class="big ${leftCls}">${kr(c.left)}</div>`}
    <div class="sub">Inkomster ${kr(c.income)} − fasta ${kr(c.fixed)} − sparande ${kr(c.savPlan)} − köp ${kr(c.spent)}</div>
    <div class="bar">${seg.map(s=>`<i style="width:${s[0]/tot*100}%;background:${s[1]}"></i>`).join('')}</div>
    <div class="legend">${seg.map(s=>`<span><b style="background:${s[1]}"></b>${s[2]} ${kr(s[0])}</span>`).join('')}</div>
  </div>`;
  if(chips.length) h += `<div class="chips">${chips.join('')}</div>`;

  const cats = Object.entries(c.byCat).filter(([,v])=>v).sort((a,b)=>b[1]-a[1]);
  h += `<div class="card"><h2>Vart pengarna går</h2>`;
  if(!cats.length) h += `<div class="empty">Inga köp registrerade ännu i ${esc(mLabel(S.month))}.<br><br><button class="btn" data-tab="kvitton">${IC.plus} Lägg in första utgiften</button></div>`;
  else {
    const max = Math.max(1,...cats.map(x=>Math.max(x[1], cb[x[0]]||0)));
    cats.forEach(([id,v])=>{ const cat=CAT[id]||CAT.ovrigt, b=cb[id];
      h += `<div class="catbar"><div class="top"><span><span class="dot" style="background:${cat.color}"></span>${esc(cat.name)}</span><span class="num"><b>${kr(v)}</b>${b?` <span class="s ${v>b?'neg':''}" style="font-size:12px">av ${kr(b)}</span>`:''}</span></div>
      <div class="track"><div class="fill" style="width:${Math.max(0,v)/max*100}%;background:${cat.color}"></div>${b?`<div class="mark" style="left:${b/max*100}%"></div>`:''}</div></div>`; });
    Object.entries(cb).filter(([id,b])=>b && !c.byCat[id]).forEach(([id,b])=>{ h+=`<div class="note">${esc(CAT[id]?.name)}: 0 kr av ${kr(b)} hittills</div>`; });
  }
  c.others.forEach(t=>{ h += `<div class="row"><div class="n">🔒 ${esc(t.name||'Den andras')} privata köp<div class="s">Bara totalen delas</div></div><div class="v">${kr(t.sum)}</div></div>`; });
  h += `<p class="note" style="margin:10px 0 0">Visar gemensamma köp${c.mine.length?' och dina privata':''}.${c.others.length?'':' Den andras privata köp räknas bara med om hen väljer att dela sin totalsumma.'}</p></div>`;

  const snack = (c.byCat.godis||0)+(c.byCat.restaurang||0);
  h += `<div class="card"><h2>Läckor</h2><div class="grid2">
    <div class="stat"><div class="k">Småköp under ${SMALL} kr</div><div class="x">${kr(sum(c.small,r=>r.sum))}</div><div class="s note">${c.small.length} st</div></div>
    <div class="stat"><div class="k">Godis, snacks, ute-mat</div><div class="x">${kr(snack)}</div><div class="s note">${c.spent?Math.round(snack/c.spent*100):0} % av köpen</div></div>
    <div class="stat"><div class="k">Antal köp</div><div class="x">${c.rec.length}</div><div class="s note">snitt ${kr(c.rec.length?c.spent/c.rec.length:0)}</div></div>
    <div class="stat"><div class="k">Ospårat (saknas)</div><div class="x ${c.leak>0?'neg':''}">${c.leak==null?'–':kr(c.leak)}</div><div class="s note">${c.leak==null?'Fyll i saldot vid månadsslut':(c.others.length?'pengar som försvunnit utan att skrivas in':'inkl. privata köp som inte delas')}</div></div>
  </div>`;
  if(aiOn()){
    const a = S.aiTxt[S.month];
    h += `<div style="margin-top:14px">${a?.text?`<div class="ai">${md2html(a.text)}</div>`:''}${a?.busy?'<div class="spinner"></div>':`<button class="btn ghost block" data-act="ai">${a?.text?'Analysera igen':'Låt Claude leta läckor den här månaden'}</button>`}</div>`;
  }
  h += `</div>`;

  if(c.rec.length){
    h += `<div class="card"><h2>Senaste utgifterna</h2>${[...c.rec].sort(byDate).slice(0,4).map(expRow).join('')}<button class="btn ghost block small" data-tab="kvitton" style="margin-top:8px">Alla utgifter</button></div>`;
  }
  return h;
}
const byDate = (a,b)=> (b.date||'').localeCompare(a.date||'') || (b.createdAt||0)-(a.createdAt||0);
function recRow(r){
  const cats = [...new Set((r.items||[]).map(i=>i.cat))];
  const pos = (r.items||[]).filter(i=>i.amount>0);
  return `<div class="rec" data-open="${esc(r.id)}">
    <div class="thumb">${r.imgId?'📷':IC.kvitton}</div>
    <div class="n"><b>${r.priv?'🔒 ':''}${esc(r.store||'Köp')}</b><span class="s note">${r.priv?'Bara du · ':'👥 '}${esc(pos.map(i=>i.name).filter(Boolean).slice(0,3).join(', '))}${pos.length>3?` +${pos.length-3}`:''}</span><div class="cats">${cats.map(c=>`<i style="background:${(CAT[c]||CAT.ovrigt).color}" title="${esc((CAT[c]||CAT.ovrigt).name)}"></i>`).join('')}</div></div>
    <div class="v">${kr(r.sum)}</div></div>`;
}

function vReceipts(){
  const c = calc(S.month), q = S.qa;
  let h = `<form class="card" id="qaform"><h2>Ny utgift</h2>
    <div style="display:flex;gap:10px;align-items:center;margin-bottom:10px">
      <input class="amt qa-amt" id="qa-amt" inputmode="decimal" placeholder="0" value="${esc(q.amount??'')}" aria-label="Belopp" autocomplete="off"><span style="font-weight:700;font-size:18px">kr</span>
    </div>
    ${catSelect(q.cat,'id="qa-cat" aria-label="Kategori" style="width:100%;margin-bottom:10px"')}
    <input class="txt" id="qa-desc" placeholder="Vad/var? (valfritt, t.ex. ICA)" value="${esc(q.desc||'')}" style="margin-bottom:10px" autocomplete="off">
    <div class="seg" style="margin-bottom:10px"><button type="button" data-qavis="private" class="${q.vis==='private'?'on':''}">🔒 Bara jag</button><button type="button" data-qavis="shared" class="${q.vis==='shared'?'on':''}">👥 Gemensamt</button></div>
    <div class="field" style="border:0;padding:0 0 12px"><label class="note">Datum</label><input class="txt" type="date" id="qa-date" value="${esc(q.date||today())}" style="max-width:60%"></div>
    <button class="btn block" type="submit">Lägg till</button>
  </form>`;
  const sharedSum = sum(c.shared,r=>r.sum), mineSum = sum(c.mine,r=>r.sum);
  h += `<div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline"><h2 style="margin:0">Utgifter i ${esc(mLabel(S.month).split(' ')[0])}</h2><span class="num" style="font-family:Fraunces,serif;font-size:24px;font-weight:700">${kr(c.spent)}</span></div>
    <div class="note" style="margin-top:6px">👥 Gemensamt ${kr(sharedSum)} · 🔒 Mina ${kr(mineSum)}${c.others.map(t=>` · ${esc(t.name||'Den andra')} ${kr(t.sum)}`).join('')} · ${c.rec.length} st</div>`;
  const used = CATS.filter(k=>c.byCat[k.id]);
  let rec = [...c.rec].sort(byDate);
  if(S.filter!=='alla') rec = rec.filter(r=>(r.items||[]).some(i=>i.cat===S.filter));
  if(used.length>1) h += `<div class="filter" style="margin-top:12px"><button data-filter="alla" class="${S.filter==='alla'?'on':''}">Alla</button>${used.map(k=>`<button data-filter="${k.id}" class="${S.filter===k.id?'on':''}"><span class="dot" style="background:${k.color}"></span>${esc(k.name)} ${kr(c.byCat[k.id])}</button>`).join('')}</div>`;
  if(!c.rec.length) h += `<div class="empty">Inga utgifter i ${esc(mLabel(S.month))} ännu.</div>`;
  let lastDay=null;
  rec.forEach(r=>{ if(r.date!==lastDay){ lastDay=r.date; h+=`<div class="day">${esc(r.date?dLabel(r.date):'Utan datum')}</div>`; } h+=expRow(r); });
  h += `</div>`;
  return h;
}
function expRow(r){
  const items = r.items||[], cats=[...new Set(items.map(i=>i.cat))], cat = CAT[cats[0]]||CAT.ovrigt;
  const names = items.filter(i=>i.amount>0).map(i=>i.name).filter(Boolean);
  const title = r.store || names[0] || cat.name;
  const sub = [cats.length>1?`${cats.length} kategorier`:cat.name, r.store&&names.length?names.slice(0,2).join(', ')+(names.length>2?` +${names.length-2}`:''):''].filter(Boolean).join(' · ');
  return `<div class="rec" data-open="${esc(r.id)}"><span class="dot" style="background:${cat.color};margin:0;width:12px;height:12px;flex-shrink:0"></span>
    <div class="n"><b>${r.priv?'🔒 ':''}${esc(title)}${r.imgId?' 📷':''}</b><span class="s note">${esc(sub)}</span></div><div class="v">${kr(r.sum)}</div></div>`;
}
async function quickAdd(){
  const q=S.qa, amount=num($('#qa-amt')?.value), cat=$('#qa-cat')?.value||'ovrigt', desc=($('#qa-desc')?.value||'').trim(), date=$('#qa-date')?.value||today();
  if(!amount){ toast('Skriv ett belopp'); $('#qa-amt')?.focus(); return; }
  const id = Date.now().toString(36)+uid(), isPriv = q.vis==='private';
  const doc = {store:desc, date, month:date.slice(0,7), total:null, payer:S.me?.name||'', items:[{name:desc||CAT[cat].name, amount, cat}], sum:Math.round(amount*100)/100, imgId:null, createdAt:Date.now(), updatedAt:Date.now()};
  try{
    if(isPriv){ await write(S.db.doc(`users/${S.uid}/receipts/${id}`).set(doc)); S.secrets=[...S.secrets.filter(r=>r.id!==id),{id,...doc}]; await syncTotals([doc.month]); }
    else await write(S.db.doc('receipts/'+id).set(doc));
    S.qa = {...q, amount:null, desc:'', cat, date:null};
    try{ localStorage.setItem('foffi.lastcat',cat); }catch(_){ }
    if(doc.month!==S.month) S.month=doc.month;
    toast(`${kr(amount)} ${isPriv?'(bara du)':'(gemensamt)'} tillagt`); render(true);
  }catch(e){ toast('Kunde inte spara: '+(e.message||e.code)); }
}

function vWarranty(){
  const all = [...S.receipts, ...S.secrets.map(r=>({...r,priv:true}))];
  const t = today();
  let list = [];
  all.forEach(r=>(r.items||[]).forEach(it=>{ if(it.warranty>0) list.push({r, it, until:addM(r.date, it.warranty)}); }));
  const q = S.wq.trim().toLowerCase();
  if(q) list = list.filter(x=>(x.it.name+' '+(x.r.store||'')).toLowerCase().includes(q));
  const active = list.filter(x=>x.until>=t).sort((a,b)=>a.until.localeCompare(b.until));
  const old = list.filter(x=>x.until<t).sort((a,b)=>b.until.localeCompare(a.until));
  const left = u => { const d=(new Date(u+'T12:00')-new Date(t+'T12:00'))/864e5; const m=Math.floor(d/30.44); return m>=12 ? `${Math.floor(m/12)} år ${m%12} mån kvar` : m>=1 ? `${m} mån kvar` : `${Math.max(0,Math.round(d))} dagar kvar`; };
  const row = (x,exp) => `<div class="rec" data-open="${esc(x.r.id)}"><div class="thumb">${x.r.imgId?'📷':'🛡️'}</div>
    <div class="n"><b>${x.r.priv?'🔒 ':''}${esc(x.it.name||'Vara')}</b><span class="s note">${esc(x.r.store||'')} · köpt ${esc(x.r.date)} · ${kr(x.it.amount)}</span></div>
    <div class="v" style="text-align:right;font-size:13px">${exp?'<span class="note">Utgången</span>':`<span class="${addM(t,3)>x.until?'neg':'pos'}">${left(x.until)}</span>`}<div class="s note">${new Date(x.until+'T12:00').toLocaleDateString('sv-SE',{day:'numeric',month:'short',year:'numeric'})}</div></div></div>`;
  let h = `<input class="txt" data-wq placeholder="Sök vara eller butik…" value="${esc(S.wq)}" style="margin-bottom:12px">`;
  h += `<div class="card"><h2>Gäller</h2>${active.length?active.map(x=>row(x,false)).join(''):'<div class="empty">Inga varor med garanti ännu.<br>Bocka i "Garanti" när du sparar ett kvitto på t.ex. elektronik, vitvaror eller verktyg.</div>'}</div>`;
  if(old.length) h += `<div class="card"><h2>Utgångna</h2>${old.map(x=>row(x,true)).join('')}</div>`;
  h += `<p class="note">Tryck på en vara för att se kvittot – visa det i butiken vid reklamation.</p>`;
  return h;
}

function vMonth(){
  if(S.edit) return vBudgetEdit();
  const c = calc(S.month), md = c.md, prev = S.months[shiftM(S.month,-1)]||{};
  let h = '';
  // Inkomster
  h += `<div class="card"><h2>Inkomster</h2>`;
  c.inc.forEach(i=>{ const p = prev.inc?.[i.id];
    h += `<div class="field"><label>${esc(i.name)}<span class="s">${i.monthly?(p!=null?'Förra månaden '+kr(p):'Fylls i varje månad'):'Fast belopp'}</span></label>
    <input class="amt" inputmode="decimal" data-m="inc.${esc(i.id)}" value="${md.inc?.[i.id]??''}" placeholder="${i.monthly?(p??'0'):i.amount}"></div>`; });
  h += `<div class="totrow"><span>Summa</span><span class="num">${kr(c.income)}</span></div></div>`;

  // Räkningar per person (rörliga fylls i, fasta visas)
  const owners = [...new Set(c.costs.map(x=>x.owner||'Gemensamt'))];
  h += `<div class="card"><h2>Räkningar</h2><p class="note" style="margin-top:-4px">Rörliga fyller du i när fakturan kommer – tomt betyder budgeterat belopp.</p>`;
  owners.forEach(o=>{
    const xs = c.costs.filter(x=>(x.owner||'Gemensamt')===o), tot = sum(xs,x=>x.val);
    const inc = c.inc.find(i=>i.monthly && i.name.toLowerCase().includes(o.toLowerCase()));
    const pct = inc && inc.val ? Math.round(tot/inc.val*100) : null;
    const open = S.openOwner[o];
    const vr = xs.filter(x=>x.variable), fx = xs.filter(x=>!x.variable);
    h += `<h3 style="display:flex;justify-content:space-between;color:var(--ink)"><span>${esc(o)}</span><span class="num">${kr(tot)}${pct!=null?` <span class="note" style="font-weight:500;text-transform:none;letter-spacing:0">· ${pct} % av lönen</span>`:''}</span></h3>`;
    vr.forEach(x=>{ const p=prev.var?.[x.id];
      h += `<div class="field"><label>${esc(x.name)}<span class="s">Budget ${kr(x.amount)}${p!=null?' · förra '+kr(p):''}</span></label>
      <input class="amt" inputmode="decimal" data-m="var.${esc(x.id)}" value="${md.var?.[x.id]??''}" placeholder="${x.amount}"></div>`; });
    if(fx.length) h += `<button class="row" data-owner-toggle="${esc(o)}" style="width:100%;background:none;border:0;border-bottom:1px solid var(--line);cursor:pointer;text-align:left;padding:10px 0"><span class="n">${fx.length} fasta räkningar <span class="s">${open?'▲ dölj':'▼ visa'}</span></span><span class="v">${kr(sum(fx,x=>x.val))}</span></button>`;
    if(open) fx.forEach(x=>{ h += `<div class="row" style="padding-left:10px"><div class="n">${esc(x.name)}</div><div class="v" style="font-weight:500">${kr(x.val)}</div></div>`; });
  });
  h += `<div class="totrow" style="border-top:2px solid var(--ink);margin-top:8px"><span>Totalt räkningar</span><span class="num">${kr(c.fixed)}</span></div></div>`;

  // Sparande
  h += `<div class="card"><h2>Sparande</h2><p class="note" style="margin-top:-4px">Bocka i när överföringen faktiskt är gjord.</p>`;
  c.sav.forEach(s=>{ h += `<div class="field"><label>${esc(s.name)}${s.setup?'':'<span class="badge">ej uppsatt</span>'}<span class="s">${kr(s.amount)}</span></label>
    <label class="check" style="flex:none"><input type="checkbox" data-m="sav.${esc(s.id)}" ${s.done?'checked':''}>Överfört</label></div>`; });
  h += `<div class="totrow"><span>Överfört</span><span class="num">${kr(c.savDone)} av ${kr(c.savPlan)}</span></div></div>`;

  // Månadsavslut
  h += `<div class="card"><h2>Månadsavslut</h2>
    <div class="field"><label>Kvar på kontot dagen före nästa lön<span class="s">Förväntat kvar: ${kr(c.expectedEnd)}</span></label>
    <input class="amt" inputmode="decimal" data-m="endBalance" value="${md.endBalance??''}" placeholder="0"></div>
    ${c.leak!=null?`<div class="totrow"><span>${c.leak>0?'Ospårat – har läckt ut':'Bättre än väntat'}</span><span class="num ${c.leak>0?'neg':'pos'}">${kr(Math.abs(c.leak))}</span></div>`:''}
  </div>`;
  h += `<button class="btn ghost block" data-act="editbudget">✏️ Ändra budgeten (belopp, räkningar, sparande, kategoritak)</button>`;
  return h;
}

function vSavings(){
  const c = cfg(), start = c.startMonth || nowYM();
  const months = Object.keys(S.months).filter(m=>m>=start).sort();
  const pots = c.savings.map(s=>({...s, total: sum(months, m=> S.months[m]?.sav?.[s.id] ? s.amount : 0), n: months.filter(m=>S.months[m]?.sav?.[s.id]).length}));
  const total = sum(pots,p=>p.total);
  const plan = sum(c.savings,s=>s.amount);
  let h = `<div class="card hero"><div class="lbl">Sparat sedan ${esc(mLabel(start))}</div><div class="big">${kr(total)}</div><div class="sub">Startpunkt 0 kr · plan ${kr(plan)}/mån · ${kr(plan*12)} på ett år om allt går in</div></div>`;
  h += `<div class="card"><h2>Per sparande</h2>${pots.map(p=>`<div class="row"><div class="n">${esc(p.name)}${p.setup?'':'<span class="badge">ej uppsatt</span>'}<div class="s">${p.n} av ${months.length||0} månader · ${kr(p.amount)}/mån</div></div><div class="v">${kr(p.total)}</div></div>`).join('')}</div>`;
  h += `<div class="card"><h2>Månad för månad</h2>`;
  if(!months.length) h += `<div class="note">Inga månader ännu. Bocka i sparandet under Månad.</div>`;
  let acc=0;
  months.forEach(m=>{ const d = sum(c.savings, s=> S.months[m]?.sav?.[s.id]?s.amount:0); acc+=d; const cc=calc(m);
    h += `<div class="row"><div class="n" style="text-transform:capitalize">${esc(mLabel(m))}<div class="s">Över efter allt: ${kr(cc.left)}${cc.leak!=null?` · ospårat ${kr(cc.leak)}`:''}</div></div><div class="v">${kr(d)}<div class="s" style="text-align:right">totalt ${kr(acc)}</div></div></div>`; });
  h += `</div>`;
  return h;
}

function vBudgetEdit(){
  if(!S.draft) S.draft = JSON.parse(JSON.stringify(cfg()));
  const d = S.draft;
  const owners = [...new Set(d.costs.map(x=>x.owner||'Gemensamt'))];
  let h = `<div class="card" style="border:2px solid var(--green)"><h2>Ändra budgeten</h2><p class="note" style="margin:-4px 0 0">Grundbeloppen som varje månad utgår från. Gäller alla månader som inte har egna värden.</p></div>`;
  h += `<div class="card"><h2>Inkomster</h2>${d.incomes.map((i,k)=>`<div class="field"><label><input class="txt" data-b="incomes.${k}.name" value="${esc(i.name)}"><label class="check" style="margin-top:6px"><input type="checkbox" data-b="incomes.${k}.monthly" ${i.monthly?'checked':''}>Varierar – fylls i varje månad</label></label>
    ${i.monthly?'':`<input class="amt" inputmode="decimal" data-b="incomes.${k}.amount" value="${i.amount??''}">`}<button class="x" data-del="incomes.${k}">×</button></div>`).join('')}
    <button class="btn ghost small" data-add="incomes">+ Inkomst</button></div>`;
  const groups = owners.length?owners:['Daniel','Sofie'];
  groups.forEach(o=>{
    const rows = d.costs.map((x,k)=>({x,k})).filter(r=>(r.x.owner||'Gemensamt')===o);
    h += `<div class="card"><h2>Räkningar – ${esc(o)}</h2>${rows.map(({x,k})=>`<div class="field"><label><input class="txt" data-b="costs.${k}.name" value="${esc(x.name)}"><label class="check" style="margin-top:6px"><input type="checkbox" data-b="costs.${k}.variable" ${x.variable?'checked':''}>Rörlig</label></label>
      <input class="amt" inputmode="decimal" data-b="costs.${k}.amount" value="${x.amount??''}"><button class="x" data-del="costs.${k}">×</button></div>`).join('')}
      <div class="totrow"><span>Summa</span><span class="num">${kr(sum(rows,r=>r.x.amount))}</span></div>
      <button class="btn ghost small" data-add="costs" data-owner="${esc(o)}">+ Rad</button></div>`;
  });
  h += `<div class="card"><h2>Sparande</h2>${d.savings.map((s,k)=>`<div class="field"><label><input class="txt" data-b="savings.${k}.name" value="${esc(s.name)}"><label class="check" style="margin-top:6px"><input type="checkbox" data-b="savings.${k}.setup" ${s.setup?'checked':''}>Autogiro uppsatt</label></label>
    <input class="amt" inputmode="decimal" data-b="savings.${k}.amount" value="${s.amount??''}"><button class="x" data-del="savings.${k}">×</button></div>`).join('')}
    <button class="btn ghost small" data-add="savings">+ Sparande</button></div>`;
  h += `<div class="card"><h2>Tak för köp per kategori</h2><p class="note" style="margin-top:-4px">Valfritt – visas som streck i översikten.</p>${CATS.map(k=>`<div class="field"><label><span class="dot" style="background:${k.color}"></span>${esc(k.name)}</label><input class="amt" inputmode="decimal" data-b="catBudgets.${k.id}" value="${d.catBudgets?.[k.id]??''}" placeholder="–"></div>`).join('')}</div>`;
  h += `<div style="display:flex;gap:10px;position:sticky;bottom:calc(76px + env(safe-area-inset-bottom));z-index:4"><button class="btn block" data-act="savecfg">Spara budget</button><button class="btn ghost" data-act="resetcfg">Avbryt</button></div>`;
  return h;
}

function drawSettings(){
  if(!S.settingsOpen) return;
  const key = aiKey(), jt = julPref();
  $('#sheet').innerHTML = `<div class="head"><h2>Inställningar</h2><button class="x" data-act="closesettings" aria-label="Stäng">×</button></div>
    <div class="field"><label>Jag är</label><div class="seg" style="flex:1">${['Daniel','Sofie'].map(n=>`<button data-iam="${n}" class="${S.me?.name===n?'on':''}">${n}</button>`).join('')}</div></div>
    <div class="field"><label>Dela totalsumman av mina privata köp<span class="s">Den andra ser då bara en summa per månad, aldrig vad eller var.</span></label><input type="checkbox" data-share style="width:22px;height:22px;accent-color:var(--green)" ${S.me?.shareTotal?'checked':''}></div>
    <div class="field"><label>🎄 Jultema<span class="s">Automatiskt 1 dec – 6 jan</span></label><div class="seg" style="flex:none">${[['auto','Auto'],['on','På'],['off','Av']].map(([v,l])=>`<button data-jul="${v}" class="${jt===v?'on':''}">${l}</button>`).join('')}</div></div>
    <div class="field"><label>Säkerhetskopia<span class="s">Budget, månader och gemensamma köp</span></label><button class="btn ghost small" data-act="export">Exportera</button><button class="btn ghost small" data-act="import">Läs in</button></div>
    <div class="field"><label>Inloggad som<span class="s">${esc(S.user?.email||'')}</span></label><button class="btn ghost small" data-act="logout">Logga ut</button></div>`;
}

function md2html(t){
  return esc(t).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').split(/\n{2,}/).map(p=>'<p>'+p.replace(/\n/g,'<br>')+'</p>').join('');
}

/* ---------- Månadsdata: spara ---------- */
const timers={}, chains={}, pendingM=new Set();
function setMonth(m, path, val){
  const md = S.months[m] = JSON.parse(JSON.stringify(S.months[m]||{}));
  const [a,b] = path.split('.');
  if(b){ md[a] = md[a]||{}; if(val==null) delete md[a][b]; else md[a][b]=val; }
  else { if(val==null) delete md[a]; else md[a]=val; }
  clearTimeout(timers[m]); pendingM.add(m);
  timers[m] = setTimeout(()=>{
    const data = JSON.parse(JSON.stringify(S.months[m]));
    chains[m] = (chains[m]||Promise.resolve()).then(()=>write(S.db.doc('months/'+m).set(data))).catch(e=>toast('Kunde inte spara: '+(e.message||e.code))).finally(()=>{ if(!timers[m]||timers[m]._done) pendingM.delete(m); });
    timers[m] = {_done:true};
  }, 600);
}

/* ---------- Events ---------- */
document.addEventListener('submit', async e=>{
  if(e.target.id==='qaform'){ e.preventDefault(); quickAdd(); return; }
  if(e.target.id!=='loginform') return;
  e.preventDefault();
  const email=$('#lemail').value.trim(), pw=$('#lpw').value;
  S.loginErr=null; S.loginMsg=null;
  const btn=e.target.querySelector('button'); btn.disabled=true; btn.textContent='Loggar in…';
  try{ await S.auth.signIn(email,pw); }
  catch(err){ S.loginErr = /invalid|wrong|not-found|credential/.test(err.code||'') ? 'Fel e-post eller lösenord.' : err.code==='auth/too-many-requests' ? 'För många försök. Vänta en stund.' : 'Kunde inte logga in ('+(err.code||err.message)+').'; render(true); }
});
document.addEventListener('click', async e=>{
  const t = e.target.closest('[data-qavis],[data-jul],[data-owner-toggle],[data-vis],[data-iam],[data-rview],[data-tab],[data-act],[data-goto],[data-open],[data-filter],[data-del],[data-add],[data-irm],[data-zoom]');
  if(!t) { if(e.target.id==='scrim') closeSheet(); return; }
  if(t.dataset.jul){ setJul(t.dataset.jul); drawSettings(); return; }
  if(t.dataset.ownerToggle){ const o=t.dataset.ownerToggle; S.openOwner[o]=!S.openOwner[o]; render(true); return; }
  if(t.dataset.tab||t.dataset.goto){ S.tab=t.dataset.tab||t.dataset.goto; S.edit=false; try{history.replaceState(null,'','#'+S.tab)}catch(_){ } window.scrollTo(0,0); render(true); return; }
  if(t.dataset.rview){ S.rview=t.dataset.rview; render(true); return; }
  if(t.dataset.filter){ S.filter=t.dataset.filter; render(true); return; }
  if(t.dataset.open){ const s=S.secrets.find(r=>r.id===t.dataset.open); openReceipt(s?{...s,priv:true}:S.receipts.find(r=>r.id===t.dataset.open)); return; }
  if(t.dataset.del){ const [a,k]=t.dataset.del.split('.'); S.draft[a].splice(+k,1); render(true); return; }
  if(t.dataset.add){ const a=t.dataset.add; const o={id:uid(),name:'',amount:0}; if(a==='costs'){o.owner=t.dataset.owner||'Daniel';o.variable=false;} if(a==='savings')o.setup=false; if(a==='incomes'){o.monthly=true; delete o.amount;} S.draft[a].push(o); render(true); return; }
  if(t.dataset.qavis){ S.qa.vis=t.dataset.qavis; try{localStorage.setItem('kassan.vis',S.qa.vis)}catch(_){ } document.querySelectorAll('[data-qavis]').forEach(b=>b.classList.toggle('on',b.dataset.qavis===S.qa.vis)); return; }
  if(t.dataset.vis){ ED.vis=t.dataset.vis; try{localStorage.setItem('kassan.vis',ED.vis)}catch(_){ } drawEditor(); return; }
  if(t.dataset.iam){ saveMe({name:t.dataset.iam}); return; }
  if(t.dataset.irm!=null){ ED.items.splice(+t.dataset.irm,1); drawEditor(); return; }
  if(t.dataset.zoom!=null){ t.classList.toggle('full'); return; }
  const a = t.dataset.act;
  if(a==='prev'||a==='next'){ S.month=shiftM(S.month,a==='prev'?-1:1); S.filter='alla'; render(true); }
  else if(a==='scan'){ $('#file').click(); }
  else if(a==='manual'){ newEditor(null); }
  else if(a==='close') closeSheet();
  else if(a==='additem'){ ED.items.push({name:'',amount:null,cat:ED.items.at(-1)?.cat||'mat'}); drawEditor(); setTimeout(()=>{const ins=document.querySelectorAll('[data-i$=".name"]');ins[ins.length-1]?.focus();},30); }
  else if(a==='saverec') saveReceipt();
  else if(a==='delrec') deleteReceipt();
  else if(a==='confirmdel'){ ED.confirmDel=true; drawEditor(); }
  else if(a==='rescan') parseReceipt();
  else if(a==='savecfg') saveCfg();
  else if(a==='resetcfg'){ S.draft=null; S.edit=false; window.scrollTo(0,0); render(true); }
  else if(a==='editbudget'){ S.edit=true; S.draft=null; S.tab='manad'; try{history.replaceState(null,'','#manad')}catch(_){ } window.scrollTo(0,0); render(true); }
  else if(a==='settings'){ S.settingsOpen=true; $('#scrim').classList.remove('hidden'); document.body.style.overflow='hidden'; drawSettings(); }
  else if(a==='closesettings') closeSheet();
  else if(a==='ai') runAI();
  else if(a==='aikeyon'){ const v=($('#aikey')?.value||'').trim(); if(!/^sk-ant-/.test(v)){ toast('Det ser inte ut som en Anthropic-nyckel (börjar med sk-ant-)'); return; } localStorage.setItem(AIKEY,v); toast('Kvittoläsning påslagen i den här telefonen'); render(true); }
  else if(a==='aikeyoff'){ localStorage.removeItem(AIKEY); toast('Kvittoläsning avstängd'); render(true); }
  else if(a==='logout'){ closeSheet(); await S.auth.signOut(); }
  else if(a==='forgot'){ const email=$('#lemail')?.value.trim(); if(!email){ S.loginErr='Skriv in din e-post först.'; render(true); return; } try{ await S.auth.reset(email); S.loginErr=null; S.loginMsg='Om kontot finns har ett mejl skickats till '+email+' med en länk för att välja nytt lösenord.'; }catch(err){ S.loginErr='Kunde inte skicka mejlet ('+(err.code||err.message)+').'; } render(true); }
  else if(a==='export') exportData();
  else if(a==='import'){ closeSheet(); $('#importfile').click(); }
});
document.addEventListener('input', e=>{
  const t=e.target;
  if(t.id&&t.id.startsWith('qa-')){ const f={'qa-amt':'amount','qa-cat':'cat','qa-desc':'desc','qa-date':'date'}[t.id]; if(f) S.qa[f]=t.value; return; }
  if(t.dataset.m){ pendingRender=true; const p=t.dataset.m; const v = t.type==='checkbox' ? (t.checked||null) : num(t.value); setMonth(S.month,p,v); if(t.type==='checkbox') render(true); }
  else if(t.dataset.b){ const parts=t.dataset.b.split('.'); const o=S.draft; if(parts[0]==='catBudgets'){ S.draft.catBudgets=S.draft.catBudgets||{}; const v=num(t.value); if(v==null) delete S.draft.catBudgets[parts[1]]; else S.draft.catBudgets[parts[1]]=v; return; }
    const it=o[parts[0]][+parts[1]], f=parts[2]; it[f] = t.type==='checkbox'?t.checked:(f==='name'?t.value:num(t.value)); if(t.type==='checkbox') render(true); }
  else if(t.dataset.wq!=null){ S.wq=t.value; const pos=t.selectionStart; render(true); const n=document.querySelector('[data-wq]'); if(n){ n.focus(); try{n.setSelectionRange(pos,pos)}catch(_){} } }
  else if(t.dataset.hw!=null && ED){ ED.hasW=t.checked; if(t.checked && !ED.items.some(i=>i.warranty>0)){ const c=ED.items.find(i=>['elektronik','hem','sport','bil','klader'].includes(i.cat))||ED.items[0]; if(c) c.warranty=36; } drawEditor(); }
  else if(t.dataset.share!=null){ saveMe({shareTotal:t.checked}); }
  else if(t.dataset.i && t.tagName!=='SELECT'){ const [k,f]=t.dataset.i.split('.'); if(k==='h'){ ED[f]= f==='total'?num(t.value):t.value; } else { ED.items[+k][f] = f==='amount'?num(t.value):t.value; } updEdTotals(); }
});
document.addEventListener('change', e=>{
  const t=e.target;
  if(t.dataset.i && t.tagName==='SELECT'){ const [k,f]=t.dataset.i.split('.'); if(k==='all'){ if(t.value){ ED.items.forEach(i=>i.cat=t.value); drawEditor(); } } else if(ED.items[+k]){ ED.items[+k][f]= f==='warranty'?Number(t.value):t.value; if(f==='cat'||f==='warranty') drawEditor(); else updEdTotals(); } }
});
$('#file').addEventListener('change', async e=>{
  const f = e.target.files[0]; e.target.value=''; if(!f) return;
  newEditor(null); ED.busy='Förbereder bilden…'; drawEditor();
  try{ ED.blob = await resize(f, 1800, 0.82); ED.preview = URL.createObjectURL(ED.blob); }catch(err){ ED.busy=null; ED.err='Kunde inte läsa bilden.'; drawEditor(); return; }
  if(aiOn()) parseReceipt(); else { ED.busy=null; if(!ED.items.length) ED.items.push({name:'',amount:null,cat:'mat'}); drawEditor(); }
});
$('#importfile').addEventListener('change', async e=>{
  const f = e.target.files[0]; e.target.value=''; if(!f) return;
  try{ await importData(JSON.parse(await f.text())); }catch(err){ toast('Kunde inte läsa filen: '+(err.message||err)); }
});

/* ---------- Kvittoredigerare ---------- */
let ED=null;
function newEditor(r){
  ED = r ? {id:r.id, store:r.store||'', date:r.date||today(), total:r.total??null, payer:r.payer||'', items:JSON.parse(JSON.stringify(r.items||[])), imgId:r.imgId||null, vis:r.priv?'private':'shared', wasPriv:!!r.priv, oldMonth:r.month, hasW:(r.items||[]).some(i=>i.warranty>0), createdAt:r.createdAt}
         : {id:null, store:'', date:today(), total:null, payer:'', items:[], imgId:null, vis:defVis(), wasPriv:false, hasW:false};
  $('#scrim').classList.remove('hidden'); document.body.style.overflow='hidden';
  drawEditor();
  if(ED.imgId) loadImage(ED);
}
async function loadImage(ed){
  try{
    const p = ed.wasPriv ? `users/${S.uid}/images/${ed.imgId}` : `images/${ed.imgId}`;
    const d = await S.db.doc(p).get();
    if(ED===ed && d?.data){ ed.imgSrc = d.data; drawEditor(); }
  }catch(_){}
}
function defVis(){ try{ return localStorage.getItem('kassan.vis')||'private'; }catch(_){ return 'private'; } }
function openReceipt(r){ if(!r) return; newEditor(r); if(!ED.items.length){ ED.items.push({name:r.store||'',amount:r.sum,cat:'ovrigt'}); drawEditor(); } }
function closeSheet(){ S.settingsOpen=false; $('#scrim').classList.add('hidden'); document.body.style.overflow=''; if(ED?.preview) URL.revokeObjectURL(ED.preview); ED=null; }
function catSelect(val, attr){ return `<select ${attr}>${CATS.map(c=>`<option value="${c.id}" ${c.id===val?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`; }
function drawEditor(){
  if(!ED) return;
  const img = ED.preview || ED.imgSrc || null;
  let h = `<div class="head"><h2>${ED.id?'Utgift':'Ny utgift'}</h2><button class="x" data-act="close" aria-label="Stäng">×</button></div>`;
  if(img) h += `<img class="receipt-img" data-zoom src="${esc(img)}" alt="Kvitto" title="Tryck för att visa hela kvittot">`;
  else if(ED.imgId) h += `<div class="note" style="text-align:center;margin-bottom:10px">Hämtar kvittobilden…</div>`;
  if(ED.err) h += `<div class="banner">${esc(ED.err)}</div>`;
  if(ED.busy){ h += `<div class="spinner"></div><p class="note" style="text-align:center">${esc(ED.busy)}</p>`; $('#sheet').innerHTML=h; return; }
  h += `<div class="field"><label>Butik</label><input class="txt" style="max-width:60%" data-i="h.store" value="${esc(ED.store)}" placeholder="t.ex. ICA Kvantum"></div>
    <div class="field"><label>Datum</label><input class="txt" style="max-width:60%" type="date" data-i="h.date" value="${esc(ED.date)}"></div>
    <div style="padding:10px 0"><div class="seg"><button data-vis="private" class="${ED.vis==='private'?'on':''}">🔒 Bara jag</button><button data-vis="shared" class="${ED.vis==='shared'?'on':''}">👥 Gemensamt</button></div>
    <div class="note" style="margin-top:6px">${ED.vis==='private'?(S.me?.shareTotal?'Bara du ser köpet. Den andra ser bara din totalsumma för månaden.':'Bara du ser köpet. Ingenting delas.'):'Ni ser båda köpet – t.ex. mat till familjen, barnen, hemmet.'}</div></div>
    ${ED.hasW?`<div class="field"><label>🛡️ Garanti<span class="s">Spara kvittot som garantibevis och välj tid per vara</span></label><input type="checkbox" data-hw style="width:22px;height:22px;accent-color:var(--green)" ${ED.hasW?'checked':''}></div>`:''}
    <h3>Rader</h3>`;
  if(ED.items.length>1) h += `<div class="field"><label class="note">Sätt alla rader till</label>${catSelect('', 'data-i="all.cat"').replace('<select','<select style="max-width:55%"').replace('>','><option value="" selected disabled>Välj…</option>')}</div>`;
  ED.items.forEach((it,k)=>{ h += `<div class="item"><input class="txt" data-i="${k}.name" value="${esc(it.name)}" placeholder="Vara"><input class="amt" inputmode="decimal" data-i="${k}.amount" value="${it.amount??''}" placeholder="kr"><button class="del" data-irm="${k}" aria-label="Ta bort rad">×</button>${catSelect(it.cat,`data-i="${k}.cat" style="border-left:5px solid ${(CAT[it.cat]||CAT.ovrigt).color}"`)}${ED.hasW?`<select data-i="${k}.warranty" style="grid-column:1 / span 3;font-size:14px;padding:6px;border-left:5px solid ${it.warranty>0?'var(--green)':'var(--line)'}"><option value="0">Ingen garanti</option>${W_OPTS.map(([v,l])=>`<option value="${v}" ${Number(it.warranty)===v?'selected':''}>🛡️ Garanti ${l}</option>`).join('')}</select>`:''}</div>`; });
  if(!ED.items.length) h += `<p class="note">Lägg till minst en vara – eller en rad med totalsumman, t.ex. "Mat 642 kr".</p>`;
  h += `<button class="btn ghost small" data-act="additem" style="margin-top:10px">+ Vara</button>
    <div id="edtot"></div>
    <div style="display:flex;gap:10px;margin-top:16px"><button class="btn block" data-act="saverec">Spara</button></div>`;
  if(ED.id) h += ED.confirmDel ? `<button class="btn danger block" data-act="delrec" style="margin-top:10px">Ja, radera utgiften</button>` : `<button class="btn ghost block small" data-act="confirmdel" style="margin-top:10px;color:var(--red)">Radera</button>`;
  $('#sheet').innerHTML = h; updEdTotals();
}
function updEdTotals(){
  const el=$('#edtot'); if(!el||!ED) return;
  const s = sum(ED.items,i=>i.amount);
  const by = {}; ED.items.forEach(i=>{ if(i.amount) by[i.cat]=(by[i.cat]||0)+i.amount; });
  el.innerHTML = `<div class="totrow" style="font-size:18px;border-top:2px solid var(--ink);margin-top:10px"><span>Totalt</span><span class="num">${kr(s)}</span></div>
    <div class="note" style="margin-top:6px">${Object.entries(by).map(([c,v])=>`<span style="white-space:nowrap;margin-right:10px"><span class="dot" style="background:${(CAT[c]||CAT.ovrigt).color}"></span>${esc((CAT[c]||CAT.ovrigt).name)} ${kr(v)}</span>`).join('')}</div>`;
}

async function resize(file, max, q){
  const url = URL.createObjectURL(file);
  try{
    const img = await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url;});
    const sc=Math.min(1, max/Math.max(img.naturalWidth,img.naturalHeight));
    const cv=document.createElement('canvas'); cv.width=Math.round(img.naturalWidth*sc); cv.height=Math.round(img.naturalHeight*sc);
    cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
    return await new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error('blob')),'image/jpeg',q));
  } finally { URL.revokeObjectURL(url); }
}
/* Bilden sparas i databasen som text – max ~1 MB per dokument, så den krymps tills den får plats. */
async function imageForStorage(blob){
  for(const [max,q] of [[1400,0.72],[1100,0.62],[850,0.55],[650,0.5]]){
    const b = await resize(blob, max, q);
    const url = await new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(b); });
    if(url.length < 900000) return url;
  }
  throw new Error('Bilden är för stor');
}

const RECEIPT_PROMPT = `Du läser ett svenskt kassakvitto från bilden. Svara ENBART med JSON, inget annat:
{"butik":"butikens namn","datum":"YYYY-MM-DD eller null","total":belopp att betala som tal eller null,"rader":[{"namn":"varans namn, gärna begripligt","belopp":tal,"kategori":"id","garanti":true/false}]}
Regler:
- Belopp i kronor som tal med punkt som decimaltecken. Radbelopp = vad varan kostade efter radrabatt (antal × pris).
- Rabatter, kuponger och pant läggs som egna rader med negativt/positivt belopp och samma kategori som varan de hör till.
- Ta BARA med varor (och rabatter/pant). Hoppa över moms, betalsätt, kortinfo, växel, kassör, org.nr, bonus- och poänginfo.
- Summan av raderna ska bli totalen.
- Varje rad får exakt en kategori-id av dessa:
${CATS.map(c=>`${c.id}: ${c.name} (${c.hint})`).join('\n')}
- "garanti": true bara för varaktiga varor som brukar ha garanti (elektronik, vitvaror, verktyg, möbler, cyklar, dyrare sportutrustning). Annars false.
- Är bilden inget kvitto: {"butik":null,"datum":null,"total":null,"rader":[]}`;

async function parseReceipt(){
  if(!ED||!ED.blob||!aiOn()) return;
  const ed = ED;
  ed.busy='Claude läser kvittot och sorterar raderna…'; ed.err=null; drawEditor();
  try{
    const ai = await loadAI();
    let v;
    try{ v = await ai.readReceipt(aiKey(), ed.blob, RECEIPT_PROMPT); }
    catch(e){ ed.err = ai.explainError(e) || 'Kunde inte läsa kvittot. Fyll i själv eller tryck "Läs om".'; v=null; }
    if(ED!==ed) return;
    if(v){
      ed.store = v.butik || ed.store; ed.date = (v.datum && /^\d{4}-\d{2}-\d{2}$/.test(v.datum)) ? v.datum : ed.date; ed.total = typeof v.total==='number'?v.total:ed.total;
      ed.items = (v.rader||[]).map(r=>({name:String(r.namn||''), amount: typeof r.belopp==='number'?r.belopp:num(r.belopp), cat: CAT[r.kategori]?r.kategori:'ovrigt', warranty: r.garanti===true?36:0}));
      if(ed.items.some(i=>i.warranty>0)) ed.hasW=true;
      if(!ed.items.length) ed.err='Hittade inga rader – fyll i själv eller fota igen.';
    }
  }catch(e){ if(ED===ed) ed.err='Kvittoläsningen kunde inte laddas. Fyll i själv.'; }
  if(ED!==ed) return;
  if(!ed.items.length) ed.items.push({name:'',amount:null,cat:'mat'});
  ed.busy=null; drawEditor();
}

async function saveReceipt(){
  if(!ED||!S.db) return;
  const ed = ED;
  const items = ed.items.filter(i=>i.name || i.amount).map(i=>{ const o={name:i.name||'', amount:Number(i.amount)||0, cat:i.cat||'ovrigt'}; if(ed.hasW && Number(i.warranty)>0) o.warranty=Number(i.warranty); return o; });
  if(!items.length){ toast('Lägg till minst en rad'); return; }
  if(!ed.date){ toast('Ange datum'); return; }
  ed.busy='Sparar…'; drawEditor();
  try{
    const id = ed.id || (Date.now().toString(36)+uid());
    const isPriv = ed.vis==='private';
    const myImg = id => `users/${S.uid}/images/${id}`, sharedImg = id => `images/${id}`;
    let imgId = ed.imgId;
    if(ed.blob && !imgId){
      const data = await imageForStorage(ed.blob);
      imgId = id;
      await write(S.db.doc(isPriv?myImg(imgId):sharedImg(imgId)).set({data, owner:S.uid, createdAt:Date.now()}));
    } else if(imgId && ed.id && isPriv!==ed.wasPriv){
      // bilden flyttas med när köpet byter mellan privat och gemensamt
      const from = ed.wasPriv?myImg(imgId):sharedImg(imgId), to = isPriv?myImg(imgId):sharedImg(imgId);
      const d = await S.db.doc(from).get();
      if(d){ await write(S.db.doc(to).set(d)); write(S.db.doc(from).delete()).catch(()=>{}); }
    }
    const doc = {store:ed.store||'', date:ed.date, month:ed.date.slice(0,7), total:ed.total??null, payer:ed.payer||S.me?.name||'', items, sum: Math.round(sum(items,i=>i.amount)*100)/100, imgId:imgId||null, updatedAt:Date.now(), createdAt: ed.createdAt||Date.now()};
    if(isPriv){
      await write(S.db.doc(`users/${S.uid}/receipts/${id}`).set(doc));
      if(ed.id && !ed.wasPriv) write(S.db.doc('receipts/'+id).delete()).catch(()=>{});
      S.secrets = [...S.secrets.filter(r=>r.id!==id), {id, ...doc}];
    } else {
      await write(S.db.doc('receipts/'+id).set(doc));
      if(ed.wasPriv){ write(S.db.doc(`users/${S.uid}/receipts/${id}`).delete()).catch(()=>{}); S.secrets = S.secrets.filter(r=>r.id!==id); }
    }
    await syncTotals([doc.month, ed.oldMonth].filter(Boolean));
    const m = doc.month; closeSheet(); toast(isPriv?'Sparat – bara du ser den':'Sparat'); if(m!==S.month){ S.month=m; } render(true);
  }catch(e){ if(ED!==ed) return; ed.busy=null; ed.err = 'Kunde inte spara: '+(e.message||e.code); drawEditor(); }
}
async function deleteReceipt(){
  if(!ED?.id) return; const ed=ED, id=ed.id, img=ed.imgId;
  ed.busy='Raderar…'; drawEditor();
  try{
    if(ed.wasPriv){ await write(S.db.doc(`users/${S.uid}/receipts/${id}`).delete()); S.secrets=S.secrets.filter(r=>r.id!==id); await syncTotals([ed.oldMonth]); }
    else await write(S.db.doc('receipts/'+id).delete());
    if(img) write(S.db.doc(ed.wasPriv?`users/${S.uid}/images/${img}`:`images/${img}`).delete()).catch(()=>{});
    closeSheet(); toast('Raderat'); render(true);
  }catch(e){ ed.busy=null; ed.err='Kunde inte radera.'; drawEditor(); }
}

async function saveMe(patch){
  if(!S.uid||!S.db) return;
  const me = {...(S.me||{}), ...patch}; S.me = me; render(true);
  try{
    await write(S.db.doc(`users/${S.uid}/settings/me`).set(me));
    const months = [...new Set([...S.secrets.map(r=>r.month), ...S.ptotals.filter(t=>t.uid===S.uid).map(t=>t.month)])];
    await syncTotals(months);
    if('shareTotal' in patch) toast(me.shareTotal?'Din totalsumma delas nu':'Din totalsumma delas inte längre');
  }catch(e){ toast('Kunde inte spara inställningen'); }
}
async function syncTotals(months){
  if(!S.uid||!S.db) return;
  for(const m of new Set(months)){
    const id = m+'_'+S.uid, ex = S.ptotals.find(t=>t.id===id);
    const s = Math.round(sum(S.secrets.filter(r=>r.month===m),r=>r.sum));
    try{
      if(S.me?.shareTotal && s>0){ if(!ex || ex.sum!==s || ex.name!==(S.me.name||'')) await write(S.db.doc('ptotal/'+id).set({month:m, uid:S.uid, name:S.me.name||'', sum:s})); }
      else if(ex) await write(S.db.doc('ptotal/'+id).delete());
    }catch(_){}
  }
}

async function saveCfg(){
  const d = JSON.parse(JSON.stringify(S.draft));
  d.incomes.forEach(i=>{ i.name=i.name||'Inkomst'; if(i.amount===undefined) delete i.amount; }); d.costs=d.costs.filter(x=>x.name||x.amount); d.savings=d.savings.filter(x=>x.name||x.amount);
  d.startMonth = d.startMonth || nowYM();
  try{ await write(S.db.doc('config/budget').set(d)); S.draft=null; S.edit=false; window.scrollTo(0,0); toast('Budgeten sparad'); render(true); }
  catch(e){ toast('Kunde inte spara: '+(e.message||e.code)); }
}

/* ---------- Export / import ---------- */
function exportData(){
  const out = {format:'foffi-kassan-export', version:1, exportedAt:new Date().toISOString(), config:S.cfg, months:S.months, receipts:S.receipts.map(({...r})=>r)};
  const blob = new Blob([JSON.stringify(out,null,1)],{type:'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'foffi-kassan-'+today()+'.json'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 5000);
}
async function importData(d){
  if(d?.format!=='foffi-kassan-export') throw new Error('fel filformat');
  const recs = (d.receipts||[]).filter(r=>r && r.id && r.month);
  const msg = `Läsa in ${d.config?'budget, ':''}${Object.keys(d.months||{}).length} månader och ${recs.length} köp? Det som redan finns med samma namn skrivs över.`;
  if(!window.confirm(msg)) return;
  const entries = [];
  if(d.config) entries.push(['config/budget', d.config]);
  Object.entries(d.months||{}).forEach(([m,v])=>entries.push(['months/'+m, v]));
  recs.forEach(r=>{ const {id, assetId, ...rest} = r; entries.push(['receipts/'+id, {...rest, imgId:null, total:rest.total??null, payer:rest.payer||'', createdAt:rest.createdAt||Date.now(), updatedAt:Date.now()}]); });
  await write(S.db.batchSet(entries));
  S.draft=null; toast('Inläst: '+recs.length+' köp'); render(true);
}

/* ---------- Claude-analys (bara med API-nyckel) ---------- */
async function runAI(){
  const m=S.month, c=calc(m), p=calc(shiftM(m,-1));
  S.aiTxt[m]={busy:true, text:S.aiTxt[m]?.text}; render(true);
  const catTxt = o => Object.entries(o.byCat).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${CAT[k]?.name||k}: ${Math.round(v)} kr`).join('; ') || 'inga';
  const top = [...c.rec].sort((a,b)=>b.sum-a.sum).slice(0,8).map(r=>`${r.date} ${r.store} ${Math.round(r.sum)} kr`).join('; ');
  const stores = {}; c.rec.forEach(r=>{ const k=(r.store||'?').trim(); stores[k]=(stores[k]||{n:0,s:0}); stores[k].n++; stores[k].s+=r.sum; });
  const storeTxt = Object.entries(stores).sort((a,b)=>b[1].s-a[1].s).slice(0,8).map(([k,v])=>`${k} ${v.n} ggr ${Math.round(v.s)} kr`).join('; ');
  const prompt = `Du hjälper en svensk barnfamilj (två vuxna, två små barn) att hitta var hushållskassan läcker. Svara på svenska, rakt och konkret, max 6 korta punkter. Peka ut de 2–3 största läckorna med kronor, jämför med förra månaden där det finns data, och ge ett konkret förslag per läcka. Ingen inledning, ingen moralpredikan. Märk punkter med "- ".
Månad: ${mLabel(m)}
Inkomster: ${Math.round(c.income)} kr${c.missingInc.length?' (ej komplett ifyllt)':''}
Räkningar: ${Math.round(c.fixed)} kr. Planerat sparande: ${Math.round(c.savPlan)} kr, faktiskt överfört: ${Math.round(c.savDone)} kr.
Köp totalt: ${Math.round(c.spent)} kr i ${c.rec.length} köp${c.othSum?` (varav ${Math.round(c.othSum)} kr den andras privata köp, bara totalsumma)`:''}. Per kategori: ${catTxt(c)}.
Kategoritak: ${Object.entries(cfg().catBudgets||{}).map(([k,v])=>`${CAT[k]?.name}: ${v} kr`).join('; ')||'inga'}.
Småköp under ${SMALL} kr: ${c.small.length} st, ${Math.round(sum(c.small,r=>r.sum))} kr.
Butiker: ${storeTxt||'–'}. Största köpen: ${top||'–'}.
Ospårat (pengar som saknas utan kvitto): ${c.leak==null?'ej ifyllt':Math.round(c.leak)+' kr'}.
Kvar enligt plan: ${Math.round(c.left)} kr.
Förra månaden: köp ${Math.round(p.spent)} kr, per kategori: ${catTxt(p)}.`;
  try{ const ai = await loadAI(); S.aiTxt[m]={text: await ai.analyse(aiKey(), prompt)}; }
  catch(e){ S.aiTxt[m]={text: (aiMod&&aiMod.explainError(e)) || 'Kunde inte göra analysen just nu.'}; }
  render(true);
}

/* ---------- Start ---------- */
function stopListening(){ S.unsub.forEach(f=>{ try{f()}catch(_){} }); S.unsub=[]; }
function listen(){
  stopListening();
  const db=S.db, u=S.unsub;
  S.cfgSeen=false; S.dbErr=null;
  const timer = setTimeout(()=>{ if(!S.cfgSeen){ S.dbErr='Datan svarar inte än – kontrollera uppkopplingen.'; S.cfgSeen=true; render(true);} },10000);
  const denied = e => e?.code==='permission-denied' ? 'Ditt konto har inte behörighet till kassan. Be Daniel lägga till din e-post.' : null;
  u.push(db.doc('config/budget').onSnapshot(s=>{ clearTimeout(timer); if(S.dbErr&&S.dbErr.startsWith('Datan')) S.dbErr=null; S.cfg = s.exists ? s.data() : null; S.cfgSeen=true; render(); }, e=>{ clearTimeout(timer); S.dbErr=denied(e)||('Kunde inte läsa budgeten ('+e.code+').'); S.cfgSeen=true; render(); }));
  u.push(db.collection('months').onSnapshot(s=>{ const o={}; s.docs.forEach(d=>{ o[d.id]=d.data(); }); pendingM.forEach(m=>{ if(S.months[m]) o[m]=S.months[m]; }); S.months=o; render(); }, ()=>{}));
  u.push(db.collection('receipts').onSnapshot(s=>{ S.receipts = s.docs.map(d=>({id:d.id,...d.data()})); render(); }, e=>{ S.dbErr=denied(e)||('Kunde inte läsa kvitton ('+e.code+').'); render(); }));
  u.push(db.collection('ptotal').onSnapshot(s=>{ S.ptotals = s.docs.map(d=>({id:d.id,...d.data()})); render(); }, ()=>{}));
  u.push(db.collection(`users/${S.uid}/receipts`).onSnapshot(s=>{ S.secrets = s.docs.map(d=>({id:d.id,...d.data()})).filter(d=>d.month); render(); }, ()=>{}));
  u.push(db.doc(`users/${S.uid}/settings/me`).onSnapshot(s=>{ if(s.exists) S.me = s.data(); render(); }, ()=>{}));
}

async function start(){
  applyJul();
  render(true);
  const qs = new URLSearchParams(location.search);
  const demo = qs.get('demo');
  const conf = window.FOFFI_FIREBASE;
  let backend;
  try{
    if(demo!=null) backend = createDemo(demo==='sofie'?'sofie':'daniel');
    else if(conf && conf.apiKey) backend = await createFirebase(conf);
  }catch(e){ console.error(e); }
  if(!backend){
    S.authReady=true; S.user=null;
    $('#view').innerHTML = `<div class="login card"><img class="logo" src="icons/icon-192.png" alt=""><h1>Foffi-kassan</h1><p class="note">Appen är inte kopplad till någon databas än.</p><p><a class="btn ghost" href="?demo=daniel">Prova demoläget</a></p></div>`;
    return;
  }
  S.db=backend.db; S.auth=backend.auth; S.kind=backend.kind;
  S.auth.onChange(user=>{
    S.authReady=true; S.user=user; S.uid=user?.uid||null;
    S.me=null; S.secrets=[]; S.cfg=null; S.months={}; S.receipts=[]; S.ptotals=[]; S.draft=null;
    if(user) listen(); else stopListening();
    render(true);
  });
}
start();

if('serviceWorker' in navigator && location.protocol==='https:' ){
  navigator.serviceWorker.register('sw.js').catch(()=>{});
}
