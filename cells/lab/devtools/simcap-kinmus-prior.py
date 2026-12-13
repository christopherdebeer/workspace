# A compact real-pose prior for the simulator: 4 000 poses (pose.mjs joint order, integer degrees) drawn from KIN-MUS
# UJI subjects 1–16 only (subjects 17–22 stay unseen for evaluation). Mapping as simcap-kinmus-export.py, except
# DIP = slope·PIP + N(0, 8°) (Roda-Sales 2022 slopes; Ninapro DB9 index fit 0.49, residual ≈ 12° incl. glove noise),
# clamped to the v3 ranges of the 2026-12-13 hand-data note. KIN-MUS UJI: Jarque-Bou et al. 2019, CC BY 4.0.
# python -I simcap-kinmus-prior.py kinmus.npz OUT.json [train|test]   (test: subjects 17–22, for held-out-people evaluation)
import numpy as np, json, sys
z=np.load(sys.argv[1]); A=z['A']; S=z['S']; cols=list(z['cols']); c={k:i for i,k in enumerate(cols)}
def resc(x,lo,hi,ref):
    a,b=np.percentile(ref,[5,95]); return lo+(x-a)/(b-a)*(hi-lo)
test=len(sys.argv)>3 and sys.argv[3]=='test'
rng=np.random.default_rng(7); idx=rng.choice(np.where(S>16 if test else S<=16)[0], 4000, replace=False); B=A[idx]
P=np.zeros((len(B),19))
P[:,0]=resc(B[:,c['CMC1_F']],12,57,A[:,c['CMC1_F']]); P[:,1]=resc(B[:,c['CMC1_A']],0,35,A[:,c['CMC1_A']]); P[:,2]=resc(B[:,c['IP1_F']],5,63,A[:,c['IP1_F']])
slope=[.52,.75,.52,.80]
for k,f in enumerate('2345'):
    o=3+4*k; P[:,o]=B[:,c['MCP%s_F'%f]]; P[:,o+1]=B[:,c['PIP%s_F'%f]]; P[:,o+2]=slope[k]*B[:,c['PIP%s_F'%f]]+8*rng.standard_normal(len(B))
med={k:np.median(A[:,c[k]]) for k in ['MCP23_A','MCP34_A','MCP45_A']}
a23,a34,a45=[B[:,c[k]]-med[k] for k in med]
P[:,6]=-a23; P[:,10]=0; P[:,14]=a34; P[:,18]=a34+a45
lo=[0,0,0]+[-25,0,0,-20]*4; hi=[60,50,70]+[90,110,85,20]*4
P=np.clip(P,lo,hi)
json.dump({'source':('KIN-MUS UJI (Jarque-Bou et al. 2019, Sci Data 6:270, CC BY 4.0), subjects %s, 4 000 random samples; mapping: cells/lab/devtools/simcap-kinmus-prior.py')%('17–22' if test else '1–16'),
  'order':'pose.mjs JOINTS', 'poses':np.round(P).astype(int).tolist()},open(sys.argv[2],'w'),separators=(',',':'))
print(P.shape)
