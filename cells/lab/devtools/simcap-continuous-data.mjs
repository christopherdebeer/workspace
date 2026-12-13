// Continuous training data: generated sessions with every joint's truth and the sensors' readings.
// node devtools/simcap-continuous-data.mjs OUT_DIR [sessions=10] [seconds=60] [hz=50] [layout=hex] [side=palmar] [first-seed=1000]
// Writes OUT_DIR/session-<seed>.csv (one row per sample) and .json (its fixed conditions: ring mounts, sensor offsets
// and gains, wrist motion, rig), and manifest.json. Splits should be by session, never by row.
import {mkdirSync, writeFileSync} from 'node:fs';
import {session, frames, csv} from '../client/simcap/trajectory.mjs';
import {JOINTS} from '../client/simcap/pose.mjs';
const [out, NS='10', SEC='60', HZ='50', layout='hex', side='palmar', FIRST='1000']=process.argv.slice(2);
if(!out){ console.error('usage: OUT_DIR [sessions] [seconds] [hz] [layout] [side] [first-seed]'); process.exit(1); }
mkdirSync(out,{recursive:true});
const list=[]; const t0=performance.now();
for(let k=0;k<+NS;k++){
  const seed=+FIRST+k, s=session(seed,{layout,side}), fr=frames(s,{seconds:+SEC,hz:+HZ});
  writeFileSync(`${out}/session-${seed}.csv`, csv(s,fr));
  writeFileSync(`${out}/session-${seed}.json`, JSON.stringify(s,null,1));
  list.push({seed, rows:fr.length, rails:fr.filter(f=>f.rail).length, nearField:fr.filter(f=>f.clearance<.006).length});
}
writeFileSync(`${out}/manifest.json`, JSON.stringify({generator:'cells/lab/devtools/simcap-continuous-data.mjs', date:new Date().toISOString().slice(0,10),
  layout, side, hz:+HZ, seconds:+SEC, joints:JOINTS, units:{angles:'degrees', field:'µT', clearance:'mm'},
  notes:['DIP and thumb IP carry no magnet in this rig: they are labelled but no reading can determine them.',
    'Rows with clearance_mm < 6 are outside the validated field model; rows with rail = 1 hit the 16-bit packet limit.',
    'Readings include each session\'s sensor offset and gain (in its .json); ring mounts vary per session. All ranges are authored, not measured.'],
  sessions:list}, null, 1));
console.log(`${NS} sessions × ${SEC} s at ${HZ} Hz → ${out} in ${((performance.now()-t0)/1000).toFixed(1)} s`);
