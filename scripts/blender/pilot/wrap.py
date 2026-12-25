"""Wrap the rigged head onto his 3D bust: features first, then the skin itself, so the pilot's face is the bust's face to a fraction of a millimetre."""
import bpy, numpy as np, math, pickle, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
import scipy.sparse as sp, scipy.sparse.linalg as sl
import scan
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
LID={1:([263,466,388,387,386,385,384,398,362],[263,249,390,373,374,380,381,382,362]),-1:([33,246,161,160,159,158,157,173,133],[33,7,163,144,145,153,154,155,133])}
def vnormals(P,F):
    n=np.zeros_like(P); f=np.asarray(F); c=np.cross(P[f[:,1]]-P[f[:,0]],P[f[:,2]]-P[f[:,0]])
    for k in range(3): np.add.at(n,f[:,k],c)
    return n/(np.linalg.norm(n,axis=1,keepdims=True)+1e-12)
def marks2d(px,name='f',r=5):
    """feature points on the bust: pixel of a parallel view -> place on the surface (median of a few pixels, so a pit doesn't matter)"""
    h=np.load(f'v_{name}.npy'); o=[]
    for x,y in px:
        x,y=int(round(x)),int(round(y)); w=h[max(0,y-r):y+r+1,max(0,x-r):x+r+1].reshape(-1,3); w=w[~np.isnan(w[:,0])]; p=h[y,x] if not np.isnan(h[y,x,0]) else w[((w-w.mean(0))**2).sum(1).argmin()]; o.append(p)
    return np.array(o)
def sim(A,B,w):
    a=(A*w[:,None]).sum(0)/w.sum(); b=(B*w[:,None]).sum(0)/w.sum(); U,s,Vt=np.linalg.svd(((A-a)*w[:,None]).T@(B-b)); D=np.diag([1,1,np.sign(np.linalg.det(Vt.T@U.T))]); R=Vt.T@D@U.T; k=(s*np.diag(D)).sum()/(w[:,None]*(A-a)**2).sum(); return k,R,b-k*R@a
def tris(fs): return np.array([[f[0],f[1],f[2]] for f in fs]+[[f[0],f[2],f[3]] for f in fs if len(f)>3])
def wrap(H,log=True):
    P,Q=H['P'],H['Q'].copy(); fs=[f for f,x in zip(H['fs'],H['g']) if x=='body']; ears=np.array(sorted(H['ears'])); isear=np.zeros(len(P),bool); isear[ears]=1
    V,F,UV,M=scan.load(); lm=np.load('v_f_lm.npy')[:,:2]
    z=np.load('fit.npz'); X,idx=z['X'],list(z['idx'])
    # each feature point as a spot on a face of the rigged mesh
    hf=[f for f in fs if P[f][:,2].mean()>.60 and tuple(f) not in H['lining']]; ft=tris(hf); bv=scan.tree(P[:13380],ft); at=[]
    for x in X[:len(idx)]: h=bv.find_nearest(Vector(x)); t=ft[h[2]]; w=scan.bary(np.array(h[0])[None],*[P[i][None] for i in t])[0]; at.append((t,w))
    on=lambda q:np.array([w@q[t] for t,w in at])
    A=marks2d(lm[idx],'f'); B=on(Q); core=np.array([abs(b[0])<.06 and b[2]>.735 for b in B]); 
    k,R,t=sim(A,B,np.where(core,1.,.0)); print('scale',k,'turn',np.degrees(np.arccos((np.trace(R)-1)/2)),'left over mm',1000*np.sqrt((((k*A@R.T+t-B)**2).sum(1)[core]).mean()))
    W=k*V@R.T+t; T_=dict(k=k,R=R,t=t); to=lambda p:k*np.asarray(p)@R.T+t
    A=to(A)
    # ears: top, back, lobe and the front edge
    EL=dict(top=(505,408),back=(560,470),low=(485,574),front=(484,432),mid=(478,512),lobe=(462,565)); ER=dict(top=(395,413),back=(354,470),low=(428,574),front=(423,435),mid=(437,515),lobe=(448,562))
    C=[];D=[]
    for sx,E,nm in((1,EL,'l'),(-1,ER,'r')):
        tp=to(marks2d(list(E.values()),nm,3)); e=ears[np.sign(P[ears,0])==sx]; q=Q[e]; ax=sx*q[:,0]
        fr=q[:,1]<np.percentile(q[:,1],18); mh=[q[q[:,2].argmax()],q[q[:,1].argmax()],q[q[:,2].argmin()],None,None,None]
        for a,b in zip(mh,tp):
            if a is not None: C.append(a); D.append(b-a)
        print('ear',nm,'bust z',tp[:,2].min().round(4),tp[:,2].max().round(4),'y',tp[:,1].min().round(4),tp[:,1].max().round(4),'x',np.abs(tp[:,0]).max().round(4),'| rig z',q[:,2].min().round(4),q[:,2].max().round(4),'y',q[:,1].min().round(4),q[:,1].max().round(4),'x',ax.max().round(4))
    np.savez('align.npz',**T_); return W,F,UV,M,A,B,on,np.array(C),np.array(D),Q,fs,isear,idx
def labels(W,F,UV,M):
    """per bust vertex: how dark it is, and whether it is the hair of his head"""
    n=len(W); L=np.zeros(n); c=np.zeros(n); g=scan.color(UV)@np.array([.114,.587,.299]); 
    for k in range(3): np.add.at(L,F[:,k],g[:,k]); np.add.at(c,F[:,k],1)
    L/=np.maximum(c,1); t=cKDTree(W); L=L[t.query(W,k=24)[1]].mean(1)
    return L
def hidden(P,F,ids,share=.16):
    """points that can hardly be seen from outside: the inside of the mouth, the nostrils"""
    rng=np.random.default_rng(2); D=rng.normal(size=(70,3)); D/=np.linalg.norm(D,axis=1,keepdims=True); bv=scan.tree(P,F); n=vnormals(P,F); o=np.zeros(len(P),bool)
    for i in ids:
        a=P[i]+n[i]*.0007; k=0
        for d in D: k+=bv.ray_cast(Vector(a),Vector(d),.25)[0] is None
        o[i]=k<share*len(D)
    return o
def fit(H):
    W,F,UV,M,A,B,on,EC,ED,Q,fs,isear,idx=wrap(H); P=H['P']; keep=M==0; F=F[keep]; UV=UV[keep]; Wn=vnormals(W,F); bv=scan.tree(W,F); Lum=labels(W,F,UV,M); np.savez('wrap.npz',Q=Q,W=W,F=F,UV=UV,Lum=Lum); import hmass; hp,_,_,_,hh,_,_=hmass.hairmask(); hkeep=hmass.clean(hh); inhair=cKDTree(hp[~hkeep]); used=np.zeros(len(W),bool); used[np.unique(F)]=1
    hv=np.where((Q[:13380,2]>.60)&(np.abs(Q[:13380,0])<.125))[0]; m=-np.ones(13380,int); m[hv]=np.arange(len(hv)); hf=[f for f in fs if all(m[i]>=0 for i in f)]; T=m[tris(hf)]; q0=Q[hv]
    lining=np.zeros(len(hv),bool)
    for f in H['lining']: 
        for i in f: lining[m[i]]=1
    # features carry everything near them
    LA=[33,133,263,362,159,145,386,374]; anc=np.where((q0[:,2]<.645)|((q0[:,1]>.0)&(q0[:,2]>.80)&~isear[hv]))[0][::7]
    far=np.linalg.norm(A-B,axis=1); gd=far<.011; print('feature points dropped',[idx[i] for i in np.where(~gd)[0]])
    C=np.concatenate([B[gd],EC,q0[anc]]); D=np.concatenate([(A-B)[gd],ED,q0[anc]*0]); _,u=np.unique(C.round(6),axis=0,return_index=True)
    rb=RBFInterpolator(C[u],D[u],kernel='thin_plate_spline',smoothing=2e-6,neighbors=200); d=rb(q0); E=np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]); n=len(q0); Ad=sp.coo_matrix((np.ones(len(E)*2),(np.r_[E[:,0],E[:,1]],np.r_[E[:,1],E[:,0]])),shape=(n,n)).tocsr(); Ad.data[:]=1; Lp=sp.identity(n)-sp.diags(1/np.maximum(np.asarray(Ad.sum(1)).ravel(),1))@Ad; d=sl.spsolve((sp.identity(n)+25*Lp.T@Lp).tocsc(),d); fall=S(.60,.66,q0[:,2]); q=q0+d*fall[:,None]
    # who may land on the bust's skin
    eyeC={sx:(A[idx.index(33 if sx<0 else 263)]+A[idx.index(133 if sx<0 else 362)])/2 for sx in(-1,1)}
    er=np.minimum(*[np.hypot((q[:,0]-c[0])/.0195,(q[:,2]-c[2])/.0120) for c in eyeC.values()]); er=np.where(q[:,1]<-.07,er,9)
    rest=q.copy(); E=np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]); n=len(q); Ad=sp.coo_matrix((np.ones(len(E)*2),(np.r_[E[:,0],E[:,1]],np.r_[E[:,1],E[:,0]])),shape=(n,n)).tocsr(); Ad.data[:]=1; Lp=sp.identity(n)-sp.diags(1/np.maximum(np.asarray(Ad.sum(1)).ravel(),1))@Ad
    qn=vnormals(q,T); inside=lining|hidden(q0,T,np.where((q0[:,1]<-.09)&(np.abs(q0[:,0])<.045)&(q0[:,2]>.66)&(q0[:,2]<.775))[0])
    # the line between his lips: the bust has one closed surface there, the rig has two lips and a lining behind them
    mc=np.array([A[idx.index(i)] for i in(78,191,80,81,82,13,312,311,310,415,308) if i in idx]); mc=np.concatenate([[mc[0]-[.002,0,0]],mc,[mc[-1]+[.002,0,0]]]); xs=np.linspace(mc[0,0],mc[-1,0],60); zs=np.interp(xs,mc[:,0],mc[:,2]); mr=np.sqrt(((q[:,0,None]-xs)**2+(q[:,2,None]-zs)**2)).min(1); mr=np.where(q[:,1]<-.10,mr,9)
    for it,lam in enumerate([60,30,15,8,4,2,1.2,.8,.6,.5]):
        qn=vnormals(q,T); t=np.zeros_like(q); w=np.zeros(n)
        for i in range(n):
            if inside[i] or er[i]<1.0 or q[i,2]<.635: continue
            best=None
            for sg in(1,-1):
                h=bv.ray_cast(Vector(q[i]),Vector(qn[i]*sg),.012 if it<4 else .007)
                if h[0] is not None and np.dot(h[1],qn[i])>.35 and (best is None or h[3]<best[1]): best=(np.array(h[0]),h[3],h[2])
            if best is None or isear[hv[i]]:
                h=bv.find_nearest(Vector(q[i])); 
                if h[0] is not None and h[3]<(.008 if it<4 else .005) and np.dot(h[1],qn[i])>.3 and (best is None or h[3]<best[1]*.8): best=(np.array(h[0]),h[3],h[2])
            if best is None: continue
            hr=inhair.query(best[0])[0]>.006
            if hr and not isear[hv[i]]: continue
            else: t[i]=best[0]; w[i]=1.
            w[i]*=S(.635,.665,q[i,2])*(.2 if isear[hv[i]] else 1)
        w*=S(.0015,.0070,mr); k=S(1.,1.35,er); w*=np.where(er<1.35,k,1)
        lk=np.where(er<1.0,.02,0)+np.where(q[:,2]<.65,.5,0)      # lids hold the place their feature points gave them
        # feature points keep their hold
        rows=[];cols=[];val=[];rhs=[]
        AT=on.__closure__
        M_=Lp.T@Lp*lam; Wd=sp.diags(w+lk+1e-4); rh=M_@rest+(w[:,None]*t)+(lk+1e-4)[:,None]*rest; q=sl.spsolve((M_+Wd).tocsc(),rh)
        if it in(3,6): rest=rest*.4+q*.6      # let the shape itself settle
        ok=w>.9; dist=np.linalg.norm(q-t,axis=1)[ok]; print(it,'on skin',ok.sum(),'mean mm',(dist.mean()*1000).round(2),'95%',(np.percentile(dist,95)*1000).round(2))
    qn=vnormals(q,T); mv=np.zeros(n)
    for i in range(n):
        if inside[i] or isear[hv[i]] or q[i,2]<.70: continue
        h=bv.find_nearest(Vector(q[i])); sd=(q[i]-np.array(h[0]))@np.array(h[1]); deep=inhair.query(np.array(h[0]))[0]
        if deep>.003: mv[i]=max(0,sd+.006*S(.003,.018,deep))
    for _ in range(6): mv=np.maximum(mv,(Ad@mv)/np.maximum(np.asarray(Ad.sum(1)).ravel(),1)*.9)
    q=q-qn*mv[:,None]; print('scalp moved in, mm',(mv.max()*1000).round(1))
    o=Q.copy(); o[hv]=q; hid=np.zeros(len(P),bool); hid[hv[inside]]=1; print('hidden points',inside.sum()); np.savez('wrap.npz',Q=o,hid=hid,hv=hv,T=T,W=W,F=F,UV=UV,Lum=Lum); return o
if __name__=='__main__':
    H=pickle.load(open('H0.pkl','rb')); fit(H)
