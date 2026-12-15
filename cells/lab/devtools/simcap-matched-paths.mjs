// Construct matched palm-field histories with a stationary wrist and fixed mounts.
// The adjacent observation site is a diagnostic, never a constraint on the inverse.
import {writeFileSync} from 'node:fs';
import {distalMount} from './simcap-distal-mounts.mjs';
import {index,JOINTS,LAYOUTS,synergy,fieldAt,handPose} from '../client/simcap/pose.mjs';
import {singleSession} from '../client/simcap/single.mjs';
import {solveLinear} from '../client/simcap/estimate.mjs';
import {norm,sub,EARTH} from '../client/simcap/model.js';
import {scale} from '../client/simcap/physics.mjs';
const free=['index','middle','little'].flatMap(n=>['mcp','pip','abd'].map(j=>index[n+'.'+j]));
const ring=['mcp','pip','dip'].map(j=>index['ring.'+j]);
const hz=25,steps=75;
const attempts=[];
for(const layout of ['little','both']){
 for(let seed=106001;seed<=106012;seed++){
  const session=singleSession(seed,{side:'dorsal'});
  const start=synergy([.22,.45,.5,.38,.46]);
  const bones=handPose(start,{...session.rig,mounts:session.mounts});
  const rig={...session.rig,mounts:session.mounts.map((m,i)=>i===4||(layout==='both'&&i===3)?distalMount(m,bones[i]).mount:m)};
  const field=p=>fieldAt(p,LAYOUTS.A,rig,[0,0,0]).field[0];
  const initial=fieldAt(start,LAYOUTS.AB,rig,[0,0,0]),target=initial.field[0];
  let p=[...start], maxResidual=0, maxSpeed=0, count=0, minClearance=Infinity, unequalPackets=0, last=null;
  const packet=b=>b.map((v,j)=>Math.round(((v+EARTH[j])*session.sensors[0].gain[j]+session.sensors[0].offset[j])/scale));
  const limits=(v,i)=>Math.max(JOINTS[i].min,Math.min(JOINTS[i].max,v));
  for(let k=0;k<=steps;k++){
    const prior=[...p],t=k/steps,a=t*t*t*(10-15*t+6*t*t);
    ring.forEach((j,i)=>p[j]=start[j]+[20,12,15][i]*a);
    for(let it=0;it<18;it++){
      const ref=field(p),res=sub(target,ref);
      if(norm(res)<1e-8)break;
      const cols=free.map(i=>{const trial=[...p];trial[i]+=.001;return sub(field(trial),ref).map(d=>d/.001)});
      const gram=res.map((_,i)=>res.map((__,j)=>cols.reduce((s,c)=>s+c[i]*c[j],i===j?.0001:0)));
      const u=solveLinear(gram,res);
      if(!u)break;
      const move=cols.map(c=>c.reduce((s,v,i)=>s+v*u[i],0));
      let accepted=false;
      for(const step of [1,.5,.25,.125]){
        const trial=[...p];free.forEach((j,i)=>trial[j]=limits(p[j]+step*move[i],j));
        if(norm(sub(target,field(trial)))<norm(res)){p=trial;accepted=true;break}
      }
      if(!accepted)break;
    }
    const sample=fieldAt(p,LAYOUTS.AB,rig,[0,0,0]);
    const residual=norm(sub(target,sample.field[0]));
    if(residual>1e-6)break;
    maxResidual=Math.max(maxResidual,residual);
    maxSpeed=Math.max(maxSpeed,...p.map((v,i)=>hz*Math.abs(v-prior[i])));
    minClearance=Math.min(minClearance,...sample.fingers.flatMap(f=>LAYOUTS.AB.map(s=>1000*norm(sub(f.marker.centre,s)))));
    if(packet(sample.field[0]).some((v,j)=>v!==packet(target)[j]))unequalPackets++;
    last={seconds:k/hz,ringTipMm:1000*norm(sub(sample.fingers[3].pts.at(-1),initial.fingers[3].pts.at(-1))),
      auxiliaryFieldUT:norm(sub(sample.field[1],initial.field[1])),endpoint:p.slice()};
    count++;
  }
  attempts.push({seed,layout,framesMatched:count,maxResidualUT:maxResidual,maxSpeedDegS:maxSpeed,
    minClearanceMm:minClearance,unequalPackets,start,last});
 }
}
writeFileSync(process.argv[2],JSON.stringify({samples:steps+1,hz,diagnosticBaselineMm:28,attempts},null,1)+'\n');
