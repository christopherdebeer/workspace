// Independent ambiguity and isolated distal-interphalangeal motion challenges.
import {writeFileSync} from 'node:fs';
import {singleSession} from '../client/simcap/single.mjs';
import {synergy,index,JOINTS} from '../client/simcap/pose.mjs';
import {solveLinear} from '../client/simcap/estimate.mjs';
import {norm,sub,dot,mul,EARTH} from '../client/simcap/model.js';
import {scale} from '../client/simcap/physics.mjs';
import {sampleHand,boardField,tips,clamp,newSeat,placement} from './simcap-seat-plant.mjs';
const families=['dorsal','hybrid'],out=[];
const free=['index','middle','little'].flatMap(f=>['mcp','pip','abd'].map(j=>index[f+'.'+j]));
const driven=['mcp','pip','dip'].map(j=>index['ring.'+j]);
const duration=75;
for(const family of families)for(let seed=314001;seed<=314008;seed++){
  const s=singleSession(seed,{side:'dorsal'}),rig={config:s.rig,mounts:s.mounts,size:1,length:[1,1,1,1,1]};
  const seat=placement(newSeat(),Array(6).fill(0),1),start=synergy([.22,.45,.50,.38,.46]);
  const sample=q=>{
    const bones=sampleHand(q,rig,family,s.mounts);
    return {b:boardField(bones,family,seat,EARTH,s.sensors[0]),tips:tips(bones)};
  };
  const field=q=>sample(q).b,packet=b=>b.map(x=>scale*Math.round(x/scale));
  const open=packet(field(synergy(Array(5).fill(.05)))), first=sample(start);
  let q=start.slice(),matched=0, unequal=0,residual=0,maxSpeed=0;
  const rows=[],ringPath=[];
  for(let k=0;k<=duration;k++){
    const t=k/duration,w=t*t*t*(10-15*t+6*t*t),previous=q.slice();
    driven.forEach((j,i)=>q[j]=start[j]+[20,12,15][i]*w);
    for(let it=0;it<18;it++){
      const b=field(q),err=sub(first.b,b);
      if(norm(err)<1e-8)break;
      const cols=free.map(j=>{const qq=q.slice();qq[j]+=.001;return mul(sub(field(qq),b),1000)});
      const gram=err.map((_,i)=>err.map((__,j)=>cols.reduce((a,v)=>a+v[i]*v[j],i===j?.0001:0)));
      const solution=solveLinear(gram,err);if(!solution)break;
      let accepted=false;
      for(const gain of [1,.5,.25,.125]){
        const qq=q.slice();free.forEach((j,i)=>qq[j]=clamp(q[j]+gain*dot(cols[i],solution),JOINTS[j].min,JOINTS[j].max));
        if(norm(sub(first.b,field(qq)))<norm(err)){q=qq;accepted=true;break}
      }
      if(!accepted)break;
    }
    const x=sample(q),err=norm(sub(x.b,first.b));residual=Math.max(residual,err);
    if(err>1e-6)break;
    matched++;maxSpeed=Math.max(maxSpeed,...sub(q,previous).map(x=>25*Math.abs(x)));
    const b=packet(x.b);if(norm(sub(b,packet(first.b)))>0)unequal++;
    rows.push(b);ringPath.push(x.tips.slice(9,12));
  }
  out.push({kind:'matched',family,seed,open,initial:packet(first.b),rows,matched,unequal,residual,maxSpeed,
    truthA:first.tips,truthB:sample(q).tips,ringPath:seed===314001?ringPath:undefined});
  for(const [i,name] of ['index','middle','ring','little'].entries()){
    const a=start.slice(),j=index[name+'.dip'];a[j]=0;
    const initial=sample(a),readings=[];
    for(let k=0;k<=duration;k++){const t=k/duration;a[j]=70*t*t*(3-2*t);readings.push(packet(field(a)))}
    out.push({kind:'distal',family,seed,digit:i+1,open,initial:packet(initial.b),rows:readings,
      truthA:initial.tips,truthB:sample(a).tips});
  }
}
writeFileSync(process.argv[2],JSON.stringify(out));
