import bpy
import numpy as np, cv2, math
from head import build
from mathutils import Vector
from mathutils.bvhtree import BVHTree
N=1024
AX=(0.0,-0.045)      # head axis (x,y)
Z0,Z1=.600,.915
def uvof(p,seam=0):
    th=np.arctan2(p[...,0]-AX[0],-(p[...,1]-AX[1]))
    u=.5+.5*np.sign(th)*(np.abs(th)/np.pi)**.8
    v=(p[...,2]-Z0)/(Z1-Z0)
    return np.stack([u,v],-1),th
def lin(c): c=c/255.; return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def srgb(c): c=np.clip(c,0,1); return np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)*255
def make(smiling=False,view=None):
    H=build(); Q0=Q=H['Q']; av=cv2.imread('photo/sraw.png' if smiling else 'photo/raw.png',cv2.IMREAD_UNCHANGED).astype(float); see,cam=H['av2d'],H['cam']
    if smiling:
        import smile; F=smile.fit(H); Q=F['Qs']; see,cam=F['proj'],F['cam']
    if view is not None:      # the restaurant photo, sharp from the side
        from scipy.interpolate import RBFInterpolator
        z=np.load('fit.npz'); qc=z[f'cam{view}']; R_=cv2.Rodrigues(qc[:3])[0]; t_=qc[3:6]; T_=cam['T']; av=cv2.imread('photo/side.png',cv2.IMREAD_UNCHANGED).astype(float)
        def pj(p): c=(p@T_.T)@R_.T+t_; return np.stack([qc[6]*c[:,0]/c[:,2]+qc[7],qc[6]*c[:,1]/c[:,2]+qc[8]],1)
        L=np.load('photo/p4295_lm.npy')[z['idx']][:,:2]; Xd=z['X']+H['rbf'](z['X']); e=L-pj(Xd); k=(Xd[:,0]<.012)&(L[:,0]<745)&(np.abs(e).max(1)<26); far=Xd[Xd[:,0]>.03][::9]; print('side points',k.sum(),'rms',np.sqrt((e[k]**2).sum(1).mean()))
        rr=RBFInterpolator(np.concatenate([Xd[k],far]),np.concatenate([e[k],far[:,:2]*0]),kernel='linear',smoothing=2e-3,neighbors=80); see=lambda p:(pj(p)+rr(p),None); cam=dict(R=R_,t=t_.reshape(3,1),T=T_)
    fsH=[]; 
    for f,x in zip(H['fs'],H['g']):
        if x=='body' and tuple(f) not in H['lining']:
            q=Q0[f]
            if q[:,2].min()>.60 and np.abs(q[:,0]).max()<.125: fsH.append(f)
    vid=np.array(sorted({i for f in fsH for i in f})); 
    # vertex normals
    nrm=np.zeros_like(Q)
    for f in fsH:
        q=Q[f]; n=np.cross(q[2]-q[0],q[3 if len(f)>3 else 1]-q[1])
        for i in f: nrm[i]+=n
    nrm/=np.linalg.norm(nrm,axis=1,keepdims=True)+1e-12
    bvh=BVHTree.FromPolygons([tuple(p) for p in Q[:13380]],fsH)
    R,t,T=cam['R'],cam['t'],cam['T']
    camp=((-R.T@t).ravel())@T   # camera position in blender space
    def facing(p,n):
        d=camp-p; d/=np.linalg.norm(d,axis=1,keepdims=True); w=(d*n).sum(1)
        for k in range(len(p)):
            if w[k]>0:
                h=bvh.ray_cast(Vector(p[k]+n[k]*.0008+d[k]*.0008),Vector(d[k]),.4)
                if h[0] is not None: w[k]=0
        return np.clip(w,0,1)
    p=Q[vid]; n=nrm[vid]; mir=np.array([-1,1,1])
    aO=see(p)[0]; aM=see(p*mir)[0]
    wO=facing(p,n)
    # mirrored weight: facing of the mirrored point (the head is symmetric)
    wM=facing(p*mir,n*mir)
    # ears get their own flat map, front face only, from the avatar's fully drawn ear
    ear=(np.abs(p[:,0])>.0735)&(p[:,2]>.72)&(p[:,2]<.84)&(p[:,1]>-.075)
    at={i:k for k,i in enumerate(vid)}
    return dict(H=H,Q=Q0,fsH=fsH,vid=vid,at=at,n=n,aO=aO,aM=aM,wO=wO,wM=wM,ear=ear,av=av,nrm=nrm)
def bake(d,out='head.png'):
    Q=d['Q']; at=d['at']; av=d['av'].copy()
    # clean source: jacket and glasses are not skin
    rgb=av[...,:3]; hsv=cv2.cvtColor(rgb.astype(np.uint8),cv2.COLOR_BGR2HSV)
    ok=(av[...,3]>250).astype(np.uint8)
    ok=cv2.erode(ok,np.ones((5,5)))
    src=np.concatenate([lin(rgb),ok[...,None]],-1).astype(np.float32); src[...,:3]*=ok[...,None]
    acc=np.zeros((N,N,4),np.float32)
    maps=np.zeros((N,N,9),np.float32); cov=np.zeros((N,N),bool)
    for f in d['fsH']:
        tr=[(0,1,2),(0,2,3)] if len(f)==4 else [(0,1,2)]
        for a in tr:
            i=[f[k] for k in a]; k=[at[j] for j in i]; uv,th=uvof(Q[i])
            if th.max()-th.min()>np.pi: uv[:,0]=np.where(uv[:,0]<.5,uv[:,0]+1,uv[:,0])
            for sh in ((0,) if uv[:,0].max()<=1 else (0,-1)):
                xy=(uv+[sh,0])*[N,-N]+[0,N]
                x0,y0=np.floor(xy.min(0)-1).astype(int); x1,y1=np.ceil(xy.max(0)+1).astype(int)
                x0,y0=max(x0,0),max(y0,0); x1,y1=min(x1,N-1),min(y1,N-1)
                if x1<x0 or y1<y0: continue
                X,Y=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
                A,B,C=xy; den=(B[1]-C[1])*(A[0]-C[0])+(C[0]-B[0])*(A[1]-C[1])
                if abs(den)<1e-9: continue
                l0=((B[1]-C[1])*(X-C[0])+(C[0]-B[0])*(Y-C[1]))/den; l1=((C[1]-A[1])*(X-C[0])+(A[0]-C[0])*(Y-C[1]))/den; l2=1-l0-l1
                m=(l0>=-.02)&(l1>=-.02)&(l2>=-.02)
                if not m.any(): continue
                L=np.stack([l0[m],l1[m],l2[m]],1)
                val=np.concatenate([d['aO'][k],d['aM'][k],d['wO'][k][:,None],d['wM'][k][:,None],Q[i][:,1:],np.hypot(Q[i][:,0]-AX[0],Q[i][:,1]-AX[1])[:,None]],1)
                r=L@val; ys,xs=Y[m].astype(int),X[m].astype(int)
                rad=0
                # outermost surface wins where the unwrap overlaps
                better=~cov[ys,xs]|(r[:,8]>maps[ys,xs,8]+.002)|(np.abs(r[:,8]-maps[ys,xs,8])<=.002)&(r[:,4]+r[:,5]>maps[ys,xs,4]+maps[ys,xs,5])
                maps[ys[better],xs[better]]=r[better]; cov[ys,xs]=True
    def samp(xy):
        return cv2.remap(src,xy[...,0].astype(np.float32),xy[...,1].astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT)
    O=samp(maps[...,0:2]); Mi=samp(maps[...,2:4])
    def soft(w): return np.clip((w-.12)/.5,0,1)**2
    a=soft(maps[...,4])*O[...,3]; b=soft(maps[...,5])*Mi[...,3]
    b=b*(1-np.clip(a*3,0,1))     # the own side leads, the mirror fills
    s=a+b; col=(O[...,:3]*a[...,None]+Mi[...,:3]*b[...,None])/np.maximum(s,1e-5)[...,None]
    known=(s>.04)&cov
    return col,known,cov,maps,s
if __name__=='__main__':
    import sys; sm='smile' in sys.argv; vw=3 if 'side' in sys.argv else None; n='vbake' if vw else 'sbake' if sm else 'bake'
    d=make(sm,vw); col,known,cov,maps,s=bake(d); np.savez(n+'.npz',col=col,known=known,cov=cov,maps=maps,s=s)
    im=srgb(col); im[~known]=(255,0,255); cv2.imwrite(n+'.png',im)
