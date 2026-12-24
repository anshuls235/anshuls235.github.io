"""Thick wavy hair, its outline taken from the photos: up off the forehead, full at the back, down to the nape."""
import numpy as np, math
from mathutils import Vector, noise as mn
from tex import AX
FR=.0123; BD=.0321
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def line(th): return np.interp(th,[0,.10,.25,.40,.60,.80,1.00,1.15,1.35,1.6,1.8,2.1,2.4,2.8,3.2],[.8505,.8506,.8512,.8510,.8468,0.8370,.8190,.8030,.7940,.7940,.7830,.7560,.7360,.7260,.7240])
def build(Q,fs,sil,ears=(),seed=5,nl=1230):
    rng=np.random.default_rng(seed); cz=sil['cz']
    F=[f for f in fs if Q[f][:,2].mean()>.700 and (np.abs(Q[f][:,0]).max()<.083)]
    TH=lambda p:np.abs(np.arctan2(p[...,0]-AX[0],-(p[...,1]-AX[1])))
    F=[f for f in F if (Q[f][:,2]-line(TH(Q[f]))).max()>-.009]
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
        dz=p[...,2]-line(TH(p)); front=1-smooth(.7,1.2,TH(p)); back=smooth(1.7,2.3,TH(p)); e=smooth(-.002,.026-.004*front+.010*back,dz); behind=smooth(-.01,.05,p[...,1])
        side=.0105+.004*smooth(.84,.87,p[...,2]); t=np.maximum(room*.72,side)*(1-behind)+(.0110+.0070*smooth(.775,.85,p[...,2]))*behind
        return e*t*(1-.14*np.exp(-((a-.88)/.30)**2))      # no square corners
    t=thick(p); dz=p[:,2]-line(TH(p))
    # the front is lifted off the forehead and brushed up and back: there the hair rises instead of standing forward
    fr_=smooth(-.055,-.095,p[:,1])*smooth(1.05,.55,TH(p)); up_=np.array([.10,-.12,1.]); up_/=np.linalg.norm(up_); d_=n*(1-fr_[:,None])+up_*fr_[:,None]; d_/=np.linalg.norm(d_,axis=1,keepdims=True)
    quiff=.0104*(.66+.34*smooth(.004,.040,np.abs(p[:,0]+.006)))*smooth(.002,.022,dz)*smooth(-.015,-.075,p[:,1])*smooth(1.15,.45,TH(p))*(1+.42*np.clip(p[:,0]/.05,-1,1)); t=t+quiff
    cap=p+d_*(t*.82)[:,None]+n*(.0006-.007*smooth(.011,.002,dz)-.010*smooth(.001,-.007,dz))[:,None]
    wav=np.array([mn.noise(Vector(q*26))*.7+mn.noise(Vector(q*60+np.array([3,1,7])))*.4 for q in p]); topk=(1-smooth(.95,1.25,np.abs(A(p))))*smooth(.006,.026,dz)*(1-.6*smooth(.02,.07,p[:,1]))
    cap=cap+d_*(wav*.0150*topk)[:,None]
    # loosen the coarse cap: one split, so the outline is round
    CF=[[m[i] for i in f] for f in F]
    tri=np.array([[f[0],f[1],f[2]] for f in CF]+[[f[0],f[2],f[3]] for f in CF if len(f)>3])
    CF=[[int(i) for i in f] for f in tri]
    dzt=(p[:,2]-line(TH(p)))[tri].mean(1); pt=p[tri].mean(1); ar=np.linalg.norm(np.cross(cap[tri[:,1]]-cap[tri[:,0]],cap[tri[:,2]]-cap[tri[:,0]]),axis=1); pr=ar*(dzt>np.where(TH(pt)<1.,-.012,-.004))*(1+1.2*smooth(-.05,-.09,pt[:,1]))*(1+4.*smooth(.022,.004,dzt)*(TH(pt)<1.1)); pr/=pr.sum()
    pts=[];P0=np.zeros((0,3)); tries=0
    while len(pts)<nl and tries<nl*30:
        tries+=1; k=rng.choice(len(tri),p=pr); a,c=rng.random(2)
        if a+c>1:a,c=1-a,1-c
        w=np.array([1-a-c,a,c]); q=w@p[tri[k]]; edge=q[2]-line(TH(q)); fr=TH(q)<1.; edge+=(.0030*mn.noise(Vector((q[0]*55,2.,0)))+.0022*mn.noise(Vector((q[0]*140,7.,0)))) if fr else 0.
        if edge<(-.0068*rng.random()**1.5 if fr else .002): continue
        if len(P0) and np.min(np.linalg.norm(P0-q,axis=1))<(.0019 if fr and edge<.02 else .0040): continue
        P0=np.vstack([P0,q]); pts.append((q,w@n[tri[k]],w@t[tri[k]]))
    from mathutils.bvhtree import BVHTree
    bv=BVHTree.FromPolygons([tuple(x) for x in cap],CF)
    bs=BVHTree.FromPolygons([tuple(x) for x in Q],[tuple(int(i) for i in f) for f in fs if Q[f][:,2].mean()>.69 and not any(i in ears for i in f)])
    def surf(x):
        """the top of the hair, or the skin where there is none, straight in from outside"""
        o=np.array([0,-.004+.35*(x[1]+.004),min(x[2],.835)]); d=x-o; d/=np.linalg.norm(d); best=None
        for bb in(bv,bs):
            h=bb.ray_cast(Vector(x+d*.05),Vector(-d),.09)
            if h[0] is not None and (best is None or h[3]<best[2]): nn_=np.array(h[1]); best=(np.array(h[0]),nn_ if nn_@d>0 else -nn_,h[3])
        if best is None: h=bv.find_nearest(Vector(x)); nn_=np.array(h[1]); best=(np.array(h[0]),nn_ if nn_@d>0 else -nn_,0)
        nn_=best[1]*.6+d*.4; return best[0],nn_/np.linalg.norm(nn_)
    print('locks',len(pts))
    V=[];FF=[];C=[]; crown=np.array([-.012,.030,.90])
    from scipy.spatial import cKDTree
    def grow(q,nn,tt,fill=False):
        """one lock: rooted on the cap, combed with its neighbours, with a loose wave along it"""
        nn=nn/np.linalg.norm(nn); a=A(q); top=1-smooth(.75,1.15,abs(a)); bk=smooth(.0,.05,q[1])
        front=smooth(-.045,-.088,q[1])*smooth(1.0,.5,abs(a)); st=smooth(.62,1.15,abs(a)); hot=.42*smooth(.034,.006,math.hypot(q[0]-crown[0],q[1]-crown[1]))*top
        # the front goes up and back, the top back and towards his left; the sides and the back lie down
        tp=np.array([.70,.66,.06])*(1-front)+np.array([.78,.42,.80])*front; sd_=np.array([.02*np.sign(q[0]),.55,-.62]); g=(tp*(1-st)+sd_*st)*(1-bk)+np.array([.10*np.sign(q[0]),.18,-1.])*bk
        r_=np.array([q[0]-crown[0],q[1]-crown[1],0.]); r_/=np.linalg.norm(r_)+1e-9; g=g*(1-hot)+(np.array([-r_[1],r_[0],0])*.7+r_*.7)*hot      # the crown turns
        dz=q[2]-line(TH(q)); soft=smooth(.004,.034,dz) if TH(q)>1. else 1.; full=smooth(.010,.045,dz) if TH(q)>1. else 1.
        flow=np.array(mn.noise_vector(Vector(q*24))); fine=np.array(mn.noise_vector(Vector(q*70))); g=g+flow*(.30+.55*full*(1-.72*max(front,.8*top*(1-bk))))+fine*(.10+.25*full*(1-.6*front)); g-=nn*(g@nn); g/=np.linalg.norm(g)+1e-9
        swept=max(front,top*(1-bk))*full; L=(.013+.014*full+.009*top*full+.020*swept)*(.75+.5*rng.random()); R=(.0022+.0020*full)*(.7+.6*rng.random())
        cl=mn.noise(Vector(q*42+np.array([9.,2,5]))); turn=mn.noise(Vector(q*30+np.array([1.,8,3])))*2.2+(rng.random()-.5)*1.1
        bend=np.clip(turn,-2.,2.)*full*(1-.62*swept)-.35*front+(rng.random()-.5)*.25; W=(.0008+.0020*rng.random())*full*(1+.5*swept); ph=6.28*(rng.random()*(1-.7*swept)+1.2*mn.noise(Vector(q*22+np.array([4.,1,2])))*swept)
        H_=(.0006+.0046*rng.random()**1.4+.0050*max(0,cl))*full+.0005; flick=(.0065*rng.random() if rng.random()<.30 else .0)*full
        seg=8 if L>.034 else 6 if L>.022 else 4; shade=np.clip(.30+cl*.8+H_*95*(rng.random()*.6+.5)-.1,0,1); base=len(V); pos=q.copy(); P=[]; slot=nc[0]%63+1; nc[0]+=1; g_=g
        for i in range(seg+1):
            x=i/seg; hp,fn=surf(pos); g_=g_-fn*(g_@fn); g_/=np.linalg.norm(g_)+1e-9; sd=np.cross(fn,g_)
            P.append((hp+sd*W*(math.sin(6.28*x+ph)-math.sin(ph))+fn*(-.0022*(1-x)**8+.0020+H_*math.sin(math.pi*min(1,.06+.86*x))+flick*x**2.5),g_,fn))
            an_=bend/seg*(.6+.8*x); g_=g_*math.cos(an_)+sd*math.sin(an_); pos=hp+g_*L/seg
        low=min(pp[2]-line(TH(pp)) for pp,_,_ in P)
        if TH(q)<1.05 and min(pp[2] for pp,_,_ in P[1:])<P[0][0][2]-.0010: return      # nothing falls onto the forehead
        if low<(-.0085 if TH(P[-1][0])<.95 else -.011): return
        pts_=[x[0] for x in P]; roll=(rng.random()-.5)*.5
        for i,(pp,dv,fn) in enumerate(P):
            x=i/seg; tv=pts_[min(seg,i+1)]-pts_[max(0,i-1)]; tv=tv/(np.linalg.norm(tv)+1e-9); r=R*(.62+.38*min(1,x*3))*(1-.35*x**3); sd=np.cross(tv,fn); sd/=np.linalg.norm(sd)+1e-9; up=np.cross(sd,tv)
            for c0,sx in enumerate((-1,0,1)): V.append(pp+sd*sx*r+up*((-.00035-r*.10 if sx else .0003)+sx*r*roll*.35)); C.append((shade,.45,.62)); UV.append(((slot+.02+.48*c0)/64,.02+.96*x))
            if i<seg:
                a0=base+i*3
                for k in(0,1): FF.append([a0+k,a0+k+1,a0+k+4,a0+k+3]); mids.append((pts_[i]+pts_[i+1])/2)
    UV=[]; nc=[0]
    mids=[]
    for pass_ in(0,1,2):
        if pass_:      # look for places where no lock covers the dark layer, and grow one there
            k=rng.choice(len(tri),p=pr,size=9000); u_=rng.random((9000,2)); fl=u_.sum(1)>1; u_[fl]=1-u_[fl]; w3=np.stack([1-u_.sum(1),u_[:,0],u_[:,1]],1); q3=(w3[:,:,None]*p[tri[k]]).sum(1); c3=(w3[:,:,None]*cap[tri[k]]).sum(1); d3=cKDTree(np.concatenate([np.array(V),np.array(mids)])).query(np.where((dzt[k]>.012)[:,None],c3,q3))[0]; o=np.where((d3>.0042)&(dzt[k]>.004))[0]; kept=[]; pts=[]
            for x_ in o[np.argsort(-d3[o])]:
                if all(np.linalg.norm(q3[x_]-y)>.0040 for y in kept): kept.append(q3[x_]); pts.append((q3[x_],w3[x_]@n[tri[k[x_]]],w3[x_]@t[tri[k[x_]]]))
            print('filled',len(pts))
        for q,nn,tt in pts: grow(q,nn,tt)
    UV+=[(0.,0.)]*(len(V)-len(UV))
    # short single hairs along the hairline, so its edge is hair and not a cut
    wide=[f for f in fs if (np.abs(Q[f][:,2]-line(TH(Q[f])))  .min()<.026) and np.abs(Q[f][:,0]).max()<.083 and not any(i in ears for i in f)]
    wt=np.array([[f[0],f[1],f[2]] for f in wide]+[[f[0],f[2],f[3]] for f in wide if len(f)>3]); w_=np.linalg.norm(np.cross(Q[wt[:,1]]-Q[wt[:,0]],Q[wt[:,2]]-Q[wt[:,0]]),axis=1); w_/=w_.sum(); made=0
    while made<2600:
        k=rng.choice(len(wt),p=w_); a,c=rng.random(2)
        if a+c>1: a,c=1-a,1-c
        q=np.array([1-a-c,a,c])@Q[wt[k]]; dz=q[2]-line(TH(q)); 
        fr=TH(q)<1.0
        if (not -.0070<dz<.0040 if fr else not -.012<dz<.012) or rng.random()>(smooth(-.0085,.002,dz)**1.4 if fr else smooth(-.013,.004,dz)**1.2): continue
        nn=np.cross(Q[wt[k][1]]-Q[wt[k][0]],Q[wt[k][2]]-Q[wt[k][0]]); nn/=np.linalg.norm(nn); nn=nn if nn@(q-np.array([0,-.02,.80]))>0 else -nn; made+=1
        g=(np.array([.75,0,1.]) if fr else np.array([0,-.35,-1.]) if q[1]<0 else np.array([0,.1,-1.]))+rng.normal(size=3)*.24; g-=nn*(g@nn); g/=np.linalg.norm(g); s=np.cross(nn,g); L=(.0065+.006*rng.random())*(1 if fr else 1.05); R=(.00028+.00022*rng.random())*(1 if fr else 1.3); base=len(V); sh=rng.random()
        if fr:      # rises out of the skin thin, is fullest half way, and ends in a point
            for x,rw in((0,.22),(.45,1.)):
                pp=q+g*L*x+nn*(-.0002+.0022*x)
                for m_ in(-1,1): V.append(pp+s*R*rw*m_); C.append((sh,.4,FR))
            V.append(q+g*L+nn*.0022); C.append((sh,.5,FR)); FF.append([base+1,base,base+2,base+3]); FF.append([base+3,base+2,base+4]); continue
        for x in(0,1):
            pp=q+g*L*x+nn*(.0001+.0022*(1-x)+.0003)
            for m_ in((-1,1) if x==0 else (0,)): V.append(pp+s*R*m_); C.append((-1.5,.5,0.))
        FF.append([base+1,base,base+2])
    # the beard's own short hairs, where the face does not move when he smiles
    bf=[f for f in fs if .655<Q[f][:,2].mean()<.80 and Q[f][:,1].mean()<.012 and not any(i in ears for i in f)]; bt=np.array([[f[0],f[1],f[2]] for f in bf]+[[f[0],f[2],f[3]] for f in bf if len(f)>3]); bw=np.linalg.norm(np.cross(Q[bt[:,1]]-Q[bt[:,0]],Q[bt[:,2]]-Q[bt[:,0]]),axis=1); bw/=bw.sum(); made=0; tries=0
    while made<3000 and tries<90000:
        tries+=1; k=rng.choice(len(bt),p=bw) if tries%64==1 or True else k; a,c=rng.random(2)
        if a+c>1: a,c=1-a,1-c
        q=np.array([1-a-c,a,c])@Q[bt[k]]; h_=TH(q); up=np.interp(h_,[.30,.42,.55,.70,.85,.97,1.10],[.690,.694,.703,.717,.735,.758,.800]); un=np.interp(h_,[0,.3,.5,.9,1.2,1.38,1.5],[.660,.662,.668,.690,.711,.735,.751])
        d_=max(smooth(-.006,-.024,q[2]-up)*smooth(.22,.36,h_)*smooth(1.42-.10*smooth(.728,.742,q[2]),1.32-.10*smooth(.728,.742,q[2]),h_),smooth(.688,.679,q[2])*smooth(.62,.45,h_))*smooth(-.002,.006,q[2]-un)*(1-smooth(.036,.022,math.hypot(abs(q[0])-.026,q[2]-.712)))
        if rng.random()>d_: continue
        nn=np.cross(Q[bt[k][1]]-Q[bt[k][0]],Q[bt[k][2]]-Q[bt[k][0]]); nn/=np.linalg.norm(nn)+1e-9; nn=nn if nn@(q-np.array([0,-.02,.74]))>0 else -nn; made+=1
        g=np.array([0,-.25,-1.])+rng.normal(size=3)*.35; g-=nn*(g@nn); g/=np.linalg.norm(g)+1e-9; s=np.cross(nn,g); L=.0026+.0026*rng.random(); R=.00016+.00010*rng.random(); base=len(V)
        for m_ in(-1,1): V.append(q-nn*.0002+s*R*m_); C.append((.1,.4,BD))
        V.append(q+g*L*.86+nn*L*(.28+.30*rng.random())); C.append((.1,.5,BD)); FF.append([base+1,base,base+2])
    print('beard',made,tries)
    # a few loose hairs stand off the outline
    ok=np.where(dzt>.03)[0]; w4=ar[ok]/ar[ok].sum(); fly=len(V)
    for _ in range(420):
        k=ok[rng.choice(len(ok),p=w4)]; q=cap[tri[k]].mean(0); hp,fn=surf(q); g=np.array(mn.noise_vector(Vector(q*24)))*.8+rng.normal(size=3)*.6+np.array([.1,.4,.1]); g-=fn*(g@fn); g/=np.linalg.norm(g); sd=np.cross(fn,g); L=.014+.018*rng.random(); H_=.004+.007*rng.random()**2; b_=(rng.random()-.5)*4.; sh=.3+.7*rng.random(); base=len(V); r=.00022
        x0=hp; g_=g
        for i in range(5):
            x=i/4; pp=x0+fn*(H_*math.sin(math.pi*min(1,.05+.75*x))+.001)
            for m_ in((-1,1) if i<4 else (0,)): V.append(pp+np.cross(fn,g_)*r*m_*(1-.5*x)); C.append((sh,.4,.4))
            if i<3: a0=base+2*i; FF.append([a0+1,a0,a0+2,a0+3])
            g_=g_*math.cos(b_/4)+np.cross(fn,g_)*math.sin(b_/4); x0=x0+g_*L/4
        FF.append([base+7,base+6,base+8])
    print('loose',len(V)-fly)
    dark=np.array([.0050,.0050,.0068]); hi=np.array([.036,.035,.045])
    col=np.array([dark*max(.2,.8+.4*sh)+(hi-dark)*u*(.08+1.10*max(0,sh)**1.5)*math.sin(math.pi*min(1,.15+x))**2 for sh,x,u in C])
    col[np.array([u==FR for _,_,u in C])]=dark*[4.6,4.4,2.4]      # little blue marks a hair the page draws without shine
    col[np.array([u==BD for _,_,u in C])]=dark*[2.6,2.5,1.4]
    return dict(cap=cap,capF=CF,capC=np.tile(dark*.16,(len(cap),1)),V=np.array(V),F=FF,C=col,UV=np.array(UV+[(0.,0.)]*(len(V)-len(UV))))
