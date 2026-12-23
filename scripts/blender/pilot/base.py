import os,sys; os.environ.setdefault('MHDATA','makehuman/makehuman/data')
import numpy as np, mh
SPEC=dict(gender=1.0,age=0.53,muscle=0.6,weight=0.47,race=dict(african=0.0,asian=0.3,caucasian=0.7),details={})
S=0.1
def bl(v): v=np.asarray(v); return np.stack([v[...,0],-v[...,2],v[...,1]],-1)*S
def get(spec=SPEC):
    V0,V,fs,g,uvs,fuv=mh.build_coords(spec); return V0,V,fs,g,uvs,fuv
if __name__=='__main__':
    V0,V,fs,g,uvs,fuv=get()
    from collections import Counter
    print(Counter(g)); print(V.min(0),V.max(0)); B=[i for i,x in enumerate(g) if x=='body']; idx=set(j for i in B for j in fs[i]); print(len(idx),max(idx))
