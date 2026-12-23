"""score little-finger.mjs: share of rigs that can reproduce each finger's real change (within a factor 2; little >= 2600 uT)"""
import json,glob,sys,numpy as np
R=[json.load(open(f)) for f in sorted(glob.glob(sys.argv[1]+'/[0-9]*.json'))];real=[443,1071,1155,852,3294]
for n in R[0]:
    r=[x for q in R for x in q[n]];p=np.array([x['p'][:3] for x in r])
    c=np.array([[bool(a) and (max(a)>=2600 if k==4 else any(v/2<=b<=2*v for b in a)) for k,(a,v) in enumerate(zip(x['d'],real))] for x in r])
    print(n.ljust(24),'rigs',len(r),'each finger ok %',(100*c.mean(0)).round(1).tolist(),'other four together %.1f'%(100*c[:,:4].all(1).mean()),'all five %.2f'%(100*c.all(1).mean()))
    if c[:,4].any(): print('   median puck x,y,z mm: little ok',np.median(p[c[:,4]],0).round().tolist(),'| other four ok',np.median(p[c[:,:4].all(1)],0).round().tolist())
