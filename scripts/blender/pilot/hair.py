"""Short, dense, side-swept hair, its outline taken from the photo."""
import numpy as np, math
from mathutils import Vector, noise as mn
from tex import AX
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def line(th): return np.interp(th,[0,.10,.25,.40,.60,.80,1.10,1.30,1.5,1.8,2.1,2.4,2.8,3.2],[.8490,.8480,.847,.844,.838,.832,.826,.824,.826,.824,.812,.794,.775,.767])
def build(Q,fs,sil,ears=(),seed=5,nl=2700):
    rng=np.random.default_rng(seed); cz=sil['cz']
    F=[f for f in fs if Q[f][:,2].mean()>.735 and (np.abs(Q[f][:,0]).max()<.083)]
    TH=lambda p:np.abs(np.arctan2(p[...,0]-AX[0],-(p[...,1]-AX[1])))
    F=[f for f in F if (Q[f][:,2]-line(TH(Q[f]))).max()>-.002]
    F=[f for f in F if not any(i in ears for i in f)]
    ids=sorted({i for f in F for i in f}); m={v:k for k,v in enumerate(ids)}; p=Q[ids].copy(); n=np.zeros_like(p)
    for f in F:
        q=Q[f]; c=np.cross(q[2]-q[0],q[-1]-q[1])
        for i in f: n[m[i]]+=c
    n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9
    A=lambda p:np.arctan2(p[...,0],p[...,2]-cz)
    r=np.hypot(p[:,0],p[:,2]-cz); b=np.linspace(0,1.9,20); mx=np.array([r[np.abs(np.abs(A(p))-x)<.1].max() for x in b])
    def thick(p):
        a=np.abs(A(p)); room=np.interp(a,sil['ang'],sil['rad'])-np.interp(a,b,mx); room=np.clip(room,.003,.04)
        dz=p[...,2]-line(TH(p)); front=1-smooth(.7,1.2,TH(p)); e=smooth(-.002,.030-.014*front,dz)*(.55+.45*smooth(.0,.03,dz)); behind=smooth(.0,.05,p[...,1]); t=room*(1-behind)+(.0035+.012*smooth(.82,.885,p[...,2]))*behind
        return e*t
    t=thick(p); dz=p[:,2]-line(TH(p)); side=smooth(.7,1.15,np.abs(A(p))); fw=smooth(-.07,-.115,p[:,1])*smooth(.0,.02,dz); cap=p+np.array([0,-.004,.003])*fw[:,None]+n*(t*(.62-.12*side)+.0006-.006*smooth(.007,-.001,dz))[:,None]
    # loosen the coarse cap: one split, so the outline is round
    CF=[[m[i] for i in f] for f in F]
    tri=np.array([[f[0],f[1],f[2]] for f in CF]+[[f[0],f[2],f[3]] for f in CF if len(f)>3])
    ar=np.linalg.norm(np.cross(cap[tri[:,1]]-cap[tri[:,0]],cap[tri[:,2]]-cap[tri[:,0]]),axis=1); tm=t[tri].mean(1); dzt=(p[:,2]-line(TH(p)))[tri].mean(1); pr=ar*(dzt>.0)*(1+2.6*smooth(-.06,-.10,p[tri].mean(1)[:,1]))*(1-.35*smooth(.0,.05,p[tri].mean(1)[:,1])); pr/=pr.sum()
    pts=[];P0=np.zeros((0,3)); tries=0
    while len(pts)<nl and tries<nl*30:
        tries+=1; k=rng.choice(len(tri),p=pr); a,c=rng.random(2)
        if a+c>1:a,c=1-a,1-c
        w=np.array([1-a-c,a,c]); q=w@cap[tri[k]]
        if len(P0) and np.min(np.linalg.norm(P0-q,axis=1))<(.0017 if q[1]<-.075 else .0028): continue
        P0=np.vstack([P0,q]); pts.append((q,w@n[tri[k]],w@t[tri[k]]))
    from mathutils.bvhtree import BVHTree
    bv=BVHTree.FromPolygons([tuple(x) for x in cap],CF)
    print('locks',len(pts))
    V=[];FF=[];C=[]; crown=np.array([-.012,.030,.90])
    for q,nn,tt in pts:
        nn=nn/np.linalg.norm(nn); a=A(q); top=1-smooth(.75,1.15,abs(a)); bk=smooth(.0,.05,q[1])
        # on top it sweeps back and towards his left; the sides and the back lie down
        edge=smooth(-.085,-.115,q[1]); g=np.array([.80,.42-.75*edge,.25+1.0*edge])*top*(1-bk)+np.array([.25*np.sign(q[0]),.45,-1.])*(1-top)*(1-bk)+np.array([.25,.3,-1.])*bk
        j=np.array(mn.noise_vector(Vector(q*30))); g=g+j*(.34*top+.14); g-=nn*(g@nn); g/=np.linalg.norm(g)+1e-9
        big=smooth(.003,.022,tt); L=(.009+.023*big)*(.75+.5*rng.random()); R=(.0010+.0008*big)*(.8+.4*rng.random()); lift=.05+.24*big*top*rng.random()+.06*(1-top)*rng.random()
        s=np.cross(nn,g); bend=(rng.random()-.5)*.55+j[1]*.45; seg=2; shade=rng.random(); base=len(V); pos=q-nn*.0012; P=[]
        for i in range(seg+1):
            x=i/seg; d=g*math.cos(bend*x)+s*math.sin(bend*x); hh=bv.find_nearest(Vector(pos)); fn=np.array(hh[1]); fn=fn if fn@nn>0 else -fn; P.append((np.array(hh[0])+fn*(lift*L*x**.8+.0002),d)); d=d-fn*(d@fn); pos=np.array(hh[0])+d/np.linalg.norm(d)*L/seg
        for i,(pp,dv) in enumerate(P):
            x=i/seg; r=R*(.55+1.1*x)*(1-x**2.2*.9); sd=np.cross(dv,nn); sd/=np.linalg.norm(sd)+1e-9; up=np.cross(sd,dv)
            for c0,(sx,uy) in enumerate(((-1,-.25),(0,.75),(1,-.25))): V.append(pp+sd*sx*r+up*uy*r); C.append((shade,x,1. if c0==1 else 0.))
            if i<seg:
                a0=base+i*3
                for k in(0,1): FF.append([a0+k,a0+k+1,a0+k+4,a0+k+3])
    dark=np.array([.0055,.0055,.0075]); hi=np.array([.020,.0195,.026])
    col=np.array([dark*(.8+.4*sh)+(hi-dark)*u*(.25+.75*sh)*math.sin(math.pi*min(1,.15+x))**2 for sh,x,u in C])
    return dict(cap=cap,capF=CF,capC=np.tile(dark*.5,(len(cap),1)),V=np.array(V),F=FF,C=col)
