# KIN-MUS UJI angles → SIMCAP pose vector (19 joints, pose.mjs order). Fingers: MCP and PIP as measured; DIP from PIP
# with Roda-Sales et al. 2022 free-motion slopes; abduction from the relative abductions about their medians (middle
# finger fixed). Thumb: the glove's CMC flexion, CMC abduction and IP are each rescaled from their 5–95 % range onto
# the synergy's range for thumb.cmc, thumb.opp and thumb.ip (the glove's thumb angles are not the model's joints).
import numpy as np, json, sys
z=np.load(sys.argv[1]); A=z['A']; S=z['S']; cols=list(z['cols']); c={k:i for i,k in enumerate(cols)}
step=int(sys.argv[3]) if len(sys.argv)>3 else 10
A=A[::step]; S=S[::step]
def resc(x,lo,hi):
    a,b=np.percentile(x,[5,95]); return lo+(x-a)/(b-a)*(hi-lo)
P=np.zeros((len(A),19))
P[:,0]=resc(A[:,c['CMC1_F']],12,57); P[:,1]=resc(A[:,c['CMC1_A']],0,35); P[:,2]=resc(A[:,c['IP1_F']],5,63)
slope=[.52,.75,.52,.80]
for k,f in enumerate('2345'):
    o=3+4*k; P[:,o]=A[:,c['MCP%s_F'%f]]; P[:,o+1]=A[:,c['PIP%s_F'%f]]; P[:,o+2]=np.clip(slope[k]*A[:,c['PIP%s_F'%f]],0,None)
a23,a34,a45=[A[:,c[k]]-np.median(A[:,c[k]]) for k in ['MCP23_A','MCP34_A','MCP45_A']]
P[:,6]=-a23; P[:,10]=0; P[:,14]=a34; P[:,18]=a34+a45
json.dump({'source':'KIN-MUS UJI (Jarque-Bou et al. 2019, Sci Data 6:270, CC BY 4.0), every %dth sample'%step,'subjects':S.astype(int).tolist(),'poses':np.round(P,2).tolist()},open(sys.argv[2],'w'))
print(P.shape, 'abd p5/p95', np.percentile(P[:,[6,14,18]],[5,95],axis=0).round(1).tolist())
