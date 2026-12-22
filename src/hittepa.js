/* Ett påhittat hushåll att visa upp. Bygger på dagens datum, så det ser levande ut när som helst på året. */
import { PEOPLE, SOLO, shiftM, nowYM, today } from './data.js';

const KOP = [[1,'ICA','mat',1184],[2,'','bil',742],[4,'Pizza','restaurang',285],[5,'Coop','mat',932],[6,'Vinterskor','klader',1199],[8,'','hushall',316],[9,'Willys','mat',1410],[11,'Present','present',640],[12,'Middag ute','restaurang',870],[13,'','bil',698],[15,'ICA','mat',874],[16,'Alvedon','halsa',89],[17,'Bio','noje',330],[19,'Willys','mat',1322],[20,'Lösgodis','godis',145],[21,'Krukväxt','hem',249],[24,'Coop','mat',1065],[26,'Badhuset','sport',220],[28,'ICA','mat',790]];

export function hittepa(uid, me){
  const [a,b] = SOLO ? ['Gemensamt','Gemensamt'] : PEOPLE, now=nowYM(), start=shiftM(now,-5), out={};
  const cost=(id,name,amount,owner='Gemensamt',variable=false)=>({id,name,amount,owner,variable});
  out['config/budget'] = {startMonth:start,
    incomes:[...PEOPLE.map((n,i)=>({id:'lon'+i,name:'Lön '+n,monthly:true})), {id:'bb',name:'Barnbidrag',monthly:false,amount:1250}],
    costs:[cost('hyra','Hyra',9400),cost('el','El',900,undefined,true),cost('bredband','Bredband',399),cost('hem','Hemförsäkring',310),cost('billan','Billån',2350,a),cost('mobil1','Mobil',249,a),cost('studielan','Studielån',1480,b),cost('mobil2','Mobil',249,b)],
    savings:[{id:'buffert',name:'Buffert',amount:2500,setup:true},{id:'resa',name:'Resa',amount:1500,setup:true}], catBudgets:{mat:8000}};
  const ins=Object.fromEntries([-4,-3,-2,-1].map((k,i)=>{ const date=shiftM(now,k)+'-26'; return ['i'+i,{amount:[4000,3000,3500,4000][i], date, at:Date.parse(date), who:PEOPLE[i%PEOPLE.length]}]; }));
  out['config/sparmal'] = {name:'Resa till Grekland', target:32000, by:shiftM(now,6), entries:ins, createdAt:0};
  out[`users/${uid}/settings/me`] = {name:me||PEOPLE[0]};
  for(let k=-5;k<=0;k++){
    const m=shiftM(now,k), f=1+((k+5)*7%5-2)*.06;
    out['months/'+m] = {inc:Object.fromEntries(PEOPLE.map((_,i)=>['lon'+i, [27900,26150][i]??25000])), var:k<0?{el:Math.round(900*f)}:{}, sav:{buffert:true,resa:true}};
    KOP.forEach(([d,store,cat,v],i)=>{ const date=m+'-'+String(d).padStart(2,'0'); if(date>today()) return;
      const sum=Math.round(v*f); out[`receipts/${m}-${i}`]={store,date,month:m,total:null,payer:PEOPLE[i%PEOPLE.length],items:[{name:store,amount:sum,cat}],sum,imgId:null,createdAt:i,updatedAt:i}; });
  }
  return out;
}
