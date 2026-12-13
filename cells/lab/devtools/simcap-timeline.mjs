import {run} from '../client/simcap/timeline.mjs';
const seeds=process.argv.slice(2).map(Number);
for(const seed of seeds.length?seeds:[301,302,303,304,305,306,307,308]) console.log(JSON.stringify({seed,rows:run(seed)}));
