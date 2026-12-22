// Six samples per close insect. The contact map reuses the actual disc and petal equations before the sun and camera draw.
import { HEAD, PETAL_GLSL } from '../shaders';
import { LIFE, perchLift, type PerchSurface } from '../life';
import { beginProgram, type Program } from './geometry';
import { DRAWN } from './lod';
import { restingToe } from './model';
import { modelOf, SOLID } from './species';

const fragment =
  HEAD +
  PETAL_GLSL +
  `
uniform vec4 flower,anatomy,pose;
uniform vec3 flowerNormal;
uniform float spin,headSeed,species,stanceLift;
uniform vec2 toes[6];
out vec4 answer;
float surfaceHeight(vec2 p){
  float n,shape,W,D,layers;speciesOf(species,n,shape,W,D,layers);
  float r=length(p),cup=cupOf(species,headSeed);
  float best=r<=D?discZ(r,species,D,cup):-10.;
  float angle=atan(p.y,p.x),sector=6.2831853/n;
  for(int row=0;row<2;row++){
    if(float(row)>=layers)break;
    float near=floor(angle/sector+.5+float(row)*.5);
    for(int j=-1;j<=1;j++){
      float id,phi,L,w,order,layer;
      if(!petalOf(mod(near+float(j),n)+float(row)*n,species,headSeed,id,phi,L,w,order,layer))continue;
      vec2 axis=vec2(cos(phi),sin(phi));float s=dot(p,axis),c=dot(p,vec2(-axis.y,axis.x));
      if(bite(petalD(s,c,L,w,shape,hash11(id*4.9)),s,c,L,w,id,headState(headSeed))<=0.)
        best=max(best,petalZ(s,c,L,w,id,row==0?1.:-1.,species,headState(headSeed),cup));
    }
  }
  return best;
}
void main(){
  int leg=int(gl_FragCoord.x);vec3 n=normalize(flowerNormal);
  vec3 forward=vec3(cos(pose.w),sin(pose.w),0.);forward=normalize(forward-n*dot(n,forward));vec3 left=cross(n,forward);
  vec3 t1=normalize(cross(n,abs(n.y)<.9?vec3(0,1,0):vec3(1,0,0))),t2=cross(n,t1);
  vec3 ex=t1*cos(spin)+t2*sin(spin),ey=cross(n,ex);
  vec2 toe=toes[leg];float pair=mod(float(leg),3.),side=leg<3?-1.:1.;
  float gait=anatomy.y+pair*3.14159+side*1.57;
  vec3 local=pose.xyz-flower.xyz-n*stanceLift+anatomy.x*(forward*(toe.x+.026*sin(gait))+left*toe.y);
  vec2 p=vec2(dot(ex,local),dot(ey,local))/flower.w;
  vec3 delta=vec3(0);float hit=0.;
  for(int i=0;i<7;i++){
    vec2 check=p*(1.-.058*float(i)),d=(check-p)*flower.w/anatomy.x;
    if(length(d)>.36)break;
    float height=surfaceHeight(check);
    if(height > -5.){
      vec3 offset=ex*d.x+ey*d.y;
      delta=vec3(dot(offset,forward),dot(offset,left),
        clamp((height*flower.w-dot(local,n))/anatomy.x,-.72,.36));
      hit=1.;break;
    }
  }
  answer=vec4(.5+.5*delta,hit);
}`;
const vertex = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;

export function createFootContacts(gl: WebGL2RenderingContext) {
  const started = beginProgram(gl, vertex, fragment),
    texture = gl.createTexture()!,
    fb = gl.createFramebuffer()!;
  gl.activeTexture(gl.TEXTURE12);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 6, DRAWN);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw Error('Meadow could not allocate the insect contact map');
  const toeData = SOLID.map(
    (_, species) => new Float32Array(Array.from({ length: 6 }, (_, i) => restingToe(species, i)).flat()),
  );
  let p: Program | undefined;
  const update = (rows: number[], data: Float32Array, perches: (PerchSurface | null)[]) => {
    p ??= started.finish();
    gl.activeTexture(gl.TEXTURE12);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(null);
    gl.useProgram(p.p);
    let draws = 0;
    for (const [index, row] of rows.entries()) {
      const h = perches[row];
      if (!h) continue;
      const o = row * LIFE;
      gl.viewport(0, index, 6, 1);
      gl.uniform4fv(p.u('pose'), data.subarray(o, o + 4));
      gl.uniform4f(p.u('flower'), h.x, h.y, h.z, h.size);
      gl.uniform3fv(p.u('flowerNormal'), h.n);
      gl.uniform1f(p.u('spin'), h.rotation);
      gl.uniform1f(p.u('headSeed'), h.seed);
      gl.uniform1f(p.u('species'), h.sp);
      gl.uniform1f(p.u('stanceLift'), perchLift(data[o + 4]));
      gl.uniform2fv(p.u('toes[0]'), toeData[modelOf(data[o + 4])]);
      gl.uniform4f(p.u('anatomy'), data[o + 7], data[o + 10], 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      draws++;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.activeTexture(gl.TEXTURE0);
    return draws;
  };
  return Object.assign(update, { compiled: started.done });
}
