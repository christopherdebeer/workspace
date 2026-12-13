# Ninapro DB9 (calibrated CyberGlove angles incl. DIP): DIP-vs-PIP coupling and thumb ranges per subject.
# python -I simcap-ninapro-fit.py DIR OUT.json   (DIR holds x<n>/s_<n>_angles/*.mat from the DB9 per-subject angle
# zips, ninapro.hevs.ch/files/DB9/DB1/s_<n>_angles.zip, CC BY 4.0)
import scipy.io as sio, numpy as np, glob, json, sys
files=sorted(f for f in glob.glob(sys.argv[1]+'/x*/s_*_angles/S*_E*.mat'))
cols=['CMC1_f','CMC1_a','MCP1','IP1','MCP2_f','MCP2_a','PIP2','MCP3_f','PIP3','MCP4_f','MCP4_a','PIP4','CMC5','MCP5_f','MCP5_a','PIP5','DIP2','DIP3','DIP4','DIP5','WRIST_F','WRIST_A']
c={k:i for i,k in enumerate(cols)}
out={'subjects':{}}
for subj in sorted(set(f.split('/s_')[1].split('_')[0] for f in files),key=int):
    A=np.vstack([sio.loadmat(f)['angles'] for f in files if '/s_%s_'%subj in f])
    r={}
    for f in '2345':
        p=A[:,c['PIP'+f]]; d=A[:,c['DIP'+f]]; ok=np.isfinite(p)&np.isfinite(d); p,d=p[ok],d[ok]
        # robust: drop samples outside 1–99 % of either
        lo,hi=np.percentile(d,[1,99]); plo,phi=np.percentile(p,[1,99]); k=(d>lo)&(d<hi)&(p>plo)&(p<phi); p,d=p[k],d[k]
        b=np.polyfit(p,d,1); res=d-np.polyval(b,p); R2=1-res.var()/d.var()
        r['DIP'+f]={'slope':round(float(b[0]),2),'icpt':round(float(b[1]),1),'R2':round(float(R2),2),'residSD':round(float(res.std()),1),'p1_p99':[round(float(lo),1),round(float(hi),1)]}
    for k in ['CMC1_f','CMC1_a','MCP1','IP1','MCP2_f','MCP2_a','MCP4_a','MCP5_a','PIP2']:
        r[k]=[round(float(v),1) for v in np.nanpercentile(A[:,c[k]],[5,50,95])]
    out['subjects'][subj]=r
    print(subj, {f:(r['DIP'+f]['slope'],r['DIP'+f]['R2'],r['DIP'+f]['residSD']) for f in '2345'}, 'thumb CMC f/a, MCP1, IP1', r['CMC1_f'],r['CMC1_a'],r['MCP1'],r['IP1'])
json.dump(out,open(sys.argv[2],'w'),indent=1)
