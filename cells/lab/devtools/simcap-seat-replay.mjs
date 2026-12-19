// Usage: node devtools/simcap-seat-replay.mjs OUTPUT_DIR [shard_index shard_count [mild]]
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {add,sub,mul,norm,rng,EARTH} from '../client/simcap/model.js';
import {measure} from '../client/simcap/physics.mjs';
import {JOINTS,synergy} from '../client/simcap/pose.mjs';
import {singleSession,singleFrames} from '../client/simcap/single.mjs';
import {rotation,apply} from '../client/simcap/imu.mjs';
import {gauss,clamp,tr,product,sampleHand,tips,boardField,settlePose,newSeat,advanceSeat,placement} from './simcap-seat-plant.mjs';

const [out,shard='0',parts='1',panel='primary']=process.argv.slice(2);
assert.ok(['primary','mild'].includes(panel));
mkdirSync(out,{recursive:true});
const hz=25,frames=250,checkFrame=145;
const splits={train:[310001,84],tune:[311001,24],cal:[312001,64],test:[panel==='mild'?315001:313001,64]};
const seats=['strap','saddle'],arms=['quiet','package','ring','combined'],families=['dorsal','hybrid'];
const routines=['free_open','free_three','flat_open','form_open','form_three'];
const holds=[[.05,.05,.05,.05,.05],[.9,.9,.9,.9,.9],[.65,.05,.85,.85,.85]].map(synergy);
const vec=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const normal=(r,n)=>vec(n,()=>gauss(r));
const radians=Math.PI/180;
function velocity(curr,prev){
  const M=product(curr,tr(prev)),a=Math.acos(clamp((M[0][0]+M[1][1]+M[2][2]-1)/2,-1,1));
  const factor=hz*(a<1e-7?.5:a/(2*Math.sin(a)))/radians;
  return mul([M[1][2]-M[2][1],M[2][0]-M[0][2],M[0][1]-M[1][0]],factor);
}
function contacts(seed,rig) {
  const r=rng(seed+910000),ideal=holds.map(q=>tips(sampleHand(q,rig,'dorsal',rig.mounts)));
  // A size-matched removable form still has a persistent manufacturing/adjustment error.
  const shape=normal(r,15).map(x=>x*.65), result=[];
  const variation=2+2.5*r();
  for(let visit=0;visit<2;visit++){
    const bias=normal(r,19), weak=r()<.13;
    const offset=mul(normal(r,3),weak?1.3:.45),pad=mul(normal(r,15),.35);
    const contact={offset,pad,gap:weak?1.4:.45,preload:2,weight:weak?1.8:9};
    result.push(holds.map((q,h)=>{
      const fresh=normal(r,19);
      const free=q.map((x,j)=>clamp(x+variation*(bias[j]+fresh[j])/Math.SQRT2,JOINTS[j].min,JOINTS[j].max));
      const stop=add(ideal[h],shape);
      return {free,form:settlePose(free,rig,stop,'form',contact),flat:h?free:settlePose(free,rig,stop,'flat',contact)};
    }));
  }
  return result;
}
function run(seed,split,ordinal){
  const s=singleSession(seed,{side:'dorsal',coupling:['tight','natural','independent'][ordinal%3]});
  const f=singleFrames(s,{seconds:frames/hz,hz}),r=rng(seed+90103);
  // An outer stratum holds out the end bands of uniform hand scale and softer / stiffer contact.
  const edge=split==='test'&&ordinal%2===1;
  const size=edge?(ordinal%4===1?.87+.04*r():1.09+.04*r()):.92+.16*r();
  const rig={size,length:vec(5,()=>.94+.12*r()),config:s.rig,mounts:s.mounts};
  const fit={stiff:edge?(ordinal%4===1?.54+.15*r():1.35+.18*r()):.72+.57*r(),
    friction:.65+.7*r(),preload:.75+.5*r(),gap:.25+.55*r(),damping:.8+.4*r()};
  const home=normal(r,6).map(x=>.35*x),don=normal(r,6),redon=normal(r,6);
  function seated(seat,v){
    const a=newSeat();a.x=v.map(x=>x*.75);a.skin=a.x.slice();
    for(let i=0;i<35;i++)advanceSeat(a,seat,fit,[0,0,0,0,0,0],1/hz);
    return a;
  }
  const ringDigit=Math.floor(r()*5),sign=r()<.5?-1:1;
  const slipped=s.mounts.map((m,i)=>i===ringDigit?{...m,slide:m.slide+sign*(1+r()),clock:m.clock+sign*(10+10*r()),tilt:m.tilt+sign*(2+4*r())}:m);
  const loadDir=normal(r,6),drive=normal(r,6),tug=normal(r,6);
  const forceScale=(.8+.5*r())*(panel==='mild'?.4:1);
  const phase=vec(4,()=>2*Math.PI*r());
  const distalStress=Math.floor(ordinal/2)%2===1;
  const novelMotion=split==='test'&&Math.floor(ordinal/4)%2===1;
  const pos=f.map((a,k)=>{
    // A true finger hold crosses the load event. Independent distal motion is bounded and smooth.
    const t=k/hz;const q=a.pose.slice();
    if(distalStress&&t>1){
      for(let i=0;i<4;i++)q[5+4*i]=clamp(q[5+4*i]+16*(1-Math.exp(-3*(t-1)))*Math.sin(2.1*t+phase[i]),0,80);
    }
    // A held-out family superposes asynchronous MCP/PIP opposition pulses on the background motion.
    if(novelMotion&&t>1)for(let i=0;i<4;i++){
      const a=13*(1-Math.exp(-3*(t-1)))*Math.max(0,Math.sin((1.35+.28*i)*t+phase[i]))**2;
      const j=3+4*i;q[j]=clamp(q[j]+a,JOINTS[j].min,JOINTS[j].max);q[j+1]=clamp(q[j+1]-a,0,110);
    }
    return q;
  });
  const begin=88,end=129;
  for(let k=begin;k<end;k++)pos[k]=pos[begin].slice();
  for(let k=end;k<end+12;k++){const w=(k-end+1)/12;pos[k]=pos[begin].map((v,j)=>v+(pos[k][j]-v)*w*w*(3-2*w))}
  const load=pos.map((q,k)=>{
    const grip=(q[3]+q[7]+q[11]+q[15])/264;
    const t=k/hz, bump=Math.exp(-((t-4.05)**2)/.038);
    return vec(6,j=>forceScale*(.39*loadDir[j]*grip+.13*drive[j]*Math.sin(1.4*t+phase[j%4])+
      .14*f[k].gyro[j%3]/90+1.35*tug[j]*bump));
  });
  const proof=contacts(seed,rig), stayAmbient=EARTH;
  const revisit=apply(rotation(2*gauss(r),2*gauss(r),2*gauss(r)),EARTH);
  const cache=new Map();
  function fingers(q,family,slip){
    return sampleHand(q,rig,family,slip?slipped:s.mounts);
  }
  const motionBones=families.map(fam=>[false,true].map(slip=>pos.map(q=>fingers(q,fam,slip))));
  function proofBones(visit,h,fixture,fam,slip){
    const key=[visit,h,fixture,fam,slip].join('/');
    if(!cache.has(key))cache.set(key,fingers(proof[visit][h][fixture],fam,slip));
    return cache.get(key);
  }
  function probe(visit,seat,slip,fam,fixture,h){
    const B=boardField(proofBones(visit,h,fixture,fam,slip),fam,seat,visit?revisit:stayAmbient,s.sensors[0]);
    const nr=rng(seed*71+visit*11+h);
    const avg=[0,0,0];
    for(let k=0;k<8;k++){
      const m=measure([B],s.rig.noise,nr)[0];assert.ok(!m.rail);
      m.uT.forEach((v,j)=>avg[j]+=v/8);
    }
    return avg;
  }
  const target=motionBones[0][0].flatMap(tips);
  const output=new Float32Array(2*4*2*frames*12);
  let ix=0;
  const check={},mechanics={}, minmax={minClearanceMm:Infinity,rails:0}, checks={};
  const toWorld=f.map(v=>tr(rotation(...v.attitude)));
  const handRate=f.map((v,k)=>velocity(tr(toWorld[Math.max(k,1)]),tr(toWorld[Math.max(k,1)-1])));
  for(const seat of seats)for(const [ai,arm] of arms.entries()){
    const key=seat+'/'+arm, hasPkg=ai===1||ai===3,hasRing=ai>=2;
    for(let branch=0;branch<2;branch++){
      let state=seated(seat,don);
      const initial=placement(state,home,size);
      const pre=[],rot=[],at=[],relativeWorld=[],load24=structuredClone(state);
      for(let k=0;k<frames;k++){
        if(branch&&k===checkFrame)state=seated(seat,redon);
        const applied=hasPkg?load[k]:[0,0,0,0,0,0];
        advanceSeat(state,seat,fit,applied,1/hz);
        const p=placement(state,home,size), hw=tr(toWorld[k]);
        at.push(p);rot.push(product(p.relative,hw));relativeWorld.push(apply(toWorld[k],p.site));
        if(!branch && split==='test' && ordinal<4){
          advanceSeat(load24,seat,fit,applied,1/hz,24);
          pre.push(norm(sub(state.x,load24.x)));
        }
      }
      if(!branch){
        mechanics[key]={distance:at.map(p=>norm(sub(p.d,initial.d))),angle:at.map(p=>norm(sub(p.angles,initial.angles))),
          convergenceMax:pre.length?Math.max(...pre):null};
        const post=at[checkFrame-1];
        check[key]={};
        for(const fam of families){
          const signatures={};
          for(const fixture of ['free','flat','form']){
            signatures[fixture]=[];
            for(let h=0;h<(fixture==='flat'?1:3);h++){
              const enroll=probe(0,initial,false,fam,fixture,h);
              const ret=probe(1,post,hasRing,fam,fixture,h);
              signatures[fixture].push(...sub(ret,enroll));
            }
          }
          check[key][fam]=signatures;
        }
      }
      const nr=families.map(()=>rng(seed*89+180));
      for(let k=0;k<frames;k++){
        const p=at[k],ring=hasRing&&k>=100?1:0, prev=Math.max(0,k-1);
        for(const [di,fam] of families.entries()){
          const bones=motionBones[di][ring][k];
          for(const b of bones)minmax.minClearanceMm=Math.min(minmax.minClearanceMm,1000*norm(sub(p.site,b.marker.centre)));
          const B=boardField(bones,fam,p,f[k].ambient,s.sensors[0]);
          const m=measure([B],s.rig.noise,nr[di])[0];minmax.rails+=Number(m.rail);
          output.set(m.uT,ix);ix+=3;
        }
        const reset=branch&&k>=checkFrame&&k<checkFrame+2;
        const W=k&&!reset?velocity(rot[k],rot[prev]):apply(p.relative,handRate[k]);
        const gyro=add(W,apply(p.relative,sub(f[k].gyro,handRate[k])));
        const acc=k>1&&!reset?mul(add(sub(relativeWorld[k],mul(relativeWorld[k-1],2)),relativeWorld[k-2]),hz*hz):[0,0,0];
        const accel=add(apply(p.relative,f[k].accel),apply(rot[k],acc));
        output.set([...gyro,...accel],ix);ix+=6;
      }
    }
  }
  for(const fixture of ['free','flat','form']){
    const qs=[],ds=[],byHold=[];
    for(let h=0;h<(fixture==='flat'?1:3);h++){
      const a=proof[0][h][fixture],b=proof[1][h][fixture];
      const dq=sub(a,b);qs.push(...dq);
      const x=tips(proofBones(0,h,fixture,'dorsal',false)),y=tips(proofBones(1,h,fixture,'dorsal',false));
      const dd=[];for(let j=0;j<15;j+=3)dd.push(norm(sub(x.slice(j,j+3),y.slice(j,j+3))));
      ds.push(...dd);byHold.push({jointSq:dq.reduce((a,v)=>a+v*v,0)/dq.length,tipSq:dd.reduce((a,v)=>a+v*v,0)/dd.length});
    }
    checks[fixture]={byHold,jointSq:qs.reduce((a,x)=>a+x*x,0)/qs.length,tipSq:ds.reduce((a,x)=>a+x*x,0)/ds.length};
  }
  assert.equal(ix,output.length);assert.equal(minmax.rails,0);
  writeFileSync(out+'/'+seed+'.obs',Buffer.from(output.buffer));
  writeFileSync(out+'/'+seed+'.truth',Buffer.from(new Float32Array(target).buffer));
  writeFileSync(out+'/'+seed+'.json',JSON.stringify({seed,split,edge,distalStress,novelMotion,size,fit,ringDigit,check,mechanics,checks,minmax}));
}
if(+shard===0)writeFileSync(out+'/manifest.json',JSON.stringify({panel,hz,frames,checkFrame,splits,seats,arms,families,routines,
  hold:[88,129],training:'synthetic only',binary:'LE float32 [seat,arm,potential reseat,frame,12]; dorsal B3, hybrid B3, package gyro3, accel3; truth [frame,15] achieved tips in mm'}));
for(const [split,[start,n]] of Object.entries(splits)){
  if(panel==='mild'&&split!=='test')continue;
  for(let i=+shard;i<n;i+=+parts)run(start+i,split,i);
}
