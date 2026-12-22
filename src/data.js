/* Data: läge, uträkningar och allt som sparas. Inget här ritar något; app.js skickar in `onChange`. */
/* Appens namn och personer kommer från kassa.json (läggs in av build.mjs) */
export const APP = __KASSA__;
export const PEOPLE = APP.personer;
export const SOLO = PEOPLE.length < 2;
export const CATS = [
  {id:'mat',name:'Mat',color:'#1f7a4d'},
  {id:'godis',name:'Godis & läsk',color:'#e8833a'},
  {id:'hushall',name:'Hushåll',color:'#2b6cb0'},
  {id:'barn',name:'Barn',color:'#d9568b'},
  {id:'klader',name:'Kläder',color:'#6b4aa0'},
  {id:'sport',name:'Sport & fritid',color:'#1e9a8a'},
  {id:'bil',name:'Bil',color:'#3c4650'},
  {id:'restaurang',name:'Äta ute',color:'#e6b53c'},
  {id:'halsa',name:'Apotek',color:'#c23b3b'},
  {id:'hem',name:'Hem & trädgård',color:'#8a5a3c'},
  {id:'elektronik',name:'Elektronik',color:'#3b4cc0'},
  {id:'noje',name:'Nöje',color:'#9a3fa8'},
  {id:'present',name:'Presenter',color:'#f09aae'},
  {id:'djur',name:'Husdjur',color:'#b79a7c'},
  {id:'ovrigt',name:'Övrigt',color:'#9aa3a0'}
];
export const CAT = Object.fromEntries(CATS.map(c=>[c.id,c]));
const EMPTY_CFG = {startMonth:null, incomes:[], costs:[], savings:[], catBudgets:{}};

export const store = { get:(k,d)=>{ try{ return localStorage.getItem(k)??d; }catch(_){ return d; } }, set:(k,v)=>{ try{ v==null?localStorage.removeItem(k):localStorage.setItem(k,v); }catch(_){ } } };
export const num = v => { if(v===''||v==null) return null; const n=parseFloat(String(v).replace(/\s/g,'').replace(',','.')); return isNaN(n)?null:n; };
export const sum = (a,f=x=>x) => a.reduce((s,x)=>s+(Number(f(x))||0),0);
const p2 = n => String(n).padStart(2,'0');
export const today = () => { const d=new Date(); return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate()); };
export const nowYM = () => today().slice(0,7);
export const shiftM = (m,k) => { let [y,mo]=m.split('-').map(Number); mo+=k; while(mo<1){mo+=12;y--} while(mo>12){mo-=12;y++} return y+'-'+p2(mo); };
export const uid = () => Math.random().toString(36).slice(2,10);
export const sleep = ms => new Promise(r=>setTimeout(r,ms));
/* Skriv till databasen men vänta max ett par sekunder. Offline köas skrivningen och skickas när nätet är tillbaka. */
export const write = p => Promise.race([p, sleep(2500)]);

export const S = {db:null, auth:null, kind:null, user:null, uid:null, authReady:false, cfg:null, cfgSeen:false, months:{}, receipts:[], secrets:[], ptotals:[], me:null, goal:null, goalSeen:false, month:nowYM(), dbErr:null, unsub:[]};
export const cfg = () => S.cfg || EMPTY_CFG;
let render = ()=>{}, toast = ()=>{};
export const connect = o => { render=o.render; toast=o.toast; };

export function calc(m){
  const c = cfg(), md = S.months[m]||{};
  const inc = c.incomes.map(i=>({...i, val: md.inc?.[i.id]!=null ? md.inc[i.id] : (i.monthly ? null : i.amount)}));
  const costs = c.costs.map(x=>{ const has = md.var?.[x.id]!=null; return {...x, owner:x.owner||'Gemensamt', val: has? md.var[x.id] : x.amount, est: x.variable && !has}; });
  const sav = c.savings.map(s=>({...s, done: !!md.sav?.[s.id]}));
  const rec = [...S.receipts.filter(r=>r.month===m), ...S.secrets.filter(r=>r.month===m).map(r=>({...r, priv:true}))];
  const byCat = {}; rec.forEach(r=>(r.items||[]).forEach(it=>{ const k=CAT[it.cat]?it.cat:'ovrigt'; byCat[k]=(byCat[k]||0)+(Number(it.amount)||0); }));
  const others = S.ptotals.filter(t=>t.month===m && t.uid!==S.uid);
  const income = sum(inc,i=>i.val), fixed = sum(costs,x=>x.val), savPlan = sum(sav,s=>s.amount);
  const spent = sum(rec,r=>r.sum) + sum(others,t=>t.sum), live = income-fixed-savPlan;
  return {md, inc, costs, sav, rec, byCat, others, income, fixed, savPlan, savDone:sum(sav.filter(s=>s.done),s=>s.amount), spent, live, left:live-spent, missingInc:inc.filter(i=>i.val==null), estCosts:costs.filter(x=>x.est)};
}

/* ---------- Månadsdata ---------- */
const timers={}, chains={}, pendingM=new Set();
export function setMonth(m, path, val){
  const md = S.months[m] = JSON.parse(JSON.stringify(S.months[m]||{}));
  const [a,b] = path.split('.');
  if(b){ md[a] = md[a]||{}; if(val==null) delete md[a][b]; else md[a][b]=val; }
  else { if(val==null) delete md[a]; else md[a]=val; }
  const db = S.db; /* läget kan hinna bytas innan det sparas */
  clearTimeout(timers[m]); pendingM.add(m);
  timers[m] = setTimeout(()=>{
    const data = JSON.parse(JSON.stringify(md));
    chains[m] = (chains[m]||Promise.resolve()).then(()=>write(db.doc('months/'+m).set(data))).catch(e=>toast('Kunde inte spara: '+(e.message||e.code))).finally(()=>{ if(!timers[m]||timers[m]._done) pendingM.delete(m); });
    timers[m] = {_done:true};
  }, 600);
}


/* ---------- Utgifter ---------- */
const recPath = (id,priv,u) => priv ? `users/${u}/receipts/${id}` : 'receipts/'+id;
const imgPath = (id,priv,u) => priv ? `users/${u}/images/${id}` : 'images/'+id;
/* `old` är utgiften som den såg ut innan (null om den är ny). Okända fält på en gammal utgift följer med. */
export async function saveExpense(e, old){
  const db = S.db, u = S.uid;
  const id = old?.id || Date.now().toString(36)+uid(), priv = !SOLO && e.priv, wasPriv = !!old?.priv;
  const {id:_i, priv:_p, ...keep} = old||{};
  const doc = {total:null, imgId:null, payer:S.me?.name||'', createdAt:Date.now(), ...keep, store:e.store, date:e.date, month:e.date.slice(0,7), items:e.items, sum:Math.round(sum(e.items,i=>i.amount)*100)/100, updatedAt:Date.now()};
  if(old && doc.imgId && priv!==wasPriv){ const d = await db.doc(imgPath(doc.imgId,wasPriv,u)).get(); if(d){ await write(db.doc(imgPath(doc.imgId,priv,u)).set(d)); write(db.doc(imgPath(doc.imgId,wasPriv,u)).delete()).catch(()=>{}); } }
  await write(db.doc(recPath(id,priv,u)).set(doc));
  if(old && priv!==wasPriv) write(db.doc(recPath(id,wasPriv,u)).delete()).catch(()=>{});
  if(S.db!==db) return {id, priv, ...doc};
  S.secrets = S.secrets.filter(r=>r.id!==id); S.receipts = S.receipts.filter(r=>r.id!==id);
  (priv?S.secrets:S.receipts).push({id,...doc});
  if(priv||wasPriv) await syncTotals([doc.month, old?.month].filter(Boolean));
  return {id, priv, ...doc};
}
export async function deleteExpense(r){
  const db = S.db, u = S.uid;
  await write(db.doc(recPath(r.id,r.priv,u)).delete());
  if(S.db!==db) return;
  S.secrets = S.secrets.filter(x=>x.id!==r.id); S.receipts = S.receipts.filter(x=>x.id!==r.id);
  if(r.imgId) write(db.doc(imgPath(r.imgId,r.priv,u)).delete()).catch(()=>{});
  if(r.priv) await syncTotals([r.month]);
}
export async function saveMe(patch){
  if(!S.uid||!S.db) return;
  S.me = {...(S.me||{}), ...patch}; render();
  try{ await write(S.db.doc(`users/${S.uid}/settings/me`).set(S.me)); await syncTotals([...S.secrets.map(r=>r.month), ...S.ptotals.filter(t=>t.uid===S.uid).map(t=>t.month)]); }
  catch(_){ toast('Kunde inte spara inställningen'); }
}
async function syncTotals(months){
  if(!S.uid||!S.db) return;
  const {db, uid, me, secrets, ptotals} = S;
  for(const m of new Set(months)){
    const id = m+'_'+uid, ex = ptotals.find(t=>t.id===id);
    const s = Math.round(sum(secrets.filter(r=>r.month===m),r=>r.sum));
    try{
      if(me?.shareTotal && s>0){ if(!ex || ex.sum!==s || ex.name!==(me.name||'')) await write(db.doc('ptotal/'+id).set({month:m, uid:uid, name:me.name||'', sum:s})); }
      else if(ex) await write(db.doc('ptotal/'+id).delete());
    }catch(_){}
  }
}


export async function saveCfg(draft){
  const d = JSON.parse(JSON.stringify(draft));
  d.incomes.forEach(i=>{ i.name=i.name||'Inkomst'; }); d.costs=d.costs.filter(x=>x.name||x.amount); d.savings=d.savings.filter(x=>x.name||x.amount);
  d.startMonth = d.startMonth || nowYM();
  await write(S.db.doc('config/budget').set(d));
}

/* ---------- Sparmål ---------- */
/* Ett gemensamt mål i config/sparmal. Varje insättning har en egen nyckel och sparas med merge,
   så att två telefoner kan lägga in samtidigt. En borttagen insättning är null. */
const goalDoc = () => S.db.doc('config/sparmal');
export function goalCalc(){
  const g=S.goal; if(!g?.target) return null;
  const log=Object.entries(g.entries||{}).filter(([,e])=>e).map(([id,e])=>({id,...e})).sort((a,b)=>b.at-a.at);
  const saved=Math.round(sum(log,e=>e.amount)*100)/100, left=Math.max(0,g.target-saved);
  const [y,m]=(g.by||'').split('-').map(Number), [ny,nm]=nowYM().split('-').map(Number), months=g.by?(y-ny)*12+m-nm:null;
  return {...g, log, saved, left, months, perMonth: left&&months>0 ? Math.ceil(left/months) : null};
}
export const saveGoal = ({name,target,by}) => write(S.goal ? goalDoc().merge({name,target,by}) : goalDoc().set({name,target,by,entries:{},createdAt:Date.now()}));
export const restoreGoal = g => write(goalDoc().set(g));
export const deleteGoal = () => write(goalDoc().delete());
export async function addToGoal(amount){ const id=Date.now().toString(36)+uid(); await write(goalDoc().merge({entries:{[id]:{amount, date:today(), at:Date.now(), who:S.me?.name||''}}})); return id; }
export const setGoalEntry = (id, e) => write(goalDoc().merge({entries:{[id]:e}}));

/* ---------- Säkerhetskopia ---------- */
export const exportObj = () => ({format:'foffi-kassan-export', version:1, exportedAt:new Date().toISOString(), config:S.cfg, months:S.months, receipts:S.receipts, goal:S.goal});
export function readImport(d){
  if(d?.format!=='foffi-kassan-export') throw new Error('fel filformat');
  return {config:d.config, months:d.months||{}, goal:d.goal?.target?d.goal:null, recs:(d.receipts||[]).filter(r=>r&&r.id&&r.month)};
}
export async function runImport({config, months, recs, goal}){
  const entries = Object.entries(months).map(([m,v])=>['months/'+m, v]);
  if(config) entries.unshift(['config/budget', config]);
  if(goal) entries.push(['config/sparmal', goal]);
  recs.forEach(({id, assetId, ...r})=>entries.push(['receipts/'+id, {...r, imgId:null, total:r.total??null, payer:r.payer||'', createdAt:r.createdAt||Date.now(), updatedAt:Date.now()}]));
  await write(S.db.batchSet(entries));
}

/* ---------- Lyssna på databasen ---------- */
export function stopListening(){ S.unsub.forEach(f=>{ try{f()}catch(_){} }); S.unsub=[]; }
export function listen(){
  stopListening();
  const db=S.db, u=S.unsub;
  S.cfgSeen=false; S.dbErr=null;
  const timer = setTimeout(()=>{ if(!S.cfgSeen){ S.dbErr='Ingen kontakt med databasen. Kontrollera uppkopplingen.'; S.cfgSeen=true; render();} },10000);
  const denied = e => e?.code==='permission-denied' ? 'Ditt konto har inte behörighet till kassan. Be '+APP.admin+' lägga till din e-post.' : null;
  u.push(db.doc('config/budget').onSnapshot(s=>{ clearTimeout(timer); if(S.dbErr&&S.dbErr.startsWith('Datan')) S.dbErr=null; S.cfg = s.exists ? s.data() : null; S.cfgSeen=true; render(); }, e=>{ clearTimeout(timer); S.dbErr=denied(e)||('Kunde inte läsa budgeten ('+e.code+').'); S.cfgSeen=true; render(); }));
  u.push(db.doc('config/sparmal').onSnapshot(s=>{ S.goal = s.exists ? s.data() : null; S.goalSeen=true; render(); }, ()=>{}));
  u.push(db.collection('months').onSnapshot(s=>{ const o={}; s.docs.forEach(d=>{ o[d.id]=d.data(); }); pendingM.forEach(m=>{ if(S.months[m]) o[m]=S.months[m]; }); S.months=o; render(); }, ()=>{}));
  u.push(db.collection('receipts').onSnapshot(s=>{ S.receipts = s.docs.map(d=>({id:d.id,...d.data()})); render(); }, e=>{ S.dbErr=denied(e)||('Kunde inte läsa kvitton ('+e.code+').'); render(); }));
  u.push(db.collection('ptotal').onSnapshot(s=>{ S.ptotals = s.docs.map(d=>({id:d.id,...d.data()})); render(); }, ()=>{}));
  u.push(db.collection(`users/${S.uid}/receipts`).onSnapshot(s=>{ S.secrets = s.docs.map(d=>({id:d.id,...d.data()})).filter(d=>d.month); render(); }, ()=>{}));
  u.push(db.doc(`users/${S.uid}/settings/me`).onSnapshot(s=>{ if(s.exists) S.me = s.data(); render(); }, ()=>{}));
}
