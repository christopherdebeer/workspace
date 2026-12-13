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
import {pathToFileURL} from 'node:url';
import {rng} from '../client/simcap/model.js';
import {JOINTS, fieldAt, LAYOUTS} from '../client/simcap/pose.mjs';
import {coordsOf, singleSession} from '../client/simcap/single.mjs';
const out=process.argv[2];

// finger states: [MCP, PIP, DIP] degrees
// E extended, B bent at the knuckle, C curved, W clawed-curved (ball), K clawed (PIP/DIP), X hooked, O rounded to the thumb, S closed
const F={E:[0,0,0], B:[80,5,5], C:[35,45,25], W:[35,65,40], K:[5,90,60], X:[45,95,55], O:[45,60,35], S:[85,100,60]};
// thumb states: [cmc, opp, ip] in pose.mjs's v2 thumb coordinates
const T={out:[0,5,0], side:[25,0,5], across:[55,30,40], over:[50,30,50], C:[25,40,20], O:[40,45,40], tip:[45,45,45]};
// spread: abduction of index, middle, ring, little when spread
const SPREAD=[-12,0,8,15];
/** a handshape: thumb state, four finger states (index … little), which fingers are spread (string of 0/1) */
const H=(thumb, fingers, spread='0000', abd=null)=>({thumb, fingers, spread, abd});
// BSL SignBank handshape names (Johnston/Auslan labels), share of 2 447 dominant-hand dictionary entries counted on
// 2026-12-13, finger states read from SignBank's icon sheet and standard descriptions. Left out as low-confidence
// readings: Soon, Cup, Write, Ten, Seven, Perth, Queer (9.5% of entries); Wish (crossed fingers: not in the joint
// model); Letter-n and Letter-m (no dominant-hand entries). Fist covers A (thumb alongside) and S (thumb across).
export const HANDSHAPES={
  Flat:H('side','EEEE'), Point:H('over','ESSS'), Fist:H(['side','over'],'SSSS'), Spread:H('out','EEEE','1111'),
  Good:H('out','SSSS'), Round:H('O','OOOO'), Ball:H('C','WWWW','1111'), Two:H('over','EESS',null,[-10,6,0,0]),
  Okay:H('tip','OEEE','0011'), Spoon:H('over','EESS'), Gun:H('out','ESSS'), C:H('C','CCCC'), Hook:H('over','XSSS'),
  Ambivalent:H('out','SSSE','0001'), Bad:H('over','SSSE'), Kneel:H('over','KKSS',null,[-10,6,0,0]), Thick:H('out','BBBB'),
  Eight:H('out','EESS',null,[-10,6,0,0]), Middle:H('out','EBEE','1011'), Four:H('across','EEEE','1111'),
  Three:H('over','EEES',null,[-10,4,10,0]), Small:H('C','CSSS'), Salt:H('tip','OOSS'), Rude:H('over','SESS'),
  Mother:H('over','EEES'), Nine:H('out','EEES',null,[-10,4,10,0]), Animal:H('over','ESSE','1001'), Love:H('out','ESSE','1001'),
};
export const FREQUENCY={Flat:20.4, Point:12.1, Fist:9.2, Spread:8.7, Good:4.7, Round:3.9, Ball:3.8, Two:3.7, Okay:3.6, Spoon:3.6,
  Gun:3.0, C:2.5, Hook:1.5, Ambivalent:1.5, Bad:1.4, Kneel:1.3, Thick:1.1, Eight:.9, Middle:.7, Four:.5, Three:.5, Small:.4,
  Salt:.4, Rude:.3, Mother:.3, Nine:.2, Animal:.2, Love:.05};
// one-handed number forms (british-sign.co.uk; regional variants on BSL SignBank): 10 is the 5 handshape with a twist
export const NUMBERS={1:'Point', 2:'Two', 3:'Three', 4:'Four', 5:'Spread', 6:'Good', 7:'Gun', 8:'Eight', 9:'Nine'};
export function handshapePose(h, pick=()=>0){
  const p=new Array(JOINTS.length).fill(0), t=Array.isArray(h.thumb)?h.thumb[Math.floor(pick()*h.thumb.length)]:h.thumb; [p[0],p[1],p[2]]=T[t];
  for(let k=0;k<4;k++){ const o=3+4*k, s=F[h.fingers[k]]; p[o]=s[0]; p[o+1]=s[1]; p[o+2]=s[2]; p[o+3]=h.abd?h.abd[k]:h.spread[k]==='1'?SPREAD[k]:0; }
  return p;
}

export const r=rng(41), g=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const VAR=+(process.env.BSL_VAR??1);  // production variation scale (1: joints σ 8°, spread σ 4°, thumb σ 6°)
export const produce=base=>base.map((v,i)=>clamp(v+VAR*(i<3?6:i%4===2?4:8)*g(),JOINTS[i].min,JOINTS[i].max));
const EARTH_ERR=+(process.env.BSL_EARTH??1.5), NOISE=.5;  // µT per axis: residual Earth after IMU removal (median 2–4 µT in the filter study), sensor noise
// ring designs from the ring-magnet study: magnets per ring as [clock offset, tilt (90 = along the finger), polarity]
const DESIGNS={'one':[[0,0,1]], 'two-axial':[[0,90,1],[180,90,1]], 'six-axial':[0,60,120,180,240,300].map(c=>[c,90,1])};
const DESIGN=process.env.BSL_DESIGN??'one';
const field=(p,c)=>{ const b=[0,0,0]; for(const [dc,tilt,pol] of DESIGNS[DESIGN]){ const v=fieldAt(p,[LAYOUTS.A[0]],{...c, mounts:c.mounts.map(m=>({...m, clock:m.clock+dc, tilt:m.tilt+tilt, sign:m.sign*pol}))},[0,0,0]).magnets[0]; b[0]+=v[0]; b[1]+=v[1]; b[2]+=v[2]; } return b; };
export const reading=(p,c)=>field(p,c).map(v=>v+NOISE*g()+EARTH_ERR*g());
export const knn=(tr,x,k=5)=>{ const best=[]; for(const s of tr){ let d=0; for(let j=0;j<x.length;j++) d+=(s.x[j]-x[j])**2; if(best.length<k||d<best[k-1][0]){ best.push([d,s.y]); best.sort((a,b)=>a[0]-b[0]); if(best.length>k) best.pop(); } }
  const votes={}; best.forEach(([d,y],i)=>votes[y]=(votes[y]??0)+1/(1+i)); return Object.entries(votes).sort((a,b)=>b[1]-a[1])[0][0]; };

export function evaluate(names, side, {nTest=60}={}){
  const rigs=Array.from({length:40},(_,i)=>{ const s=singleSession(4000+i,{side}); return {...s.rig,mounts:s.mounts,field:'point'}; });
  const set=(c,n,f=reading)=>names.flatMap(y=>Array.from({length:n},()=>({x:f(produce(handshapePose(HANDSHAPES[y],r)),c), y})));
  const score=(tr,te)=>{ const conf={}; let ok=0; for(const t of te){ const p=knn(tr,t.x); if(p===t.y) ok++; else { const k=t.y+'→'+p; conf[k]=(conf[k]??0)+1; } }
    const per=Object.fromEntries(names.map(n=>{ const T=te.filter(t=>t.y===n); return [n,T.filter(t=>knn(tr,t.x)===n).length/T.length]; }));
    const w=names.reduce((a,n)=>a+(FREQUENCY[n]??0),0), weighted=names.reduce((a,n)=>a+per[n]*(FREQUENCY[n]??0),0)/w;
    return {accuracy:+(ok/te.length).toFixed(3), frequencyWeighted:+weighted.toFixed(3), perShape:Object.fromEntries(Object.entries(per).map(([k,v])=>[k,+v.toFixed(2)])), confusions:Object.entries(conf).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([k,v])=>[k,+(v/te.length*names.length).toFixed(2)])}; };
  const ceiling=score(set(rigs[0],200), set(rigs[0],nTest));
  const coords=score(set(rigs[0],200,p=>coordsOf(p)), set(rigs[0],nTest,p=>coordsOf(p)));
  // enrolled: 5 productions per handshape on each of 10 test rigs
  const en=rigs.slice(30).map(c=>score(set(c,5), set(c,Math.ceil(nTest/5))));
  const mean=k=>+(en.reduce((a,b)=>a+b[k],0)/en.length).toFixed(3);
  const enrolled={accuracy:mean('accuracy'), frequencyWeighted:mean('frequencyWeighted'), worstRig:Math.min(...en.map(e=>e.accuracy)), confusions:en[0].confusions};
  const generic=score(rigs.slice(0,30).flatMap(c=>set(c,7)), rigs.slice(30).flatMap(c=>set(c,Math.ceil(nTest/10))));
  return {ceiling, enrolled, generic, coords};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
const SETS={all:Object.keys(HANDSHAPES), top12:Object.keys(FREQUENCY).slice(0,12), numbers:Object.values(NUMBERS)};
const results={date:'2026-12-13', sets:SETS, frequency:FREQUENCY, numbers:NUMBERS, noise:{sensor_uT:NOISE, earthResidual_uT:EARTH_ERR, variationScale:VAR, ringDesign:DESIGN, joint_deg:8, spread_deg:4, thumb_deg:6}, rows:[]};
for(const side of (process.env.BSL_SIDES??'dorsal,palmar').split(',')) for(const [set,names] of Object.entries(SETS)){
  const t0=Date.now(), e=evaluate(names, side); results.rows.push({side, set, n:names.length, ...e});
  const f=x=>`${(100*x.accuracy).toFixed(0)}% (freq-weighted ${(100*x.frequencyWeighted).toFixed(0)}%)`;
  console.log(`${side.padEnd(7)} ${set.padEnd(8)} n=${String(names.length).padEnd(3)} ceiling ${f(e.ceiling)} | enrolled ${f(e.enrolled)} worst rig ${(100*e.enrolled.worstRig).toFixed(0)}% | generic ${f(e.generic)} | 3 coords ${f(e.coords)}  [${((Date.now()-t0)/1000).toFixed(0)} s]`);
  console.log('   ceiling confusions', e.ceiling.confusions.slice(0,5).map(([k,v])=>`${k} ${v}`).join(', '));
}
if(out) writeFileSync(out, JSON.stringify(results,null,1));
}
