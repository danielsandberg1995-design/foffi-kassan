import { createFirebase, createDemo } from './store.js';
import { hittepa } from './hittepa.js';
import { APP, PEOPLE, SOLO, CATS, CAT, S, cfg, calc, store, num, sum, today, nowYM, shiftM, uid, sleep, write, connect, setMonth, saveExpense, deleteExpense, saveMe, saveCfg, goalCalc, saveGoal, restoreGoal, deleteGoal, addToGoal, setGoalEntry, exportObj, readImport, runImport, listen, stopListening } from './data.js';

/* Kassan visar månadens pengar som en enda hög: utgifterna är färgade lager uppifrån, det tomma under är det som är kvar.
   Planen är uträkningen bakom: inkomster minus räkningar minus sparande.
   Målet är tvärtom mot högen: sidan fylls nerifrån ju närmare sparmålet man kommer. */

/* ---------- Hjälpare ---------- */
const $ = s=>document.querySelector(s);
const nf = new Intl.NumberFormat('sv-SE',{maximumFractionDigits:0});
/* Påhittade siffror: appen visar ett låtsashushåll och rör aldrig den riktiga databasen */
const fake = () => store.get('foffi.hide')==='1';
const tal = n => nf.format(Math.round(n)).replace(/−/,'-');
const kr = n => n==null||isNaN(n) ? '–' : tal(n)+' kr';
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mName = m => new Date(m+'-15T12:00').toLocaleDateString('sv-SE',{month:'long'});
const mLabel = m => m.slice(0,4)===nowYM().slice(0,4) ? mName(m) : mName(m)+' '+m.slice(0,4);
const dLabel = d => d===today() ? 'I dag' : new Date(d+'T12:00').toLocaleDateString('sv-SE',{weekday:'long',day:'numeric',month:'long'});
const cap = s => s.charAt(0).toUpperCase()+s.slice(1);
const list = a => a.length<2 ? a.join('') : a.slice(0,-1).join(', ')+' och '+a.at(-1);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Mörk eller ljus text på en färg, den som syns bäst */
const lum = h => [1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
const inkOn = h => { const l=lum(h); return 1.05/(l+.05) > (l+.05)/.056 ? '#fff' : '#111512'; };
const I = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = { lock:I('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), x:I('<path d="M6 6l12 12M18 6L6 18"/>'), back:I('<path d="M20 6H9l-6 6 6 6h11zM12 10l4 4M16 10l-4 4"/>'), chev:I('<path d="M6 9l6 6 6-6"/>'), ok:I('<path d="M5 13l4 4L19 7"/>') };

const U = {tab:'kassan', sheet:null, open:{}, edit:null, err:null, msg:null, lbl:null};
let toastUndo=null;
function toast(t, undo){
  const el=$('#toast'); toastUndo=undo||null;
  el.innerHTML=`<span>${esc(t)}</span>${undo?'<button data-act="undo">Ångra</button>':''}`; el.classList.add('on');
  clearTimeout(toast.t); toast.t=setTimeout(()=>el.classList.remove('on'), undo?6000:2600);
}

/* ---------- Utseende ---------- */
const pref = k => store.get('foffi.'+k,'auto');
const julOn = () => { const d=new Date(), m=d.getMonth(); return pref('jul')==='on' || pref('jul')==='auto' && (m===11 || m===0&&d.getDate()<=6); };
const hostTheme = document.documentElement.dataset.theme;
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
function applyTheme(){
  const d = pref('theme')==='dark' || pref('theme')==='auto' && (hostTheme ? hostTheme==='dark' : darkMQ.matches);
  document.documentElement.dataset.theme = d?'dark':'light';
  document.body.classList.toggle('jul', julOn());
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.body).backgroundColor);
}
darkMQ.addEventListener?.('change', applyTheme);
function julText(){
  if(!julOn()) return '';
  const d=new Date(), m=d.getMonth(), day=d.getDate();
  if(m===0 || m===11&&day===31) return 'Gott nytt år';
  if(m!==11) return '';
  return day<23 ? `${24-day} dagar till julafton` : day===23 ? 'I morgon är det julafton' : day<=26 ? 'God jul' : '';
}

/* ---------- Rita ---------- */
let waiting=false;
function render(){
  const f=document.activeElement;
  if(f?.matches?.('input,select') && f.closest('#plan')){ waiting=true; return; }
  waiting=false;
  const inne = S.authReady && S.user && S.cfgSeen;
  document.body.dataset.view = !S.authReady || S.user&&!S.cfgSeen ? 'wait' : !S.user ? 'login' : U.tab;
  if(S.authReady && !S.user) drawLogin();
  if(!inne) return;
  $('#mlabel').textContent = U.tab==='malet' ? 'Sparmål' : cap(mLabel(S.month));
  document.querySelectorAll('nav [data-tab]').forEach(b=>b.setAttribute('aria-current', b.dataset.tab===U.tab?'page':'false'));
  $('#banner').innerHTML = S.dbErr ? esc(S.dbErr) : '';
  if(U.tab==='kassan') drawPile(); else if(U.tab==='malet') drawGoal(); else drawPlan();
  if(U.sheet && !FORMS.has(U.sheet)) drawSheet();
}
document.addEventListener('focusout',()=>setTimeout(()=>{ if(waiting) render(); },0));

function drawLogin(){
  if($('#login').dataset.k===(U.err||'')+(U.msg||'')+'x') return;
  $('#login').dataset.k=(U.err||'')+(U.msg||'')+'x';
  const mail=$('#lemail')?.value||'';
  $('#login').innerHTML = `<div class="mark" aria-hidden="true"><i></i><i></i><i></i><i></i></div><h1>${esc(APP.namn)}</h1>`+(S.noDb
    ? `<p>Appen är inte kopplad till någon databas än.</p><a class="btn" href="?demo=${esc(PEOPLE[0].toLowerCase())}">Prova demoläget</a>`
    : `<p>Logga in med kontot som ${esc(APP.admin)} har skapat åt dig.</p>
    <form id="loginform"><label for="lemail">E-post</label><input type="email" id="lemail" autocomplete="username" required value="${esc(mail)}">
    <label for="lpw">Lösenord</label><input type="password" id="lpw" autocomplete="current-password" required>
    ${U.err?`<p class="bad" role="alert">${esc(U.err)}</p>`:''}${U.msg?`<p role="status">${esc(U.msg)}</p>`:''}
    <button class="btn">Logga in</button></form><button class="link" data-act="forgot">Glömt lösenordet?</button>`);
}

/* ---------- Kassan: högen ---------- */
function layers(c){
  const a = Object.entries(c.byCat).filter(([,v])=>v>0).map(([id,v])=>({id, name:CAT[id].name, v, color:CAT[id].color, cap:cfg().catBudgets?.[id]}));
  c.others.filter(t=>t.sum>0).forEach(t=>a.push({id:'p-'+t.uid, name:(t.name||'Den andra')+', privat', v:t.sum, color:'#c5cbc6'}));
  return a.sort((x,y)=>y.v-x.v);
}
const MINB=36;
let shown={month:null, left:null, raf:0};
function drawPile(){
  const c=calc(S.month), H=$('#pile').clientHeight, known=!!S.cfg&&!c.missingInc.length;
  drawLeft(c, known);
  const room = Math.max(MINB*2, H-$('#left').scrollHeight);
  let a=layers(c);
  const spent=sum(a,x=>x.v), share = known&&c.live>0 ? Math.min(1,spent/c.live) : .5;
  /* De minsta posterna slås ihop, så att de stora får synas i sin rätta storlek */
  let keep=a.filter(x=>Math.min(room,H*share)*x.v/spent>=MINB*.5).length;
  keep=Math.min(Math.max(keep,3), Math.floor(room/MINB)-1);
  if(a.length>keep+1){ const rest=a.slice(keep); a=[...a.slice(0,keep), {id:'rest', name:`${rest.length} mindre`, v:sum(rest,x=>x.v), color:'#9aa3a0'}]; }
  /* Höjd efter andel av det man har att leva på, men aldrig lägre än att namnet får plats */
  const area=Math.min(room, Math.max(H*share, a.length*MINB));
  const free=area-a.length*MINB;
  /* Dela ut proportionellt; små lager får minsta höjd och resten delar på det som är kvar */
  let h=a.map(x=>area*x.v/(spent||1)), low=new Set();
  for(let k=0;k<a.length;k++){ const big=a.filter((_,i)=>!low.has(i)), left=area-low.size*MINB, tot=sum(big,x=>x.v); let more=false;
    a.forEach((x,i)=>{ if(!low.has(i)){ h[i]=left*x.v/tot; if(h[i]<MINB){ low.add(i); h[i]=MINB; more=true; } } }); if(!more) break; }
  if(free<0) h=a.map(()=>area/a.length);
  const box=$('#layers'), old=new Map([...box.children].map(e=>[e.dataset.layer,e]));
  const drop = shown.month!==S.month && !calm();
  if(shown.month!==S.month){ box.replaceChildren(); old.clear(); }
  a.forEach((x,i)=>{
    let e=old.get(x.id); const fresh=!e;
    if(fresh){ e=document.createElement('button'); e.dataset.layer=x.id; e.className='layer'; e.style.height=calm()?h[i]+'px':'0px'; }
    old.delete(x.id);
    e.style.background=x.color; e.style.color=inkOn(x.color); e.style.setProperty('--fs', Math.max(16,Math.min(34,h[i]*.3)).toFixed(1)+'px'); e.style.transitionDelay=drop?i*45+'ms':'0ms';
    e.innerHTML=`<span>${esc(x.name)}</span><b>${tal(x.v)}${x.cap?`<small>${x.v>x.cap?'över':'av'} ${tal(x.cap)}</small>`:''}</b>`;
    e.setAttribute('aria-label', `${x.name}, ${kr(x.v)}${x.cap?` av ${kr(x.cap)}`:''}`);
    if(box.children[i]!==e) box.insertBefore(e, box.children[i]||null);
    if(fresh) e.offsetHeight;
    e.style.height=h[i]+'px';
  });
  old.forEach(e=>{ e.style.height='0px'; setTimeout(()=>e.remove(), calm()?0:520); });
  countTo(known?c.left:null, drop?c.live:shown.left);
  shown.month=S.month;
}
function drawLeft(c, known){
  const now=nowYM(), m=S.month, past=m<now, d=new Date(), days=new Date(d.getFullYear(),d.getMonth()+1,0).getDate()-d.getDate()+1;
  let t='', q='';
  if(!S.cfg) q=`<h1>Kassan är tom</h1><p>Börja med vad ni får in och vad som är fast. Har du en säkerhetskopia kan du läsa in den.</p><div class="acts"><button class="btn" data-act="editbudget">Bygg planen</button><button class="btn quiet" data-act="import">Läs in fil</button></div>`;
  else if(!SOLO && !S.me?.name) q=`<h1>Vem är du?</h1><p>Det du märker som privat ser bara du.</p><div class="acts">${PEOPLE.map(n=>`<button class="btn" data-iam="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
  if(q){ $('#left').innerHTML=q; shown.left=null; return; }
  if(!known) t=`<button class="link" data-act="plan-inc">Fyll i ${esc(list(c.missingInc.map(i=>i.name)))} för ${esc(mName(m))}</button>`;
  else if(c.left<0) t=`<p>${past?'Så mycket mer gick åt än ni hade.':'Mer har gått åt än ni har att leva på.'}</p>`;
  else if(m===now) t=`<p>${days===1?'Sista dagen i månaden':`Räcker till ${kr(c.left/days)} om dagen i ${days} dagar`}</p>`;
  else t=`<p>av ${kr(c.live)} att leva på</p>`;
  const jul = m===now ? julText() : '';
  $('#left').innerHTML = `<p class="when">${past?'Blev över i':'Kvar i'} ${esc(mName(m))}${jul?`<span class="jultxt">${jul}</span>`:''}</p>
    <h1 class="${known&&c.left<0?'bad':''}"><span id="big">–</span>${known?'<small>kr</small>':''}</h1>${t}
    ${c.rec.length?`<button class="link" data-layer="alla">Alla utgifter</button>`:''}`;
}
function countTo(v, from){
  cancelAnimationFrame(shown.raf); shown.left=v;
  const el=$('#big'); if(!el) return;
  if(v==null){ el.textContent='–'; return; }
  if(from==null||from===v||calm()){ el.textContent=tal(v); return; }
  const t0=performance.now(), T=750;
  const step=t=>{ const k=Math.min(1,Math.max(0,(t-t0)/T)), e=1-(1-k)**3; if($('#big')) $('#big').textContent=tal(from+(v-from)*e); if(k<1) shown.raf=requestAnimationFrame(step); };
  el.textContent=tal(from); shown.raf=requestAnimationFrame(step);
}
new ResizeObserver(()=>{ if(document.body.dataset.view==='kassan') drawPile(); }).observe($('#pile'));

/* ---------- Planen: uträkningen ---------- */
const field = (label, sub, ctl) => `<div class="f"><label>${label}${sub?`<small>${sub}</small>`:''}</label>${ctl}</div>`;
const amt = (attr, v, ph, name) => `<input class="amt" inputmode="decimal" autocomplete="off" aria-label="${esc(name)}" ${attr} value="${v??''}" placeholder="${ph??''}">`;
function drawPlan(){
  if(U.edit){ drawEdit(); return; }
  const c=calc(S.month), md=c.md, prev=S.months[shiftM(S.month,-1)]||{}, was=v=>v!=null?`Förra månaden ${kr(v)}`:'';
  const need={inc:c.missingInc.length, cost:c.estCosts.length, sav:0};
  const part=(k,sign,name,v,note,body)=>{ const o=U.open[k]??(k==='inc'&&need.inc>0);
    return `<section class="${o?'open':''}"><button class="sumrow" data-open="${k}" aria-expanded="${o}"><span>${name}${note?`<small>${note}</small>`:''}</span><b data-t="${k}">${sign}${tal(v)}</b>${IC.chev}</button>${o?`<div class="body">${body()}</div>`:''}</section>`; };
  const owners=[...new Set(c.costs.map(x=>x.owner))];
  $('#plan').innerHTML = `
    ${part('inc','','Inkomster',c.income, need.inc?`${need.inc} kvar att fylla i`:'', ()=>c.inc.map(i=>field(esc(i.name), i.monthly?was(prev.inc?.[i.id]):'Samma varje månad', amt(`data-m="inc.${esc(i.id)}"`, md.inc?.[i.id], i.monthly?'':i.amount, i.name))).join('')||'<p>Inga inkomster i planen än.</p>')}
    ${part('cost','-','Utgifter',c.fixed, need.cost?`${need.cost} väntar på faktura`:'', ()=>owners.map(o=>{ const xs=c.costs.filter(x=>x.owner===o);
      return `<h3><span>${esc(o)}</span><span>${kr(sum(xs,x=>x.val))}</span></h3>`+xs.filter(x=>x.variable).map(x=>field(esc(x.name), was(prev.var?.[x.id]), amt(`data-m="var.${esc(x.id)}"`, md.var?.[x.id], x.amount, x.name))).join('')+xs.filter(x=>!x.variable).map(x=>`<div class="f fast"><span>${esc(x.name)}</span><span>${tal(x.val)}</span></div>`).join(''); }).join('')||'<p>Inga utgifter i planen än.</p>')}
    ${part('sav','-','Sparande',c.savPlan, c.sav.length?`${c.sav.filter(s=>s.done).length} av ${c.sav.length} överförda`:'', ()=>c.sav.map(s=>`<label class="f tick"><span>${esc(s.name)}<small>${kr(s.amount)}${s.setup?'':', autogiro saknas'}</small></span><input type="checkbox" data-m="sav.${esc(s.id)}" ${s.done?'checked':''}><i>${IC.ok}</i></label>`).join('')+savedSoFar())}
    <div class="sumrow total"><span>Att leva på</span><b data-t="live">${tal(c.live)}</b></div>
    <button class="btn quiet" data-act="editbudget">Ändra planen</button>`;
}
function savedSoFar(){
  const c=cfg(), start=c.startMonth||nowYM(), ms=Object.keys(S.months).filter(m=>m>=start).sort();
  const of=m=>sum(c.savings,s=>S.months[m]?.sav?.[s.id]?s.amount:0), rows=ms.map(m=>[m,of(m)]).filter(r=>r[1]);
  if(!rows.length) return '<p>Bocka i när överföringen är gjord, så räknas den ihop här.</p>';
  const pots=c.savings.map(s=>[s.name, sum(ms,m=>S.months[m]?.sav?.[s.id]?s.amount:0)]).filter(p=>p[1]);
  return `<h3><span>Sparat sedan ${esc(mLabel(start))}</span><span>${kr(sum(rows,r=>r[1]))}</span></h3>${pots.map(p=>`<div class="f fast"><span>${esc(p[0])}</span><span>${tal(p[1])}</span></div>`).join('')}
    <h3><span>Månad för månad</span></h3>${rows.reverse().map(r=>`<div class="f fast"><span>${esc(cap(mLabel(r[0])))}</span><span>${tal(r[1])}</span></div>`).join('')}`;
}
function planTotals(){ const c=calc(S.month); for(const [k,v,s] of [['inc',c.income,''],['cost',c.fixed,'-'],['sav',c.savPlan,'-'],['live',c.live,'']]){ const e=$(`[data-t="${k}"]`); if(e) e.textContent=s+tal(v); } }

function drawEdit(){
  const d=U.edit, row=(a,k,x,chk,lbl,showAmt=true)=>`<div class="er${showAmt?'':' wide'}"><input data-b="${a}.${k}.name" id="b-${a}-${k}" value="${esc(x.name)}" placeholder="Namn" aria-label="Namn">${showAmt?amt(`data-b="${a}.${k}.amount"`,x.amount,'0','Belopp'):''}<button class="ib" data-del="${a}.${k}" aria-label="Ta bort ${esc(x.name)}">${IC.x}</button><label class="chk"><input type="checkbox" data-b="${a}.${k}.${chk}" ${x[chk]?'checked':''}>${lbl}</label></div>`;
  const owners=[...new Set([...d.costs.map(x=>x.owner||'Gemensamt'), ...(d.costs.length?[]:SOLO?['Gemensamt']:PEOPLE)])];
  $('#plan').innerHTML=`<h1>Ändra planen</h1><p>Beloppen som varje månad utgår från.</p>
    <h2>Inkomster</h2>${d.incomes.map((x,k)=>row('incomes',k,x,'monthly','Varierar, fylls i varje månad',!x.monthly)).join('')}<button class="link" data-add="incomes">Lägg till inkomst</button>
    ${owners.map(o=>`<h2>Utgifter, ${esc(o)}</h2>${d.costs.map((x,k)=>(x.owner||'Gemensamt')===o?row('costs',k,x,'variable','Varierar, fylls i när fakturan kommer'):'').join('')}<button class="link" data-add="costs" data-owner="${esc(o)}">Lägg till utgift</button>`).join('')}
    <h2>Sparande</h2>${d.savings.map((x,k)=>row('savings',k,x,'setup','Autogiro uppsatt')).join('')}<button class="link" data-add="savings">Lägg till sparande</button>
    <h2>Tak per kategori</h2><p>Valfritt.</p>${CATS.map(k=>`<div class="f"><label><i class="sw" style="background:${k.color}"></i>${esc(k.name)}</label>${amt(`data-b="catBudgets.${k.id}"`,d.catBudgets?.[k.id],'','Tak för '+k.name)}</div>`).join('')}
    <div class="savebar"><button class="btn" data-act="savecfg">Spara planen</button><button class="btn quiet" data-act="cancelcfg">Avbryt</button></div>`;
}

/* ---------- Målet: sparmålet ---------- */
/* Innehållet ritas två gånger, mörkt på bakgrunden och ljust på fyllningen. Fyllningen klipps vid rätt höjd,
   så att texten byter färg precis där nivån går. Bara det undre lagret går att trycka på. */
function drawGoal(){
  const g=goalCalc(), el=$('#goal'); let top='', acts='';
  if(!S.goalSeen){ el.replaceChildren(); return; }
  if(!el.firstChild) el.innerHTML='<div class="gl"></div><div class="gl fill" aria-hidden="true" inert></div>';
  if(!g){ top='<h1 class="ask">Vad sparar ni till?</h1><p>Sätt ett mål och fyll på när ni lagt undan pengar.</p>'; acts='<button class="btn" data-act="editgoal">Sätt ett mål</button>'; }
  else {
    const t = !g.left ? 'Ni är i mål!' : g.perMonth ? `${kr(g.perMonth)} i månaden, så är ni i mål i ${esc(mLabel(g.by))}` : `${kr(g.left)} kvar`;
    top=`<h2>${esc(g.name)}</h2><p class="num">${tal(g.saved)}<small>kr</small></p><p>av ${kr(g.target)}</p><p>${t}</p>`;
    acts=`<button class="btn" data-act="deposit">Lägg in pengar</button><div>${g.log.length?'<button class="link" data-act="goallog">Insättningar</button>':''}<button class="link" data-act="editgoal">Ändra målet</button></div>`;
  }
  const html=`<div>${top}</div><div class="gacts">${acts}</div>`;
  for(const l of el.children) if(l.dataset.h!==html){ l.dataset.h=html; l.innerHTML=html; }
  el.lastChild.offsetHeight;
  el.lastChild.style.setProperty('--p', (g?Math.max(0,Math.min(1,g.saved/g.target))*100:0)+'%');
}
function drawGoalForm(){
  const g=S.goal;
  $('#sheet').innerHTML=head(g?'Ändra målet':'Nytt sparmål')+`<form id="goalform">
    <label for="g-name">Vad sparar ni till?</label><input id="g-name" required maxlength="40" autocomplete="off" value="${esc(g?.name)}">
    <label for="g-target">Hur mycket behövs?</label><input id="g-target" required inputmode="decimal" autocomplete="off" placeholder="kr" value="${g?.target??''}">
    <label for="g-by">Klart till <small>valfritt</small></label><input id="g-by" type="month" min="${shiftM(nowYM(),1)}" placeholder="ÅÅÅÅ-MM" value="${esc(g?.by)}">
    <p class="bad" role="alert" id="g-err"></p><button class="btn">Spara</button></form>${g?'<button class="link bad" data-act="delgoal">Ta bort målet</button>':''}`;
}
function drawDeposit(){
  $('#sheet').innerHTML=head('Lägg in pengar')+`<form id="depform"><div class="seg"><button type="button" data-out="0" aria-pressed="true">Lägg in</button><button type="button" data-out="1" aria-pressed="false">Ta ut</button></div>
    <label for="d-amt">Belopp</label><input id="d-amt" required inputmode="decimal" autocomplete="off" placeholder="kr">
    <p class="bad" role="alert" id="d-err"></p><button class="btn">Spara</button></form>`;
}
const failed = e => toast('Kunde inte spara: '+(e.message||e.code));
async function submitGoal(){
  const name=$('#g-name').value.trim(), target=num($('#g-target').value), by=$('#g-by').value.trim()||null;
  const err = !name ? 'Skriv vad ni sparar till.' : !(target>0) ? 'Skriv ett belopp över noll.' : by&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(by) ? 'Skriv månaden som ÅÅÅÅ-MM.' : '';
  if(err){ $('#g-err').textContent=err; return; }
  closeSheet();
  try{ await saveGoal({name,target,by}); }catch(e){ failed(e); }
}
async function submitDeposit(){
  const v=num($('#d-amt').value), out=$('[data-out="1"]').getAttribute('aria-pressed')==='true', g=goalCalc();
  const err = !(v>0) ? 'Skriv ett belopp över noll.' : out&&v>(g?.saved||0) ? `Det finns ${kr(g?.saved||0)} att ta ut.` : '';
  if(err){ $('#d-err').textContent=err; return; }
  closeSheet(); if(!g) return;
  try{ const id=await addToGoal(out?-v:v); toast(`${kr(v)} ${out?'uttaget':'inlagt'}`, ()=>setGoalEntry(id,null).catch(failed)); }catch(e){ failed(e); }
}

/* ---------- Ark ---------- */
/* Ark med inmatning ritas inte om när ny data kommer, då försvinner det man skrivit */
const FORMS = new Set(['add','goal','deposit']);
let backTo=null;
function openSheet(k){ if(!U.sheet) backTo=document.activeElement; U.sheet=k; $('#scrim').classList.add('on'); drawSheet(); $('#sheet').scrollTop=0; $('#sheet').focus({preventScroll:true}); }
function closeSheet(){ U.sheet=null; $('#scrim').classList.remove('on'); $('#sheet').style.cssText=''; backTo?.isConnected && backTo.focus({preventScroll:true}); render(); }
const head = (t, extra='') => `<header><h2>${t}</h2>${extra}<button class="ib" data-act="close" aria-label="Stäng">${IC.x}</button></header>`;
function drawSheet(){
  const k=U.sheet, el=$('#sheet'); el.className='';
  if(k==='add') return drawAdd();
  if(k==='settings') return drawSettings();
  if(k==='goal') return drawGoalForm();
  if(k==='deposit') return drawDeposit();
  if(k==='goallog'){ const g=goalCalc(); el.innerHTML=head('Insättningar',`<b>${kr(g?.saved||0)}</b>`)+(g?.log.length?'':'<p>Inget här längre.</p>')+(g?.log||[]).map(e=>`<div class="rec"><span>${esc(cap(dLabel(e.date)))}${e.who&&!SOLO?`<small>${esc(e.who)}</small>`:''}</span><b>${tal(e.amount)}</b><button class="ib" data-delins="${esc(e.id)}" aria-label="Ta bort ${kr(e.amount)}">${IC.x}</button></div>`).join(''); return; }
  if(k==='confirm'){ const x=U.imp; el.innerHTML=head('Läs in filen?')+`<p>${x.config?'Planen, ':''}${x.goal?'sparmålet, ':''}${Object.keys(x.months).length} månader och ${x.recs.length} utgifter. Det som redan finns med samma namn skrivs över.</p><button class="btn" data-act="doimport">Läs in</button>`; return; }
  /* En kategori, eller alla utgifter */
  const c=calc(S.month), cat=CAT[k], other=c.others.find(t=>'p-'+t.uid===k);
  if(other){ el.innerHTML=head(`${esc(other.name)}, privat`,`<b>${kr(other.sum)}</b>`)+'<p>Bara summan delas, inte vad eller var.</p>'; return; }
  const rec=c.rec.filter(r=>!cat||(r.items||[]).some(i=>(CAT[i.cat]?i.cat:'ovrigt')===k)).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.createdAt||0)-(a.createdAt||0));
  if(cat){ el.className='tint'; el.style.setProperty('--c',cat.color); el.style.setProperty('--ci',inkOn(cat.color)); }
  let day=null;
  el.innerHTML=head(cat?esc(cat.name):`Utgifter i ${esc(mName(S.month))}`, `<b>${kr(cat?c.byCat[k]||0:sum(c.rec,r=>r.sum))}</b>`)+(rec.length?'':'<p>Inget här längre.</p>')+rec.map(r=>{
    const its=r.items||[], ic=CAT[its[0]?.cat]||CAT.ovrigt, v=cat?sum(its.filter(i=>(CAT[i.cat]?i.cat:'ovrigt')===k),i=>i.amount):r.sum, name=r.store||its.find(i=>i.name)?.name||ic.name;
    const d=r.date!==day?`<h3>${esc(r.date?cap(dLabel(r.date)):'Utan datum')}</h3>`:''; day=r.date;
    return `${d}<button class="rec" data-rec="${esc(r.id)}">${cat?'':`<i class="sw" style="background:${ic.color}"></i>`}<span>${esc(name)}${r.priv?`<small>${IC.lock}Privat</small>`:''}</span><b>${tal(v)}</b></button>`; }).join('');
}

/* ---------- Ny utgift ---------- */
let E=null;
/* Kategorierna man använt mest de senaste månaderna först */
function catOrder(){ const n={}; [...S.receipts,...S.secrets].filter(r=>r.month>=shiftM(nowYM(),-2)).forEach(r=>(r.items||[]).forEach(i=>n[i.cat]=(n[i.cat]||0)+1)); return [...CATS].sort((a,b)=>(n[b.id]||0)-(n[a.id]||0)); }
function openAdd(r){
  const it=r?.items||[];
  E = r ? {old:r, amt:String(it[0]?.amount??r.sum??'').replace('.',','), cat:it[0]?.cat||'ovrigt', desc:r.store||(it.length===1&&it[0].name!==CAT[it[0].cat]?.name?it[0].name:'')||'', date:r.date||today(), priv:!!r.priv, rows:it.length>1?JSON.parse(JSON.stringify(it)):null, order:catOrder()}
        : {old:null, amt:'', cat:null, desc:'', date:S.month===nowYM()?today():S.month+'-01', priv:!SOLO&&store.get('kassan.vis','private')==='private', rows:null, order:catOrder()};
  openSheet('add');
}
const amtText = s => { if(!s) return '0'; const neg=s[0]==='-', [a,b]=s.replace('-','').split(','); return (neg?'-':'')+nf.format(+a||0)+(b!=null?','+b:''); };
function drawAdd(){
  const el=$('#sheet'); el.className='add'; const c=CAT[E.cat];
  el.style.setProperty('--c', c?c.color:'var(--ink)'); el.style.setProperty('--ci', c?inkOn(c.color):'var(--bg)');
  const opt=v=>CATS.map(x=>`<option value="${x.id}" ${x.id===v?'selected':''}>${esc(x.name)}</option>`).join('');
  el.innerHTML = `<header><h2>${E.old?'Ändra utgift':'Ny utgift'}</h2>${E.old?'<button class="link bad" data-act="delrec">Ta bort</button>':''}<button class="ib" data-act="close" aria-label="Stäng">${IC.x}</button></header>`
   + (E.rows ? `<div class="rows">${E.rows.map((x,k)=>`<div class="er"><input data-r="${k}.name" aria-label="Rad" value="${esc(x.name)}">${amt(`data-r="${k}.amount"`,x.amount,'0','Belopp')}<button class="ib" data-delrow="${k}" aria-label="Ta bort raden">${IC.x}</button><select data-r="${k}.cat" aria-label="Kategori">${opt(x.cat)}</select></div>`).join('')}</div>`
     : `<output id="amount">${amtText(E.amt)}<small>kr</small></output><div class="cats" role="group" aria-label="Kategori">${E.order.map(x=>`<button data-cat="${x.id}" aria-pressed="${x.id===E.cat}" style="--k:${x.color};--ki:${inkOn(x.color)}">${esc(x.name)}</button>`).join('')}</div>`)
   + `<div class="meta"><input id="e-desc" value="${esc(E.desc)}" placeholder="Vad? Valfritt" aria-label="Beskrivning" autocomplete="off"><input type="date" id="e-date" value="${esc(E.date)}" aria-label="Datum"></div>`
   + (SOLO?'':`<div class="seg" role="group" aria-label="Vem ser utgiften"><button data-priv="1" aria-pressed="${E.priv}">Privat</button><button data-priv="0" aria-pressed="${!E.priv}">Gemensam</button></div>`)
   + (E.rows?'':`<div class="keys">${['1','2','3','4','5','6','7','8','9',',','0','<'].map(k=>`<button data-key="${k}" ${k==='<'?'aria-label="Sudda"':''}>${k==='<'?IC.back:k}</button>`).join('')}</div>`)
   + `<button class="btn save" data-act="saverec">${saveText()}</button>`;
}
const saveText = () => E.old||E.rows ? 'Spara' : !num(E.amt) ? 'Skriv ett belopp' : !E.cat ? 'Välj kategori' : 'Lägg till';
function key(k){
  let a=E.amt;
  if(k==='<') a=a.slice(0,-1); else if(k===','){ if(!a.includes(',')) a=(a||'0')+','; } else if(!/,\d\d$/.test(a) && a.replace(/\D/g,'').length<7) a = a==='0'?k:a+k;
  E.amt=a; $('#amount').innerHTML=amtText(a)+'<small>kr</small>'; $('.save').textContent=saveText();
}
async function saveRec(){
  if(!E||E.busy) return;
  const v=num(E.amt), c=CAT[E.cat];
  if(!E.rows && !v){ toast('Skriv ett belopp först'); return; }
  if(!E.rows && !c){ toast('Välj en kategori'); return; }
  if(!E.date){ toast('Välj ett datum'); return; }
  const e=E; e.busy=true;
  const items = e.rows ? e.rows.map(x=>({...x, amount:Number(x.amount)||0})) : [{...(e.old?.items?.[0]||{}), name:e.desc||c.name, amount:v, cat:e.cat}];
  const now = {store:e.desc.trim(), date:e.date, items, priv:e.priv};
  if(!e.old){ store.set('kassan.vis', e.priv?'private':'shared'); }
  try{
    /* Arket stängs först när utgiften är sparad, så inget ser ut att vara sparat som inte är det */
    const btn=$('.save'); btn.disabled=true; btn.textContent='Sparar…';
    const r=await saveExpense(now, e.old);
    if(E!==e) return;
    E=null; S.month=r.month; U.tab='kassan'; closeSheet();
    if(e.old) toast('Sparat'); else toast(`${kr(r.sum)} på ${CAT[items[0].cat].name.toLowerCase()}`, ()=>removeRec(r));
  }catch(x){ e.busy=false; if(E===e) drawAdd(); toast('Kunde inte spara: '+(x.message||x.code)); }
}
async function removeRec(r){
  try{ await deleteExpense(r); render(); toast('Borttaget', async()=>{ const {id,priv,...rest}=r; await saveExpense({store:r.store,date:r.date,items:r.items,priv:!!priv}, {...rest,id,priv}); render(); }); }
  catch(_){ toast('Kunde inte ta bort'); }
}

/* ---------- Inställningar ---------- */
function drawSettings(){
  const seg=(k,o)=>`<div class="seg" role="group">${o.map(([v,l])=>`<button data-pref="${k}:${v}" aria-pressed="${pref(k)===v}">${l}</button>`).join('')}</div>`;
  const tick=(name,sub,attr,on)=>`<label class="f tick"><span>${name}<small>${sub}</small></span><input type="checkbox" ${attr} ${on?'checked':''}><i>${IC.ok}</i></label>`;
  $('#sheet').innerHTML=head('Inställningar')
    +(SOLO||fake()?'':field('Jag är','',`<div class="seg" role="group">${PEOPLE.map(n=>`<button data-iam="${esc(n)}" aria-pressed="${S.me?.name===n}">${esc(n)}</button>`).join('')}</div>`)
      +tick('Dela summan av mina privata utgifter','Den andra ser bara en summa per månad','data-share',S.me?.shareTotal))
    +tick('Påhittade siffror','När du visar appen för någon. Inget du ändrar då sparas.','data-hide',fake())
    +(window.KASSA_DEMO||fake()?'':pushRow())+field('Utseende','',seg('theme',[['auto','Auto'],['light','Ljust'],['dark','Mörkt']]))
    +field('Jultema','1 december till 6 januari',seg('jul',[['auto','Auto'],['on','På'],['off','Av']]))
    +(window.KASSA_DEMO?'':(fake()?'':field('Säkerhetskopia','Allt utom det privata','<button class="link" data-act="export">Spara</button><button class="link" data-act="import">Läs in</button>'))
    +field('Inloggad som',esc(S.user?.email||''),'<button class="link" data-act="logout">Logga ut</button>'));
}
/* ---------- Notiser (påminnelse om lönen) ---------- */
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone===true;
const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushId = () => { try{ return localStorage.getItem('foffi.pushId')||''; }catch(_){ return ''; } };
let pushBusy = false;
function pushRow(){
  const lbl = 'Påminnelse om lönen';
  let sub = 'Den 23:e kl 11, om lönen för nästa månad inte är inlagd', ctl = '';
  if(isIOS() && !standalone()) sub = 'Öppna appen från hemskärmen för att kunna slå på den.';
  else if(!pushOK()) sub = 'Stöds inte i den här webbläsaren.';
  else if(Notification.permission==='denied') sub = 'Notiser är blockerade för appen i telefonens inställningar.';
  else if(pushBusy) ctl = '<span class="s">Vänta…</span>';
  else { const on = Notification.permission==='granted' && !!pushId(); ctl = `<button class="link" data-act="${on?'pushoff':'pushon'}">${on?'Stäng av':'Slå på'}</button>`; }
  return field(lbl, sub, ctl);
}
const b64u = s => { const b = atob((s+'='.repeat((4-s.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/')); return Uint8Array.from(b, c=>c.charCodeAt(0)); };
async function pushOn(){
  // requestPermission först, direkt i klicket (krav i iOS)
  const perm = await Notification.requestPermission();
  if(perm!=='granted'){ redrawSettings(); toast('Notiser tilläts inte'); return; }
  pushBusy = true; redrawSettings();
  try{
    const conf = await S.db.doc('config/push').get();
    if(!conf?.publicKey){ toast('Notiserna är inte färdiginställda än'); return; }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if(sub){ try{ await sub.unsubscribe(); }catch(_){ } }
    sub = await Promise.race([reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:b64u(conf.publicKey)}), sleep(20000).then(()=>{ throw new Error('timeout'); })]);
    const j = sub.toJSON();
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(j.endpoint)));
    const id = [...h.slice(0,12)].map(x=>x.toString(16).padStart(2,'0')).join('');
    const old = pushId();
    if(old && old!==id){ try{ await S.db.doc(`users/${S.uid}/push/${old}`).delete(); }catch(_){ } }
    await write(S.db.doc(`users/${S.uid}/push/${id}`).set({endpoint:j.endpoint, keys:j.keys, name:S.me?.name||'', createdAt:Date.now()}));
    localStorage.setItem('foffi.pushId', id);
    toast('Påminnelsen är påslagen i den här telefonen');
  }catch(e){ console.error(e); toast('Kunde inte slå på notiser'); }
  finally{ pushBusy = false; redrawSettings(); }
}
async function pushOff(){
  pushBusy = true; redrawSettings();
  try{
    const id = pushId();
    if(id) await write(S.db.doc(`users/${S.uid}/push/${id}`).delete());
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if(sub) await sub.unsubscribe();
    localStorage.removeItem('foffi.pushId');
    toast('Påminnelsen är avstängd');
  }catch(e){ toast('Kunde inte stänga av'); }
  finally{ pushBusy = false; redrawSettings(); }
}
function redrawSettings(){ if(U.sheet==='settings') drawSettings(); }
/* Tryck på en notis: öppna rätt månad i planen */
function gotoFromUrl(u){ try{ const x=new URL(u,location.href), m=x.searchParams.get('m'); if(/^\d{4}-\d{2}$/.test(m||'')) S.month=m; if(x.hash==='#manad'||x.hash==='#planen') U.tab='planen'; U.edit=null; if(m&&u===location.href){ x.searchParams.delete('m'); history.replaceState(null,'',x.pathname+x.search); } }catch(_){ } }
navigator.serviceWorker?.addEventListener('message', e=>{ if(e.data?.goto){ gotoFromUrl(e.data.goto); render(); } });

/* ---------- Händelser ---------- */
function go(tab){ U.tab=tab; U.edit=null; document.activeElement?.blur?.(); waiting=false; render(); window.scrollTo(0,0); if(tab==='kassan') shown.month=S.month; }
function step(k){ S.month=shiftM(S.month,k); document.activeElement?.blur?.(); render(); }
const ACT = {
  prev:()=>step(-1), next:()=>step(1), add:()=>openAdd(null), settings:()=>openSheet('settings'), close:closeSheet, saverec:saveRec, pushon:()=>pushOn(), pushoff:()=>pushOff(),
  delrec:()=>{ const r=E.old; E=null; closeSheet(); removeRec(r); },
  undo:()=>{ const f=toastUndo; toastUndo=null; $('#toast').classList.remove('on'); f?.(); },
  'plan-inc':()=>{ U.open.inc=true; go('planen'); $('#plan input')?.focus(); },
  editbudget:()=>{ go('planen'); U.edit=JSON.parse(JSON.stringify(cfg())); U.edit.catBudgets??={}; render(); window.scrollTo(0,0); },
  cancelcfg:()=>go('planen'),
  savecfg:async()=>{ try{ await saveCfg(U.edit); toast('Planen är sparad'); go('planen'); }catch(e){ toast('Kunde inte spara: '+(e.message||e.code)); } },
  logout:async()=>{ closeSheet(); await S.auth.signOut(); },
  forgot:async()=>{ const m=$('#lemail').value.trim(); U.err=U.msg=null; if(!m) U.err='Skriv in din e-post först.'; else try{ await S.auth.reset(m); U.msg=`Om kontot finns har ett mejl skickats till ${m} med en länk för nytt lösenord.`; }catch(e){ U.err='Kunde inte skicka mejlet ('+(e.code||e.message)+').'; } render(); },
  editgoal:()=>{ openSheet('goal'); if(!S.goal) $('#g-name').focus(); }, deposit:()=>{ openSheet('deposit'); $('#d-amt').focus(); }, goallog:()=>openSheet('goallog'),
  delgoal:async()=>{ const g=S.goal; closeSheet(); try{ await deleteGoal(); toast('Målet är borttaget', ()=>restoreGoal(g).catch(failed)); }catch(e){ failed(e); } },
  export:()=>{ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(exportObj(),null,1)],{type:'application/json'})); a.download=APP.namn.toLowerCase().replace(/[^a-z0-9åäö]+/g,'-')+'-'+today()+'.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),5000); },
  import:()=>$('#importfile').click(),
  doimport:async()=>{ const x=U.imp; U.imp=null; closeSheet(); try{ await runImport(x); shown.month=null; toast(`Inläst: ${x.recs.length} utgifter`); render(); }catch(e){ toast('Kunde inte läsa in: '+(e.message||e.code)); } },
};
document.addEventListener('click', e=>{
  if(e.target.id==='scrim'){ closeSheet(); return; }
  const t=e.target.closest('button'); if(!t) return; const d=t.dataset;
  if(d.act) ACT[d.act]?.();
  else if(d.key) key(d.key);
  else if(d.cat){ E.cat=d.cat; const st=$('.cats').scrollLeft; drawAdd(); $('.cats').scrollLeft=st; $(`[data-cat="${d.cat}"]`)?.focus({preventScroll:true}); }
  else if(d.priv){ E.priv=d.priv==='1'; document.querySelectorAll('[data-priv]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.priv==='1')===E.priv)); }
  else if(d.layer) openSheet(d.layer==='rest'?'alla':d.layer);
  else if(d.rec){ const p=S.secrets.find(r=>r.id===d.rec), r=p?{...p,priv:true}:S.receipts.find(r=>r.id===d.rec); if(r) openAdd(r); }
  else if(d.tab){ if(d.tab==='kassan') shown.month=null; go(d.tab); }
  else if(d.open){ U.open[d.open]=t.getAttribute('aria-expanded')!=='true'; render(); $(`[data-open="${d.open}"]`)?.focus({preventScroll:true}); }
  else if(d.out) document.querySelectorAll('[data-out]').forEach(b=>b.setAttribute('aria-pressed',b===t));
  else if(d.delins){ const e=S.goal?.entries?.[d.delins]; if(e) setGoalEntry(d.delins,null).then(()=>toast('Insättningen är borttagen', ()=>setGoalEntry(d.delins,e).catch(failed)), failed); }
  else if(d.iam) saveMe({name:d.iam});
  else if(d.pref){ const [k,v]=d.pref.split(':'); store.set('foffi.'+k,v); applyTheme(); render(); }
  else if(d.del){ const [a,k]=d.del.split('.'); U.edit[a].splice(+k,1); drawEdit(); }
  else if(d.delrow){ E.rows.splice(+d.delrow,1); if(!E.rows.length){ E.rows=null; E.amt=''; } drawAdd(); }
  else if(d.add){ const a=d.add, o={id:uid(),name:''}; if(a==='incomes') o.monthly=true; if(a==='costs'){ o.owner=d.owner; o.variable=false; } if(a==='savings') o.setup=false; U.edit[a].push(o); drawEdit(); $(`#b-${a}-${U.edit[a].length-1}`)?.focus(); }
});
document.addEventListener('input', e=>{
  const t=e.target, d=t.dataset, chk=t.type==='checkbox';
  if(d.m){ setMonth(S.month, d.m, chk?(t.checked||null):num(t.value)); if(chk) render(); else { waiting=true; planTotals(); } }
  else if(d.b){ const [a,k,f]=d.b.split('.'); if(a==='catBudgets'){ const v=num(t.value); if(v==null) delete U.edit.catBudgets[k]; else U.edit.catBudgets[k]=v; } else { U.edit[a][+k][f]=chk?t.checked:f==='name'?t.value:num(t.value); if(f==='monthly'){ if(t.checked) delete U.edit[a][+k].amount; drawEdit(); } } }
  else if(d.r){ const [k,f]=d.r.split('.'); E.rows[+k][f]=f==='amount'?num(t.value):t.value; }
  else if(t.id==='e-desc') E.desc=t.value; else if(t.id==='e-date') E.date=t.value;
  else if(d.share!=null) saveMe({shareTotal:t.checked});
  else if(d.hide!=null){ store.set('foffi.hide', t.checked?'1':'0'); pickDb(); }
});
document.addEventListener('submit', async e=>{
  e.preventDefault();
  if(e.target.id==='goalform') return submitGoal();
  if(e.target.id==='depform') return submitDeposit();
  if(e.target.id!=='loginform') return;
  U.err=U.msg=null; const b=e.target.querySelector('.btn'); b.disabled=true; b.textContent='Loggar in…';
  try{ await S.auth.signIn($('#lemail').value.trim(), $('#lpw').value); }
  catch(x){ U.err=/invalid|wrong|not-found|credential/.test(x.code||'')?'Fel e-post eller lösenord.':x.code==='auth/too-many-requests'?'För många försök. Vänta en stund.':'Kunde inte logga in ('+(x.code||x.message)+').'; $('#login').dataset.k=''; render(); }
});
document.addEventListener('keydown', e=>{
  if(!U.sheet) return;
  if(e.key==='Escape'){ closeSheet(); return; }
  if(e.key==='Tab'){ const f=[...$('#sheet').querySelectorAll('button,input,select')].filter(x=>!x.disabled), a=document.activeElement; if(e.shiftKey?(a===f[0]||a===$('#sheet')):a===f.at(-1)){ e.preventDefault(); (e.shiftKey?f.at(-1):f[0]).focus(); } return; }
  if(U.sheet!=='add'||E?.rows||e.target.matches('input,select')||e.ctrlKey||e.metaKey) return;
  if(/^\d$/.test(e.key)) key(e.key); else if(e.key===','||e.key==='.') key(','); else if(e.key==='Backspace') key('<'); else if(e.key==='Enter'&&!e.target.matches('button')) saveRec();
});
$('#importfile').addEventListener('change', async e=>{ const f=e.target.files[0]; e.target.value=''; if(!f) return; try{ U.imp=readImport(JSON.parse(await f.text())); openSheet('confirm'); }catch(x){ toast('Kunde inte läsa filen: '+(x.message||x)); } });
/* Svep i sidled för att byta månad */
let tx=null; $('#pile').addEventListener('touchstart',e=>{ tx=[e.touches[0].clientX,e.touches[0].clientY]; },{passive:true});
$('#pile').addEventListener('touchend',e=>{ if(!tx) return; const x=e.changedTouches[0].clientX-tx[0], y=e.changedTouches[0].clientY-tx[1]; tx=null; if(Math.abs(x)>60&&Math.abs(x)>2*Math.abs(y)) step(x<0?1:-1); },{passive:true});

/* ---------- Start ---------- */
let realDb=null;
/* Välj riktig eller påhittad data. Allt som är påbörjat släpps, så inget påhittat kan sparas på riktigt eller tvärtom. */
function pickDb(){
  const u=S.user, f=!!u&&fake(), name=S.me?.name;
  toastUndo=null; $('#toast').classList.remove('on'); E=null; U.edit=null; waiting=false; shown.month=null;
  S.uid = f?'hittepa':u?.uid||null;
  S.db = f?createDemo('hittepa', hittepa(S.uid,name), false).db:realDb;
  Object.assign(S,{me:null, secrets:[], cfg:null, cfgSeen:false, months:{}, receipts:[], ptotals:[], goal:null, goalSeen:false});
  if(f && (S.month>nowYM() || S.month<shiftM(nowYM(),-5))) S.month=nowYM();
  $('#sample').hidden = !f && S.kind!=='demo';
  if(u) listen(); else stopListening();
  render();
}
async function start(){
  connect({render, toast});
  applyTheme();
  document.title=APP.namn; gotoFromUrl(location.href);
  const demo = window.KASSA_DEMO || new URLSearchParams(location.search).get('demo'), conf=window.FOFFI_FIREBASE;
  let b;
  try{ if(demo!=null) b=createDemo(PEOPLE.map(n=>n.toLowerCase()).find(n=>n===demo.toLowerCase())||PEOPLE[0].toLowerCase(), window.KASSA_SEED); else if(conf?.apiKey) b=await createFirebase(conf); }catch(e){ console.error(e); }
  if(!b){ S.authReady=true; S.noDb=true; render(); return; }
  realDb=b.db; S.auth=b.auth; S.kind=b.kind;
  S.auth.onChange(u=>{
    S.authReady=true; S.user=u; if(!u) store.set('foffi.hide',null);
    pickDb();
  });
}
start();

if('serviceWorker' in navigator && !window.KASSA_DEMO && (location.protocol==='https:' || location.hostname==='localhost')){
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(reg=>document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') reg.update().catch(()=>{}); })).catch(()=>{});
  /* Ny version installerad: ladda om en gång, men aldrig mitt i en inmatning */
  let done=false; const had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{ if(done||!had) return; done=true; if(!U.sheet && !U.edit && !document.activeElement?.matches?.('input,select')) location.reload(); });
}
