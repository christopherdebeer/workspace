#version 300 es
precision highp float;
out vec4 frag;
uniform sampler2D uImage;
uniform vec2 uResolution;
uniform int uGrade;
void main(){vec3 c=texelFetch(uImage,ivec2(gl_FragCoord.xy),0).rgb;c=c/(c+vec3(.65));c=pow(c,vec3(1./2.2));if(uGrade==1){int x=int(gl_FragCoord.x)%4,y=int(gl_FragCoord.y)%4;int a[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);float d=(float(a[y*4+x])/16.-.5);c=floor(c*31.+d+.5)/31.;}frag=vec4(c,1);}
