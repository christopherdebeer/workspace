// Apply the nominal +2 mm distal design and retain one disc radius of axial room at each end.
import {norm,sub} from '../client/simcap/model.js';
import {disc} from '../client/simcap/physics.mjs';
export function distalMount(mount,finger){
  const lengthMm=1000*norm(sub(finger.pts[3],finger.pts[2]));
  const bound=lengthMm/2-disc.radius*1000, desired=mount.slide+2;
  const slide=Math.min(bound,Math.max(-bound,desired));
  return {mount:{...mount,segment:2,slide},atStop:slide!==desired};
}
