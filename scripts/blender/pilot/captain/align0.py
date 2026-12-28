"""First guess of where the scan sits against the first captain's head; align.py refines it."""
from where import PRIVATE
from load_pilot import *; from scipy.spatial import cKDTree
z=G(PRIVATE+'bust.glb'); a=z.j['meshes'][0]['primitives'][0]['attributes']; S=z.acc(a['POSITION'])
M=ridden('mane')['V']; F=HB; print('mane',M.min(0),M.max(0),'head',F.min(0),F.max(0)); f=(F[:,1]>.0)&(F[:,2]>.06)
nt=F[F[:,2].argmax()]; sf=S[(S[:,1]>.2)&(S[:,1]<.32)]; st=sf[sf[:,2].argmax()]; print('nose',nt,st); print('eyes',[ridden(e)['L'][:3,3].round(4) for e in('eye0','eye1')])
best=None
for Q in (F[f],np.concatenate([M,F[f]])):
    if best is None: k=1.; R=np.eye(3); t=nt-st
    for it in range(80):
        X=k*S@R.T+t; d,i=cKDTree(X).query(Q); w=d<np.percentile(d,75); A=S[i[w]]; B=Q[w]; ma,mb=A.mean(0),B.mean(0); U,D,Vt=np.linalg.svd((A-ma).T@(B-mb)); s=np.sign(np.linalg.det(Vt.T@U.T)); R=Vt.T@np.diag([1,1,s])@U.T; k=(D*[1,1,s]).sum()/((A-ma)**2).sum(); t=mb-k*R@ma
    best=1; print('k',k,'t',t,'R',R.round(4).tolist(),'median mm',np.median(d)*1000,'p75',np.percentile(d,75)*1000)
np.savez('align.npz',k=k,R=R,t=t)
