import sys, subprocess, numpy as np
f=sys.argv[1]; W,H=1280,720
x0,y0,w,h=[int(v) for v in sys.argv[2:6]]
raw=subprocess.run(['ffmpeg','-loglevel','error','-i',f,'-vf',f'crop={w}:{h}:{x0}:{y0},format=gray','-f','rawvideo','-'],capture_output=True).stdout
fr=np.frombuffer(raw,np.uint8).reshape(-1,h,w).astype(float)
# mouth opening proxy: darkness in the lower-centre band vs frame mean
d=np.abs(np.diff(fr,axis=0)).mean((1,2))
s=np.convolve(d,np.ones(5)/5,'same')
b=s[:len(s)//12*12].reshape(-1,12).mean(1)  # 0.5 s bins at 24 fps
print(' '.join(f'{v:.1f}' for v in b))
on=np.nonzero(s>np.percentile(s,20)+0.5*(s.max()-np.percentile(s,20)))[0]
print('active from %.2f to %.2f s'%(on[0]/24,on[-1]/24))
