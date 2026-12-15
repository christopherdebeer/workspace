import {hand,cylinder,sensorSites,rigDefaults} from '../client/simcap/physics.mjs';
import {rng,bits,sub,norm} from '../client/simcap/model.js';
import {neutral,wearSession,worn} from '../client/simcap/wear.mjs';
import assert from 'node:assert/strict';
const fit=[51,52,53,54,55,56], validation=[151,152,153,154,155,156], test=Array.from({length:16},(_,i)=>251+i);
const cache=new Map(),timesFor=s=>[0,10,30,60,90,120,...s.map(e=>e.event),...s.map(e=>e.event+e.settle)].sort((a,b)=>a-b);
function vectors(seed,design,i){
  const bare={...design[i],sign:1},key=JSON.stringify([seed,i,bare]);
  if(cache.has(key))return cache.get(key);
  const random=rng(seed+7300),cfg={...rigDefaults,closure:.94+.12*random(),sensorY:30+6*random(),sensorZ:8+4*random()};
  const session=wearSession(seed),site=sensorSites(cfg)[0];
  const frames=timesFor(session).map(t=>{
    const mounts=worn(design,session,t);mounts[i].sign=1;
    const pair=[0,1].map(k=>cylinder(hand(Array(5).fill(k),{...cfg,mounts})[i].marker,site));
    return [pair[0],sub(pair[1],pair[0])];
  });
  cache.set(key,frames);return frames;
}
function run(design,seeds){
  return seeds.map(seed=>{
    const cols=design.map((_,i)=>vectors(seed,design,i));
    let bank,correct=0,n=0,worst=32,rail=0;
    const timeline=[];
    for(let j=0;j<cols[0].length;j++){
      const fields=Array.from({length:32},(_,mask)=>{
        const f=[20,-8,-44];
        for(let i=0;i<5;i++)for(let k=0;k<3;k++)f[k]+=design[i].sign*(cols[i][j][0][k]+((mask>>i)&1)*cols[i][j][1][k]);
        return f;
      });
      if(j===0){bank=fields;continue}
      let hits=0;
      fields.forEach((v,id)=>{
        n++;
        if(v.some(x=>Math.abs(x)>=3199.9)){rail++;return}
        let nearest=-1,dmin=Infinity;
        for(let k=0;k<32;k++){const u=bank[k],d=(v[0]-u[0])**2+(v[1]-u[1])**2+(v[2]-u[2])**2;if(d<dmin){dmin=d;nearest=k}}
        hits+=+(nearest===id);
      });
      timeline.push(hits);correct+=hits;worst=Math.min(worst,hits);
    }
    return {seed,correct,n,worst,rail,timeline};
  });
}
function metric(rows){
  const f=rows.map(r=>r.correct/r.n).sort((a,b)=>a-b);
  return f.slice(0,Math.ceil(f.length/2)).reduce((s,x)=>s+x,0)/Math.ceil(f.length/2);
}
const copy=v=>JSON.parse(JSON.stringify(v));
let best=neutral(),score=-1;
for(let mask=0;mask<16;mask++){
 const d=neutral();for(let i=1;i<5;i++)d[i].sign=mask&(1<<(i-1))?-1:1;
 const v=metric(run(d,fit));if(v>score){best=d;score=v}
}
const polarityOnly=copy(best),history=[];
for(let pass=0;pass<2;pass++)for(let i=0;i<5;i++){
 const start=copy(best);
 for(const [key,step] of [['clock',20],['slide',2],['tilt',10]])for(const sign of [-1,1]){
   const d=copy(start);d[i][key]+=sign*step;
   const v=metric(run(d,fit));if(v>score+1e-10){score=v;best=d}
 }
 history.push({pass,i,score,mount:best[i]});
}
const designs={reference:neutral(),polarityOnly,positionAndPolarity:best};
const val=Object.fromEntries(Object.entries(designs).map(([k,d])=>[k,metric(run(d,validation))]));
const chosen=Object.keys(val).sort((a,b)=>val[b]-val[a])[0];
const results=Object.fromEntries(Object.entries(designs).map(([k,d])=>[k,run(d,test)]));
assert.deepEqual(worn(best,wearSession(251),0),best);
const legacy=hand(bits(21),rigDefaults),modern=hand(bits(21),{...rigDefaults,mounts:neutral()});
legacy.forEach((x,i)=>{assert.ok(norm(sub(x.marker.centre,modern[i].marker.centre))<1e-12);assert.ok(norm(sub(x.marker.axis,modern[i].marker.axis))<1e-12)});
console.log(JSON.stringify({fit,validation,test,designs,history,val,chosen,results}));
