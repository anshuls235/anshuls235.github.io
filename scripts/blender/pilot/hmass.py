"""The bust's own hair, lifted off as its own surface, tidied, thinned out and given its own picture."""
import bpy, bmesh, numpy as np, math, cv2, scan, sys
from mathutils import Vector
from scipy.spatial import cKDTree
import scipy.sparse as sp
from wrap import vnormals,S
def weld(V,F):
    k,inv=np.unique(np.round(V*2e5).astype(np.int64),axis=0,return_inverse=True); inv=inv.ravel(); n=len(k); c=np.bincount(inv,minlength=n); P=np.stack([np.bincount(inv,V[:,i],minlength=n)/c for i in range(3)],1); G=inv[F]; ok=(G[:,0]!=G[:,1])&(G[:,1]!=G[:,2])&(G[:,2]!=G[:,0]); return P,G,ok,inv
def adj(F,n):
    E=np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]); A=sp.coo_matrix((np.ones(len(E)*2),(np.r_[E[:,0],E[:,1]],np.r_[E[:,1],E[:,0]])),shape=(n,n)).tocsr(); A.data[:]=1; return A,np.maximum(np.asarray(A.sum(1)).ravel(),1)
def hairmask():
    z=np.load('wrap.npz'); W,F,UV,Lum=z['W'],z['F'],z['UV'],z['Lum']; P,G,ok,inv=weld(W,F); G=G[ok]; UV=UV[ok]; L=np.zeros(len(P)); L[inv]=Lum; A,d=adj(G,len(P))
    for _ in range(3): L=(L+(A@L)/d)/2
    p=P; x=np.abs(p[:,0]); 
    import pickle; H=pickle.load(open('H0.pkl','rb')); e=z['Q'][sorted(H['ears'])]; ed=cKDTree(e).query(p)[0]; ear=(ed<.0030)&(L>50)      # ears are never hair, nor is the beard
    zone=(p[:,2]>.835)|((p[:,2]>.783)&(x>.050))|((p[:,1]>-.036)&(p[:,2]>.697)); h=(L<92)&zone&~ear; global A_; A_=(P,A); return P,G,UV,L,h,A,d
A_=None
def clean(h):
    """one piece, without crumbs or holes"""
    from scipy.sparse.csgraph import connected_components
    P,A=A_
    def big(m,minsize): 
        i=np.where(m)[0]; c,l=connected_components(A[i][:,i]); s=np.bincount(l); o=np.zeros(len(m),bool); o[i[s[l]>=minsize]]=1; return o
    h=big(h,4000); return ~big(~h,1500)&(P[:,2]>.697)
if __name__=='__main__':
    P,G,UV,L,h,A,d=hairmask(); h=clean(h); import pickle; H=pickle.load(open('H0.pkl','rb')); Q=np.load('wrap.npz')['Q']
    # the piece of the bust that never moves: hair and ears, with a margin of skin round them
    e=Q[sorted(H['ears'])]; ed=cKDTree(e).query(P)[0]; core=h|((ed<.005)&(np.abs(P[:,0])>.062)); K=cKDTree(P[core]).query(P)[0]<.0085; K&=(P[:,2]>.692)
    print('hair verts',h.sum(),'piece',K.sum(),'of',len(P)); np.savez('piece0.npz',P=P,G=G,UV=UV,L=L,h=h,K=K,ear=ed<.005)
