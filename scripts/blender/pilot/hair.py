"""Short, dense, side-swept hair, its outline taken from the photo."""
import numpy as np, math
from mathutils import Vector, noise as mn
from tex import AX
FR=.0123
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def line(th): return np.interp(th,[0,.10,.25,.40,.60,.80,1.10,1.30,1.5,1.8,2.1,2.4,2.8,3.2],[.8505,.8506,.8512,.8510,.8468,.8392,.8330,.8320,.8320,.8300,.8240,.8160,.8080,.8050])
def build(Q,fs,sil,ears=(),seed=5,nl=3100):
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
    r=np.hypot(p[:,0],p[:,2]-cz); b=np.linspace(0,1.9,20); mx=np.array([r[np.argsort(np.abs(np.abs(A(p))-x))[:6]].max() if not (np.abs(np.abs(A(p))-x)<.1).any() else r[np.abs(np.abs(A(p))-x)<.1].max() for x in b])
    def thick(p):
        a=np.abs(A(p)); room=np.interp(a,sil['ang'],sil['rad'])-np.interp(a,b,mx); room=np.clip(room,.003,.04)
        dz=p[...,2]-line(TH(p)); front=1-smooth(.7,1.2,TH(p)); e=smooth(-.002,.034-.016*front,dz); behind=smooth(-.01,.05,p[...,1])
        side=.0088+.004*smooth(.84,.87,p[...,2]); t=np.maximum(room*.72,side)*(1-behind)+(.0040+.0065*smooth(.82,.885,p[...,2]))*behind
        return e*t
    t=thick(p); dz=p[:,2]-line(TH(p))
    # the front is lifted off the forehead and brushed up and back: there the hair rises instead of standing forward
    fr_=smooth(-.055,-.095,p[:,1])*smooth(1.05,.55,TH(p)); up_=np.array([.10,.42,1.]); up_/=np.linalg.norm(up_); d_=n*(1-fr_[:,None])+up_*fr_[:,None]; d_/=np.linalg.norm(d_,axis=1,keepdims=True)
    quiff=.0062*smooth(.002,.022,dz)*smooth(-.015,-.075,p[:,1])*smooth(1.15,.45,TH(p))*(1+.25*np.clip(p[:,0]/.05,-1,1)); t=t+quiff
    cap=p+d_*(t*.82)[:,None]+n*(.0006-.006*smooth(.007,-.001,dz)-.010*smooth(-.001,-.008,dz))[:,None]
    # loosen the coarse cap: one split, so the outline is round
    CF=[[m[i] for i in f] for f in F]
    tri=np.array([[f[0],f[1],f[2]] for f in CF]+[[f[0],f[2],f[3]] for f in CF if len(f)>3])
    CF=[[int(i) for i in f] for f in tri]
    ar=np.linalg.norm(np.cross(cap[tri[:,1]]-cap[tri[:,0]],cap[tri[:,2]]-cap[tri[:,0]]),axis=1); tm=t[tri].mean(1); dzt=(p[:,2]-line(TH(p)))[tri].mean(1); pr=ar*(dzt>-.001)*(1+1.8*smooth(-.05,-.09,p[tri].mean(1)[:,1]))*(1+2.2*smooth(.022,.006,dzt)*smooth(-.05,-.08,p[tri].mean(1)[:,1])); pr/=pr.sum()
    pts=[];P0=np.zeros((0,3)); tries=0
    while len(pts)<nl and tries<nl*30:
        tries+=1; k=rng.choice(len(tri),p=pr); a,c=rng.random(2)
        if a+c>1:a,c=1-a,1-c
        w=np.array([1-a-c,a,c]); q=w@cap[tri[k]]
        if len(P0) and np.min(np.linalg.norm(P0-q,axis=1))<(.0016 if q[1]<-.07 else .0027): continue
        P0=np.vstack([P0,q]); pts.append((q,w@n[tri[k]],w@t[tri[k]]))
    from mathutils.bvhtree import BVHTree
    bv=BVHTree.FromPolygons([tuple(x) for x in cap],CF)
    print('locks',len(pts))
    V=[];FF=[];C=[]; crown=np.array([-.012,.030,.90])
    from scipy.spatial import cKDTree
    for pass_ in(0,1,2):
        if pass_:      # look for places where no lock covers the dark layer, and grow one there
            k=rng.choice(len(tri),p=pr,size=9000); u_=rng.random((9000,2)); fl=u_.sum(1)>1; u_[fl]=1-u_[fl]; w3=np.stack([1-u_.sum(1),u_[:,0],u_[:,1]],1); q3=(w3[:,:,None]*cap[tri[k]]).sum(1); vv=np.array(V).reshape(-1,3); mids=np.concatenate([vv,(vv[:-3]+vv[3:])/2]); d3=cKDTree(mids).query(q3)[0]; o=np.where((d3>.0021)&(dzt[k]>.004))[0]; kept=[]; pts=[]
            for x_ in o[np.argsort(-d3[o])]:
                if all(np.linalg.norm(q3[x_]-y)>.0022 for y in kept): kept.append(q3[x_]); pts.append((q3[x_],w3[x_]@n[tri[k[x_]]],w3[x_]@t[tri[k[x_]]]))
            print('filled',len(pts))
        for q,nn,tt in pts:
            nn=nn/np.linalg.norm(nn); a=A(q); top=1-smooth(.75,1.15,abs(a)); bk=smooth(.0,.05,q[1])
            # on top it sweeps back and towards his left; the sides and the back lie down
            front=smooth(-.045,-.088,q[1])*smooth(1.0,.5,abs(a)); st=smooth(.62,1.15,abs(a)); hot=smooth(.050,.012,math.hypot(q[0]-crown[0],q[1]-crown[1]))*top
            tp=np.array([.40,.80,.10])*(1-front)+np.array([.34,.72,.80])*front; sd_=np.array([.02*np.sign(q[0]),.55,-.62]); g=(tp*(1-st)+sd_*st)*(1-bk)+np.array([.10*np.sign(q[0]),.18,-1.])*bk
            # the crown turns: hair runs round it, so no scalp opens up there
            r_=np.array([q[0]-crown[0],q[1]-crown[1],0.]); r_/=np.linalg.norm(r_)+1e-9; g=g*(1-hot)+(np.array([-r_[1],r_[0],0])*.9+r_*.5)*hot
            j=np.array(mn.noise_vector(Vector(q*26))); j2=np.array(mn.noise_vector(Vector(q*75))); g=g+j*(.34*top+.10)+j2*(.26*top+.06); g-=nn*(g@nn)*(1-.0*front); g/=np.linalg.norm(g)+1e-9
            big=smooth(.003,.022,tt); L=(.008+(.019+.008*front)*big)*(.75+.5*rng.random()); R=(.0010+.0008*big)*(.8+.4*rng.random()); lift=.02+(.10+.13*front)*big*top*rng.random()**1.4+.04*(1-top)*rng.random()
            s=np.cross(nn,g); bend=(rng.random()-.5)*.55+j[1]*.45; seg=2; shade=rng.random(); base=len(V); pos=q-nn*.0012; P=[]
            for i in range(seg+1):
                x=i/seg; d=g*math.cos(bend*x)+s*math.sin(bend*x); hh=bv.find_nearest(Vector(pos)); fn=np.array(hh[1]); fn=fn if fn@nn>0 else -fn; P.append((np.array(hh[0])+fn*(lift*L*x**.8+.0002),d)); d=d-fn*(d@fn); pos=np.array(hh[0])+d/np.linalg.norm(d)*L/seg
            if min(pp[2]-line(TH(pp)) for pp,_ in P)<(-.0015 if TH(P[0][0])<1. else -.009): continue
            for i,(pp,dv) in enumerate(P):
                x=i/seg; r=R*(.55+1.1*x)*(1-x**2.2*.9); sd=np.cross(dv,nn); sd/=np.linalg.norm(sd)+1e-9; up=np.cross(sd,dv)
                for c0,(sx,uy) in enumerate(((-1,-.25),(0,.75),(1,-.25))): V.append(pp+sd*sx*r+up*uy*r); C.append((shade,x,1. if c0==1 else 0.))
                if i<seg:
                    a0=base+i*3
                    for k in(0,1): FF.append([a0+k,a0+k+1,a0+k+4,a0+k+3])
    # short single hairs along the hairline, so its edge is hair and not a cut
    wide=[f for f in fs if (np.abs(Q[f][:,2]-line(TH(Q[f]))).min()<.020) and np.abs(Q[f][:,0]).max()<.083 and not any(i in ears for i in f)]
    wt=np.array([[f[0],f[1],f[2]] for f in wide]+[[f[0],f[2],f[3]] for f in wide if len(f)>3]); w_=np.linalg.norm(np.cross(Q[wt[:,1]]-Q[wt[:,0]],Q[wt[:,2]]-Q[wt[:,0]]),axis=1); w_/=w_.sum(); made=0
    while made<2300:
        k=rng.choice(len(wt),p=w_); a,c=rng.random(2)
        if a+c>1: a,c=1-a,1-c
        q=np.array([1-a-c,a,c])@Q[wt[k]]; dz=q[2]-line(TH(q)); 
        fr=TH(q)<1.0
        if (not -.0070<dz<.0040 if fr else not -.016<dz<.008) or rng.random()>(smooth(-.0085,.002,dz)**1.4 if fr else smooth(-.017,.004,dz)**1.3): continue
        nn=np.cross(Q[wt[k][1]]-Q[wt[k][0]],Q[wt[k][2]]-Q[wt[k][0]]); nn/=np.linalg.norm(nn); nn=nn if nn@(q-np.array([0,-.02,.80]))>0 else -nn; made+=1
        g=(np.array([.45,0,1.]) if fr else np.array([0,-.35,-1.]) if q[1]<0 else np.array([0,.1,-1.]))+rng.normal(size=3)*.24; g-=nn*(g@nn); g/=np.linalg.norm(g); s=np.cross(nn,g); L=(.0065+.006*rng.random())*(1 if fr else .75); R=(.00028+.00022*rng.random())*(1 if fr else 1.9); base=len(V); sh=rng.random()
        if fr:      # rises out of the skin thin, is fullest half way, and ends in a point
            for x,rw in((0,.22),(.45,1.)):
                pp=q+g*L*x+nn*(-.0002+.0022*x)
                for m_ in(-1,1): V.append(pp+s*R*rw*m_); C.append((sh,.4,FR))
            V.append(q+g*L+nn*.0022); C.append((sh,.5,FR)); FF.append([base+1,base,base+2,base+3]); FF.append([base+3,base+2,base+4]); continue
        for x in(0,1):
            pp=q+g*L*x+nn*(.0001+.0022*(1-x)+.0003)
            for m_ in((-1,1) if x==0 else (0,)): V.append(pp+s*R*m_); C.append((-1.5,.5,0.))
        FF.append([base+1,base,base+2])
    dark=np.array([.0050,.0050,.0068]); hi=np.array([.036,.035,.045])
    col=np.array([dark*max(.2,.8+.4*sh)+(hi-dark)*u*(.25+.75*sh)*math.sin(math.pi*min(1,.15+x))**2 for sh,x,u in C])
    col[np.array([u==FR for _,_,u in C])]=dark*[2.6,2.5,1.35]      # little blue marks a hair the page draws without shine
    return dict(cap=cap,capF=CF,capC=np.tile(dark*.16,(len(cap),1)),V=np.array(V),F=FF,C=col)
