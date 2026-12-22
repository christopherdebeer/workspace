// Coordinates on the common blue's original wing drawing (wings.ts, BLUE).
// The small basal spots, cell-end mark, and curved postdiscal rows have distinct positions on each wing.
const fore = [
  [816, 490, 7, 11],
  [808, 460, 8, 10],
  [797, 428, 8, 10],
  [776, 397, 8, 9],
  [753, 372, 9, 8],
  [726, 354, 8, 7],
  [697, 341, 7, 6],
  [711, 434, 5, 14],
  [627, 451, 5, 7],
  [583, 474, 4, 6],
];
const hind = [
  [679, 318, 6, 8],
  [661, 273, 7, 9],
  [641, 231, 8, 9],
  [607, 200, 8, 9],
  [574, 184, 9, 8],
  [534, 193, 8, 8],
  [499, 214, 7, 8],
  [479, 248, 6, 7],
  [574, 299, 6, 9],
  [534, 369, 5, 7],
  [574, 351, 5, 6],
  [510, 327, 5, 7],
];
const spots = (row: number[][]) =>
  row.map(([x, y, rx, ry]) => `d=min(d,length((sheet-vec2(${x}.,${y}.))/vec2(${rx}.,${ry}.)));`).join('\n');
export const blueOcelli = `
float blueOcellus(vec2 p,int wing) {
  vec2 axis=vec2(109.,398.)/.93;
  vec2 sheet=vec2(492.,578.)+axis*(p.x-.51)+vec2(axis.y,-axis.x)*p.y;
  float d=12.;
  if(wing==0){${spots(fore)}}else{${spots(hind)}}
  return d;
}`;

// The white's and the copper's wings, both sides. The upper sides are the drawing's own (shaders.ts, LIFE_FS). `t`: the wing
// map there (to the outline, to a vein, how far along the outline, to a dark spot); `w`: from the root; `h`: this scale's
// number, `fine`: how far single scales can be seen. `wing`: 0 the forewing, 1 the hindwing.
export const otherWings = `
float dusted(float x,float h,float fine){return mix(clamp(x,0.,1.),smoothstep(h,h+.15,x*1.15),fine);}
vec4 whiteWing(vec4 t,vec2 uv,vec2 w,float polar,float r,int wing,bool upper,float h,float fine){
  float deep=-t.x,u=t.z,h1=noise2(vec2(polar*95.,r*5.)),h2=noise2(vec2(polar*26.,r*2.5)),n2=noise2(uv*34.);
  float front=smoothstep(uMark[wing].x-.1,uMark[wing].x-.25,u),veined=1.-smoothstep(.002,.006,t.y),spot=t.w+(n2-.5)*.016;
  bool fore=wing==0;vec3 c;
  if(upper){
    c=mix(fore?vec3(.93,.935,.925):vec3(.93,.925,.865),vec3(.93,.91,.80),.5*smoothstep(.09,0.,deep));
    // (grey dust at the root, streaming out along the veins; the tip and the spots, thinning at their edges)
    float dust=(fore?1.05:.8)*exp(-r*(fore?3.6:5.))*(.35+1.1*h2)+.05*smoothstep(.75,.2,r)+.3*smoothstep(.05,0.,t.y)*smoothstep(.6,.15,r);
    c=mix(c,vec3(.40,.42,.45),dusted(dust,h,fine)*.8);
    c=mix(c,vec3(.33,.29,.29),dusted(smoothstep(.035,-.03,spot)*(fore?.97:.75),h,fine)*.93);
    if(fore)c=mix(c,vec3(.74,.69,.52),front*smoothstep(.028,.004,deep)*.8);
    c=mix(c,vec3(.74,.73,.64),veined*.6);
  }else if(fore){
    // (under the forewing: white, its tip yellow, the two spots in the middle and no dark tip)
    float tip=smoothstep(.52,.80,r+.10*(uv.x-.2));
    c=mix(vec3(.93,.93,.90),vec3(.90,.86,.60),tip*(.75+.25*h1));
    c=mix(c,vec3(.44,.45,.44),dusted(.55*exp(-r*4.5)*(.3+h2),h,fine)*.6);
    c=mix(c,vec3(.27,.26,.25),dusted(smoothstep(.030,-.022,spot)*smoothstep(.075,.13,deep)*(1.-tip*.8),h,fine)*.92);
    c=mix(c,vec3(.72,.70,.56),veined*.55);
  }else{
    // (under the hindwing: yellow, dusted with dark scales, thickest toward the root and along the veins)
    c=mix(vec3(.90,.87,.66),vec3(.93,.91,.78),smoothstep(.2,.75,r)*.7+.3*n2);
    float dust=.16+.42*exp(-r*2.6)+.22*smoothstep(.045,0.,t.y)*smoothstep(.85,.25,r)+.12*(h2-.5);
    c=mix(c,vec3(.42,.44,.37),dusted(dust,h,fine)*.62);
    c=mix(c,vec3(.70,.67,.46),veined*.5);
  }
  float hairy=max(smoothstep(.3,.06,r),0.)*smoothstep(.52,.8,h1);
  return vec4(mix(c,vec3(.62,.66,.68),hairy*.5),1.);
}
vec4 copperWing(vec4 t,vec2 uv,vec2 w,float polar,float r,int wing,bool upper,float h,float fine){
  float deep=-t.x-.012,u=t.z,h1=noise2(vec2(polar*95.,r*5.)),h2=noise2(vec2(polar*26.,r*2.5)),n1=noise2(uv*9.),n2=noise2(uv*34.);
  float mx=uMark[wing].x,my=uMark[wing].y,front=smoothstep(mx-.1,mx-.25,u),inner=smoothstep(my+.1,my+.3,u),outer=(1.-front)*(1.-inner);
  float veined=1.-smoothstep(.002,.006,t.y),near=smoothstep(.03,0.,t.y),spot=t.w+(n2-.5)*.016;
  bool fore=wing==0;vec3 c;
  if(upper){
    vec3 brown=mix(vec3(.30,.245,.22),vec3(.43,.36,.31),h1*.6+.4*n1);
    if(fore){
      c=mix(vec3(.92,.42,.04),vec3(.84,.31,.02),.7*smoothstep(.55,.1,r)+.3*n1);
      c=mix(c,vec3(.40,.27,.17),dusted(.9*exp(-r*4.2)*(.3+h2)+.2*inner*smoothstep(.14,.02,deep),h,fine));
      c=mix(c,vec3(.55,.25,.08),veined*.65);
      float rim=max(outer*smoothstep(.135,.1,deep+(n2-.5)*.03-.02*near),smoothstep(.045,.02,deep+(n2-.5)*.012));
      c=mix(c,brown*.82,dusted(rim*1.05,h,fine));
    }else{
      c=mix(brown,vec3(.20,.16,.15),smoothstep(.4,.75,h2)*.45);
      float flush=smoothstep(.16,.03,length((uv-vec2(0.,.36))*vec2(1.,.8)));
      c=mix(c,vec3(.72,.36,.13),flush*.65*(.5+.7*h1));
      float band=smoothstep(my+.04,my-.02,u),taper=.135*smoothstep(mx-.02,mx+.3,u);
      band*=smoothstep(.02,.06,taper)*smoothstep(.022,.035,deep)*smoothstep(.012,-.012,deep-.035-taper+.02*near);
      c=mix(c,vec3(.90,.36,.05),dusted(band*1.05,h,fine));
      c*=1.-.15*veined;
    }
    c=mix(c,vec3(.07,.05,.045),dusted(smoothstep(.012,-.012,spot)*1.05,h,fine));
  }else{
    vec3 drab=mix(vec3(.55,.48,.40),vec3(.68,.61,.52),h1*.5+.5*n1);
    if(fore){
      // (under the forewing: a paler orange, its black spots ringed with yellow, a drab edge without the teeth)
      c=mix(vec3(.90,.58,.24),vec3(.93,.66,.34),n1);
      float rim=max(outer*smoothstep(.115,.085,deep+(n2-.5)*.02),smoothstep(.04,.015,deep));
      c=mix(c,drab,dusted(rim,h,fine));
      float inside=smoothstep(.07,.10,deep);
      c=mix(c,vec3(.95,.85,.60),smoothstep(.024,.010,spot)*inside*.8);
      c=mix(c,vec3(.10,.075,.065),smoothstep(.006,-.006,spot)*inside);
      c*=1.-.12*veined;
    }else{
      // (under the hindwing: drab, with small dark dots, and a broken red line inside its edge)
      c=drab*(.93+.12*h2);
      c=mix(c,vec3(.26,.21,.18),smoothstep(-.004,-.012,spot)*smoothstep(.05,.08,deep)*.75);
      float along=smoothstep(mx+.02,mx+.12,u)*smoothstep(my+.02,my-.06,u),wave=.5+.5*cos(6.28318*u*13.);
      c=mix(c,vec3(.80,.33,.14),(1.-smoothstep(.005,.013,abs(deep-.050-.012*wave)))*smoothstep(.12,.5,wave)*along*.85);
      c*=1.-.08*veined;
    }
  }
  float hairy=max(smoothstep(.3,.06,r),fore?0.:inner*smoothstep(.16,.02,deep)*.8)*smoothstep(.52,.8,h1);
  return vec4(mix(c,vec3(.55,.48,.42),hairy*.65),1.);
}`;
