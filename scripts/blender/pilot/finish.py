"""Sim result -> rest pose, collar/zip/badge/aviators, face shapes, the turn, GLB."""
from body import *
import pickle, os
from scipy.spatial import cKDTree
from deck_util import tubemesh
def unpose(S):
    """linear blend skinning run backwards"""
    N=S['names']; use=[i for i,n in enumerate(N) if n in S['mats']]; w=S['w'][:,use]; w=w/np.maximum(w.sum(1,keepdims=True),1e-6)
    M=np.array([S['mats'][N[i]] for i in use]); B=np.einsum('vb,bij->vij',w,M); inv=np.linalg.inv(B); v=np.concatenate([S['v'],np.ones((len(S['v']),1))],1)
    return np.einsum('vij,vj->vi',inv,v)[:,:3],w,[N[i] for i in use]
def tube(pts,r,k=6,closed=False,cols=None,flat=1.):
    pts=np.asarray(pts); n=len(pts); V=[];F=[]; r_=np.broadcast_to(r,(n,));
    t=np.gradient(pts,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9; up=np.array([0,-.3,1.]); 
    for i in range(n):
        s=np.cross(t[i],up); s/=np.linalg.norm(s)+1e-9; u=np.cross(s,t[i])
        for j in range(k): a=2*np.pi*j/k; V.append(pts[i]+(s*np.cos(a)*flat+u*np.sin(a))*r_[i])
    for i in range(n-1):
        for j in range(k): F.append([i*k+j,i*k+(j+1)%k,(i+1)*k+(j+1)%k,(i+1)*k+j])
    F.append(list(range(k))[::-1]); F.append([(n-1)*k+j for j in range(k)]); return np.array(V),F
def resample(p,step):
    p=np.asarray(p); d=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]); m=max(2,int(d[-1]/step)); s=np.linspace(0,d[-1],m); return np.stack([np.interp(s,d,p[:,k]) for k in range(3)],1)
def smooth1(p,it=6):
    p=p.copy()
    for _ in range(it): p[1:-1]=p[1:-1]*.5+(p[:-2]+p[2:])*.25
    return p
class Bits:
    """accessories sharing one vertex-coloured, skinned mesh"""
    def __init__(s,hang=None): s.D=[];s.hang=hang or (lambda V:V*0);s.V=[];s.F=[];s.C=[];s.W=[];s.n=0
    def add(s,V,F,c,W,hang=True): 
        V=np.asarray(V); s.V.append(V); s.D.append(s.hang(V) if hang else np.zeros_like(V)); s.F+=[[i+s.n for i in f] for f in F]; s.C.append(np.broadcast_to(np.asarray(c,float),(len(V),3))); s.W.append(W); s.n+=len(V)
def build_all():
    H=build(); O=make(H); ro=O['rig']; S=pickle.load(open('sim-turned.pkl' if os.path.exists('sim-turned.pkl') else 'sim.pkl','rb')); R,w,N=unpose(S); S0=pickle.load(open('sim.pkl','rb')); R0,_,N0=unpose(S0); assert N0==N and len(R0)==len(R)      # the jacket as it hangs once he has turned, and as it hangs at the controls
    bpy.data.objects.remove(O['jacket']); N=N+['foot.L','foot.R','lowerleg02.L','lowerleg02.R']; w=np.concatenate([w,np.zeros((len(w),4))],1)
    F=S['f']
    for sx in(-1,1):      # iron the two dense spots on the chest
        d=np.linalg.norm((R-[sx*.095,-.12,.405])*[1,.6,1],axis=1); ks=set(np.where(d<.062)[0].tolist()); ff=[f for f in F if any(i in ks for i in f)]
        fx=set(i for f in ff for i in f)-ks; R=lsmooth(R,ff,420,fix=fx); R0=lsmooth(R0,ff,420,fix=fx)
    ARM={}
    for s_,x_ in(('L',1),('R',-1)):
        b_=ro.data.bones; W0=np.array(b_[f'wrist.{s_}'].head_local); a_=W0-np.array(b_[f'lowerarm02.{s_}'].head_local); a_/=np.linalg.norm(a_); u_=np.cross(a_,[0,0,1.]); u_/=np.linalg.norm(u_); v_=np.cross(a_,u_); ARM[x_]=(W0,a_,u_,v_)
        q=R-W0; s0=q@a_; near_=(np.abs(q@u_)<.09)&(np.abs(q@v_)<.09)&(R[:,0]*x_>.30); k=np.where(near_&(s0>-.12))[0]; t=np.clip((s0[k]+.10)/.09,0,1); t=t*t*(3-2*t); q0=R0-W0; R[k]-=a_*(.028*t)[:,None]; R0[k]=R0[k]*(1-t[:,None])+R[k]*t[:,None]
        j=N.index(f'lowerarm02.{s_}'); one=np.zeros(len(N)); one[j]=1; t=np.clip((s0[k]+.09)/.05,0,1)[:,None]; w[k]=w[k]*(1-t)+one*t
    for L in boundary(F):      # each sleeve ends in one flat ring, drawn in a little where the cuff takes over
        q=R[L]
        if len(L)<20 or abs(q[:,0].mean())<.3: continue
        W0,a_,u_,v_=ARM[1 if q[:,0].mean()>0 else -1]; sq=(q-W0)@a_; sm=sq.mean(); c2=q.mean(0); s_all=(R-W0)@a_; k=np.where((np.linalg.norm(R-c2,axis=1)<.11)&(s_all>sm-.045))[0]; t=np.clip((s_all[k]-sm+.045)/.045,0,1); t=t*t*(3-2*t)
        over=np.maximum(0,s_all[k]-sm); ax=c2+a_*(s_all[k]-sm)[:,None]; R[k]=ax+(R[k]-ax)*(1-.13*t)[:,None]-a_*over[:,None]; R[L]-=a_*(((R[L]-W0)@a_)-sm)[:,None]; R0[k]=R0[k]*(1-t[:,None])+R[k]*t[:,None]; R0[L]=R[L]
        ks=set(k[t>.15].tolist())-set(L); ff=[x for x in F if any(i in ks for i in x)]; fx=set(i for x in ff for i in x)-ks; R=lsmooth(R,ff,14,fix=fx); R0=lsmooth(R0,ff,14,fix=fx)
    print('shoulder',[(round(x_,2),round(float(R[(np.abs(R[:,0]-x_)<.008)&(R[:,1]<.09)][:,2].max()),3)) for x_ in np.arange(.06,.34,.02)])
    # the jacket stays with his shoulders when the head turns
    w=np.asarray(w,float); jn=[j for j,n in enumerate(N) if n.startswith(('neck','head'))]; w[:,N.index('spine01')]+=w[:,jn].sum(1); w[:,jn]=0
    # hanging shoulders: the cloth slopes from the collar to the arm, and the arm heads sit a little closer
    for A_ in(R,R0):
        ax_=np.abs(A_[:,0]); up=ssz(.40,.50,A_[:,2])*ssz(.30,.22,ax_); A_[:,2]-=.024*ssz(.075,.165,ax_)*up; A_[:,0]-=np.sign(A_[:,0])*.010*ssz(.13,.19,ax_)*up
    # lighter sleeves: the cloth lies closer round the arm, so his shoulders suit his head
    for sx,s_ in((1,'L'),(-1,'R')):
        b_=ro.data.bones; p=[np.array(b_[n].head_local) for n in(f'upperarm01.{s_}',f'lowerarm01.{s_}',f'wrist.{s_}')]
        for A_ in(R,R0):
            q1,q2=[(lambda t:(p[i]+(p[i+1]-p[i])*np.clip(t,0,1)[:,None],t))(((A_-p[i])@(p[i+1]-p[i]))/((p[i+1]-p[i])@(p[i+1]-p[i]))) for i in(0,1)]
            d1,d2=[np.linalg.norm(A_-q[0],axis=1) for q in(q1,q2)]; up=d1<=d2; ax=np.where(up[:,None],q1[0],q2[0]); t=np.where(up,q1[1],1+q2[1]); on=(A_[:,0]*sx>.10)
            k=np.where(on,.17*ssz(-.35,.30,t)*(1-ssz(1.35,1.8,t)),0)*ssz(.13,.20,A_[:,0]*sx); A_[:]=ax*k[:,None]+A_*(1-k[:,None]); A_[:,0]-=sx*np.where(on,.007*ssz(.12,.18,A_[:,0]*sx)*(1-ssz(.24,.34,A_[:,0]*sx)),0)
    D=R0-R; loops=boundary(F); kd=cKDTree(R); DB=[]
    nearD=lambda P,k=4: (lambda d,i: D[i].mean(1))(*kd.query(P,k=k))
    near=lambda P,k=4: (lambda d,i: w[i].mean(1) if k>1 else w[i])(*kd.query(P,k=k))
    # main opening loop: the one that runs over the neck and down the front
    big=max(loops,key=lambda L:len([i for i in L if R[i,1]<-.02 and abs(R[i,0])<.09])); P=R[big]
    B=Bits(nearD); col=lambda c:np.array(c)
    # order: split the loop into left front, neck, right front, hem
    neck=[k for k in range(len(big)) if P[k,2]>.535+.06*(P[k,1]+.05)]
    print('loops',[len(L) for L in loops],'neck',len(neck))
    front={}
    for sx in(-1,1):
        k=[i for i in range(len(big)) if P[i,1]<0 and .055<P[i,2]<.585 and abs(P[i,0])<.085 and np.sign(P[i,0])==sx]; q=P[k]; q=q[np.argsort(q[:,2])]; front[sx]=smooth1(resample(q,.012),8)
        q=resample(front[sx],.004); q[:,1]-=.0022; V,f=tube(q,.0030,5,flat=1.3); B.add(V,f,(.012,.013,.020),near(V))
        q=resample(front[sx],.0016); q[:,1]-=.0042; q[:,0]-=sx*.0012; V,f=tube(q,.0015,4); c=np.array([[.50,.40,.22] if i%3 else [.10,.085,.06] for i in range(len(q)) for _ in range(4)]); B.add(V,f,c,near(V))
    # collar: a standing band round the neck, open at the throat, flared a little
    nk=O['rig'].data.bones['neck01']; c0=np.array([0,-.022,.0]); 
    ph=np.linspace(-2.62,2.62,71)      # 0 = nape
    def ring(rx,ry,z0,tilt,yy=0): return np.stack([np.sin(ph)*rx,-.012+yy+np.cos(ph)*ry,z0+tilt*np.cos(ph)],1)
    lo=ring(.086,.074,.588,.022); 
    # sit the lower edge on the jacket itself
    pn=P[neck]; an=np.arctan2(pn[:,0],pn[:,1]+.012); o=np.argsort(an); 
    for d in range(3): 
        v=np.interp(ph,an[o],pn[o][:,d]); lo[:,d]=smooth1(v[:,None],1)[:,0]
    ctr=np.array([0,-.018,0]); out=(lo-ctr)*[1,1,0]; out/=np.linalg.norm(out,axis=1,keepdims=True)
    front_k=np.clip((np.abs(ph)-1.7)/.9,0,1)
    hgt=.050+.006*front_k; prof=[(0,0),(.30,.002),(.7,.004),(1.,.010)]
    hole=lo.copy(); base_=ring(.071,.067,.598,.016,-.004); k=np.clip((np.abs(ph)-2.05)/.5,0,1)[:,None]; lo=base_*(1-k*.55)+hole*k*.55; lo[:,2]=np.maximum(lo[:,2],hole[:,2]+.004)
    yoke=[hole+out*.002+[0,0,-.0055],hole+out*.0005+[0,0,.0012],hole*.6+lo*.4+[0,0,.006],hole*.2+lo*.8+[0,0,.004]]
    from mathutils.bvhtree import BVHTree as _B
    Qb=H['Q']; bb=_B.FromPolygons([tuple(p) for p in Qb[:13380]],[f for f,x in zip(H['fs'],H['g']) if x=='body' and Qb[f][:,2].mean()>.45])
    for j in range(1,4):
        for i in range(m0:=len(ph)):
            h=bb.find_nearest(Vector(yoke[j][i])); d=(Vector(yoke[j][i])-h[0]).dot(h[1]); need=.019-.024*ssz(.075,.165,abs(yoke[j][i][0]))
            if d<need: yoke[j][i]=np.array(h[0]+h[1]*need)
        yoke[j]=smooth1(yoke[j],3)
    dirs=out/np.linalg.norm(out,axis=1,keepdims=True); rows=[]
    for h,dx in prof:
        z_=lo[:,2]+(.040+.008*front_k)*h; r_=[]
        for i in range(len(ph)):
            o_=Vector((ctr[0]+dirs[i,0]*.20,ctr[1]-.006+dirs[i,1]*.20,z_[i])); hh=bb.ray_cast(o_,Vector(tuple(-dirs[i])),.2); r_.append(.20-hh[3] if hh[0] is not None else .06)
        r_=np.clip(np.array(r_),.045,.074); r_=smooth1(r_[:,None],10)[:,0]+.0085+dx*.35+.0045*front_k*h
        rows.append(np.stack([ctr[0]+dirs[:,0]*r_,ctr[1]-.006+dirs[:,1]*r_,z_],1))
    rows=[smooth1(r,4) for r in rows]; yoke[3]=yoke[2]*.45+rows[0]*.55
    rows_in=[r-out*.0045 for r in rows[::-1]]; allr=yoke+rows+rows_in; m=len(ph); V=np.concatenate(allr); f=[]
    for i in range(len(allr)-1): f+=[[i*m+j,i*m+j+1,(i+1)*m+j+1,(i+1)*m+j] for j in range(m-1)]
    nb=[N.index('neck01'),N.index('spine01')]; nr=near(V,8); n4=near(V,3); W=.5*nr; W[:,nb[0]]+=.12; W[:,nb[1]]+=.38; W/=W.sum(1,keepdims=True)
    for i,kk in enumerate((0,0,.30,.75)): q=slice(i*m,(i+1)*m); W[q]=W[q]*kk+n4[q]/n4[q].sum(1,keepdims=True)*(1-kk)      # its foot moves with the cloth it is sewn to
    B.add(V,f,NAVY,W)
    top=(rows[-1]+rows_in[0])/2; path=np.concatenate([(rows[0][:1]+(rows[-1][:1]-rows[0][:1])*t) for t in(0,.5)]+[top]+[(rows[0][-1:]+(rows[-1][-1:]-rows[0][-1:])*t) for t in(.5,0)]); path=smooth1(resample(path,.006),3)
    m_=len(path); ta=np.clip(np.minimum(np.arange(m_),np.arange(m_)[::-1])*.006/.026,0,1); ta=ta*ta*(3-2*ta); V,f=tube(path,.0006+.0030*ta,7); W=.5*near(V,8); W[:,nb[0]]+=.12; W[:,nb[1]]+=.38; W/=W.sum(1,keepdims=True); B.add(V,f,TEAL,W)
    # his own skin goes on below the neckline, so no light shows between the neck and the tee
    a1=np.linspace(-1.9,1.9,25); rw=[]
    for z_ in(.560,.585,.610,.632):
        r_=[]
        for a_ in a1:
            d_=np.array([math.sin(a_),-math.cos(a_),0]); hh=bb.ray_cast(Vector((d_[0]*.2,-.030+d_[1]*.2,z_)),Vector(tuple(-d_)),.2); r_.append(.2-hh[3] if hh[0] is not None else .05)
        r_=smooth1(np.minimum(np.array(r_),.075)[:,None],6)[:,0]*.965; rw.append(np.stack([np.sin(a1)*r_,-.030-np.cos(a1)*r_,np.full(25,z_)],1))
    W=np.zeros((100,len(N))); W[:,nb[0]]=1; W[:50,nb[0]]=.6; W[:50,nb[1]]=.4; B.add(np.concatenate(rw),[[i*25+j,i*25+j+1,(i+1)*25+j+1,(i+1)*25+j] for i in range(3) for j in range(24)],tuple(np.load('skin_lin.npy')*.80),W,hang=False)
    # cuffs: a knitted band that hugs the wrist, with one teal stripe, carried by the forearm alone
    Qb_=H['Q'][:13380]
    for L in loops:
        q=R[L]
        if len(L)<20 or abs(q[:,0].mean())<.3: continue
        sx=int(np.sign(q[:,0].mean())); W0,a_,u_,v_=ARM[sx]; n_=40; an_=np.linspace(0,2*np.pi,n_,False); d_=np.cos(an_)[:,None]*u_+np.sin(an_)[:,None]*v_
        sk=Qb_-W0; s_=sk@a_; ok=(np.abs(sk@u_)<.06)&(np.abs(sk@v_)<.06)&(Qb_[:,0]*sx>.3)
        def skin_at(s1):
            k=np.where(ok&(np.abs(s_-s1)<.012))[0]; c_=np.array([(sk[k]@u_).mean(),(sk[k]@v_).mean()]); a1=np.arctan2(sk[k]@v_-c_[1],sk[k]@u_-c_[0]); r1=np.hypot(sk[k]@u_-c_[0],sk[k]@v_-c_[1]); r=np.array([np.sort(r1[np.argsort(np.abs(np.angle(np.exp(1j*(a1-x)))))[:4]])[-2] for x in an_])
            for _ in range(6): r=r*.5+(np.roll(r,1)+np.roll(r,-1))*.25
            return W0+a_*s1+c_[0]*u_+c_[1]*v_,r
        sl=(q-W0)@a_; s1=float(sl.mean()); rows_=[]
        c2=q.mean(0); aq=np.arctan2((q-c2)@v_,(q-c2)@u_); rq=np.hypot((q-c2)@v_,(q-c2)@u_); o=np.argsort(aq); r0=np.interp(an_,np.concatenate([aq[o]-2*np.pi,aq[o],aq[o]+2*np.pi]),np.tile(rq[o],3))
        for _ in range(8): r0=r0*.5+(np.roll(r0,1)+np.roll(r0,-1))*.25
        
        def sleeve_at(back):      # outer edge of the sleeve a little up the arm
            k=np.where((np.linalg.norm(R-(c2-a_*back),axis=1)<.09)&(np.abs((R-c2)@a_+back)<.006))[0]; z_=R[k]-c2; a1=np.arctan2(z_@v_,z_@u_); r1=np.hypot(z_@v_,z_@u_); r=np.array([r1[np.abs(np.angle(np.exp(1j*(a1-x))))<.20].max(initial=0) for x in an_]); r=np.maximum(r,r0)
            for _ in range(4): r=np.maximum(r,r*.5+(np.roll(r,1)+np.roll(r,-1))*.25)
            return r
        ra,rb=sleeve_at(.022),sleeve_at(.010)      # a turned hem that covers the cut edge
        for back,rr,add in((.021,ra,-.003),(.022,ra,.0012),(.019,ra,.0030),(.010,rb,.0034),(.001,r0,.0034)): rows_.append((c2-a_*back+d_*(rr+add)[:,None],NAVY))
        rows_.append((c2+a_*.005+d_*(r0*.84)[:,None],NAVY))
        cu=[(.009,.0095,NAVY),(.0135,.0088,NAVY),(.0137,.0092,TEAL),(.0178,.0088,TEAL),(.0180,.0076,NAVY),(.0270,.0066,NAVY),(.0275,.0040,NAVY),(.0150,.0030,NAVY)]
        for ds,gap,c in cu: ce,r=skin_at(s1+ds); rows_.append((ce+d_*(r+gap)[:,None],c))
        V=np.concatenate([r for r,_ in rows_]); C=np.concatenate([np.tile(c,(n_,1)) for _,c in rows_]); f=[[i*n_+j,i*n_+(j+1)%n_,(i+1)*n_+(j+1)%n_,(i+1)*n_+j] for i in range(len(rows_)-1) for j in range(n_)]
        cc=V[f[8*n_]].mean(0); nn_=np.cross(V[f[8*n_][1]]-V[f[8*n_][0]],V[f[8*n_][3]]-V[f[8*n_][0]]); f=f if nn_@(cc-c2)>0 else [x[::-1] for x in f]
        W=np.zeros((len(V),len(N))); W[:,N.index('lowerarm02.'+('L' if sx>0 else 'R'))]=1; B.add(V,f,C,W,hang=False)
    # plain dark shoes over the bare feet
    for sx,b in((1,'foot.L'),(-1,'foot.R')):
        n1,n2=18,11; V=[]
        for i in range(n2):
            t=i/(n2-1); y=.075-.265*t; hw=.036+.016*math.sin(math.pi*min(1,t*1.15)**.8) if t<.97 else .022; top=np.interp(t,[0,.12,.30,.5,.8,1],[-.735,-.700,-.705,-.768,-.805,-.828])
            for j in range(n1): a=2*np.pi*j/n1; cs,sn=np.cos(a),np.sin(a); V.append((sx*(.200+.022*t)+hw*np.sign(cs)*abs(cs)**.8*(.35 if i in(0,n2-1) else 1),y,(top+.850)/2*np.sign(sn)*abs(sn)**.8*(1 if sn>0 else 1)+(top+-.850)/2))
        f=[[i*n1+j,i*n1+(j+1)%n1,(i+1)*n1+(j+1)%n1,(i+1)*n1+j] for i in range(n2-1) for j in range(n1)]+[list(range(n1)),[(n2-1)*n1+j for j in range(n1)][::-1]]
        W=np.zeros((len(V),len(N))); W[:,N.index(b)]=1; B.add(np.array(V),f,(.020,.017,.016),W,hang=False)
    # wings on the chest, laid onto the cloth
    from mathutils.bvhtree import BVHTree
    bv=BVHTree.FromPolygons([tuple(p) for p in R],F)
    def lay(pts,dz=.0025):
        o=[]
        for x,z in pts:
            h=bv.ray_cast(Vector((.098+x,-.5,.448+z)),Vector((0,1,0))); y=h[0].y if h[0] else -.1; o.append((.098+x,y-dz,.448+z))
        return np.array(o)
    k=16; an=np.linspace(0,2*np.pi,k,False); ro_,ri=.0125,.0098
    V=np.concatenate([lay([(np.cos(a)*ro_,np.sin(a)*ro_) for a in an],.0035),lay([(np.cos(a)*ri,np.sin(a)*ri) for a in an],.0035)]); B.add(V,[[i,(i+1)%k,k+(i+1)%k,k+i] for i in range(k)],TEAL,near(V))
    B.add(lay([(np.cos(a)*ri,np.sin(a)*ri) for a in an],.003),[list(range(k))],(.01,.02,.04),near(lay([(np.cos(a)*ri,np.sin(a)*ri) for a in an])))
    pl=[(0,.0075),(.0016,.002),(.0072,-.0022),(.0072,-.0038),(.0016,-.002),(.0013,-.0052),(.003,-.0070),(0,-.0064)]; pl=pl+[(-x,z) for x,z in pl[1:-1][::-1]]; V=lay(pl,.004); B.add(V,[list(range(len(pl)))],TEAL,near(V))
    for s in(-1,1):
        for i in range(3):
            x0=.0145; x1=.040-.007*i; z1=.0075-.0065*i; q=[(s*x0,z1-.0005),(s*x1,z1+.0008),(s*(x1-.004),z1-.0042),(s*x0,z1-.0048)]; V=lay(q,.0032); B.add(V,[[0,1,2,3] if s<0 else [3,2,1,0]],TEAL,near(V))
    # aviators pushed up into the hair
    G=Bits(); hd=np.zeros((1,len(N))); 
    a=math.radians(52); C0=np.array([0,-.133,.888]); ux=np.array([1,0,0.]); uy=np.array([0,math.sin(a)*.72,math.cos(a)*1.0]); uy/=np.linalg.norm(uy); un=np.cross(ux,uy)
    gold=(.62,.42,.14)
    def g3(x,y,z=0): return C0+ux*x+uy*y+un*(z-9*x*x*.10)
    for s in(-1,1):
        sh=[]
        for t in np.linspace(0,2*np.pi,33)[:-1]:
            x=math.cos(t); y=math.sin(t); sx=.0335*(np.sign(x)*abs(x)**.86); sy=.0285*(np.sign(y)*abs(y)**.90); sx+=(.0045 if y<0 else 0)*abs(y)*(1); sh.append(g3(s*(.0400+sx),sy-.002*x))
        sh=np.array(sh); V,f=tube(np.concatenate([sh,sh[:2]]),.0013,6); G.add(V,f,gold,None)
        c=sh.mean(0)+un*.0025; mid=c+(sh-c)*.55+un*.0015; V=np.concatenate([sh,mid,[c+un*.0015]]); n=len(sh); f=[[i,(i+1)%n,n+(i+1)%n,n+i] for i in range(n)]+[[n+i,n+(i+1)%n,2*n] for i in range(n)]
        if s<0: f=[q[::-1] for q in f]
        yy=(V-C0)@uy; xx=(V-C0)@ux; gl=np.clip(.5+yy/.05,0,1)[:,None]; band=(np.abs((xx*s-.036)+yy*.9)<.006)[:,None]; G.add(V,f,np.array([.008,.012,.022])*(1-gl)+np.array([.10,.14,.20])*gl+band*.16,None)
        G.F+=[]; 
        hinge=g3(s*.0770,.012); ear=np.array([s*.084,-.045,.848]); q=smooth1(resample([hinge,hinge+np.array([s*.006,.012,-.004]),ear+np.array([0,-.03,.012]),ear],.01),3); V,f=tube(q,.0014,5); G.add(V,f,gold,None)
    for y,b in((.004,.006),(.0195,.003)): 
        q=[g3(x,y+b*math.cos(x/.0085*1.3),.001) for x in np.linspace(-.0085 if y<.01 else -.028,.0085 if y<.01 else .028,8)]; V,f=tube(q,.0013,6); G.add(V,f,gold,None)
    # ——— objects
    def mk(name,V,F,Wt,mat,C=None):
        o=obj(name,V,F,mat) if C is None else p2.colobj(name,V,F,C,.5,.35); 
        used=sorted(set(i for f in F for i in f)); 
        for j,n in enumerate(N):
            ks=[(k,Wt[i,j]) for k,i in enumerate(used if C is None else range(len(V))) if Wt[i,j]>.004]
            if ks:
                g=o.vertex_groups.new(name=n)
                for k,x in ks: g.add([k],float(x),'REPLACE')
        m=o.modifiers.new('arm','ARMATURE'); m.object=ro; return o
    jm=comic('jacket',col=NAVY,rough=.62); O['jacket']=mk('jacket',R,F,w,jm)
    O['bits']=mk('bits',np.concatenate(B.V),B.F,np.concatenate(B.W),None,np.concatenate(B.C))
    for n_,d_ in(('jacket',D[sorted(set(i for f in F for i in f))]),('bits',np.concatenate(B.D))):
        a=O[n_].data.attributes.new('hang','FLOAT_VECTOR','POINT'); a.data.foreach_set('vector',d_.astype(np.float32).ravel())
    # forearms stay inside their sleeves
    hm=O['hands'].data
    for v in hm.vertices:
        p=np.array(v.co); W0,a_,u_,v_=ARM[1 if p[0]>0 else -1]; s=(p-W0)@a_; k=min(1,max(0,(-.030-s)/.02)); 
        if k>0: ax=W0+a_*s; v.co=Vector(ax+(p-ax)*(1-.38*k))
    # no aviators: his own hair shows
    # a dark strip well behind the lips, so no daylight shows between them
    import sculpt; lk=sculpt.marks(H); c0,zl=(lk(13)+lk(14))/2,(lk(13)[2]+lk(14)[2])/2; xs=np.linspace(-.021,.021,9); tv=np.array([(x,c0[1]+.0125+14*x*x,z) for z in(zl-.0045,zl+.0055) for x in xs]); tf=[[c,c+1,c+10,c+9] for c in range(8)]; tuv=np.tile([[112/1024,1-960/1024]],(18,1)); tm=comic('teeth','head_tex.png',rough=.4)
    te=obj('teeth',tv,tf,tm,lambda q,f:np.array([tuv[i] for i in f])); mw=te.matrix_world.copy(); te.parent=ro; te.parent_type='BONE'; te.parent_bone='head'; upd(); te.matrix_world=mw; O['teeth']=te
    import busthead; busthead.put(H,O)
    return H,O
def hd_faces(H):
    Q=H['Q']; B,W=skel(H); 
    for i in range(13380): W.setdefault(i,{'head':1.})
    dm={i:dom(W,i) for i in range(13380)}; c=lambda f:Q[f].mean(0)
    return [f for f,x in zip(H['fs'],H['g']) if x=='body' and c(f)[2]>.585 and abs(c(f)[0])<.125 and ((c(f)[2]>.587 and (np.hypot(c(f)[0],c(f)[1]+.018)<.067 or c(f)[2]>.692)) or (abs(c(f)[0])<.060 and c(f)[1]<-.03)) and not any(dm[i].startswith('upperarm') for i in f)]
def sst(a,b,x): t=min(1,max(0,(x-a)/(b-a))); return t*t*(3-2*t)
ssz=lambda a,b,x:(lambda u:u*u*(3-2*u))(np.clip((x-a)/(b-a),0,1))
# finger bends that lay each fingertip on the armrest and on the thigh, measured by rest.py
REST_L=((-.40,-.14,-.12),(-.38,-.12,-.10),(-.34,-.10,-.08),(.12,-.04,-.04)); REST_R=((-.42,.06,.02),(-.24,.09,.04),(-.14,.13,.07),(-.23,.18,.10))
def together(o,s,k):
    """bring the splayed fingers of the rest pose together, k 0..1, beside the middle finger"""
    if k<=0: return
    f=(head(o,f'finger3-2.{s}')-head(o,f'finger3-1.{s}')).normalized(); side=(head(o,f'finger2-1.{s}')-head(o,f'finger5-1.{s}')).normalized(); n=f.cross(side).normalized()
    for i in(2,4,5):
        g=(head(o,f'finger{i}-2.{s}')-head(o,f'finger{i}-1.{s}')); g=(g-n*g.dot(n)).normalized(); rot(o,f'finger{i}-1.{s}',Quaternion(n,k*math.atan2(g.cross(f).dot(n),g.dot(f))))
def bend(o,s,c,th,tog=0):
    together(o,s,tog)
    side=(head(o,f'finger2-1.{s}')-head(o,f'finger5-1.{s}')).normalized(); sg=1 if s=='R' else -1
    for k in range(4):
        for j in range(3): rot(o,f'finger{k+2}-{j+1}.{s}',Quaternion(side,sg*c[k][j]))
    f=(head(o,f'finger3-1.{s}')-head(o,f'wrist.{s}')).normalized()
    for j in(2,3): rot(o,f'finger1-{j}.{s}',Quaternion(f,-sg*th*.6))
# where each hand is, which way its fingers point and which way its palm faces, on the controls and at rest
HOLD_L=dict(w=(.476,-.050,.196),f=(-.10,-1,-.16),p=(-1,.05,-.22),e=(.70,.60,-.1),c=((.55,.95,.7),(.62,1.0,.75),(.68,1.0,.75),(.75,1.0,.75)),th=.9)
HOLD_R=dict(w=(-.462,-.235,.205),f=(-.36,-1,-.42),p=(.05,.10,-1),e=(-.75,.45,-.1),c=((.30,.75,.5),(.34,.8,.5),(.36,.8,.5),(.40,.8,.5)),th=.35)
LAY_L=dict(w=(.283,-.040,.2345),f=(.0,-1,-.06),p=(-.25,0,-1),e=(.42,.75,-.30),c=REST_L,th=.45)
LAY_R=dict(w=(-.165,-.185,.216),f=(.02,-1,-.32),p=(.50,-.16,-1),e=(-.55,.60,-.25),c=REST_R,th=.4)
FEET=((.17,-.50,-.36,20),(.205,-.250,-.208,0),(.155,-.44,-.36,12))      # on the floor, up on the chair's foot plate while it swings, and down again: side, ahead, up, toes up
KNEE=.0639; FEET_T=(.10,.32,.80,1.)
def pose(o,t):
    """t 0: hands on the controls. t 1: chair turned, looking back over the right shoulder. Chair-local."""
    for p in o.pose.bones: p.rotation_quaternion=(1,0,0,0); p.location=(0,0,0); p.scale=(1,1,1)
    upd(); L=lambda a,b,k:Vector(a).lerp(Vector(b),k)
    # up the chain, each a few frames after the last: head, neck, chest; the chair follows in the page
    b=sst(.14,.74,t); lean=-7-1*b; rot(o,'root',Quaternion((1,0,0),math.radians(lean)))
    if b: twist(o,['spine03','spine02','spine01'],-24*b)
    # his feet come up onto the chair's own foot plate before it swings, so his legs pass the console
    up_=sst(FEET_T[0],FEET_T[1],t); dn=sst(FEET_T[2],FEET_T[3],t); A,M,Z=FEET
    for s,x in(('L',1),('R',-1)):
        q=np.array(A)*(1-up_)+np.array(M)*up_; d_=np.array([sst(.80,.93,t),sst(.80,.93,t),sst(.86,1.,t),dn]); q=q*(1-d_)+np.array(Z)*d_; q[2]+=.03*(math.sin(math.pi*up_)+math.sin(math.pi*d_[1]))      # out over the edge of the plate first, then down
        leg_ik(o,s,(x*q[0],q[1],q[2]),(x*.24,-1.2,.35)); rot(o,f'foot.{s}',Quaternion((1,0,0),math.radians(q[3])))
    for s,x in(('L',1),('R',-1)): rot(o,f'clavicle.{s}',Quaternion((0,1,0),math.radians(x*(1.5+2*b))))   # shoulders hang loose, not shrugged
    for s,a,z,t0,t1,arc in(('L',HOLD_L,LAY_L,.13,.57,(.0,.05,.04)),('R',HOLD_R,LAY_R,.0,.62,(.0,.05,.115))):
        k=sst(t0,t1,t); ko=sst(0,.10,t); rise=.140*sst(.02,.13,t)*(1-sst(.24,.54,t)) if s=='L' else 0; mid=math.sin(math.pi*k); mix=lambda n:tuple(L(a[n],z[n],k)); f=Vector(mix('f'))+Vector((0,0,-.12*mid))
        if s=='R': up=(head(o,'lowerleg01.R').z-KNEE)*k; rise=.55*up; f.z+=1.9*up      # the hand rides on the thigh while the foot is up
        arm_ik(o,s,tuple(Vector(mix('w'))+Vector(arc)*mid+Vector((.02*rise/.140*(s=='L'),0,rise))),mix('e')); hand(o,s,tuple(f),mix('p'))
        bend(o,s,[[x*(1-ko)+y*ko+.18*mid for x,y in zip(p,q)] for p,q in zip(a['c'],z['c'])],a['th']*(1-ko)+z['th']*ko,.75)
    rot(o,'neck01',Quaternion((1,0,0),math.radians(5)))
    for bn,sh,t0,t1 in(('neck01',.2,.10,.60),('neck02',.2,.07,.56),('neck03',.2,.05,.52),('head',.4,.02,.48)): rot(o,bn,Quaternion((0,0,1),math.radians(-32*sh*sst(t0,t1,t))))
    h=sst(.02,.48,t)
    if h: rot(o,'head',Quaternion((0,1,0),math.radians(1.5*h)))   # a small tilt, as in the portrait
if __name__=='__main__':
    sc=setup(700,12); H,O=build_all(); ro=O['rig']
    area((-.8,-1.2,1.3),(0,0,.5),30); area((1.2,-.6,1.0),(0,0,.5),14,c=(.7,.9,1)); area((.6,1.2,1.4),(0,0,.5),22)
    pose(ro,0); shots('c0',(0,-.05,.62),2.2,[25,150],lens=150)
    O['head'].data.shape_keys.key_blocks['smile'].value=1
    pose(ro,1); shots('c1',(0,-.05,.62),2.2,[-90,-120],lens=150)
