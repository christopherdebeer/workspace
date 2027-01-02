import ctypes as C, os, math, time
os.environ['EGL_PLATFORM']='surfaceless'
E=C.CDLL('libEGL.so.1'); G=C.CDLL('libGL.so.1')
def fn(lib,name,rest,args):
 f=getattr(lib,name);f.restype=rest;f.argtypes=args;return f
ptr=C.c_void_p; I=C.c_int; U=C.c_uint; F=C.c_float
get=fn(E,'eglGetDisplay',ptr,[ptr]); d=get(None)
assert fn(E,'eglInitialize',U,[ptr,ptr,ptr])(d,None,None)
assert fn(E,'eglBindAPI',U,[U])(0x30A2)
a=(I*13)(0x3024,8,0x3023,8,0x3022,8,0x3033,1,0x3040,8,0x3038,0,0); cfg=ptr(); num=I()
assert fn(E,'eglChooseConfig',U,[ptr,ptr,ptr,I,ptr])(d,a,C.byref(cfg),1,C.byref(num))
ctx=fn(E,'eglCreateContext',ptr,[ptr,ptr,ptr,ptr])(d,cfg,None,(I*1)(0x3038))
assert ctx and fn(E,'eglMakeCurrent',U,[ptr,ptr,ptr,ptr])(d,None,None,ctx)
getstr=fn(G,'glGetString',C.c_char_p,[U]);print(getstr(0x1F02).decode())
cs=fn(G,'glCreateShader',U,[U]);source=fn(G,'glShaderSource',None,[U,I,ptr,ptr]);compile=fn(G,'glCompileShader',None,[U]);getiv=fn(G,'glGetShaderiv',None,[U,U,ptr]);log=fn(G,'glGetShaderInfoLog',None,[U,I,ptr,ptr])
def shader(typ,txt):
 s=cs(typ);b=txt.encode();p=C.c_char_p(b);source(s,1,C.byref(p),None);compile(s);v=I();getiv(s,0x8B81,C.byref(v));buf=C.create_string_buffer(32000);log(s,len(buf),None,buf)
 if not v.value:raise Exception(buf.value.decode())
 return s
# Compile the exact JavaScript-evaluated vertex string, not a handwritten stand-in.
import subprocess,json
base=os.path.dirname(__file__)
js="import fs from 'node:fs';const s=fs.readFileSync(process.argv[1],'utf8');const v=s.match(/const vertex=(`[^`]*`)/)[1];console.log(JSON.stringify(Function('return '+v)()));"
vertex=json.loads(subprocess.check_output(['node','--input-type=module','-e',js,base+'/client/main.ts']))
vs=shader(0x8B31,vertex)
cp=fn(G,'glCreateProgram',U,[]);attach=fn(G,'glAttachShader',None,[U,U]);link=fn(G,'glLinkProgram',None,[U]);piv=fn(G,'glGetProgramiv',None,[U,U,ptr]);plog=fn(G,'glGetProgramInfoLog',None,[U,I,ptr,ptr])
root=os.path.dirname(__file__)
def program(path):
 p=cp();attach(p,vs);attach(p,shader(0x8B30,open(root+'/static/'+path).read()));link(p);v=I();piv(p,0x8B82,C.byref(v));buf=C.create_string_buffer(32000);plog(p,len(buf),None,buf);assert v.value,buf.value.decode();print('Compiled + linked',path);return p
world=program('world.frag');present=program('present.frag')
import numpy as np
N=512;yy,xx=np.mgrid[:N,:N];x=(xx/N-.5)*2048;z=(yy/N-.5)*2048;dem=(14*np.sin(x*.005)*np.cos(z*.006)+7*np.sin(z*.015)).astype('float32');cover=np.zeros((N,N,4),dtype='uint8');cover[:,:,0]=10;cover[:,:,3]=255;vec=np.zeros_like(cover)
gen=fn(G,'glGenTextures',None,[I,ptr]);bind=fn(G,'glBindTexture',None,[U,U]);active=fn(G,'glActiveTexture',None,[U]);param=fn(G,'glTexParameteri',None,[U,U,I]);teximage=fn(G,'glTexImage2D',None,[U,I,I,I,I,I,U,U,ptr])
def texture(unit,data,flt=False):
 t=U();gen(1,C.byref(t));active(0x84C0+unit);bind(0x0DE1,t);param(0x0DE1,0x2801,0x2600);param(0x0DE1,0x2800,0x2600);param(0x0DE1,0x2802,0x812F);param(0x0DE1,0x2803,0x812F);h,w=data.shape[:2];teximage(0x0DE1,0,0x822E if flt else 0x8058,w,h,0,0x1903 if flt else 0x1908,0x1406 if flt else 0x1401,data.ctypes.data);return t
texture(0,dem,True);texture(1,cover);texture(2,vec)
W,H=426,240;out=texture(3,np.zeros((H,W,4),dtype='uint8'));teximage(0x0DE1,0,0x881A,W,H,0,0x1908,0x1406,None)
fbo=U();fn(G,'glGenFramebuffers',None,[I,ptr])(1,C.byref(fbo));fn(G,'glBindFramebuffer',None,[U,U])(0x8D40,fbo);fn(G,'glFramebufferTexture2D',None,[U,U,U,U,I])(0x8D40,0x8CE0,0x0DE1,out,0);assert fn(G,'glCheckFramebufferStatus',U,[U])(0x8D40)==0x8CD5
vao=U();fn(G,'glGenVertexArrays',None,[I,ptr])(1,C.byref(vao));fn(G,'glBindVertexArray',None,[U])(vao)
use=fn(G,'glUseProgram',None,[U]);loc=fn(G,'glGetUniformLocation',I,[U,C.c_char_p]);f1=fn(G,'glUniform1f',None,[I,F]);i1=fn(G,'glUniform1i',None,[I,I]);f2=fn(G,'glUniform2f',None,[I,F,F]);f3=fn(G,'glUniform3f',None,[I,F,F,F]);f4=fn(G,'glUniform4f',None,[I,F,F,F,F]);draw=fn(G,'glDrawArrays',None,[U,I,I]);read=fn(G,'glReadPixels',None,[I,I,I,I,U,U,ptr]);finish=fn(G,'glFinish',None,[])
fn(G,'glViewport',None,[I,I,I,I])(0,0,W,H);use(world)
for k,v in [('uDem',0),('uCover',1),('uVectors',2),('uDebug',0),('uCamera',int(os.environ.get('CAMERA','0')))]:i1(loc(world,k.encode()),v)
f2(loc(world,b'uResolution'),W,H);f4(loc(world,b'uBox'),-1024,-1024,2048,2048);f3(loc(world,b'uEye'),0,1.8,0);f3(loc(world,b'uTarget'),math.sin(2.3),1.82,math.cos(2.3))
for k,v in [('uTime',5),('uHour',float(os.environ.get('HOUR','16'))),('uWeather',float(os.environ.get('WEATHER','0'))),('uBiome',float(os.environ.get('BIOME','4'))),('uQuality',float(os.environ.get('QUALITY','2')))]:f1(loc(world,k.encode()),v)

from PIL import Image
for unit,file in [(8,'Diffuse'),(9,'nor_gl')]:
 data=np.array(Image.open('/tmp/lab-hybrid/'+file+'.jpg').convert('RGBA'));texture(unit,data);fn(G,'glGenerateMipmap',None,[U])(0x0DE1);param(0x0DE1,0x2801,0x2703);param(0x0DE1,0x2800,0x2601);param(0x0DE1,0x2802,0x2901);param(0x0DE1,0x2803,0x2901)
scene=json.load(open('/tmp/lab-hybrid/scene.json'))
def meshProgram(vsText,fsText):
 p=cp();attach(p,shader(0x8B31,vsText));attach(p,shader(0x8B30,fsText));link(p);v=I();piv(p,0x8B82,C.byref(v));buf=C.create_string_buffer(32000);plog(p,len(buf),None,buf);assert v.value,buf.value.decode();return p
forest=meshProgram(open('/tmp/lab-hybrid/forest.vert').read(),open('/tmp/lab-hybrid/forest.frag').read());copy=meshProgram(vertex,open('/tmp/lab-hybrid/copy.frag').read());acc=meshProgram(vertex,open('/tmp/lab-hybrid/acc.frag').read());print('All hybrid shaders linked')
mat=fn(G,'glUniformMatrix4fv',None,[I,I,U,ptr]);enable=fn(G,'glEnable',None,[U]);disable=fn(G,'glDisable',None,[U]);clear=fn(G,'glClear',None,[U]);viewport=fn(G,'glViewport',None,[I,I,I,I]);bindf=fn(G,'glBindFramebuffer',None,[U,U]);attachtex=fn(G,'glFramebufferTexture2D',None,[U,U,U,U,I]);bindvao=fn(G,'glBindVertexArray',None,[U]);inst=fn(G,'glDrawArraysInstanced',None,[U,I,I,I]);
def matrix(p,n,values):
 a=np.array(values,dtype='float32');mat(loc(p,n.encode()),1,0,a.ctypes.data)
def vaofor(file,leaf):
 data=np.fromfile(file,dtype='float32');v=U();fn(G,'glGenVertexArrays',None,[I,ptr])(1,C.byref(v));bindvao(v);b=U();fn(G,'glGenBuffers',None,[I,ptr])(1,C.byref(b));fn(G,'glBindBuffer',None,[U,U])(0x8892,b);fn(G,'glBufferData',None,[U,C.c_ssize_t,ptr,U])(0x8892,data.nbytes,data.ctypes.data,0x88E4)
 for k in range(4 if leaf else 3):
  index=k+3 if leaf else k;fn(G,'glEnableVertexAttribArray',None,[U])(index);fn(G,'glVertexAttribPointer',None,[U,I,U,U,I,ptr])(index,3,0x1406,0,48 if leaf else 36,ptr(k*12))
  if leaf:fn(G,'glVertexAttribDivisor',None,[U,U])(index,1)
 return v
woodvao=vaofor('/tmp/lab-hybrid/wood.bin',False);leafvao=vaofor('/tmp/lab-hybrid/leaves.bin',True)
def geometry():
 i1(loc(forest,b'uLeaves'),0);bindvao(woodvao);draw(4,0,scene['woodVertices']);i1(loc(forest,b'uLeaves'),1);bindvao(leafvao);inst(4,0,6,scene['leaves']);bindvao(vao)
shadow=U();gen(1,C.byref(shadow));active(0x84C0+5);bind(0x0DE1,shadow);teximage(0x0DE1,0,0x81A6,2048,2048,0,0x1902,0x1405,None)
for name,value in [(0x2801,0x2600),(0x2800,0x2600),(0x2802,0x812F),(0x2803,0x812F)]:param(0x0DE1,name,value)
sfb=U();fn(G,'glGenFramebuffers',None,[I,ptr])(1,C.byref(sfb));bindf(0x8D40,sfb);attachtex(0x8D40,0x8D00,0x0DE1,shadow,0);fn(G,'glDrawBuffer',None,[U])(0);fn(G,'glReadBuffer',None,[U])(0);assert fn(G,'glCheckFramebufferStatus',U,[U])(0x8D40)==0x8CD5
use(forest);i1(loc(forest,b'uBarkColour'),8);i1(loc(forest,b'uBarkNormal'),9);i1(loc(forest,b'uBarkReady'),1);matrix(forest,'uLightVP',scene['lightVP']);i1(loc(forest,b'uShadowPass'),1);f1(loc(forest,b'uTime'),5);i1(loc(forest,b'uWorld'),3);i1(loc(forest,b'uShadow'),3);viewport(0,0,2048,2048);enable(0x0B71);clear(0x100);geometry();finish();disable(0x0B71);print('Shadow pass complete')

use(world);i1(loc(world,b'uMeshForest'),1);i1(loc(world,b'uMeshShadow'),5);matrix(world,'uLightVP',scene['lightVP']);f3(loc(world,b'uStand'),*scene['origin']);bindf(0x8D40,fbo);viewport(0,0,W,H)
composite=texture(4,np.zeros((H,W,4),dtype='uint8'));teximage(0x0DE1,0,0x881A,W,H,0,0x1908,0x1406,None)
histories=[]
for unit in [6,7]:
 h=texture(unit,np.zeros((H,W,4),dtype='uint8'));teximage(0x0DE1,0,0x881A,W,H,0,0x1908,0x1406,None);histories.append(h)
depth=U();fn(G,'glGenRenderbuffers',None,[I,ptr])(1,C.byref(depth));fn(G,'glBindRenderbuffer',None,[U,U])(0x8D41,depth);fn(G,'glRenderbufferStorage',None,[U,U,I,I])(0x8D41,0x81A6,W,H);fn(G,'glFramebufferRenderbuffer',None,[U,U,U,U])(0x8D40,0x8D00,0x8D41,depth)
def halton(i,b):
 r=0;f=1
 while i>0:f/=b;r+=f*(i%b);i//=b
 return r
hi=0
for sample in range(8):
 jitter=(halton(sample+1,2)-.5,halton(sample+1,3)-.5)
 attachtex(0x8D40,0x8CE0,0x0DE1,out,0);use(world);f2(loc(world,b'uJitter'),*jitter);draw(4,0,3)
 attachtex(0x8D40,0x8CE0,0x0DE1,composite,0);use(copy);i1(loc(copy,b'uImage'),3);draw(4,0,3)
 use(forest);i1(loc(forest,b'uShadowPass'),0);i1(loc(forest,b'uShadow'),5);matrix(forest,'uVP',scene['vp']);f3(loc(forest,b'uEye'),*scene['eye']);f3(loc(forest,b'uSun'),*scene['sun']);f1(loc(forest,b'uDay'),1);f1(loc(forest,b'uWeather'),0);f2(loc(forest,b'uResolution'),W,H);f2(loc(forest,b'uJitter'),*jitter);enable(0x0B71);clear(0x100);geometry();disable(0x0B71)
 dest=1-hi;attachtex(0x8D40,0x8CE0,0x0DE1,histories[dest],0);use(acc);i1(loc(acc,b'uCurrent'),4);i1(loc(acc,b'uHistory'),6+hi);f1(loc(acc,b'uCount'),sample);draw(4,0,3);hi=dest
 finish();print('Accumulated sample',sample+1,flush=True)
display=texture(8,np.zeros((H,W,4),dtype='uint8'));attachtex(0x8D40,0x8CE0,0x0DE1,display,0);use(present);i1(loc(present,b'uImage'),6+hi);i1(loc(present,b'uGrade'),0);draw(4,0,3);finish();arr=np.zeros((H,W,4),dtype='uint8');read(0,0,W,H,0x1908,0x1401,arr.ctypes.data)
from PIL import Image
Image.fromarray(arr[::-1,:,:3]).resize((W*3,H*3),Image.Resampling.NEAREST).save(root+'/hybrid-check.png')
err=fn(G,'glGetError',U,[])();print('GL error',err);assert err==0
