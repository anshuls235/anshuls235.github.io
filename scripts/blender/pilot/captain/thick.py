"""How much flesh lies behind each point, in mm: rays sent in from the skin; and the same for the creases of the ears."""
import sys
import bpy, numpy as np, cv2; from mathutils.bvhtree import BVHTree; from mathutils import Vector
z=np.load('skinmesh2.npz'); c=dict(np.load('cap.npz')); c['T']=c['T'][c['V'][c['T']][:,:,1].min(1)>.080]; V,T,N,UV=z['V'],z['T'],z['N'],z['UV']; n=len(V); bv=BVHTree.FromPolygons(np.concatenate([V,c['V']]).tolist(),T.tolist()+(c['T']+n).tolist()); rng=np.random.default_rng(2); o=np.zeros(n); near=np.where((np.abs(V[:,0])>.060)|(V[:,2]>.105),1,0)
for i in range(n):
    if not near[i]: o[i]=30; continue
    d=[]
    for k in range(9):
        r=-N[i]+rng.normal(size=3)*.35*(k>0); r/=np.linalg.norm(r); h=bv.ray_cast(Vector(V[i]-N[i]*.0006),Vector(r),.03); d.append(30 if h[0] is None or np.dot(h[1],r)<-.2 and False else h[3]*1000+.6)
    o[i]=np.median(d)
np.save('thickv.npy',o); print('ears',np.percentile(o[np.abs(V[:,0])>.075],[10,50,90]),'nose',np.percentile(o[V[:,2]>.118],[10,50,90]))
from uvras import raster
ti,w=raster(UV[T],512); m=ti>=0; im=np.full((512,512),30.); im[m]=(o[T[ti[m]]]*w[m]).sum(1); np.save('bk_thickmm.npy',im); np.save('bk_cover512.npy',m); cv2.imwrite('look_thickmm.png',(im*8).clip(0,255).astype(np.uint8))
