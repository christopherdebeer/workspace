// Run from lab root: node devtools/simcap-geometry.mjs
import {readFileSync} from 'node:fs';
import {bits,norm,sub,add,mul} from '../client/simcap/model.js';
import {rigDefaults as c,plant} from '../client/simcap/physics.mjs';
const report=JSON.parse(readFileSync(new URL('../static/simcap/2026-12-12-gambit-replay.json',import.meta.url)));
const observed=report.templates_uT, singles=[1,2,4,8,16];
const target=singles.map(m=>norm(sub(observed[m],observed[0])));
const grid={side:['dorsal','palmar'],sensorY:[15,25,35,45,55],sensorZ:[4,9,14,19,24],closure:[.8,.9,1,1.1,1.2]};
function assess(config){
  const base=plant(bits(0),config).fingerFields[0];
  const magnitude=m=>norm(sub(plant(bits(m),config).fingerFields[0],base));
  const predictions=singles.map(magnitude);
  const loss=Math.sqrt(predictions.reduce((s,p,i)=>s+Math.log(p/target[i])**2,0)/5);
  return {config,predictions,loss};
}
let best, valid=0, invalid=0;
for(const side of grid.side)for(const sensorY of grid.sensorY)for(const sensorZ of grid.sensorZ)for(const closure of grid.closure){
  try{
    const candidate=assess({...c,side,sensorY,sensorZ,closure});valid++;
    if(!best||candidate.loss<best.loss)best=candidate;
  }catch(e){if(!(e instanceof RangeError))throw e;invalid++}
}
function compoundResults(config){
  const open=plant(bits(0),config).fingerFields[0];
  return report.held_out_compounds.map(r=>{
    const block=report.blocks.find(b=>b.mask===r.mask);
    const actual=norm(sub(block.median,observed[0]));
    const sim=norm(sub(plant(bits(r.mask),config).fingerFields[0],open));
    return {mask:r.mask,recordedDelta:actual,simulatedDelta:sim,absoluteMagnitudeError:Math.abs(actual-sim)};
  });
}
const baseline=assess(c);
console.log(JSON.stringify({grid,target,valid,invalid,baseline,best,baselineCompounds:compoundResults(c),candidateCompounds:compoundResults(best.config),
  criterion:'Equal-weight RMS log ratio of five single-finger field-change magnitudes in µT. Open baseline subtracted. No compound samples in fitting. Magnitudes discard board-to-hand rotation. Repeated analysis of one known recording; no independent validation.'},null,2));
