// BSL handshapes from one palm sensor. Each handshape is authored as joint angles from its verbal description
// (sources in the 2026-12-13 BSL note): each finger extended, bent at the knuckle, curved, clawed, hooked or closed,
// spread or together, and the thumb out, alongside, across, opposed or touching. Each production varies (joints σ 8°,
// spread σ 4°, thumb σ 6°), goes through the v2 hand (thumb contact included) and the magnet model, with sensor noise
// and the IMU's Earth-removal error. A k-nearest-neighbour classifier on the three magnet numbers is scored:
//   ceiling   the rig known exactly and 200 training productions per handshape (an upper bound)
//   enrolled  the wearer makes each handshape 5 times on their own rig, then signs (a short per-user calibration)
//   generic   trained on 30 other rigs, tested on 10 unseen ones (no per-user calibration)
//   coords    the same as ceiling, but from the true thumb/index/grasp coordinates: what the 3-coordinate model keeps
// node devtools/simcap-bsl.mjs [out.json]
import {writeFileSync} from 'node:fs';
import {rng} from '../client/simcap/model.js';
import {JOINTS, fieldAt, LAYOUTS} from '../client/simcap/pose.mjs';
import {coordsOf, singleSession} from '../client/simcap/single.mjs';
const out=process.argv[2];

// finger states: [MCP, PIP, DIP] degrees
const F={E:[0,0,0], B:[80,5,5], C:[35,45,25], K:[5,90,60], X:[45,95,55], O:[45,60,35], S:[85,100,60]};
// thumb states: [cmc, opp, ip] in pose.mjs's v2 thumb coordinates
const T={out:[0,5,0], side:[25,0,5], across:[55,30,40], over:[50,30,50], C:[25,40,20], O:[40,45,40], tip:[45,45,45]};
// spread: abduction of index, middle, ring, little when spread
const SPREAD=[-12,0,8,15];
/** a handshape: thumb state, four finger states (index … little), which fingers are spread (string of 0/1) */
const H=(thumb, fingers, spread='0000', abd=null)=>({thumb, fingers, spread, abd});
export const HANDSHAPES={
  // filled in from the sourced inventory
};
export function handshapePose(h){
  const p=new Array(JOINTS.length).fill(0); [p[0],p[1],p[2]]=T[h.thumb];
  for(let k=0;k<4;k++){ const o=3+4*k, s=F[h.fingers[k]]; p[o]=s[0]; p[o+1]=s[1]; p[o+2]=s[2]; p[o+3]=h.abd?h.abd[k]:h.spread[k]==='1'?SPREAD[k]:0; }
  return p;
}

const r=rng(41), g=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const produce=base=>base.map((v,i)=>clamp(v+(i<3?6:i%4===2?4:8)*g(),JOINTS[i].min,JOINTS[i].max));
const EARTH_ERR=1.5, NOISE=.5;  // µT per axis: residual Earth after IMU removal (median 2–4 µT in the filter study), sensor noise
const reading=(p,c)=>fieldAt(p,[LAYOUTS.A[0]],c,[0,0,0]).magnets[0].map(v=>v+NOISE*g()+EARTH_ERR*g());
const knn=(tr,x,k=5)=>{ const best=[]; for(const s of tr){ let d=0; for(let j=0;j<x.length;j++) d+=(s.x[j]-x[j])**2; if(best.length<k||d<best[k-1][0]){ best.push([d,s.y]); best.sort((a,b)=>a[0]-b[0]); if(best.length>k) best.pop(); } }
  const votes={}; best.forEach(([d,y],i)=>votes[y]=(votes[y]??0)+1/(1+i)); return Object.entries(votes).sort((a,b)=>b[1]-a[1])[0][0]; };

export function evaluate(names, side, {nTest=60}={}){
  const rigs=Array.from({length:40},(_,i)=>{ const s=singleSession(4000+i,{side}); return {...s.rig,mounts:s.mounts,field:'point'}; });
  const base=Object.fromEntries(names.map(n=>[n,handshapePose(HANDSHAPES[n])]));
  const set=(c,n,f=reading)=>names.flatMap(y=>Array.from({length:n},()=>({x:f(produce(base[y]),c), y})));
  const score=(tr,te)=>{ const conf={}; let ok=0; for(const t of te){ const p=knn(tr,t.x); if(p===t.y) ok++; else { const k=t.y+'→'+p; conf[k]=(conf[k]??0)+1; } }
    return {accuracy:+(ok/te.length).toFixed(3), confusions:Object.entries(conf).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([k,v])=>[k,+(v/te.length*names.length).toFixed(2)])}; };
  const ceiling=score(set(rigs[0],200), set(rigs[0],nTest));
  const coords=score(set(rigs[0],200,p=>coordsOf(p)), set(rigs[0],nTest,p=>coordsOf(p)));
  // enrolled: 5 productions per handshape on each of 10 test rigs
  const en=rigs.slice(30).map(c=>score(set(c,5), set(c,Math.ceil(nTest/5))));
  const enrolled={accuracy:+(en.reduce((a,b)=>a+b.accuracy,0)/en.length).toFixed(3), worstRig:Math.min(...en.map(e=>e.accuracy)), confusions:en[0].confusions};
  const generic=score(rigs.slice(0,30).flatMap(c=>set(c,7)), rigs.slice(30).flatMap(c=>set(c,Math.ceil(nTest/10))));
  return {ceiling, enrolled, generic, coords};
}
