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
    pts=np.asarray(pts); n=len(pts); V=[];F=[];
    t=np.gradient(pts,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9; up=np.array([0,-.3,1.]); 
    for i in range(n):
        s=np.cross(t[i],up); s/=np.linalg.norm(s)+1e-9; u=np.cross(s,t[i])
        for j in range(k): a=2*np.pi*j/k; V.append(pts[i]+(s*np.cos(a)*flat+u*np.sin(a))*r)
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
    def __init__(s): s.V=[];s.F=[];s.C=[];s.W=[];s.n=0
    def add(s,V,F,c,W): 
        V=np.asarray(V); s.V.append(V); s.F+=[[i+s.n for i in f] for f in F]; s.C.append(np.broadcast_to(np.asarray(c,float),(len(V),3))); s.W.append(W); s.n+=len(V)
def build_all():
    H=build(); O=make(H); ro=O['rig']; S=pickle.load(open('sim2.pkl','rb')); R,w,N=unpose(S)
    bpy.data.objects.remove(O['jacket']); N=N+['foot.L','foot.R','lowerleg02.L','lowerleg02.R']; w=np.concatenate([w,np.zeros((len(w),4))],1)
    F=S['f']
    for sx in(-1,1):      # iron the two dense spots on the chest
        d=np.linalg.norm((R-[sx*.095,-.12,.405])*[1,.6,1],axis=1); ks=set(np.where(d<.062)[0].tolist()); ff=[f for f in F if any(i in ks for i in f)]
        R=lsmooth(R,ff,420,fix=set(i for f in ff for i in f)-ks)
    loops=boundary(F); kd=cKDTree(R)
    near=lambda P,k=4: (lambda d,i: w[i].mean(1) if k>1 else w[i])(*kd.query(P,k=k))
    # main opening loop: the one that runs over the neck and down the front
    big=max(loops,key=lambda L:len([i for i in L if R[i,1]<-.02 and abs(R[i,0])<.09])); P=R[big]
    B=Bits(); col=lambda c:np.array(c)
    # order: split the loop into left front, neck, right front, hem
    neck=[k for k in range(len(big)) if P[k,2]>.535+.06*(P[k,1]+.05)]
    print('loops',[len(L) for L in loops],'neck',len(neck))
    front={}
    for sx in(-1,1):
        k=[i for i in range(len(big)) if P[i,1]<0 and .055<P[i,2]<.585 and abs(P[i,0])<.085 and np.sign(P[i,0])==sx]; q=P[k]; q=q[np.argsort(q[:,2])]; front[sx]=smooth1(resample(q,.012),8)
        q=resample(front[sx],.0021); q[:,1]-=.002; V,f=tube(q,.0029,4,flat=1.); c=np.array([[.55,.44,.24] if (i//2)%2 else [.05,.05,.06] for i in range(len(q)) for _ in range(4)]); B.add(V,f,c,near(V))
    # collar: a standing band round the neck, open at the throat, flared a little
    nk=O['rig'].data.bones['neck01']; c0=np.array([0,-.022,.0]); 
    ph=np.linspace(-2.62,2.62,45)      # 0 = nape
    def ring(rx,ry,z0,tilt,yy=0): return np.stack([np.sin(ph)*rx,-.012+yy+np.cos(ph)*ry,z0+tilt*np.cos(ph)],1)
    lo=ring(.086,.074,.588,.022); 
    # sit the lower edge on the jacket itself
    pn=P[neck]; an=np.arctan2(pn[:,0],pn[:,1]+.012); o=np.argsort(an); 
    for d in range(3): 
        v=np.interp(ph,an[o],pn[o][:,d]); lo[:,d]=smooth1(v[:,None],3)[:,0]
    lo[:,2]-=.004
    ctr=np.array([0,-.018,0]); out=(lo-ctr)*[1,1,0]; out/=np.linalg.norm(out,axis=1,keepdims=True)
    front_k=np.clip((np.abs(ph)-1.7)/.9,0,1)
    hgt=.050+.006*front_k; prof=[(0,0),(.30,.002),(.7,.004),(1.,.010)]
    hole=lo.copy(); base_=ring(.071,.067,.598,.016,-.004); k=np.clip((np.abs(ph)-2.05)/.5,0,1)[:,None]; lo=base_*(1-k*.55)+hole*k*.55; lo[:,2]=np.maximum(lo[:,2],hole[:,2]+.004)
    yoke=[hole-out*.004+[0,0,-.004],hole+out*.002+[0,0,.003],hole*.6+lo*.4+[0,0,.006],hole*.2+lo*.8+[0,0,.004]]
    from mathutils.bvhtree import BVHTree as _B
    Qb=H['Q']; bb=_B.FromPolygons([tuple(p) for p in Qb[:13380]],[f for f,x in zip(H['fs'],H['g']) if x=='body' and Qb[f][:,2].mean()>.45])
    for j in range(1,4):
        for i in range(m0:=len(ph)):
            h=bb.find_nearest(Vector(yoke[j][i])); d=(Vector(yoke[j][i])-h[0]).dot(h[1]); need=.019
            if d<need: yoke[j][i]=np.array(h[0]+h[1]*need)
        yoke[j]=smooth1(yoke[j],3)
    rows=[lo+out*(-.004+dx+.016*front_k[:,None]*h)+np.stack([ph*0,ph*0,hgt*h],1) for h,dx in prof]
    rows_in=[r-out*.0045 for r in rows[::-1]]; allr=yoke+rows+rows_in; m=len(ph); V=np.concatenate(allr); f=[]
    for i in range(len(allr)-1): f+=[[i*m+j,i*m+j+1,(i+1)*m+j+1,(i+1)*m+j] for j in range(m-1)]
    W=.5*near(V,8); nb=[N.index('neck01'),N.index('spine01')]; W[:,nb[0]]+=.12; W[:,nb[1]]+=.38; W/=W.sum(1,keepdims=True)
    B.add(V,f,NAVY,W)
    top=(rows[-1]+rows_in[0])/2; path=np.concatenate([(rows[0][:1]+(rows[-1][:1]-rows[0][:1])*t) for t in(0,.5)]+[top]+[(rows[0][-1:]+(rows[-1][-1:]-rows[0][-1:])*t) for t in(.5,0)]); path=smooth1(resample(path,.006),3)
    V,f=tube(path,.0052,7); W=.5*near(V,8); W[:,nb[0]]+=.12; W[:,nb[1]]+=.38; W/=W.sum(1,keepdims=True); B.add(V,f,TEAL,W)
    # cuffs: a teal line where each sleeve ends
    for L in loops:
        q=R[L]
        if len(L)<20 or abs(q[:,0].mean())<.3: continue
        q=np.concatenate([q,q[:1]]); q=smooth1(resample(q,.006),40); q[0]=q[-1]=(q[1]+q[-2])/2; V,f=tube(q,.0042,6); B.add(V,f,TEAL,near(V,24))
    # plain dark shoes over the bare feet
    for sx,b in((1,'foot.L'),(-1,'foot.R')):
        n1,n2=18,11; V=[]
        for i in range(n2):
            t=i/(n2-1); y=.075-.265*t; hw=.036+.016*math.sin(math.pi*min(1,t*1.15)**.8) if t<.97 else .022; top=np.interp(t,[0,.12,.30,.5,.8,1],[-.735,-.700,-.705,-.768,-.805,-.828])
            for j in range(n1): a=2*np.pi*j/n1; cs,sn=np.cos(a),np.sin(a); V.append((sx*(.200+.022*t)+hw*np.sign(cs)*abs(cs)**.8*(.35 if i in(0,n2-1) else 1),y,(top+.850)/2*np.sign(sn)*abs(sn)**.8*(1 if sn>0 else 1)+(top+-.850)/2))
        f=[[i*n1+j,i*n1+(j+1)%n1,(i+1)*n1+(j+1)%n1,(i+1)*n1+j] for i in range(n2-1) for j in range(n1)]+[list(range(n1)),[(n2-1)*n1+j for j in range(n1)][::-1]]
        W=np.zeros((len(V),len(N))); W[:,N.index(b)]=1; B.add(np.array(V),f,(.020,.017,.016),W)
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
    # no aviators: his own hair shows
    # a dark strip well behind the lips, so no daylight shows between them
    import sculpt; lk=sculpt.marks(H); c0,zl=(lk(13)+lk(14))/2,(lk(13)[2]+lk(14)[2])/2; xs=np.linspace(-.021,.021,9); tv=np.array([(x,c0[1]+.0125+14*x*x,z) for z in(zl-.0045,zl+.0055) for x in xs]); tf=[[c,c+1,c+10,c+9] for c in range(8)]; tuv=np.tile([[112/1024,1-960/1024]],(18,1)); tm=comic('teeth','head_tex.png',rough=.4)
    te=obj('teeth',tv,tf,tm,lambda q,f:np.array([tuv[i] for i in f])); mw=te.matrix_world.copy(); te.parent=ro; te.parent_type='BONE'; te.parent_bone='head'; upd(); te.matrix_world=mw; O['teeth']=te
    # face shapes, from the CC0 expression units
    ex=mh.expression_deltas(base.SPEC,['mouth-corner-puller','mouth-retraction','mouth-upward-retraction','eye-left-slit','eye-right-slit','eye-left-closure','eye-right-closure','eyebrows-left-up','eyebrows-right-up','nose-left-elevation','nose-right-elevation'])
    hd=O['head']; ids=sorted(set(i for f in [f for f in hd_faces(H)] for i in f)); at={v:k for k,v in enumerate(ids)}
    hd.shape_key_add(name='Basis')
    def key_(name,mix):
        sk=hd.shape_key_add(name=name); sk.value=0
        d=np.zeros((13380,3))
        for n,x in mix.items():
            i,dv=ex[n]; k=i<13380; d[i[k]]+=base.bl(dv[k])*x
        if name=='smile': d=sculpt.calm(H)
        for i,k in at.items(): sk.data[k].co=Vector(hd.data.vertices[k].co)+Vector(d[i])
    key_('smile',{'mouth-corner-puller':.95,'mouth-retraction':.55,'eye-left-slit':.24,'eye-right-slit':.24,'eyebrows-left-up':.12,'eyebrows-right-up':.12})
    key_('blinkL',{'eye-left-closure':1.}); key_('blinkR',{'eye-right-closure':1.})
    return H,O
def hd_faces(H):
    Q=H['Q']; B,W=skel(H); 
    for i in range(13380): W.setdefault(i,{'head':1.})
    dm={i:dom(W,i) for i in range(13380)}; c=lambda f:Q[f].mean(0)
    return [f for f,x in zip(H['fs'],H['g']) if x=='body' and c(f)[2]>.585 and abs(c(f)[0])<.125 and ((c(f)[2]>.648 and (abs(c(f)[0])<.062 or c(f)[2]>.692)) or (abs(c(f)[0])<.060 and c(f)[1]<-.03)) and not any(dm[i].startswith('upperarm') for i in f)]
def sst(a,b,x): t=min(1,max(0,(x-a)/(b-a))); return t*t*(3-2*t)
def pose(o,t):
    """t 0: hands on the controls. t 1: chair turned, looking back over the right shoulder. Chair-local."""
    for p in o.pose.bones: p.rotation_quaternion=(1,0,0,0); p.location=(0,0,0)
    upd(); L=lambda a,b,k:Vector(a).lerp(Vector(b),k)
    b=sst(.25,.95,t); lean=-7-1*b; rot(o,'root',Quaternion((1,0,0),math.radians(lean)))
    if b: twist(o,['spine03','spine02','spine01'],-24*b)
    for s,x in(('L',1),('R',-1)):
        k=sst(.1,.6,t); leg_ik(o,s,tuple(L((x*.17,-.50,-.36),(x*.15,-.47,-.36),k)),(x*.24,-1.2,.35)); rot(o,f'foot.{s}',Quaternion((1,0,0),math.radians(20)))
    kl=sst(.05,.45,t); mid=math.sin(math.pi*kl)
    arm_ik(o,'L',tuple(L((.415,-.13,.255),(.285,-.235,.262),kl)+Vector((0,.03,.03))*mid),(.75,.45,-.1)); hand(o,'L',tuple(L((.10,-1,-.45),(-.25,-1,-.28),kl)),tuple(L((-.75,-.2,-.6),(-.12,0,-1),kl))); curl(o,'L',.85-.40*kl)
    kr=sst(.02,.5,t); mid=math.sin(math.pi*kr)
    arm_ik(o,'R',tuple(L((-.455,-.225,.225),(-.300,-.215,.262),kr)+Vector((.02,.04,.07))*mid),(-.75,.45,-.1)); hand(o,'R',tuple(L((-.12,-1,-.35),(.30,-1,-.28),kr)),tuple(L((.15,0,-1),(.10,0,-1),kr))); curl(o,'R',.8-.35*kr)
    # the head leads the shoulders
    h=sst(.15,.80,t); up=Vector((0,0,1)); rot(o,'neck01',Quaternion((1,0,0),math.radians(5))); 
    for bn,sh in(('neck01',.2),('neck02',.2),('neck03',.2),('head',.4)): rot(o,bn,Quaternion((0,0,1),math.radians(-32*h*sh)))
    if h: rot(o,'head',Quaternion((0,1,0),math.radians(5*h)))   # a small tilt, as in the portrait
if __name__=='__main__':
    sc=setup(700,12); H,O=build_all(); ro=O['rig']
    area((-.8,-1.2,1.3),(0,0,.5),30); area((1.2,-.6,1.0),(0,0,.5),14,c=(.7,.9,1)); area((.6,1.2,1.4),(0,0,.5),22)
    pose(ro,0); shots('c0',(0,-.05,.62),2.2,[25,150],lens=150)
    O['head'].data.shape_keys.key_blocks['smile'].value=1
    pose(ro,1); shots('c1',(0,-.05,.62),2.2,[-90,-120],lens=150)
