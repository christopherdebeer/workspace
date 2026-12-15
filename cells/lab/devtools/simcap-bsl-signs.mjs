// BSL numbers 1–10 as signs, not handshapes: the palm sensor's reading plus what the IMU adds, hand orientation
// (gravity in the hand frame, from the accelerometer) and movement (gyro). One-handed forms as on british-sign.co.uk:
// 1–5 the hand upright (fingers up), 6 thumb up, 7–9 held horizontal with the thumb up, 10 the open 5 with a twist
// about the forearm. Each production is a 1 s window at 50 Hz: the handshape varies as in simcap-bsl.mjs, the
// orientation by σ 15° about each axis (signer variation), the twist of 10 by ±50–70° at 1.2–1.8 Hz; static signs
// carry 5°/s tremor. Accelerometer noise 0.02 g, gyro noise 1°/s per sample. The magnet reading's Earth-removal error
// is constant over the window (one heading error), sensor noise per sample.
// node devtools/simcap-bsl-signs.mjs [out.json]
import {writeFileSync} from 'node:fs';
import {HANDSHAPES, handshapePose, produce, reading, knn, r, g} from './simcap-bsl.mjs';
import {singleSession} from '../client/simcap/single.mjs';
const out=process.argv[2];
const UP=[0,-1,0], THUMB_UP=[1,0,0];   // gravity in the hand frame (+x little-finger side, +y distal, +z palmar)
export const SIGNS={
  1:{shape:'Point', g:UP}, 2:{shape:'Two', g:UP}, 3:{shape:'Three', g:UP}, 4:{shape:'Four', g:UP}, 5:{shape:'Spread', g:UP},
  6:{shape:'Good', g:THUMB_UP}, 7:{shape:'Gun', g:THUMB_UP}, 8:{shape:'Eight', g:THUMB_UP}, 9:{shape:'Nine', g:THUMB_UP},
  10:{shape:'Spread', g:UP, twist:true},
};
const rad=d=>d*Math.PI/180;
const rotate=(v,w)=>{ const a=Math.hypot(...w); if(a<1e-12) return v.slice(); const k=w.map(x=>x/a), c=Math.cos(a), s=Math.sin(a), d=k[0]*v[0]+k[1]*v[1]+k[2]*v[2];
  const x=[k[1]*v[2]-k[2]*v[1], k[2]*v[0]-k[0]*v[2], k[0]*v[1]-k[1]*v[0]]; return v.map((vi,i)=>vi*c+x[i]*s+k[i]*d*(1-c)); };
const HZ=50, N=50;
/** one production: [mean magnet (3, µT), mean gravity direction (3), log gyro rms (1)] */
function produceSign(sign, c){
  const pose=produce(handshapePose(HANDSHAPES[sign.shape], r)), m=[0,0,0], acc=[0,0,0]; let w2=0;
  const earth=[0,0,0].map(()=>1.5*g()), gv=rotate(sign.g, [0,0,0].map(()=>rad(15)*g()));
  const amp=rad(50+20*r()), f=1.2+.6*r(), ph=2*Math.PI*r();
  for(let k=0;k<N;k++){
    const t=k/HZ, b=reading(pose,c);  // includes per-sample sensor noise and an Earth-residual draw; the latter is replaced below
    for(let j=0;j<3;j++) m[j]+=b[j]/N;
    // twist about the forearm (distal axis): gravity is along the axis for the upright hand, so only the gyro sees it
    const th=sign.twist?amp*Math.sin(2*Math.PI*f*t+ph):0, gg=rotate(gv,[0,th,0]);
    for(let j=0;j<3;j++) acc[j]+=(gg[j]+.02*g())/N;
    const wy=sign.twist?amp*2*Math.PI*f*Math.cos(2*Math.PI*f*t+ph)*180/Math.PI:0, gyro=[5*g(), wy+5*g(), 5*g()].map(v=>v+g());
    w2+=(gyro[0]**2+gyro[1]**2+gyro[2]**2)/N;
  }
  // the per-sample Earth draws average out over the window; the real residual is one heading error, constant over it
  for(let j=0;j<3;j++) m[j]+=earth[j];
  const n=Math.hypot(...acc);
  return [...m, ...acc.map(v=>v/n), Math.log(Math.sqrt(w2))];
}
const FEATURES={'handshape only':[0,1,2], '+ orientation':[0,1,2,3,4,5], '+ orientation + movement':[0,1,2,3,4,5,6]};
export function evaluate(side, {nTest=60}={}){
  const rigs=Array.from({length:40},(_,i)=>{ const s=singleSession(4000+i,{side}); return {...s.rig,mounts:s.mounts,field:'point'}; });
  const names=Object.keys(SIGNS);
  const set=(c,n)=>names.flatMap(y=>Array.from({length:n},()=>({x:produceSign(SIGNS[y],c), y})));
  const data={ceiling:[set(rigs[0],200), set(rigs[0],nTest)], enrolled:rigs.slice(30).map(c=>[set(c,5), set(c,Math.ceil(nTest/5))]),
    generic:[rigs.slice(0,30).flatMap(c=>set(c,7)), rigs.slice(30).flatMap(c=>set(c,Math.ceil(nTest/10)))]};
  const score=(tr,te,idx)=>{ // features scaled by their spread in the training set
    const sd=idx.map(j=>{ const v=tr.map(s=>s.x[j]), mu=v.reduce((a,b)=>a+b,0)/v.length; return Math.sqrt(v.reduce((a,b)=>a+(b-mu)**2,0)/v.length)||1; });
    const P=s=>({x:idx.map((j,i)=>s.x[j]/sd[i]), y:s.y}), T=tr.map(P); let ok=0; const conf={};
    for(const t of te.map(P)){ const p=knn(T,t.x); if(p===t.y) ok++; else conf[t.y+'→'+p]=(conf[t.y+'→'+p]??0)+1; }
    return {accuracy:+(ok/te.length).toFixed(3), confusions:Object.entries(conf).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([k,v])=>[k,+(v/te.length*names.length).toFixed(2)])}; };
  const res={};
  for(const [fname,idx] of Object.entries(FEATURES)){
    const en=data.enrolled.map(([tr,te])=>score(tr,te,idx));
    res[fname]={ceiling:score(...data.ceiling,idx), enrolled:{accuracy:+(en.reduce((a,b)=>a+b.accuracy,0)/en.length).toFixed(3), worstRig:Math.min(...en.map(e=>e.accuracy))}, generic:score(...data.generic,idx)};
  }
  return res;
}
const results={date:'2026-12-13', signs:SIGNS, variationScale:+(process.env.BSL_VAR??1), rows:[]};
for(const side of ['dorsal','palmar']){
  const e=evaluate(side); results.rows.push({side, ...e});
  for(const [f,x] of Object.entries(e)) console.log(`${side.padEnd(7)} ${f.padEnd(26)} ceiling ${(100*x.ceiling.accuracy).toFixed(0)}% | enrolled ${(100*x.enrolled.accuracy).toFixed(0)}% (worst rig ${(100*x.enrolled.worstRig).toFixed(0)}%) | generic ${(100*x.generic.accuracy).toFixed(0)}%   ceiling confusions: ${x.ceiling.confusions.map(([k,v])=>k+' '+v).join(', ')}`);
}
if(out) writeFileSync(out, JSON.stringify(results,null,1));
