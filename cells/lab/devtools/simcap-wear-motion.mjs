// Run after simcap-wear.mjs; pass the exported search JSON as the argument.
import {readFileSync} from 'node:fs';
import {subject,exposure} from '../client/simcap/corpus.mjs';
import {plant,closest,measure} from '../client/simcap/physics.mjs';
import {bits,rng} from '../client/simcap/model.js';
import {wearSession,worn} from '../client/simcap/wear.mjs';
const {designs}=JSON.parse(readFileSync(process.argv[2]));
const results=[];
for(let seed=901;seed<=916;seed++)for(const [layout,design] of Object.entries(designs)){
  const s=subject(seed),bank=Array.from({length:32},(_,m)=>plant(bits(m),{...s.rig,mounts:design}).field[0]);
  const session=wearSession(seed);
  for(const minutes of [0,30,60,120]){
    s.rig.mounts=worn(design,session,minutes);
    let correct=0,n=0;
    // Same three fully settled exposure windows per chord at every wear checkpoint.
    for(let segment=0;segment<32;segment++)for(const age of [67,87,107]){
      const tick=segment*120+age,field=exposure(s,tick,2);
      const obs=measure(field,s.rig.noise,rng((Math.imul(seed,16777619)^tick)>>>0))[0];
      correct+=Number(!obs.rail&&closest(obs.uT,bank)[0].mask===s.order[segment]);n++;
    }
    results.push({seed,layout,minutes,correct,n});
  }
}
console.log(JSON.stringify(results));
