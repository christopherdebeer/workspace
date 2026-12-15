import scipy.io as sio, numpy as np, sys
COLS=['CMC1_A','CMC1_F','MCP1_F','IP1_F','MCP23_A','MCP2_F','PIP2_F','MCP3_F','PIP3_F','MCP34_A','MCP4_F','PIP4_F','ARCH','MCP45_A','MCP5_F','PIP5_F','WRIST_F','WRIST_A']
m=sio.loadmat(sys.argv[1],squeeze_me=True,struct_as_record=False)['EMG_KIN_v4']
A=[];S=[];D=[];P=[]
for e in m:
    k=np.atleast_2d(e.Kinematic_data)
    if k.shape[1]!=18: continue
    A.append(k); S+= [e.Subject]*len(k); D+=[e.ADL]*len(k); P+=[e.Phase]*len(k)
A=np.vstack(A); S=np.array(S); D=np.array(D); P=np.array(P)
ok=np.all(np.isfinite(A),axis=1); A,S,D,P=A[ok],S[ok],D[ok],P[ok]
np.savez(sys.argv[2],A=A,S=S,D=D,P=P,cols=np.array(COLS))
print(A.shape,'subjects',len(set(S)),'ADLs',len(set(D)))
for i,c in enumerate(COLS):
    q=np.percentile(A[:,i],[1,5,50,95,99]); print(f'{c:8s}',' '.join(f'{v:7.1f}' for v in q))
