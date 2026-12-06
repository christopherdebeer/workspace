# ourvoice.py <clip.mp4> <out.mp4> <vo1.mp3> [vo2.mp3 ...]: lay the real recordings in at the generated speech onsets
import sys, subprocess, numpy as np
clip, out, vos = sys.argv[1], sys.argv[2], sys.argv[3:]
raw = subprocess.run(['ffmpeg','-loglevel','error','-i',clip,'-vn','-ac','1','-ar','16000','-f','s16le','-'],capture_output=True).stdout
a = np.abs(np.frombuffer(raw,np.int16).astype(float)); e = a[:len(a)//160*160].reshape(-1,160).mean(1)
act = e > e.max()*0.15
segs=[]; i=0
while i < len(act):
    if act[i]:
        j=i
        while j < len(act) and act[j:j+25].any(): j+=1   # merge gaps < 0.25 s
        segs.append([i,j]); i=j
    else: i+=1
segs=[s for s in segs if s[1]-s[0] >= 15]                  # drop blips < 0.15 s
# merge down to len(vos) segments by closing the smallest gaps
while len(segs) > len(vos):
    g=[segs[k+1][0]-segs[k][1] for k in range(len(segs)-1)]; k=int(np.argmin(g)); segs[k][1]=segs[k+1][1]; del segs[k+1]
print('generated speech segments (s):', [(s[0]/100, s[1]/100) for s in segs])
if len(segs) < len(vos): print('WARNING: fewer generated segments than recordings; extra lines placed after the last')
inp=['-i',clip]; filt=[]; labels=[]
for k,v in enumerate(vos):
    t = segs[k][0]*10 if k < len(segs) else (segs[-1][1]*10 + 400*(k-len(segs)+1))
    inp += ['-i',v]; filt.append(f'[{k+1}:a]silenceremove=start_periods=1:start_threshold=-40dB,aresample=44100,adelay={t}|{t}[v{k}]'); labels.append(f'[v{k}]')
filt.append(''.join(labels)+f'amix=inputs={len(vos)}:normalize=0,apad[a]')
subprocess.run(['ffmpeg','-loglevel','error','-y',*inp,'-filter_complex',';'.join(filt),'-map','0:v','-map','[a]','-c:v','copy','-shortest',out],check=True)
print('wrote', out)
