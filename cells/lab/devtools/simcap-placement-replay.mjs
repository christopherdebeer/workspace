// Generate the two matched layout datasets for simcap-placement-score.py.
import {mkdirSync,writeFileSync} from 'node:fs';
import {singleSession,singleFrames} from '../client/simcap/single.mjs';
import {worn,wearSession} from '../client/simcap/wear.mjs';
const out=process.argv[2];
mkdirSync(out,{recursive:true});
for(const [split,n,first] of [['train',96,61501],['validation',18,71501],['test',36,94501]]){
  for(let i=0;i<n;i++){
    const seed=first+i,minutes=[0,30,120][Math.floor(i/3)%3];
    const s=singleSession(seed,{side:'dorsal',coupling:['tight','natural','independent'][i%3]});
    const pair=[];
    for(const distal of [false,true]){
      const mounts=s.mounts.map((m,j)=>distal&&j===4?{...m,segment:2,slide:m.slide+2}:m);
      const session={...s,mounts:worn(mounts,wearSession(seed+90000),minutes)};
      pair.push(singleFrames(session,{seconds:16,hz:25}).slice(45));
    }
    const rows=[];
    for(let k=0;k<pair[0].length;k++){
      const [a,b]=pair.map(p=>p[k]);
      if([a,b].some(f=>f.rail||f.clearance<.006))continue;
      rows.push([Math.min(a.t,4),...a.gyro,...a.accel,...a.reading,...b.reading,...a.tipMm,...a.achievedAngles]);
    }
    writeFileSync(out+'/'+split+'-'+seed+'.json',JSON.stringify({seed,minutes,rows}));
  }
}
