"""field change from bending the wrist, sensor on the strap"""
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));os.environ.setdefault("OMP_NUM_THREADS","1")
import numpy as np;from hand import *
z5=np.zeros(5)
def rx(a): c,s=np.cos(a),np.sin(a);return np.array([[1,0,0],[0,c,-s],[0,s,c]])
piv=np.array([0,-.020,0])
def B(q,bend):
    C,A=markers(np.array(q,float),np.zeros(4),z5,z5,z5,np.full(5,-.009),1);R=rx(np.radians(bend))
    C=piv+(C-piv)@R.T;A=A@R.T
    return field(C,A,[1]*5,np.array([.004,-.045,.022]))[0]
for nm,q in(('open',[.05]*5),('half curled',[.5]*5),('fist',[.9]*5)):
    print(nm,'change from bending the wrist',{b:round(float(np.linalg.norm(B(q,b)-B(q,0))),1) for b in(-20,-10,10,20)},'µT')
