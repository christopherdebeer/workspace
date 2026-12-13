// Calibration-context variants for existing single-sensor session folders (2026-12-13 context audit). The context
// model's five reference readings were cleaned with the true heading and the exact sensor gain (legacy). This
// rebuilds each session's reference routine and writes three matched variants into its session JSON, all from the
// same four-turn routine:
//   contextRaw        the readings as held, nothing removed
//   contextEstimated  Earth removed with the heading, drift and gain the device estimates from the routine itself
//                     (reference-context.mjs, as simcap-single-data.mjs now writes by default)
//   contextOracle     Earth removed with the true heading and the exact gain (not deployable)
// and checks that the stored legacy context (one turn, truth) is reproduced. Also records the routine's heading and
// gain errors. node devtools/simcap-context-variants.mjs DIR [DIR …]
import {readFileSync, writeFileSync, readdirSync, lstatSync} from 'node:fs';
import {join} from 'node:path';
import {singleSession, singleCalibrationFrames} from '../client/simcap/single.mjs';
import {referenceContext} from '../client/simcap/reference-context.mjs';
import {earthFrom} from '../client/simcap/imu.mjs';
const refs=[[.05,.05,.05],[1,1,1],[1,.05,.05],[.05,1,.05],[.05,.05,1]];
const wrap=d=>((d+540)%360)-180;
for(const dir of process.argv.slice(2)){
  const files=readdirSync(dir).filter(f=>/^session-\d+\.json$/.test(f) && !lstatSync(join(dir,f)).isSymbolicLink());
  let worstLegacy=0; const hErr=[], gErr=[];
  for(const f of files){
    const m=JSON.parse(readFileSync(join(dir,f),'utf8')), s=singleSession(m.seed,{side:m.side, coupling:m.coupling}), gain=s.sensors[0].gain;
    if(!m.contextLegacy){ // the stored context is the legacy one only if nothing has rewritten it
      const leg=singleCalibrationFrames(s,refs,{turns:1}).flatMap(c=>{ const e=earthFrom(c.R,c.truthHeading); return c.y.map((v,j)=>+(v-e[j]*gain[j]).toFixed(3)); });
      worstLegacy=Math.max(worstLegacy, ...leg.map((v,i)=>Math.abs(v-m.context[i])));
      m.contextLegacy=m.context;
    }
    const cal=singleCalibrationFrames(s,refs,{turns:4}), fit=referenceContext(cal.map(({y,R,t,use,group})=>({y,R,t,use,group})));
    const firsts=Array.from({length:refs.length},(_,g)=>cal.find(c=>c.group===g));
    m.contextRaw=fit.raw.map(v=>+v.toFixed(3)); m.contextEstimated=fit.estimated.map(v=>+v.toFixed(3));
    m.contextOracle=firsts.flatMap(c=>{ const e=earthFrom(c.R,c.truthHeading); return c.y.map((v,j)=>+(v-e[j]*gain[j]).toFixed(3)); });
    m.contextRoutine={headingError:+wrap(fit.heading-firsts[0].truthHeading).toFixed(2), gain:fit.gain.map(v=>+v.toFixed(3)), trueGain:gain.map(v=>+v.toFixed(3))};
    hErr.push(Math.abs(m.contextRoutine.headingError)); gErr.push(...fit.gain.map((v,j)=>Math.abs(v-gain[j])));
    writeFileSync(join(dir,f), JSON.stringify(m,null,1));
  }
  const med=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)], p90=a=>a.slice().sort((x,y)=>x-y)[Math.floor(.9*(a.length-1))];
  console.log(`${dir}: ${files.length} sessions · legacy context reproduced to ${worstLegacy.toFixed(3)} µT · routine heading error median ${med(hErr).toFixed(2)}° p90 ${p90(hErr).toFixed(2)}° · gain error median ${med(gErr).toFixed(3)} p90 ${p90(gErr).toFixed(3)}`);
}
