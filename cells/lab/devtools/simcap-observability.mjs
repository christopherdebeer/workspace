// R04: what one magnetometer reading can determine about a continuous hand, per sensor layout.
// node devtools/simcap-observability.mjs [poses=200] [out.json]
import {writeFileSync} from 'node:fs';
import {rng} from '../client/simcap/model.js';
import {rigDefaults} from '../client/simcap/physics.mjs';
import {LAYOUTS, randomPose, clearance, synergy} from '../client/simcap/pose.mjs';
import {SETS, project, observability} from '../client/simcap/estimate.mjs';
const N=Number(process.argv[2]??200), out=process.argv[3], sigma=.5, c={...rigDefaults};
const q=(a,p)=>{const s=a.filter(Number.isFinite).sort((x,y)=>x-y); if(s.length<a.length*(1-p)) return Infinity; return s[Math.min(s.length-1,Math.floor(p*a.length))];};
const rows=[];
for(const set of ['S5','F10','F14']) for(const layout of Object.keys(LAYOUTS)) for(const background of [false,true]){
  const sites=LAYOUTS[layout], r=rng(4242), names=SETS[set].names;
  const crlb=names.map(()=>[]), bgc=[[],[],[]], cond=[], ranks=[]; let near=0, n=0;
  while(n<N){
    const pose = set==='S5' ? synergy([0,1,2,3,4].map(()=>r())) : randomPose(r,.5);
    if(clearance(pose,sites,c)<.006){ near++; continue; }
    const theta=project(set,pose), o=observability(set, background?[...theta,0,0,0]:theta, sites, c, sigma, background);
    names.forEach((_,k)=>crlb[k].push(o.crlb[k]*(set==='S5'?66:1)));
    if(background) [0,1,2].forEach(k=>bgc[k].push(o.crlb[names.length+k]));
    cond.push(o.condition); ranks.push(o.rank); n++;
  }
  const full = ranks.filter(k=>k===names.length+(background?3:0)).length/N;
  const row={set, layout, readings:3*sites.length, unknowns:names.length+(background?3:0), background, fullRank:full,
    medianCondition:q(cond,.5), crlbMedianDeg:Object.fromEntries(names.map((nm,k)=>[nm,+q(crlb[k],.5).toFixed(3)])),
    crlbP90Deg:Object.fromEntries(names.map((nm,k)=>[nm,+q(crlb[k],.9).toFixed(3)])), skippedNearField:near};
  rows.push(row);
  const worst=Math.max(...Object.values(row.crlbP90Deg));
  console.log(`${set.padEnd(3)} ${layout.padEnd(4)} ${background?'bg ':'   '} readings ${String(row.readings).padStart(2)} unknowns ${String(row.unknowns).padStart(2)}  full rank ${(100*full).toFixed(0).padStart(3)}%  cond ${row.medianCondition.toExponential(1)}  CRLB worst-joint p90 ${Number.isFinite(worst)?worst.toFixed(2)+'°':'∞'}`);
}
if(out) writeFileSync(out, JSON.stringify({date:new Date().toISOString().slice(0,10), sigma_uT:sigma, poses:N, seed:4242, rig:c, layouts:LAYOUTS, rows}, null, 1));
