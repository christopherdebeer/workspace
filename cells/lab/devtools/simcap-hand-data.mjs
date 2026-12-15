// Real hands through the single-sensor plant. Poses exported from a public glove dataset (KIN-MUS UJI: 22 people,
// 26 daily activities; see the 2026-12-13 hand-data note for the mapping) are put through the magnet model, and the
// learned reference (k nearest neighbours on static readings) is scored on people it never saw. It is trained on
// (a) other people's real poses, (b) the authored 'natural' hand, (c) the 'measured' hand fitted to the same data.
// node devtools/simcap-hand-data.mjs POSES.json [out.json]
import {readFileSync, writeFileSync} from 'node:fs';
import {rng} from '../client/simcap/model.js';
import {JOINTS, synergy, fieldAt, LAYOUTS, handPose} from '../client/simcap/pose.mjs';
import {COUPLING, coordsOf, singleSession} from '../client/simcap/single.mjs';
const [file, out]=process.argv.slice(2), D=JSON.parse(readFileSync(file,'utf8'));
const pct=(a,p)=>{ const s=a.slice().sort((x,y)=>x-y); return +s[Math.floor(p*(s.length-1))].toFixed(3); };
const summary=E=>({median:E.map(a=>pct(a,.5)), p90:E.map(a=>pct(a,.9)), pooledMedian:pct(E.flat(),.5), pooledP90:pct(E.flat(),.9)});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const r=rng(23), g=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
const shuffle=a=>{ for(let i=a.length-1;i>0;i--){ const j=Math.floor(r()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; };
const real=D.poses.map((p,i)=>({p, s:D.subjects[i]}));
const trainReal=shuffle(real.filter(x=>x.s<=16)).map(x=>x.p), testReal=shuffle(real.filter(x=>x.s>16)).map(x=>x.p);
const synth=cp=>()=>{ const q=[r(),r(),r()], f=cp.finger==null?[r(),r(),r()]:[0,1,2].map(()=>clamp(q[2]+cp.finger*g(),0,1)), p=synergy([q[0],q[1],...f]);
  for(let k=0;k<4;k++){ const o=3+4*k, d=cp.joint*g(); p[o]+=d; p[o+1]-=d; p[o+3]=cp.abd*g(); } p[0]+=cp.joint*.5*g(); p[1]+=cp.joint*.5*g(); return p.map((v,i)=>clamp(v,JOINTS[i].min,JOINTS[i].max)); };
const knn=(tr,te,k=10)=>{ const E=[[],[],[]]; for(const t of te){ const best=[]; for(const s of tr){ const d=(s.x[0]-t.x[0])**2+(s.x[1]-t.x[1])**2+(s.x[2]-t.x[2])**2; if(best.length<k||d<best[k-1][0]){ best.push([d,s]); best.sort((a,b)=>a[0]-b[0]); if(best.length>k) best.pop(); } }
  const m=[0,0,0]; best.forEach(([,s])=>s.y.forEach((v,a)=>m[a]+=v/k)); m.forEach((v,a)=>E[a].push(Math.abs(v-t.y[a]))); } return E; };
const NTR=20000, NTE=1500, rows=[];
// coverage: how much of the real data lies inside the model's joint ranges
const outside=JOINTS.map((j,i)=>+(real.filter(x=>x.p[i]<j.min-1||x.p[i]>j.max+1).length/real.length).toFixed(3));
const contact=+(real.slice(0,3000).filter(x=>handPose(x.p,{side:'dorsal'})[0].contact>0).length/3000).toFixed(3);
console.log('fraction outside model joint ranges', JSON.stringify(Object.fromEntries(JOINTS.map((j,i)=>[j.name,outside[i]]))), '| thumb in contact', contact);
for(const side of ['dorsal','palmar']){
  const rigs=Array.from({length:40},(_,i)=>{ const s=singleSession(3000+i,{side}); return {...s.rig,mounts:s.mounts,field:'point'}; });
  const sample=(p,c)=>({x:fieldAt(p,[LAYOUTS.A[0]],c,[0,0,0]).magnets[0].map(v=>v+.5*g()), y:coordsOf(p)});
  const sources={real:i=>trainReal[i%trainReal.length], natural:synth(COUPLING.natural), measured:synth(COUPLING.measured)};
  for(const [name,src] of Object.entries(sources)){
    const pick=typeof src==='function'&&name!=='real'?()=>src():null;
    const tr=(c,i)=>sample(name==='real'?src(i):pick(),c);
    const known=knn(Array.from({length:NTR},(_,i)=>tr(rigs[0],i)), testReal.slice(0,NTE).map(p=>sample(p,rigs[0])));
    const unknown=knn(Array.from({length:NTR},(_,i)=>tr(rigs[i%30],i)), testReal.slice(0,NTE).map((p,i)=>sample(p,rigs[30+i%10])));
    // the synthetic hand scored on itself, for comparison with how it scores on real people
    const self=name==='real'?null:knn(Array.from({length:NTR},(_,i)=>tr(rigs[0],i)), Array.from({length:NTE},()=>sample(pick(),rigs[0])));
    const row={side, train:name, test:'held-out people (subjects 17–22)', rigKnown:summary(known), rigUnknown:summary(unknown), ...(self?{selfTestRigKnown:summary(self)}:{})};
    rows.push(row); const f=x=>`${x.pooledMedian}/${x.pooledP90}`;
    console.log(`${side.padEnd(7)} train ${name.padEnd(9)} → real people: rig known ${f(row.rigKnown)} (thumb ${row.rigKnown.median[0]}, index ${row.rigKnown.median[1]}, grasp ${row.rigKnown.median[2]})  rig unknown ${f(row.rigUnknown)}${self?`  | on itself ${f(row.selfTestRigKnown)}`:''}`);
  }
}
if(out) writeFileSync(out, JSON.stringify({date:'2026-12-13', source:D.source, train:'20 000 static readings', test:'1 500 poses of subjects 17–22', coverage:{outsideRange:Object.fromEntries(JOINTS.map((j,i)=>[j.name,outside[i]])), thumbInContact:contact}, rows}, null, 1));
