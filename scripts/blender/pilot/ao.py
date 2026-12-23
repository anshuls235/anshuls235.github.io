"""How much of the room each bit of his head can see (hair, brow, nose and chin in the way), painted into the skin so eye sockets, nostrils and the throat sit back."""
from finish import *
from mathutils.bvhtree import BVHTree
from mathutils import Vector
from scipy.interpolate import LinearNDInterpolator
import cv2
from tex import N
H,O=build_all(); hd=O['head']; me=hd.data; kb=me.shape_keys.key_blocks; F=[list(p.vertices) for p in me.polygons]
ob=[(o,[list(p.vertices) for p in o.data.polygons]) for o in O['parts'] if o.name.startswith('cap')]
M=lambda o,P:[tuple(o.matrix_world@Vector(p)) for p in P]
from tex import AX
from scipy.spatial import cKDTree
B0=np.array([v.co for v in kb[0].data]); rad=np.hypot(B0[:,0]-AX[0],B0[:,1]-AX[1])
rng=np.random.default_rng(1); D=rng.normal(size=(150,3)); D/=np.linalg.norm(D,axis=1,keepdims=True)
uv=me.uv_layers.active.data; L=np.array([[l.vertex_index,*uv[i].uv] for i,l in enumerate(me.loops)]); L=L[L[:,2]>.165]; _,k=np.unique(L.round(4),axis=0,return_index=True); L=L[k]
ri=rad[L[:,0].astype(int)]; t=cKDTree(L[:,1:]); mx=np.array([ri[q].max() for q in t.query_ball_point(L[:,1:],.016)]); ey=np.abs(L[:,1]-.5)*2; L=L[ri>mx-.003]; print('kept',len(L),len(ri))
for name,sm in(('ao0',0),('ao1',1)):
    P=np.array([np.array(kb[0].data[i].co)*(1-sm)+np.array(kb['smile'].data[i].co)*sm for i in range(len(me.vertices))]); W=np.array(M(hd,P)); V=[tuple(w) for w in W]; FF=list(F)
    for o,f in ob: b=len(V); V+=M(o,[v.co for v in o.data.vertices]); FF+=[[i+b for i in q] for q in f]
    for e in[p for p in O['parts'] if p.name.startswith('eye')]: b=len(V); V+=M(e,[v.co for v in e.data.vertices]); FF+=[[i+b for i in p.vertices] for p in e.data.polygons]
    bv=BVHTree.FromPolygons(V,FF); n=np.zeros((len(W),3))
    for f in F:
        c=np.cross(W[f[2]]-W[f[0]],W[f[-1]]-W[f[1]]); n[f]+=c
    n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9; a=np.ones(len(W))
    for i in range(len(W)):
        c=D@n[i]; s=np.where(c[:,None]>0,D,-D); c=np.abs(c); h=0.; o=Vector(W[i]+n[i]*.0009)
        for d,w in zip(s,c):
            r=bv.ray_cast(o,Vector(d),.12); 
            if r[0] is not None: h+=w*(1-(r[3]/.12)**1.5*.6)
        a[i]=1-h/c.sum()
    yy,xx=np.mgrid[0:256,0:256]; I=LinearNDInterpolator(L[:,1:],a[L[:,0].astype(int)],fill_value=.8); m=I((xx+.5)/256,1-(yy+.5)/256); m=np.minimum(1,cv2.morphologyEx(m.astype(np.float32),cv2.MORPH_CLOSE,np.ones((7,7)))*.6+m*.4); m=cv2.GaussianBlur(cv2.resize(m.astype(np.float32),(N,N),interpolation=cv2.INTER_CUBIC),(0,0),4); np.save(name+'.npy',m); print(name,np.percentile(m,[2,20,50,80,98]).round(2)); cv2.imwrite(''+name+'.png',np.clip(m*255,0,255))
