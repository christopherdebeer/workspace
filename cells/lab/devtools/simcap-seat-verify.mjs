// Analytic, native-source and replay invariants. Usage: node devtools/simcap-seat-verify.mjs DIR
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {add,sub,norm} from '../client/simcap/model.js';
import {rigDefaults} from '../client/simcap/physics.mjs';
import {synergy,fieldAt} from '../client/simcap/pose.mjs';
import {newSeat,advanceSeat,placement,sampleHand,boardField} from './simcap-seat-plant.mjs';
const dir=process.argv[2], m=JSON.parse(readFileSync(dir+'/manifest.json','utf8'));
const mounts=[1,1,-1,1,-1].map((sign,i)=>({sign,clock:-13+i*5,slide:.3*i,radius:7+.08*i,tilt:2.1*i}));
const q=synergy([.25,.3,.65,.5,.2]),rig={config:rigDefaults,mounts,size:1,length:Array(5).fill(1)};
const seat=placement(newSeat(),Array(6).fill(0),1);
seat.site=[.001,.033,.009];
const sensor={offset:[0,0,0],gain:[1,1,1]},zero=[0,0,0];
const native=fieldAt(q,[seat.site],{...rigDefaults,mounts:mounts.map((a,i)=>i===4?{...a,slide:a.slide+2,segment:2}:a)},zero).field[0];
const calculated=fam=>boardField(sampleHand(q,rig,fam,mounts),fam,seat,zero,sensor);
assert.ok(norm(sub(native,calculated('dorsal')))<1e-9);
// Independent fixture from the 15 December equal-volume polarity runner (thumb radial, four annuli).
assert.ok(norm(sub(calculated('hybrid'),[1.749203953127413,-93.98836179418336,-17.245687033133137]))<1e-9);
for(const design of ['strap','saddle']){
  const state=newSeat(),fit={stiff:1,friction:1,preload:1,gap:.5,damping:1};
  advanceSeat(state,design,fit,[0,0,0,0,0,0],1);
  assert.ok(state.x.every(x=>x===0));
}
let rigs=0;const hash=createHash('sha256');
for(const [start,count] of Object.values(m.splits))for(let i=0;i<count;i++){
  const seed=start+i;
  const files=['obs','truth','json'].map(ext=>readFileSync(dir+'/'+seed+'.'+ext));
  for(const f of files)hash.update(f);
  const numeric=f=>new Float32Array(f.buffer,f.byteOffset,f.length/4);
  const obs=numeric(files[0]),truth=numeric(files[1]);
  assert.ok(obs.every(Number.isFinite)&&truth.every(Number.isFinite));
  assert.equal(obs.length,2*4*2*250*12);assert.equal(truth.length,250*15);
  const row=(s,a,b,k)=>obs.subarray(((((s*4+a)*2+b)*250)+k)*12,((((s*4+a)*2+b)*250)+k+1)*12);
  for(let k=0;k<250;k++){
    if(k>=m.hold[0]&&k<m.hold[1])assert.deepEqual(truth.subarray(k*15,k*15+15),truth.subarray(m.hold[0]*15,(m.hold[0]+1)*15));
    for(let s=0;s<2;s++)for(let a=0;a<4;a++){
      if(k<m.checkFrame)assert.deepEqual(row(s,a,0,k),row(s,a,1,k));
      if(a>=2)for(const b of [0,1]){
        const p=row(s,a,b,k),p0=row(s,a-2,b,k);
        assert.deepEqual(k<100?p:p.subarray(6),k<100?p0:p0.subarray(6));
      }
    }
  }
  rigs++;
}
console.log(JSON.stringify({rigs,raw_sha256_in_split_seed_order_obs_truth_json:hash.digest('hex'),
  checks:['dorsal and hybrid field parity','zero-load equilibrium','finite samples','bit-identical pre-intervention branches',
  'identical inertial channels under isolated ring slip','bit-identical magnetic samples before ring slip','achieved fingertips held fixed']}));
