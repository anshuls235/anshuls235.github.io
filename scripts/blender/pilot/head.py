import bpy, numpy as np, cv2, base
from scipy.interpolate import RBFInterpolator
W=1024
def build(earK=.85,touch=True):
    H=_build(earK)
    if touch:
        import sculpt; H=sculpt.sculpt(H)
    return H
def _build(earK=.85):
    V0,V,fs,g,uvs,fuv=base.get(); P=base.bl(V)
    z=np.load('fit.npz'); X,Xs,idx,R,t,K=z['X'],z['Xs'],z['idx'],z['R'],z['t'],z['K']
    A=np.load('photo/lm.npy')[:,:2]
    C,D=z['C'],z['D'].copy()
    n=len(X)
    M=X*[-1,1,1]; dd=np.sqrt(((M[:,None]-X[None])**2).sum(-1)).min(1)
    keep=np.concatenate([dd<.005,np.ones(6,bool)]); D[n:]*=earK
    ear_front=[] 
    # anchors: neck and body still, back of the skull follows gently
    v=P[:13380]; anc=v[(v[:,2]<.67)&(v[:,2]>.60)][::9]; sk=v[(v[:,1]>.0)&(v[:,2]>.78)][::9]
    C2=np.concatenate([C[keep],anc,sk]); D2=np.concatenate([D[keep],anc*0,sk*0])
    rbf=RBFInterpolator(C2,D2,kernel='linear',smoothing=2e-3,neighbors=160)
    hv=np.where(P[:,2]>.60)[0]
    near=hv[np.abs(P[hv,0])<.2]
    d=rbf(P[near]); fall=np.clip((P[near,2]-.62)/.06,0,1)[:,None]
    Q=P.copy(); Q[near]+=d*fall
    sil=silhouette(R,t,K); Q=skull(Q,sil,{i for f in ear_faces(P,fs,g) for i in f})
    # ears stand out as far as they do in the photo
    ev=np.array(sorted({i for f in ear_faces(P,fs,g) for i in f})); flare(Q,ev,sil)
    # avatar 2D position of any head point: camera projection plus the leftover, smoothly spread
    T=np.array([[1,0,0],[0,0,-1],[0,1,0]],float)
    def proj(p):
        c=(p@T.T)@R.T+t.T; return np.stack([K[0,0]*c[:,0]/c[:,2]+W/2,K[1,1]*c[:,1]/c[:,2]+W/2],1),c
    # where landmarks sit after deformation
    Xd=X+rbf(X); uv0,_=proj(Xd)
    res=A[idx]-uv0; k=dd<.005; print('residual px',np.sqrt((res[k]**2).sum(1).mean()))
    rr=RBFInterpolator(np.concatenate([Xd[k],anc,sk,Q[z_ear(P)]]),np.concatenate([res[k],anc[:,:2]*0,sk[:,:2]*0,np.zeros((6,2))]),kernel='linear',smoothing=1e-3,neighbors=120)
    cam=dict(R=R,t=t,K=K,T=T)
    def av2d(p): 
        a,c=proj(p); return a+rr(p),c
    return dict(lining=mouth_inside(P,fs,g),ears={i for f in ear_faces(P,fs,g) for i in f},sil=sil,P=P,Q=Q,fs=fs,g=g,uvs=uvs,fuv=fuv,V=V,av2d=av2d,cam=cam,rbf=rbf)
def depth(Xs,idx,k=.75):
    """the profile: how far forward each landmark stands in his two photos, against the head so far"""
    def sim(A,B,w):
        a=(A*w[:,None]).sum(0)/w.sum(); b=(B*w[:,None]).sum(0)/w.sum(); U,S,V=np.linalg.svd(((A-a)*w[:,None]).T@(B-b)); d=np.sign(np.linalg.det(V.T@U.T)); Q=np.diag([1,1,d]); R=V.T@Q@U.T; s=(S*np.diag(Q)).sum()/(w[:,None]*(A-a)**2).sum(); return s*(A-a)@R.T+b
    M=Xs*[-1,1,1]; pr=((M[:,None]-Xs[None])**2).sum(-1).argmin(1); mouth=(np.abs(Xs[:,0])<.034)&(Xs[:,2]<.752); out=[]
    for f in('photo/lm.npy','photo/slm.npy'):
        L=np.load(f)[idx]; B=np.stack([L[:,0],L[:,2],-L[:,1]],1); w=np.where(mouth,.0 if 'slm' in f else .6,1.)
        A=sim(B,Xs,w); 
        # line the brow and the outer eye corners up, so only shape differs
        st=(Xs[:,2]>.775)&(np.abs(Xs[:,0])<.05)&(Xs[:,2]<.815); d=A[:,1]-Xs[:,1]; out.append(d-np.median(d[st]))
    d=np.where(mouth,out[0],(out[0]+out[1])/2); d=(d+d[pr])/2; side=np.clip((np.abs(Xs[:,0])-.045)/.02,0,1); d=d*k*(1-.7*side); d=np.clip(d,-.009,.009)
    for sx in(-1,1):      # the eyes stay with their eyeballs
        c=np.array([sx*.032,.785]); e=np.array([Xs[list(idx).index(i)] for i in((33,133) if sx<0 else (362,263)) if i in idx]).mean(0); r=np.hypot((Xs[:,0]-e[0]),1.25*(Xs[:,2]-e[2])); t=np.clip((r-.013)/.014,0,1); d=d*t*t*(3-2*t)
    r=np.zeros((len(d),3)); r[:,1]=d
    for i,nm in((4,'nose tip'),(2,'under nose'),(0,'upper lip'),(17,'lower lip'),(199,'chin'),(10,'forehead'),(168,'bridge')):
        if i in idx: print('depth mm',nm,round(d[list(idx).index(i)]*1000,1))
    return r
def flare(Q,ev,sil):
    """swing each ear out about its front edge until it stands as wide as in the photo"""
    raw=sil['raw']; want=np.median(np.sort(np.abs(raw[(raw[:,2]>.752)&(raw[:,2]<.808)][:,0]))[-24:]); x=np.abs(Q[ev,0]); y=Q[ev,1]; r0=np.percentile(x,6); y0=np.percentile(y,4)
    w=np.clip((x-r0)/.012,0,1); w=w*w*(3-2*w); best=None
    for d in np.arange(0,60,1.):
        t=np.radians(d); X=r0+(x-r0)*np.cos(t)+(y-y0)*np.sin(t); Y=y0+(y-y0)*np.cos(t)-(x-r0)*np.sin(t); nx=x+(X-x)*w; ny=y+(Y-y)*w
        if best is None or abs(nx.max()-want)<best[0]: best=(abs(nx.max()-want),d,nx,ny)
    print('ear want',want,'was',x.max(),'swing',best[1],best[2].max()); Q[ev,0]=np.sign(Q[ev,0])*best[2]; Q[ev,1]=best[3]; Q[ev,2]+=.004*w
def mouth_inside(P,fs,g):
    """the lining of the mouth: anything near the lips that the front of the face covers"""
    from mathutils.bvhtree import BVHTree; from mathutils import Vector
    bf=[f for f,x in zip(fs,g) if x=='body' and P[f][:,2].min()>.60]; bv=BVHTree.FromPolygons([tuple(p) for p in P[:13380]],bf); near=[f for f in bf if np.abs(P[f][:,0]).max()<.06 and .655<P[f][:,2].mean()<.745 and P[f][:,1].mean()<-.03]
    out=[]; near=[f for f in bf if .672<P[f][:,2].mean()<.733 and P[f][:,1].mean()<-.03 and np.abs(P[f][:,0]).max()<.07]
    for f in near:      # seen from outside, towards the axis of the head: does something cover it?
        c=P[f].mean(0); d=np.array([c[0],c[1]+.045,0]); r=np.linalg.norm(d); d/=r; h=bv.ray_cast(Vector((d[0]*.3,-.045+d[1]*.3,c[2])),Vector(-d))
        if h[0] is not None and .3-h[3]-r>.0035: out.append(tuple(f))
    return set(out)
YM=-.045      # the depth where the head is widest, seen from the front
def silhouette(R,t,K):
    """the outline of head and hair in the photo, carried to the head's own x,z at depth YM (roll and sides evened out)"""
    a=cv2.imread('photo/cut.png',cv2.IMREAD_UNCHANGED)[...,3]; T=np.array([[1,0,0],[0,0,-1],[0,1,0]],float)
    c0=(-R.T@t).ravel()@T
    def back(u,v):
        d=np.stack([(u-K[0,2])/K[0,0],(v-K[1,2])/K[1,1],np.ones_like(u,float)],-1)@R@T; k=(YM-c0[1])/d[...,1]; return c0+d*k[...,None]
    L=[];Rr=[]
    for y in range(24,560,2):
        r=np.where(a[y]>128)[0]
        if len(r)<20: continue
        L.append((r[0],y)); Rr.append((r[-1]+1,y))
    L=back(*np.array(L,float).T); Rr=back(*np.array(Rr,float).T)
    top=[]
    for x in range(180,810,4):
        r=np.where(a[:,x]>128)[0]
        if len(r): top.append((x,r[0]))
    top=back(*np.array(top,float).T); allp=np.concatenate([L,Rr,top]); cz=.795
    ang=np.arctan2(allp[:,0],allp[:,2]-cz); rad=np.hypot(allp[:,0],allp[:,2]-cz)      # 0 = straight up
    bins=np.linspace(0,1.75,36); out=[]
    for b in bins:
        k=np.abs(np.abs(ang)-b)<.045; out.append(np.median(rad[k]) if k.any() else np.nan)
    out=np.array(out); out[bins>1.5]=np.nan; ok=~np.isnan(out); return dict(cz=cz,ang=bins,rad=np.interp(bins,bins[ok],out[ok]),raw=allp)
def ear_faces(P,fs,g):
    """the ears of the untouched base mesh"""
    return [f for f,x in zip(fs,g) if x=='body' and (lambda p:np.abs(p[:,0]).mean()>.0715 and .728<p[:,2].mean()<.826 and p[:,1].mean()>-.066 and np.abs(p[:,0]).min()>.066 and p[:,1].max()<.012 and (p[:,2].mean()<.788 or np.abs(p[:,0]).min()>.0755))(P[f])]
def skull(Q,sil,ears):
    """bring the skull inside that outline, with room left for the hair"""
    ids=np.array([i for i in range(13380) if Q[i,2]>.735 and i not in ears]); p=Q[ids]; a=np.abs(np.arctan2(p[:,0],p[:,2]-sil['cz'])); r=np.hypot(p[:,0],p[:,2]-sil['cz'])
    gap=np.interp(a,[0,.8,1.2,1.5,1.75],[.030,.022,.010,.0045,.003]); want=np.interp(a,sil['ang'],sil['rad'])-gap
    mx=np.array([r[np.abs(a-b)<.08].max() for b in np.linspace(0,1.9,20)]); m=np.interp(a,np.linspace(0,1.9,20),mx); k=np.minimum(want/m,1.0); print('skull scale',k.min(),k.max())
    s=lambda e0,e1,x:(lambda t:t*t*(3-2*t))(np.clip((x-e0)/(e1-e0),0,1))
    wy=s(-.112,-.075,p[:,1])*s(.735,.775,p[:,2]); f=1+(k-1)*wy
    Q[ids,0]*=f; Q[ids,2]=sil['cz']+(p[:,2]-sil['cz'])*np.where(p[:,2]>sil['cz'],f,1); return Q
def z_ear(P):
    E=np.array([v for v in range(13380) if abs(P[v,0])>.071 and .72<P[v,2]<.83]); o=[]
    for s in(1,-1):
        e=E[np.sign(P[E,0])==s]; o+=[e[P[e,2].argmax()],e[P[e,2].argmin()],e[(s*P[e,0]).argmax()]]
    return o
if __name__=='__main__':
    H=build(); im=cv2.imread('photo/sq.png')
    Q=H['Q']; vis=[]
    hv=np.array([i for i in range(13380) if Q[i,2]>.66 and abs(Q[i,0])<.13]); a,c=H['av2d'](Q[hv]); m=dict(zip(hv,a))
    for f,x in zip(H['fs'],H['g']):
        if x=='body' and all(i in m for i in f):
            q=Q[f]; n=np.cross(q[1]-q[0],q[2]-q[0])
            if n[1]<0: cv2.polylines(im,[np.array([m[i] for i in f]).astype(int)],True,(0,255,0),1,cv2.LINE_AA)
    cv2.imwrite('wire.png',im)
