// Continuous pose from one reading: bounded Levenberg–Marquardt on held-out random poses, against the Cramér–Rao bound.
// node devtools/simcap-solve.mjs [poses=60] [out.json]
import {writeFileSync} from 'node:fs';
import {rng} from '../client/simcap/model.js';
import {rigDefaults, measure, earthInHand} from '../client/simcap/physics.mjs';
import {LAYOUTS, randomPose, clearance, synergy, fieldAt} from '../client/simcap/pose.mjs';
import {SETS, project, expand, solve, observability} from '../client/simcap/estimate.mjs';
const N=Number(process.argv[2]??60), out=process.argv[3];
const pct=(a,p)=>{const s=a.slice().sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(p*s.length))];};
const cases=[
  ['S5','AB','dorsal',false],['S5','hex','dorsal',true],
  ['F10','hex','dorsal',false],['F10','hex','palmar',false],['F10','hex','palmar',true],['F10','quad','palmar',false],
  ['F14','hex','palmar',false],
  // (out of family: the hand abducts, the F10 solve assumes it does not)
  ['F10','hex','palmar',false,false],
];
const rows=[];
for(const [set,layout,side,background,family=true] of cases){
  const c={...rigDefaults,side}, sites=LAYOUTS[layout], names=SETS[set].names, r=rng(9001), noise=rng(77);
  const err=names.map(()=>[]), bound=names.map(()=>[]), worst=[]; let n=0, t0=performance.now(), its=0;
  while(n<N){
    // truth: in the set's own family (the joints it does not solve for follow its rule), ambient field at a random attitude
    const free = set==='S5' ? synergy([0,1,2,3,4].map(()=>r())) : randomPose(r,.5);
    const truthT=project(set,free), raw = family ? expand(set,truthT) : free;
    const att={...c, handYaw:360*r()-180, handPitch:150*r()-75, handRoll:120*r()-60}, ambient=earthInHand(att);
    const {field}=fieldAt(raw,sites,c,ambient);
    if(clearance(raw,sites,c)<.006) continue;
    const y=measure(field,c.noise,noise).flatMap(m=>m.uT);
    // known ambient: the IMU's attitude is taken as exact here; with background, solved as a uniform unknown instead
    const s=solve(set,y,sites,{c, ambient: background?[0,0,0]:ambient, background});
    its+=s.iterations;
    const o=observability(set, background?[...truthT,...ambient]:truthT, sites, c, c.noise, background);
    const sc=set==='S5'?66:1, e=names.map((_,k)=>Math.abs(s.theta[k]-truthT[k])*sc);
    e.forEach((v,k)=>{err[k].push(v); bound[k].push(o.crlb[k]*sc);}); worst.push(Math.max(...e)); n++;
  }
  const ms=(performance.now()-t0)/N;
  const row={set,layout,side,background,family,poses:N,msPerSolve:+ms.toFixed(1),
    medianErrDeg:Object.fromEntries(names.map((nm,k)=>[nm,+pct(err[k],.5).toFixed(2)])),
    p90ErrDeg:Object.fromEntries(names.map((nm,k)=>[nm,+pct(err[k],.9).toFixed(2)])),
    medianCrlbDeg:Object.fromEntries(names.map((nm,k)=>[nm,+pct(bound[k],.5).toFixed(2)])),
    grossFailures:worst.filter(v=>v>15).length};
  rows.push(row);
  const all=err.flat(), allB=bound.flat();
  console.log(`${set.padEnd(3)} ${layout.padEnd(4)} ${side.padEnd(6)} ${background?'bg':'  '}${family?'':' (abducting hand)'}  error median ${pct(all,.5).toFixed(2)}° p90 ${pct(all,.9).toFixed(2)}°  (bound median ${pct(allB,.5).toFixed(2)}°)  any joint >15°: ${row.grossFailures}/${N}  ${ms.toFixed(0)} ms/solve`);
}
if(out) writeFileSync(out, JSON.stringify({date:new Date().toISOString().slice(0,10), seed:{poses:9001, noise:77}, rig:rigDefaults, layouts:LAYOUTS, rows}, null, 1));
