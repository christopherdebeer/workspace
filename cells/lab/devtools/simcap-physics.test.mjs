import assert from 'node:assert/strict';
import {rigDefaults as c, cylinder,disc,measure,earthInHand,plant,calibrate,rezero,openReference,sweep,closest,encode,hand} from '../client/simcap/physics.mjs';
import {norm,sub,rng,bits,selfTest} from '../client/simcap/model.js';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const digest=path=>createHash('sha256').update(readFileSync(new URL(path,import.meta.url))).digest('hex');
assert.ok(selfTest());
const marker={centre:[0,0,0],axis:[0,0,1],lateral:[1,0,0]};
const axisErrors=[];
for(const z of [.006,.009,.015,.03,.1]){
  const f=h=>h/Math.hypot(h,disc.radius);
  const expected=.5e6*disc.br*(f(z+disc.height/2)-f(z-disc.height/2));
  const actual=cylinder(marker,[0,0,z])[2],err=Math.abs(actual/expected-1);
  assert.ok(err<.009); axisErrors.push({z,expected,actual,relativeError:err});
}
const offaxisErrors=[];
for(const z of [.006,.012,.03]){
  const site=[z*.8,0,z*.6],dense=[];
  for(let i=0;i<12;i++) for(let j=0;j<48;j++) for(let k=0;k<10;k++){
    const a=2*Math.PI*(j+.5)/48,r=disc.radius*Math.sqrt((i+.5)/12);
    dense.push([r*Math.cos(a),r*Math.sin(a),disc.height*((k+.5)/10-.5)]);
  }
  const ref=cylinder(marker,site,'cylinder',dense), approx=cylinder(marker,site);
  const err=norm(sub(ref,approx))/norm(ref); assert.ok(err<.015);offaxisErrors.push(err);
}
assert.throws(()=>cylinder(marker,[0,0,.004]),RangeError);
assert.ok(Math.abs(norm(earthInHand({...c,handRoll:80,handPitch:-37,handYaw:101}))-norm(earthInHand(c)))<1e-9);
const reverse=cylinder({...marker,axis:[0,0,-1]},[.02,.01,.014]),forward=cylinder(marker,[.02,.01,.014]);
assert.ok(norm(forward.map((x,i)=>x+reverse[i]))<1e-8);
const rail=measure([[1e6,-1e6,0],[0,0,0]],0,rng(1));assert.ok(rail[0].rail && !rail[1].rail);
const one=hand(bits(31),c),two=hand(bits(31),{...c,remount:4});
assert.ok(Math.abs(norm(sub(one[3].marker.centre,two[3].marker.centre))-.004)<1e-12);
assert.deepEqual(one[2],two[2]);
const clean={...c,noise:0}, ideal=calibrate(clean), cleanSweep=sweep(clean,ideal);
for(const r of Object.values(cleanSweep))assert.equal(r.correct,r.n);
const bank=calibrate(c), old=JSON.stringify(bank), runs={};
const cases={same:c,remount:{...c,remount:4,tilt:20},rotate:{...c,handRoll:35,handPitch:20},
  coupled:{...c,coupling:.25},combined:{...c,remount:4,tilt:20,handRoll:35,handPitch:20,coupling:.25}};
for(const [key,config] of Object.entries(cases)){
  const banks={reuse:bank,open:rezero(bank,openReference(config,503)),six:calibrate(config,503)};
  runs[key]={config,correct:{}};
  for(const [policy,b] of Object.entries(banks)){
    const rows=sweep(config,b,1026);
    runs[key].correct[policy]=Object.fromEntries(Object.entries(rows).map(([m,r])=>[m,[r.correct,r.n,r.rails,r.fingerCorrect]]));
  }
}
assert.equal(JSON.stringify(bank),old);
const bRail=calibrate({...c,side:'palmar',sensorY:45,sensorZ:14,closure:1.2});
assert.ok(bRail.A);assert.equal(bRail.AB,null);assert.equal(bRail.diff,null);
const repeated=calibrate(c);assert.deepEqual(bank,repeated);
const open=plant(bits(0),c);
const singleDeltas=Array.from({length:5},(_,i)=>norm(sub(plant(bits(1<<i),c).fingerFields[0],open.fingerFields[0])));
const replay=JSON.parse(readFileSync(new URL('../static/simcap/2026-12-12-gambit-replay.json',import.meta.url)));
const recordedDeltas=Array.from({length:5},(_,i)=>norm(sub(replay.templates_uT[1<<i],replay.templates_uT[0])));
console.log(JSON.stringify({modelSha256:digest('../client/simcap/physics.mjs'),legacySha256:digest('../client/simcap/model.js'),axisErrors,offaxisErrors,singleDeltas,recordedDeltas,calibrationSeed:17,recalibrationSeed:503,testSeed:1026,runs},null,2));
