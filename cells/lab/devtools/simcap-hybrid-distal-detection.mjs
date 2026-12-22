// Detection of a short isolated DIP movement after relocating one additional annulus.
// node devtools/simcap-hybrid-distal-detection.mjs > result.json
import {add,sub,mul,norm,rng} from '../client/simcap/model.js';
import {synergy} from '../client/simcap/pose.mjs';
import {singleSession} from '../client/simcap/single.mjs';
import {measure} from '../client/simcap/physics.mjs';
import {gauss,clamp,sampleHand,tips,placement,newSeat,boardField} from './simcap-seat-plant.mjs';
const layouts=['little','index+little','middle+little','ring+little'],digits=['index','middle','ring'];
const directions=r=>{const v=Array.from({length:3},()=>gauss(r));return mul(v,1/norm(v))};
const quantile=(a,p)=>a.slice().sort((x,y)=>x-y)[Math.ceil((a.length-1)*p)];
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const read=(B,seed)=>{
  const rand=rng(seed);let mean=[0,0,0];
  for(let j=0;j<8;j++){
    const m=measure([B],.5,rand)[0];if(m.rail)throw Error('board saturation');
    mean=add(mean,mul(m.uT,1/8));
  }
  return mean;
};
function trials(seed){
  const s=singleSession(seed,{side:'dorsal'}),r=rng(seed+27031);
  const rig={config:s.rig,size:.88+.24*r(),length:Array.from({length:5},()=>.94+.12*r()),mounts:s.mounts};
  const neutral=placement(newSeat(),Array(6).fill(0),rig.size),records=layouts.map(()=>[]);
  for(let rep=0;rep<8;rep++){
    const q=synergy(Array.from({length:5},()=>.18+.60*r()));
    const ambient=mul(directions(r),49),strain=newSeat();
    strain.x=[...mul(directions(r),.5),...mul(directions(r),16*Math.PI/180)];
    const after=placement(strain,Array(6).fill(0),rig.size);
    const sign=r()<.5?-1:1;
    // All poses begin at least 15 degrees from either DIP bound.
    for(let i=0;i<3;i++)q[5+4*i]=20+40*r();
    for(let li=0;li<layouts.length;li++){
      const mounts=s.mounts.map((m,i)=>{
        if(li===0||i!==li)return m;
        const halfLength=[0,8.5,9.5,9][i]*rig.size*rig.length[i];
        return {...m,segment:2,slide:clamp(m.slide+2,-halfLength+3,halfLength-3)};
      });
      const get=p=>sampleHand(p,rig,'hybrid',mounts);
      const B=(f,site)=>boardField(f,'hybrid',site,ambient,s.sensors[0]);
      const base=get(q),field=B(base,neutral),truth=tips(base),noiseSeed=seed*321+rep*2;
      const ref=read(field,noiseSeed),held=norm(sub(read(B(base,after),noiseSeed+1),ref));
      const moves=digits.map((_,i)=>{
        const p=q.slice();p[5+4*i]+=15*sign;
        const f=get(p),start=3*(i+1);
        return {clean:norm(sub(B(f,neutral),field)),
          observed:norm(sub(read(B(f,after),noiseSeed+1),ref)),
          mm:norm(sub(tips(f).slice(start,start+3),truth.slice(start,start+3)))};
      });
      records[li].push({held,moves});
    }
  }
  return records;
}
const calibration=Array.from({length:128},(_,i)=>trials(320001+i));
const test=Array.from({length:128},(_,i)=>trials(321001+i));
const out={splits:{calibration:[320001,128],test:[321001,128]},posesPerRig:8,stepDeg:15,
  disturbance:'0.5 mm translation and 1 degree rotation about random axes; 8 independent board samples per hold; common draws across arms',
  layouts:{}};
for(const [li,name] of layouts.entries()){
  const cutoff=quantile(calibration.flatMap(r=>r[li].map(x=>x.held)),.95);
  const held=test.flatMap(r=>r[li]),perRig=test.map(r=>[avg(r[li].map(x=>+(x.held>cutoff))),
    ...digits.map((_,i)=>avg(r[li].map(x=>+(x.moves[i].observed>cutoff))))]);
  out.layouts[name]={cutoffUT:cutoff,quietAlarm:avg(perRig.map(a=>a[0])),perRig,
    digits:Object.fromEntries(digits.map((d,i)=>[d,{detection:avg(perRig.map(a=>a[i+1])),
      cleanMedianUT:quantile(held.map(x=>x.moves[i].clean),.5),tipMedianMm:quantile(held.map(x=>x.moves[i].mm),.5)}]))};
}
console.log(JSON.stringify(out));
