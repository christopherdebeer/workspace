"""Run as python devtools/simcap-matched.py CAPTURE.json. Diagnostic control for the six-anchor replay."""
import json,sys,runpy
from pathlib import Path
import numpy as np
path=Path(sys.argv[1])
audit=runpy.run_path(str(Path(__file__).with_name("simcap-capture.py")))
r=audit['analyse'](path)
s=json.loads(path.read_bytes())['samples']
def vec(keys): return np.array([[x[k] for k in keys] for x in s])
f=vec(['mx_ut','my_ut','mz_ut'])
a=vec(['ax_g','ay_g','az_g'])
gn=np.linalg.norm(a,axis=1)
rate=np.linalg.norm(vec(['gx_dps','gy_dps','gz_dps']),axis=1)
raw=vec(['mx','my','mz'])
offrail=~np.any((raw==-32768)|(raw==32767),axis=1)
mask=np.full(len(s),-1)
for b in r['blocks']:mask[b['start']:b['end']+1]=b['mask']
anchors=[0,1,2,4,8,16]
results={}
for method in ['offrail','tilt_and_rate']:
 row={}
 valid=offrail.copy()
 if method=='tilt_and_rate':valid &= (gn>=.9)&(gn<=1.1)&(rate<=15)
 templates=[]
 for b in r['blocks']:
  m=b['mask']
  if m in anchors:continue
  errors=[]
  for i in np.where(valid&(mask==m))[0]:
   selected=valid.copy()
   if method=='tilt_and_rate':
    selected &= (a@a[i]) >= (gn*gn[i]*np.cos(np.deg2rad(15)))
   # Equal weight per physical hold, require at least five selected samples from an anchor.
   centres={}
   for k in [0]+[k for k in anchors[1:] if k&m]:
    groups=[]
    for g in r['blocks']:
     if g['mask']!=k:continue
     values=f[g['start']:g['end']+1][selected[g['start']:g['end']+1]]
     if len(values)>=5:groups.append(np.median(values,axis=0))
    if groups:centres[k]=np.median(groups,axis=0)
   keys=[k for k in anchors[1:] if k&m]
   if all(k in centres for k in [0]+keys):
    pred=centres[0]+sum((centres[k]-centres[0] for k in keys),start=np.zeros(3))
    errors.append([np.linalg.norm(f[i]-pred),np.linalg.norm(f[i]-centres[0])])
  row[m]=dict(eligible=int(sum(valid&(mask==m))),supported=len(errors),median_vector_and_open_error_uT=np.median(errors,axis=0).tolist() if errors else None)
 results[method]=row
print(json.dumps(dict(source_sha256=r['sha256'],controls=results,units='µT, g, deg/s; tilt 15 deg, gravity norm 0.9–1.1 g, rate <=15 deg/s; yaw unconstrained'),indent=2))
