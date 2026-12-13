import numpy as np, json, sys
z=np.load(sys.argv[1]); A=z['A']; S=z['S']; P=z['P']; cols=list(z['cols']); c={k:i for i,k in enumerate(cols)}
fing=['2','3','4','5']
MCP=np.stack([A[:,c['MCP%s_F'%f]] for f in fing],1); PIP=np.stack([A[:,c['PIP%s_F'%f]] for f in fing],1)
F=(MCP+PIP-9)/142            # finger flexion in the model's units (0 open … 1 closed) per finger
d=MCP-4-66*F                  # MCP–PIP disagreement about the synergy (deg)
out={}
pc=lambda a,q:float(np.percentile(a,q))
out['fingerFlexion_p5_p50_p95']={n:[round(pc(F[:,i],q),2) for q in (5,50,95)] for i,n in enumerate(['index','middle','ring','little'])}
grasp=F[:,1:].mean(1); res=F[:,1:]-grasp[:,None]
out['graspResidual_sd']=[round(float(res[:,i].std()),3) for i in range(3)]
out['graspResidual_sd_pooled']=round(float(res.std()),3)
out['indexMinusGrasp_sd']=round(float((F[:,0]-grasp).std()),3)
out['mcpPipDisagreement_sd_deg']=[round(float(d[:,i].std()),1) for i in range(4)]
out['mcpPipDisagreement_mean_deg']=[round(float(d[:,i].mean()),1) for i in range(4)]
ab=np.stack([A[:,c[k]] for k in ['MCP23_A','MCP34_A','MCP45_A']],1)
out['relativeAbduction_sd_deg']=[round(float(ab[:,i].std()),1) for i in range(3)]
# per-subject offsets (calibration + anatomy) vs within-subject spread
subj=np.unique(S)
means=np.array([F[S==s].mean(0) for s in subj]); within=np.mean([F[S==s].std(0) for s in subj],0)
out['fingerFlexion_betweenSubjectMean_sd']=[round(float(v),3) for v in means.std(0)]
out['fingerFlexion_withinSubject_sd']=[round(float(v),3) for v in within]
# PCA of the four finger flexions
X=F-F.mean(0); w,V=np.linalg.eigh(np.cov(X.T)); w=w[::-1]; V=V[:,::-1]
out['fingerPCA_varianceExplained']=[round(float(v),3) for v in np.cumsum(w)/w.sum()]
out['fingerPCA_loadings']=[[round(float(x),2) for x in V[:,k]] for k in range(4)]
# variance captured by the model's coordinates for the fingers: index alone + grasp (mean of 3) → reconstruct each finger
B=np.stack([F[:,0],grasp],1); B1=np.c_[B,np.ones(len(B))]
coef,_,_,_=np.linalg.lstsq(B1,F,rcond=None); R=F-B1@coef
out['fingers_varianceCaptured_byIndexAndGrasp']=round(float(1-(R**2).sum()/(X**2).sum()),3)
# best 2 PCs for the same comparison
out['fingers_varianceCaptured_byBest2PCs']=round(float(np.cumsum(w)[1]/w.sum()),3)
# full hand (16 angles, no wrist) PCA in degrees
H=A[:,:16]; H=H-H.mean(0); w2=np.linalg.eigvalsh(np.cov(H.T))[::-1]
out['hand16_PCA_varianceExplained_first5']=[round(float(v),3) for v in (np.cumsum(w2)/w2.sum())[:5]]
# thumb
for k in ['CMC1_A','CMC1_F','MCP1_F','IP1_F']: out['thumb_'+k+'_p5_p50_p95']=[round(pc(A[:,c[k]],q),1) for q in (5,50,95)]
out['thumb_corr_with_grasp']={k:round(float(np.corrcoef(A[:,c[k]],grasp)[0,1]),2) for k in ['CMC1_A','CMC1_F','MCP1_F','IP1_F']}
out['index_corr_with_grasp']=round(float(np.corrcoef(F[:,0],grasp)[0,1]),2)
out['n']=int(len(A)); out['subjects']=int(len(subj))
print(json.dumps(out,indent=1))
json.dump(out,open(sys.argv[2],'w'),indent=1)
