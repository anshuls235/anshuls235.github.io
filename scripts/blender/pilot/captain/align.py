"""Lay the scan over the first captain's head exactly: scale, turn and shift, on points spread evenly over its surface."""
from where import PRIVATE
from load_pilot import *; from scipy.spatial import cKDTree
z=G(PRIVATE+'bust.glb'); p=z.j['meshes'][0]['primitives'][0]; a=p['attributes']; V=z.acc(a['POSITION']); T=z.acc(p['indices']).astype(int).reshape(-1,3); rng=np.random.default_rng(1)
al=np.load('align.npz'); k,R,t=float(al['k']),al['R'],al['t']
A=np.linalg.norm(np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]),axis=1); i=rng.choice(len(T),900000,p=A/A.sum()); b=rng.dirichlet([1,1,1],900000); S=(V[T[i]]*b[...,None]).sum(1)
M=ridden('mane')['V']; F=HB; f=(F[:,1]>.0)&(F[:,2]>.06); 
for nm,Q in(('both',np.concatenate([M,F[f]])),('mane',M),('face',F[f])):
    for it in range(40):
        X=k*S@R.T+t; d,i=cKDTree(X).query(Q); w=d<np.percentile(d,60); A_=S[i[w]]; B=Q[w]; ma,mb=A_.mean(0),B.mean(0); U,D,Vt=np.linalg.svd((A_-ma).T@(B-mb)); s=np.sign(np.linalg.det(Vt.T@U.T)); R=Vt.T@np.diag([1,1,s])@U.T; k=(D*[1,1,s]).sum()/((A_-ma)**2).sum(); t=mb-k*R@ma
    print(nm,'k',k,'t',t.round(4),'median mm',(np.median(d)*1000).round(3),'p60',(np.percentile(d,60)*1000).round(3),'p90',(np.percentile(d,90)*1000).round(2))
    if nm=='mane': np.savez('align.npz',k=k,R=R,t=t)
d,_=cKDTree(k*S@R.T+t).query(F[f]); 
