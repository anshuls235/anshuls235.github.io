"""Lay a front photo on the skin map: a camera for it, then a gentle warp so every landmark lands on its own spot."""
from where import PRIVATE
import sys, bpy, numpy as np, cv2, math; 
from mathutils.bvhtree import BVHTree; from mathutils import Vector
from uvras import raster; from scipy.interpolate import RBFInterpolator
z=np.load('skinmesh2.npz'); V,T,N,UV=z['V'],z['T'],z['N'],z['UV']; bv=BVHTree.FromPolygons(V.tolist(),T.tolist()); a=np.load('lm_ref.npy')[:468,:2]; b=np.load('lm_photo.npy')[:468,:2]
C=np.array([0,.03,1.]); k=math.tan(math.radians(8))/500; X=np.full((468,3),np.nan)
for i,p in enumerate(a):
    d=np.array([(p[0]-500)*k,-(p[1]-500)*k,-1]); d/=np.linalg.norm(d); h=bv.ray_cast(Vector(C),Vector(d),2.)
    if h[0] is not None and h[0][2]>.02: X[i]=h[0]
np.save('lm3.npy',X)
ok=~np.isnan(X[:,0]); im=cv2.imread(PRIVATE+'groomed.jpg'); H,W=im.shape[:2]; flip=np.diag([1.,-1,-1]); best=None
for f in np.arange(.5,3,.05)*W:
    K=np.array([[f,0,W/2],[0,f,H/2],[0,0,1]]); r,rv,tv=cv2.solvePnP(X[ok]@flip,b[ok],K,None,flags=cv2.SOLVEPNP_ITERATIVE); q=cv2.projectPoints(X[ok]@flip,rv,tv,K,None)[0][:,0]; e=np.sqrt(((q-b[ok])**2).sum(1)); e_=np.sqrt(np.mean(np.minimum(e,60)**2))
    if best is None or e_<best[0]: best=(e_,f,rv,tv,K,e)
e_,f,rv,tv,K,e=best; print('focal/width',f/W,'rms px',e_.round(1),'distance m',float(tv[2,0]).__round__(3),'face px',np.ptp(b[:,0]).round())
proj=lambda P:cv2.projectPoints(P@flip,rv,tv,K,None)[0][:,0]
res=b[ok]-proj(X[ok]); fac=np.ptp(b[:,0]); print('likeness of shape: mean landmark miss, % of face width',(np.linalg.norm(res,axis=1).mean()/fac*100).round(2))
rb=RBFInterpolator(X[ok]*1000,res,kernel='thin_plate_spline',smoothing=6.,neighbors=90)
n=2048; ti,w=raster(UV[T],n); m=ti>=0; ys,xs=np.where(m); t=T[ti[m]]; P=(V[t]*w[m][...,None]).sum(1); Nn=(N[t]*w[m][...,None]).sum(1); Nn/=np.linalg.norm(Nn,axis=1,keepdims=True)
np.savez_compressed('pos.npz',P=P.astype(np.float32),N=Nn.astype(np.float32),ys=ys.astype(np.int16),xs=xs.astype(np.int16))
R=cv2.Rodrigues(rv)[0]; cam=flip@(-R.T@tv).ravel(); d=cam-P; dist=np.linalg.norm(d,axis=1,keepdims=True); d/=dist; face=(Nn*d).sum(1)
use=(face>.12)&(P[:,1]>-.095)&(np.abs(P[:,0])<.085)&(ys>.2*n)
# is anything in the way?  every fourth texel is enough
idx=np.where(use)[0]; low=np.full((n//4,n//4),1.,np.float32); 
sel=idx[(ys[idx]%4==0)&(xs[idx]%4==0)]
for i in sel:
    h=bv.ray_cast(Vector(P[i]+Nn[i]*.0008),Vector(d[i]),1.)
    if h[0] is not None: low[ys[i]//4,xs[i]//4]=0
vis=cv2.resize(cv2.GaussianBlur(low,(0,0),1.2),(n,n))
# the warp, on a coarse net of texels, then spread
q=proj(P[idx]); g=np.zeros((n,n,2),np.float32); cs=sel; gv=rb(P[cs]*1000).astype(np.float32); cg=np.zeros((n//4,n//4,3),np.float32); cg[ys[cs]//4,xs[cs]//4]=np.concatenate([gv,np.ones((len(cs),1))],1); cb=cv2.GaussianBlur(cg,(0,0),1.5); cg=np.where(cg[...,2:]>0,cg,cb/np.maximum(cb[...,2:],1e-5)); g=cv2.resize(cg[...,:2],(n,n),interpolation=cv2.INTER_LINEAR)
q=q+g[ys[idx],xs[idx]]; out=np.zeros((n,n,4),np.float32); s=np.concatenate([cv2.remap(im.astype(np.float32),q[i:i+30000,0].astype(np.float32)[None],q[i:i+30000,1].astype(np.float32)[None],cv2.INTER_CUBIC)[0] for i in range(0,len(q),30000)]); out[ys[idx],xs[idx],:3]=np.clip(s,0,255)[:,::-1]/255; out[ys[idx],xs[idx],3]=np.clip((face[idx]-.12)/.35,0,1)*vis[ys[idx],xs[idx]]
np.save('bk_selfie.npy',out.astype(np.float16)); cv2.imwrite('look_selfie_uv.png',(out[...,[2,1,0]]*255).astype(np.uint8)); cv2.imwrite('look_selfie_w.png',(out[...,3]*255).astype(np.uint8))
