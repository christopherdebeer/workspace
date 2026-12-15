// One dorsal mount per digit, one palm magnetometer and IMU. All poses/motions are synthetic.
// node devtools/simcap-target-bench.mjs OUT_DIR
import {writeFileSync,mkdirSync} from 'node:fs';
import {singleSession,singleFrames,singleCalibrationFrames} from '../client/simcap/single.mjs';
import {referenceContext} from '../client/simcap/reference-context.mjs';
import {earthFrom} from '../client/simcap/imu.mjs';
import {wearSession,worn} from '../client/simcap/wear.mjs';
const out=process.argv[2];
mkdirSync(out,{recursive:true});
const holds=[[.05,.05,.05],[1,1,1],[1,.05,.05],[.05,1,.05],[.05,.05,1]];
const blocks=[['train',96,61501],['validation',18,71501],['test',30,81501],['paired',18,92501]];
for(const [split,count,first] of blocks){
  for(let i=0;i<count;i++){
    const seed=first+i, coupling=['tight','natural','independent'][i%3];
    const s=singleSession(seed,{side:'dorsal',coupling});
    const cal=singleCalibrationFrames(s,holds,{turns:4});
    const fit=referenceContext(cal.map(({y,R,t,use,group})=>({y,R,t,use,group})));
    const oracle=cal.filter((_,j)=>j%4===0).flatMap(f=>{
      const earth=earthFrom(f.R,f.truthHeading);
      return f.y.map((v,j)=>v-earth[j]*s.sensors[0].gain[j]);
    });
    const refs={raw:fit.raw,estimated:fit.estimated,oracle};
    const schedule=split==='paired'?[0,30,120]:[[0,30,120][Math.floor(i/3)%3]];
    for(const minutes of schedule){
      const session={...s,mounts:worn(s.mounts,wearSession(seed+90000),minutes)};
      const fr=singleFrames(session,{seconds:16,hz:25}).map(f=>[
        ...f.gyro,...f.accel,...f.reading,...f.tipMm,...f.achievedAngles,
        +f.rail,f.clearance,f.thumbContact,...f.pose,...f.coords
      ]);
      const suffix=split==='paired'?'-'+minutes:'';
      writeFileSync(out+'/'+split+'-'+seed+suffix+'.json',JSON.stringify({seed,coupling,minutes,refs,fr}));
    }
  }
}
