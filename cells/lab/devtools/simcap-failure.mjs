// Exploratory paired interventions after test scoring. No model refit.
import {readFileSync} from 'node:fs';
import {subject,exposure,splits} from '../client/simcap/corpus.mjs';
import {measure} from '../client/simcap/physics.mjs';
import {rng} from '../client/simcap/model.js';
import {decode} from '../client/simcap/decoder.mjs';
const weights=JSON.parse(readFileSync(process.argv[2]));
const interventions={
  original:s=>{}, wristPhase:s=>{s.phase+=Math.PI/2},
  nominalTilt:s=>{s.rig.tilt=0},nominalShift:s=>{s.rig.remount=0},
  nominalRing:s=>{s.rig.remount=0;s.rig.tilt=0},
  nominalClosure:s=>{s.rig.closure=1},
  nominalPalm:s=>{s.rig.sensorY=33;s.rig.sensorZ=10},
  matchedSensors:s=>{s.gradient=0;s.gain=[[1,1,1],[1,1,1]];s.bias=[[0,0,0],[0,0,0]]}
};
const results=[];
for(const seed of splits.test)for(const [name,change] of Object.entries(interventions)){
  const s=subject(seed);change(s);
  const row={seed,name,n:0,A:0,diff:0,joint:0};
  for(let tick=3;tick<3840;tick+=4){
    if(tick%120<3+Math.max(...s.travel.map((v,i)=>v+s.delay[i])))continue;
    const fields=exposure(s,tick,2);
    const obs=measure(fields,s.rig.noise,rng((Math.imul(seed,16777619)^tick)>>>0)).map(v=>v.uT);
    const target=s.order[Math.floor(tick/120)];row.n++;
    for(const mode of ['A','diff','joint'])row[mode]+=Number(decode(obs,mode,weights)===target);
  }
  results.push(row);
}
console.log(JSON.stringify(results));
