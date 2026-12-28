"""Faces that share a spot on the map with a face in front of them (the inside of the lids) move to a spot of their own."""
import numpy as np, sys
from uvras import raster
z=dict(np.load('skinmesh.npz')); V,T,UV,nf=z['V'],z['T'],z['UV'],int(z['nf']); N=1024
f=(T<nf).all(1); fi=np.where(f)[0]; depth=V[T[fi]][:,:,2].mean(1); depth=np.where(np.abs(V[T[fi]][:,:,0].mean(1))<.055,depth,np.abs(V[T[fi]][:,:,0].mean(1)))
o=np.argsort(depth); ti,_=raster(UV[T[fi[o]]],N); won=np.bincount(ti[ti>=0],minlength=len(fi)); alone=np.zeros(len(fi)); 
from uvras import count
alone=count(UV[T[fi[o]]],N); lost=(alone>0)&(won<.45*alone); c=V[T[fi[o]]].mean(1); eye=(np.abs(np.abs(c[:,0])-.031)<.02)&(np.abs(c[:,1]-.034)<.016)&(c[:,2]>.06); print('faces covered on the map',lost.sum(),'by the eyes',(lost&eye).sum()); 
import bpy; from mathutils.bvhtree import BVHTree; from mathutils import Vector
bv=BVHTree.FromPolygons(V.tolist(),T.tolist()); cand=np.where(lost&eye)[0]; cov=[]
for k in cand:
    p=c[k]; h=bv.ray_cast(Vector((p[0],p[1],p[2]+.0004)),Vector((0,0,1)),.05); cov.append(h[0] is not None)
print('of them truly behind',np.sum(cov)); lost2=np.zeros(len(fi),bool); lost2[cand[np.array(cov)]]=True; lost=lost2
hid=fi[o][lost&eye]; other=fi[o][lost&~eye]; print('others at',V[T[other]].mean((0,1)) if len(other) else '')
from scipy.spatial import cKDTree
Nn=z['N']; own=(np.abs(V[:,0])>.066)&(V[:,1]>-.030)&(V[:,1]<.062)&(V[:,2]>-.042)&(V[:,2]<.036); st=np.arange(nf,len(V)); st=st[~own[st]]; D,i=cKDTree(V[:nf]).query(V[st],k=6); w=1/(D+5e-4); q=(Nn[i]*w[...,None]).sum(1); q/=np.linalg.norm(q,axis=1,keepdims=True); k=np.clip((.014-D[:,0])/.008,0,1)[:,None]; q=Nn[st]*(1-k)+q*k; Nn[st]=q/np.linalg.norm(q,axis=1,keepdims=True); z['N']=Nn; print('strip points',len(st))
# those corners get points of their own, all at a small patch of lid colour
used=np.unique(T[hid]); new={i:len(V)+k for k,i in enumerate(used)}
UV=np.concatenate([UV,np.tile([.985,.965],(len(used),1))+(V[used][:,:2]-V[used][:,:2].mean(0))*[.02,.02]]); T=T.copy(); T[hid]=np.vectorize(new.get)(T[hid])
for k in('V','N','J','W'): z[k]=np.concatenate([z[k],z[k][used]])
z['M']=np.concatenate([z['M'],z['M'][:,used]],1); z['T'],z['UV']=T,UV; z['src']=np.concatenate([np.arange(len(V)),used]); z['hid']=hid; np.savez('skinmesh2.npz',**z); print(len(z['V']))
