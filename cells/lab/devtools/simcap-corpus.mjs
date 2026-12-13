import {splits,subject,analog,exposure,sessionRows,header} from '../client/simcap/corpus.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
const dir=process.argv[2]||'simcap-generated';
mkdirSync(dir,{recursive:true});
const errors={};
for(const nodes of [0,1,2,4,8]){
  const e=[];
  for(const seed of [701,702,703,704]){
    const s=subject(seed);
    for(let tick=3;tick<3840;tick+=17){
      const ref=exposure(s,tick,32).flat(),v=(nodes?exposure(s,tick,nodes):analog(s,tick,true)).flat();
      e.push(...v.map((x,i)=>Math.abs(x-ref[i])));
    }
  }
  e.sort((a,b)=>a-b);
  errors[nodes]={rms:Math.sqrt(e.reduce((s,x)=>s+x*x,0)/e.length),p99:e[Math.floor(.99*e.length)],max:e.at(-1)};
}
const nodes=[1,2,4,8].find(n=>errors[n].rms<.05 && errors[n].p99<.2);
if(!nodes)throw Error('Exposure accuracy gate missed');
writeFileSync(dir+'/integration.json',JSON.stringify({errors,nodes}));
for(const [split,seeds] of Object.entries(splits)){
  for(const rich of split==='train'?[false,true]:[true]){
    const rows=seeds.flatMap(seed=>sessionRows(seed,rich,nodes));
    writeFileSync(dir+'/'+split+(rich?'':'-ideal')+'.csv',[header,...rows.map(r=>r.join(','))].join('\n')+'\n');
  }
}
