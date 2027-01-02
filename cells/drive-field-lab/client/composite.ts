export const copyFragment=`#version 300 es
precision highp float;out vec4 frag;uniform sampler2D uImage;void main(){frag=texelFetch(uImage,ivec2(gl_FragCoord.xy),0);}`;
export const accumulateFragment=`#version 300 es
precision highp float;out vec4 frag;uniform sampler2D uCurrent,uHistory;uniform float uCount;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 c=texelFetch(uCurrent,p,0);if(uCount<1.){frag=c;return;}vec4 h=texelFetch(uHistory,p,0);frag=vec4(mix(h.rgb,c.rgb,1./(uCount+1.)),c.a);}`;
