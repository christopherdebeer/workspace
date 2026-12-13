// Run from the lab root with node devtools/simcap-remount.mjs
import * as p from '../client/simcap/physics.mjs';
import {bits,rng,sub,norm} from '../client/simcap/model.js';
const sessions=[];
for(let session=0;session<20;session++){
  const random=rng(7100+session), signed=()=>2*random()-1;
  const base={...p.rigDefaults,seed:700+session,sensorY:33+5*signed(),sensorZ:10+2*signed(),closure:1+.08*signed(),coupling:.15*random()};
  const mount={...base,selected:session%5,remount:6*signed(),tilt:45*signed(),sensorY:base.sensorY+4*signed(),sensorZ:base.sensorZ+2*signed(),handRoll:70*signed(),handPitch:50*signed(),handYaw:120*signed()};
  const frozen=p.calibrate(base), banks=[frozen,p.rezero(frozen,p.openReference(mount,500+session)),p.calibrate(mount,500+session)];
  const counts={};
  for(const attitude of ['uniform','moderate','strong']){
    const stats=banks.map(()=>Object.fromEntries(['A','diff','AB'].map(m=>[m,{correct:0,n:0,invalid:0}])));
    const poses=rng(4000+session), noise=rng(6000+session);
    for(let rep=0;rep<3;rep++)for(let mask=0;mask<32;mask++){
      const delta=[poses(),poses(),poses()].map(u=>(2*u-1)*35);
      const c={...mount,handRoll:mount.handRoll+delta[0],handPitch:mount.handPitch+delta[1],handYaw:mount.handYaw+delta[2]};
      // Perturb the second sensor only AFTER reference collection, before noise and quantization.
      const field=p.plant(bits(mask),c).field;
      const strength={uniform:0,moderate:1,strong:3}[attitude];
      const disturbance=rng(2000+session);
      const gain=Array.from({length:3},()=>1+.02*strength*(2*disturbance()-1));
      const offset=Array.from({length:3},()=>5*strength*(2*disturbance()-1));
      field[1]=field[1].map((v,j)=>gain[j]*v+offset[j]);
      const readings=p.measure(field,c.noise,noise);
      banks.forEach((bank,i)=>{for(const mode of ['A','diff','AB']){
        const s=stats[i][mode];s.n++;if(!bank[mode]){s.invalid++;continue}
        s.correct+=Number(p.closest(p.encode(readings,mode),bank[mode])[0].mask===mask);
      }});
    }
    counts[attitude]=stats;
  }
  sessions.push({base,mount,counts});
}
console.log(JSON.stringify({sessionSeeds:'7100..7119',policies:['frozen','open','six'],sessions}));