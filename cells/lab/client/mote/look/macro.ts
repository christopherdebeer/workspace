// The Gen 2 study. Colours are in the same display space as the lab's WebGL canvas.
export const illumination = `
const vec3 keyLight = normalize(vec3(0.20, 0.74, 0.64));
const vec3 bounceLight = normalize(vec3(-0.68, 0.19, -0.52));
uniform sampler2D uHabitat;
// Reflection of a long diffused light and the small bright opening within it.
float stripLight(vec3 R, float rough) {
  vec3 source = normalize(vec3(0.90,0.37,0.30));
  vec3 side = normalize(cross(source, vec3(0.4, 0.0, -1.0)));
  vec3 along = cross(source, side);
  vec2 q = vec2(dot(R,side), dot(R,along));
  q /= vec2(0.092+rough, 0.34+rough);
  return smoothstep(0.75,0.96,dot(R,source))*exp(-dot(q,q)*1.3);
}
vec3 water(vec3 dir) {
  // A ring of defocused mineral colour, used for both distant light and wet reflections.
  vec2 uv=vec2(atan(dir.z,dir.x)*0.31831+0.37,clamp(0.52-dir.y*1.9,0.015,0.985));
  return textureLod(uHabitat,uv,1.3).rgb*0.79;
}
vec3 inWater(vec3 c, vec3 dir, float d) {
  float fog = smoothstep(1.20,4.25,d/uFocusD);
  return mix(c, water(dir), fog*0.95);
}
uniform vec3 uContact;
float contact(vec3 p) {
  vec3 q = (p-uFoot)/uSize;
  vec2 delta = q.xz+vec2(0.006,0.010);
  float ellipse = max(0.0, dot(uContact, vec3(delta.x*delta.x,2.0*delta.x*delta.y,delta.y*delta.y)));
  return 1.0-0.84*exp(-ellipse-abs(q.y)*30.0);
}`;

export const skyVertex = `#version 300 es
out vec2 ndc;
void main(){
  ndc = vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.0-1.0;
  gl_Position=vec4(ndc,1.0,1.0);
}`;
export const skyFragment = `
in vec2 ndc;
uniform vec3 uRight, uUp, uFwd;
uniform vec2 uCone;
void main(){
  vec3 dir=normalize(uFwd+ndc.x*uCone.x*uRight+ndc.y*uCone.y*uUp);
  o=vec4(water(dir),1.0);
}`;

export const soil = `
uniform sampler2D uSand;
vec3 silt(vec2 p, float level, vec3 V) {
  vec2 uv = p * 8.0 + vec2(level*0.73,level*0.37);
  vec4 bed = texture(uSand,uv);
  vec4 fine = texture(uSand, mat2(1.8,1.2,-1.2,1.8)*uv+0.37);
  float deposit = vnoise(vec3(p*22.0,level));
  vec2 slope = bed.rg*2.0-1.0;
  vec3 N = normalize(normalize(vN)+vec3(slope.x,0.0,slope.y)*1.2);
  float light = max(0.0,dot(N,keyLight));
  vec3 clay = mix(vec3(0.36,0.34,0.33),vec3(0.59,0.40,0.22),bed.a);
  vec3 body = clay*(0.07+bed.b*(0.40+0.66*light))*(0.63+0.70*deposit);
  float spec = stripLight(reflect(-V,N),0.10);
  return body*(0.65+0.70*fine.b)+vec3(0.81,0.77,0.67)*spec*(0.06+0.9*fine.b);
}
void main(){
  vec3 V=normalize(uEye-vP);
  float level=min(0.0,log(uSize)/log(3.0)), l=floor(level);
  vec3 c=mix(silt(vP.xz*pow(3.0,-l),l,V),silt(vP.xz*pow(3.0,-l-1.0),l+1.0,V),fract(level));
  o=vec4(inWater(c*contact(vP),-V,length(uEye-vP)),1.0);
}`;

export const grainVertex = `
in vec3 aPos; in vec4 aInst;
uniform mat4 uVP;
out vec3 vP; out vec3 vN; out vec3 vR; flat out float vBlob; flat out float vRad;
void main(){
  float radius=abs(aInst.w);
  float id=h13(floor(aInst.xzz/max(radius,1e-8)*19.7)+vec3(2.0,11.0,37.0))*173.0;
  vec3 n=normalize(aPos);
  float turn=id*2.40;
  mat2 rot=mat2(cos(turn),sin(turn),-sin(turn),cos(turn));
  // A water-worn fracture has broad planes and rounded corners. Collision stones stay close to their sphere.
  float box=pow(dot(pow(abs(n),vec3(3.2)),vec3(1.0)),1.0/3.2);
  float relief=vnoise(n*2.8+id)-0.5;
  vec3 p=n*((1.0+0.24*relief)/mix(1.0,box,0.82));
  vec3 axes = aInst.w<0.0 ? vec3(0.78+0.52*fract(id),0.58+0.36*fract(id*5.3),0.70+0.42*fract(id*8.1)) : vec3(1.02,0.96,1.0);
  p*=axes; p.x+=0.13*p.y; p.xz=rot*p.xz;
  vN=normalize(mix(n,sign(n)*pow(abs(n),vec3(2.2)),0.68)/axes);
  vN.xz=rot*vN.xz;
  vR=n; vRad=aInst.w; vBlob=id; vP=aInst.xyz+p*radius;
  gl_Position=uVP*vec4(vP,1.0);
}`;

export const stone = `
uniform sampler2D uSand;
#ifdef LOOSE
flat in vec4 vG;
#endif
void main(){
  vec3 V=normalize(uEye-vP), n=normalize(vN);
  vec3 face=normalize(cross(dFdx(vP),dFdy(vP)));
  vec3 N=normalize(mix(n,face,0.20));
  vec3 local=normalize(vR), p=local+vBlob;
#ifdef LOOSE
  // A swallowed scrap dissolves gradually while the surviving grains still write depth.
  if(vG.w<1.0 && h13(floor(local*65.0)+vBlob)>vG.w) discard;
#endif
  float beds=fbm(local*3.2+vBlob), grain=vnoise(p*27.0);
  vec3 weights=pow(abs(local),vec3(4.0)); weights/=dot(weights,vec3(1.0));
  vec4 pits=weights.x*texture(uSand,p.zy*0.82)+weights.y*texture(uSand,p.xz*0.82)+weights.z*texture(uSand,p.xy*0.82);
  vec3 tangent=normalize(cross(N,abs(N.y)<0.9 ? vec3(0,1,0) : vec3(1,0,0)));
  vec2 slope=pits.rg*2.0-1.0;
  N=normalize(N+(tangent*slope.x+cross(N,tangent)*slope.y)*(0.10+0.32*beds));
  float light=max(dot(N,keyLight),0.0), edge=1.0-max(dot(N,V),0.0);
  float caustic=pow(max(dot(N,normalize(V-keyLight)),0.0),4.5);
  float kind=fract(vBlob*0.75488);
  float dirt=smoothstep(0.64,0.82,0.61*grain+0.39*vnoise(p*9.4));
  float fissure=1.0-smoothstep(0.013,0.055,abs(beds-0.53));
  vec3 c;
  if(kind < 0.35) {
    vec3 quartz=mix(vec3(0.55,0.47,0.40),vec3(0.80,0.78,0.81),fract(vBlob*5.3));
    float milk=smoothstep(0.21,0.77,beds+0.15*vnoise(local*13.0+3.0));
    c=quartz*(0.12+0.35*light+0.84*caustic)*(0.52+0.82*milk)+0.057*fissure*milk;
  } else if(kind < 0.62) {
    c=mix(vec3(0.13,0.085,0.065),vec3(0.44,0.30,0.19),beds)*(0.31+0.6*light+0.44*caustic);
  } else {
    c=mix(vec3(0.033,0.032,0.034),vec3(0.17,0.15,0.13),beds*beds)*(0.52+0.68*light);
  }
  c=mix(c*(0.83+0.58*pits.b),vec3(0.050,0.032,0.020),0.88*dirt);
  vec3 R=reflect(-V,N);
  c+=water(R)*(0.13+0.78*pow(edge,2.6))*(0.67+0.55*grain);
  c+=vec3(0.96,0.94,0.89)*(stripLight(R,0.04)*(0.34+0.80*grain)+0.29*pow(max(dot(R,bounceLight),0.0),52.0));
  c+=vec3(0.76,0.73,0.69)*pow(max(dot(R,keyLight),0.0),22.0)*(0.19+0.75*smoothstep(0.53,0.75,grain));
  c+=vec3(0.37,0.35,0.36)*pow(edge,4.5)*(0.24+0.50*light);
#ifdef LOOSE
  if(vG.x>3.5) c=mix(c,vec3(0.29,0.205,0.075)*(0.28+0.64*light)*(0.4+beds),0.77);
#endif
  float embedded=smoothstep(-0.40,0.33,n.y);
  c*=mix(0.32,1.0,embedded)*contact(vP);
  o=vec4(inWater(c,-V,length(uEye-vP)),1.0);
}`;

export const organ = `
uniform int uKind;
void main(){
  vec3 N=normalize(vN), V=normalize(uEye-vP);
  float axial=1.0/gl_FragCoord.w;
  float path=throughSkin(axial,length(uEye-vP)/axial,uSize);
  if(path<0.0) discard;
  float edge=1.0-clamp(dot(N,V),0.0,1.0);
  float key=max(dot(N,keyLight),0.0);
  float focus=pow(max(dot(N,normalize(V-keyLight*0.91)),0.0),7.0);
  vec3 R=reflect(-V,N);
  float spec=stripLight(R,0.04), grain=fbm(vR*540.0+vBlob);
  float sparkle=smoothstep(0.55,0.83,vnoise(vR*1260.0+5.3));
  float a; vec3 c;
  if(uKind==2) {
    float rim=pow(edge,3.1);
    a=0.025+0.62*rim;
    c=vec3(0.66,0.63,0.54)*rim*(0.33+0.58*key)+vec3(0.96,0.92,0.83)*(0.41*spec+0.16*focus);
  } else {
    bool honey=uKind==1 && (vBlob<0.5 || vBlob>6.5);
    bool green=uKind==1 && (vBlob==1.0 || vBlob==2.0 || vBlob==4.0);
    vec3 deep=uKind==0 ? vec3(0.38,0.137,0.024) : honey ? vec3(0.53,0.27,0.085)
                   : green ? vec3(0.28,0.34,0.105) : vec3(0.17,0.16,0.12);
    vec3 transmitted=uKind==0 ? vec3(1.0,0.48,0.075) : honey ? vec3(1.0,0.70,0.27)
                   : green ? vec3(0.72,0.80,0.31) : vec3(0.49,0.47,0.37);
    float grainLight=0.60+0.52*grain;
    a=uKind==0 ? 0.97 : 0.83;
    c=a*(deep*(0.65+0.43*key+0.16*edge)*grainLight
       +transmitted*(0.045*grain+focus*(0.51+0.87*sparkle)*grainLight)
       +vec3(0.91,0.85,0.72)*(0.14*spec+0.22*pow(edge,5.0)*key));
  }
  vec3 T=exp(-vec3(7.0,8.5,11.0)*path);
  // The fluid between inclusion and eye veils both its silhouette and its colour.
  o=vec4(c*T + a*(1.0-T)*vec3(0.28,0.245,0.18),a);
}`;

export const food = `
void main(){
  vec3 N=normalize(vN), V=normalize(uEye-vP);
  float pigment=fbm(vR*380.0), grain=vnoise(vR*820.0+2.1);
  float key=max(dot(N,keyLight),0.0), rim=1.0-abs(dot(N,V));
  vec3 c=mix(vec3(0.135,0.21,0.055),vec3(0.53,0.65,0.19),pigment)*(0.66+0.46*key);
  c+=vec3(0.52,0.64,0.23)*smoothstep(0.69,0.90,grain)*(0.8+0.2*sin(uTime*1.7));
  c+=vec3(0.77,0.83,0.54)*pow(rim,4.0)*0.52+vec3(0.93,0.96,0.83)*stripLight(reflect(-V,N),0.08);
  o=vec4(inWater(c,-V,length(uEye-vP)),1.0);
}`;

export const membrane = `
uniform int uBack;
uniform sampler2D uThick, uScene;
uniform highp sampler2D uTerrainDepth;
uniform bool uRefract;
uniform vec2 uRes;
uniform vec3 uRight, uUp;
uniform float uRange, uPx;
void main(){
  vec3 N=normalize(vN), V=normalize(uEye-vP);
  float facing=clamp(abs(dot(N,V)),0.0,1.0), rim=1.0-facing;
  vec2 uv=gl_FragCoord.xy/uRes;
  vec4 shell=texture(uThick,uv);
  float entry=dot(shell.ba,vec2(1.0,1.0/255.0));
  float exitDepth=dot(shell.rg,vec2(1.0,1.0/255.0));
  float axial=1.0/gl_FragCoord.w;
  float thickness=(entry>0.0 && exitDepth<1.0) ? clamp((exitDepth-entry)*uRange*length(uEye-vP)/(axial*uSize),0.0,0.17) : 0.0;
  if(uBack==1) {
    // Lay the column of fluid behind the inclusions. Its two densities are sampled in material
    // coordinates so rolling the cell carries the cloudy pockets around to its far side.
    float haze=fbm(vR*63.0+vec3(4.2,2.3,0.5));
    float floc=fbm(vR*183.0+2.6*haze);
    float dust=smoothstep(0.38,0.78,0.64*haze+0.36*floc);
    float column=1.0-exp(-thickness*(7.0+16.0*dust));
    float wrap=0.70+0.30*max(dot(-N,keyLight),0.0);
    vec3 fluid=mix(vec3(0.47,0.47,0.47),vec3(0.76,0.66,0.48),dust)*wrap;
    o=vec4(fluid*column, column);
    return;
  }
  vec3 R=reflect(-V,N);
  float key=max(dot(N,keyLight),0.0);
  float fresnel=0.018+0.91*pow(rim,4.2);
  float broad=stripLight(R,0.18), spec=stripLight(R,0.018);
  float returnLight=pow(max(dot(R,bounceLight),0.0),54.0);
  float lipWidth=0.032+min(fwidth(facing),0.09);
  float lip=1.0-smoothstep(0.0,lipWidth,abs(facing-0.24));
  vec3 light=vec3(0.84,0.88,0.94)*(fresnel*(0.24+0.56*key)+0.10*lip*(0.35+key))
           +vec3(0.99,0.97,0.92)*(spec*0.83+broad*0.19+returnLight*0.23);
  light+=water(R)*(0.03+fresnel*0.47);
  float alpha=clamp(fresnel*0.55+spec*0.40,0.0,0.87);
  if(uRefract){
    vec2 normal=vec2(dot(N,uRight),dot(N,uUp));
    float pixelsPerMetre=uSize*uPx/axial;
    vec2 bend=-normal*thickness*pixelsPerMetre*0.078/uRes;
    vec2 sampleUV=clamp(uv+bend,vec2(0.0),vec2(1.0));
    // Keep a foreground grain from bleeding into the body at an occlusion boundary.
    if(texture(uTerrainDepth,sampleUV).r<gl_FragCoord.z) sampleUV=uv;
    // A narrow forward-scattering lobe softens submerged edges at macro magnification.
    vec2 blur=min(4.0,thickness*pixelsPerMetre*0.008)/uRes;
    vec3 behind=textureLod(uScene,sampleUV,0.0).rgb*0.40;
    behind+=0.15*(textureLod(uScene,sampleUV+blur,0.0).rgb+textureLod(uScene,sampleUV-blur,0.0).rgb
                 +textureLod(uScene,sampleUV+vec2(blur.x,-blur.y),0.0).rgb+textureLod(uScene,sampleUV+vec2(-blur.x,blur.y),0.0).rgb);
    float haze=fbm(vR*86.0+vec3(3.7,1.0,4.2));
    float film=(1.0-exp(-thickness*2.6))*(0.18+0.70*haze);
    behind=mix(behind,vec3(0.63,0.59,0.51),film);
    o=vec4(behind*(1.0-alpha)+light,1.0);
  }else o=vec4(light,alpha);
}`;

export const particles = `
uniform float uSize;
uniform highp int uWrap;
uniform vec3 uLamp;
uniform bool uSurfaceGrains;
in vec4 vG; in float vRing; in float vSize;
void main(){
  vec2 q=gl_PointCoord*2.0-1.0; q.y=-q.y;
  float r2=dot(q,q);
  if(r2>=1.0) discard;
  float z=sqrt(1.0-r2), aa=clamp((1.0-sqrt(r2))*vSize,0.0,1.0);
  float amount=vG.y*aa;
  if(uWrap==1){
    float halo=mix(z*z*z,0.48+0.42*smoothstep(0.45,0.90,r2),vRing);
    o=vec4(mix(vec3(0.71,0.70,0.62),vec3(0.88,0.72,0.44),vG.z)*amount*halo,0.0);
    return;
  }
  float path=throughSkin(1.0/gl_FragCoord.w,1.0,uSize);
  if(path<0.0) discard;
  if((path<0.015)!=uSurfaceGrains) discard;
  amount*=1.25*exp(-11.0*path);
  vec3 N=vec3(q,z), H=normalize(uLamp+vec3(0,0,1));
  float highlight=pow(max(dot(N,H),0.0),15.0);
  float crescent=pow(1.0-z,1.7)*(0.33+0.67*max(dot(N,uLamp),0.0));
  vec3 c; float a;
  if(vG.z<0.27){
    a=0.89*z; c=vec3(0.095,0.055,0.025)*a+vec3(0.56,0.39,0.17)*highlight*0.44;
  }else if(vG.w>0.5){
    a=0.09+0.42*crescent;
    c=vec3(0.95,0.92,0.81)*(crescent*1.45+highlight*1.1)+vec3(0.05,0.048,0.039)*z;
  }else{
    a=0.48*z;
    vec3 pigment=mix(vec3(0.60,0.35,0.12),vec3(0.97,0.83,0.60),vG.z);
    c=pigment*(0.24*z+0.55*max(dot(N,uLamp),0.0)*z)+0.8*highlight;
  }
  o=vec4(c*amount,a*amount);
}`;
