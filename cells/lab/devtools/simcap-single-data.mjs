// Single-sensor training data: one palm magnetometer and a 6-axis IMU, every joint's truth, the three synergy
// coordinates, each finger's flexion. node devtools/simcap-single-data.mjs OUT_DIR [sessions=20] [seconds=60] [hz=50]
//   [side=palmar] [coupling=mix] [first-seed=5000]
// coupling: exact | tight | natural | independent | measured | real | mix (cycles tight, natural, independent by session).
// 'real' draws targets from the real-pose prior (SIMCAP_PRIOR=file, default devtools/data/hand-prior-kinmus.json).
// SIMCAP_TEST_ONLY=1 writes only the sessions simcap-single-train.py tests on (seed % 10 in 0-1).
// Writes OUT_DIR/session-<seed>.csv (one row per sample), session-<seed>.json (fixed conditions) and manifest.json.
// Split by session, never by row. Inputs a model may use: gyro, accel, mag (raw, as the device would report them).
// filt_* columns are derived from those inputs alone (physics filter, nominal rig): deployable. Everything else is truth.
import {mkdirSync, writeFileSync, readFileSync} from 'node:fs';
import {JOINTS} from '../client/simcap/pose.mjs';
import {COORDS, COUPLING, setHandPrior, singleSession, singleFrames, trackSingle, nominalRig, singleCalibrationFrames} from '../client/simcap/single.mjs';
import {IMU_DEFAULTS, earthFrom} from '../client/simcap/imu.mjs';
import {EARTH} from '../client/simcap/model.js';
import {referenceContext} from '../client/simcap/reference-context.mjs';
const [out, NS='20', SEC='60', HZ='50', side='palmar', coupling='mix', FIRST='5000']=process.argv.slice(2);
if(!out){ console.error('usage: OUT_DIR [sessions] [seconds] [hz] [side] [coupling] [first-seed]'); process.exit(1); }
mkdirSync(out,{recursive:true});
const PRIOR_FILE=process.env.SIMCAP_PRIOR ?? new URL('./data/hand-prior-kinmus.json', import.meta.url);
if(coupling==='real')setHandPrior(JSON.parse(readFileSync(PRIOR_FILE,'utf8')));  // used only by couplings with a real-pose prior ('real')

const mix=['tight','natural','independent'], list=[], t0=performance.now();
const head=['t',...JOINTS.map(j=>j.name),...COORDS.map(c=>'coord_'+c),...['thumb','index','middle','ring','little'].map(f=>'flex_'+f),
  'yaw','pitch','roll','gyro_x_dps','gyro_y_dps','gyro_z_dps','accel_x','accel_y','accel_z','mag_x_uT','mag_y_uT','mag_z_uT','filt_thumb','filt_index','filt_grasp','filt_earth_x_uT','filt_earth_y_uT','filt_earth_z_uT','rail','clearance_mm', 'thumb_contact', ...['thumb.swing','thumb.abduction','thumb.pronation','thumb.mcp','thumb.ip',...JOINTS.slice(3).map(j=>j.name)].map(n=>'achieved_deg_'+n), ...['thumb','index','middle','ring','little'].flatMap(f=>['x','y','z'].map(a=>'tip_mm_'+f+'_'+a))];
for(let k=0;k<+NS;k++){
  if(process.env.SIMCAP_TEST_ONLY && (+FIRST+k)%10>1) continue;
  const seed=+FIRST+k, cp=coupling==='mix'?mix[k%3]:coupling, s=singleSession(seed,{side, coupling:cp}), fr=singleFrames(s,{seconds:+SEC, hz:+HZ});
  // derived from the inputs alone (deployable): the physics filter with the nominal rig, and the Earth field its heading predicts
  const est=trackSingle(fr, nominalRig(s), {hz:+HZ});
  const rows=fr.map((f,i)=>[f.t.toFixed(4),...f.pose.map(v=>v.toFixed(3)),...f.coords.map(v=>v.toFixed(4)),...f.fingers.map(v=>v.toFixed(4)),
    ...f.attitude.map(v=>v.toFixed(2)),...f.gyro.map(v=>v.toFixed(3)),...f.accel.map(v=>v.toFixed(4)),...f.reading.map(v=>v.toFixed(3)),...est[i].q.map(v=>v.toFixed(4)),...earthFrom(f.R,est[i].heading).map(v=>v.toFixed(3)),+f.rail,(1000*f.clearance).toFixed(1),f.thumbContact,...f.achievedAngles,...f.tipMm].join(','));
  writeFileSync(`${out}/session-${seed}.csv`, [head.join(','),...rows].join('\n')+'\n');
  const refs=[[.05,.05,.05],[1,1,1],[1,.05,.05],[.05,1,.05],[.05,.05,1]];
  const cal=singleCalibrationFrames(s,refs,{turns:4});
  const fit=referenceContext(cal.map(({y,R,t,use,group})=>({y,R,t,use,group})));
  const context=fit.estimated;
  writeFileSync(`${out}/session-${seed}.json`, JSON.stringify({seed, side, coupling:cp, contextPoses:refs, context, contextMethod:"estimated-four-turn-v1", contextRaw:fit.raw, couplingSpec:COUPLING[cp], mounts:s.mounts, sensor:s.sensors[0], wrist:s.wrist, rig:s.rig, imu:IMU_DEFAULTS, earth_uT:EARTH}, null, 1));
  list.push({seed, coupling:cp, rows:fr.length, rails:fr.filter(f=>f.rail).length, nearField:fr.filter(f=>f.clearance<.006).length});
}
writeFileSync(`${out}/manifest.json`, JSON.stringify({generator:'cells/lab/devtools/simcap-single-data.mjs', date:new Date().toISOString().slice(0,10), side, coupling, hz:+HZ, seconds:+SEC,
  inputs:['gyro_*','accel_*','mag_*'], derivedInputs:{columns:['filt_*'], note:'computed from the inputs alone by the physics filter (single.mjs trackSingle, nominal rig, IMU attitude filter); deployable'}, targets:{primary:COORDS.map(c=>'coord_'+c), achievedAngles:['achieved_deg_*'], achievedTips:['tip_mm_*'], commandedJoints:JOINTS.map(j=>j.name), detail:['flex_*'], all:JOINTS.map(j=>j.name)},
  units:{angles:'degrees', gyro:'°/s', accel:'m/s² (specific force)', mag:'µT', coord:'0 open … 1 closed', clearance:'mm', achievedTips:'mm in palm frame'},
  notes:['Each session starts with 1 s of open hand. The IMU heading is never given: the attitude columns are truth, not an input.',
    'The magnetometer reading includes the session sensor offset and gain (in its .json), Earth field, noise, 16-bit quantisation and rail.',
    'DIP and thumb IP carry no magnet. Contact and coupling can provide indirect evidence. Rows with rail = 1 or clearance under 6 mm are outside the validated model.',
    'Ranges, couplings and IMU figures are authored, not measured. Split by session.'], sessions:list}, null, 1));
console.log(`${NS} sessions × ${SEC} s at ${HZ} Hz → ${out} in ${((performance.now()-t0)/1000).toFixed(1)} s`);
