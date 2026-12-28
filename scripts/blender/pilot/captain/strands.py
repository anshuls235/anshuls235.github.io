"""Every hair the captain has, as guide hairs: his cut (short sides, a side parting on his left, the top swept across to his right), beard, moustache, brows and lashes. The page grows more hairs round each guide. Metres round the head bone: x to his left, y up, z ahead."""
import bpy
import sys
import numpy as np
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
unit=lambda v:v/(np.linalg.norm(v,axis=-1,keepdims=True)+1e-12)
C=np.array([.001,.055,0.]); K=8; KF=5
# —— the scalp under the hair: how far it is from C, by bearing (0 ahead, 90 his left) and height above level
EL=np.array([-62,-50,-30,-20,-10,0,10,20,30,45,60,75,90.]); AZ=np.array([0,20,40,60,80,100,120,140,160,180.])
R_=np.array([[170,159,134,137,109,112,110,108,107,102,96,88,84.5],[150,140,117,104,99,109,106,107,105,101,95,88,84.5],[131,122,105,97,92,94,93.5,95,96,95,92,87,84.5],[118,105,91,84,76,79,82,84,86,88,88,86,84.5],[128,100,84,80,75,74,75,77,80,84,86,85.5,84.5],[132,102,82,79,73,71,73,76,80,84,86,85.5,84.5],[140,106,80,71,68,69,74,80,84,87,87.5,86,84.5],[146,108,85,73,73,74,79,85,89,91,89.5,86.5,84.5],[152,113,91,77,77,79,84,90,94,94,91,87,84.5],[155,115,94,81,82,84,88,93,96,95.5,92,87,84.5]])/1000
from scipy.interpolate import RectBivariateSpline
from scipy.ndimage import gaussian_filter
_az=np.arange(-190,191,5.); GE=np.arange(-60,91,5.); _f=np.where(np.abs(_az)>180,360-np.abs(_az),np.abs(_az)); _t=RectBivariateSpline(AZ,EL,R_,kx=3,ky=3).ev(_f[:,None],GE[None]); 
def _skin():
    import os
    if not os.path.exists('skinrays.npy'):
        from mathutils.bvhtree import BVHTree; from mathutils import Vector; z=np.load('skinmesh2a.npz'); b=BVHTree.FromPolygons(z['V'].tolist(),z['T'].tolist()); o=np.full((len(_az),len(GE)),np.nan)
        for i,a in enumerate(np.radians(_az)):
            for j,e in enumerate(np.radians(GE)): d=np.array([np.sin(a)*np.cos(e),np.sin(e),np.cos(a)*np.cos(e)]); h=b.ray_cast(Vector(C+d*.3),Vector(-d),.3); o[i,j]=np.nan if h[0] is None else .3-h[3]
        np.save('skinrays.npy',o)
    return np.load('skinrays.npy')
_e=GE[None]; _a=np.abs(_f)[:,None]; _k=_skin(); _ok=~np.isnan(_k)&~((_a>58)&(_a<122)&(_e<12)); _t=_t-.0045*S(35,60,_a)*S(135,110,_a)*S(18,38,_e)*S(88,66,_e); _t=np.where(_ok&(np.abs(_k-_t)<.02),_k,_t); _t=gaussian_filter(_t,(.9,.6),mode='nearest'); _R=RectBivariateSpline(_az,GE,_t,kx=3,ky=3)
def bearing(p): q=p-C; r=np.linalg.norm(q,axis=-1); return np.degrees(np.arctan2(q[...,0],q[...,2])),np.degrees(np.arcsin(np.clip(q[...,1]/np.maximum(r,1e-9),-1,1))),r
def scalp(d):
    a,e,_=bearing(C+d); r=_R.ev(a,np.clip(e,-60,90)); return C+unit(d)*r[...,None]
def normal(p):
    d=unit(p-C); u=unit(np.cross(d,np.where(np.abs(d[...,1:2])>.9,[[1.,0,0]],[[0,1.,0]]))); v=np.cross(d,u); e=.02; return unit(np.cross(scalp(d+u*e)-scalp(d-u*e),scalp(d+v*e)-scalp(d-v*e)))
HL=np.array([[0,.0998],[10,.0998],[18,.0988],[30,.0905],[40,.0800],[47,.0680],[55,.0570],[61,.0450],[64,.010],[66,-.004],[73,-.004],[76,.028],[83,.0440],[97,.0440],[103,.022],[109,-.002],[118,-.014],[136,-.024],[150,-.032],[180,-.040]])
def line(az): return np.interp(np.abs(az),HL[:,0],HL[:,1])      # his hairline: hair grows above it
def noise(p,s,seed=0):
    r=np.random.default_rng(seed); o=0
    for k in range(5): d=unit(r.normal(size=3)); o=o+np.sin((p@d)/s*2*np.pi+r.uniform(0,6.28)+1.7*np.sin((p@unit(r.normal(size=3)))/s*3.1+r.uniform(0,6.28)))
    return o/5
def part(z): return .027*S(-.045,.02,z)+.012*S(.02,-.045,z)+.026*S(.055,.092,z)
def comb(c):
    """which way hair lies at a place on the scalp, how long it is and how high it stands"""
    x,y,z=c.T; left=S(-.009,.009,x-part(z)); top=S(.074,.112,y); back=S(-.045,-.085,z)
    sweep=np.stack([-np.ones_like(x),.40*S(.05,.10,z),.30*S(.03,.085,z)-.75*S(.0,-.05,z)],1); fall=np.stack([1+0*x,-.5+0*x,-.25-.5*S(.0,-.05,z)],1); t=sweep*(1-left)[:,None]+fall*left[:,None]
    side=np.stack([0*x,-1+0*x,-.42*S(.055,.0,z)*S(-.09,-.02,z)],1); rear=np.stack([-x*2.5,-1+0*x,0*x],1)
    w=c-np.array([.010,.135,-.050]); crown=np.exp(-(np.linalg.norm(w,axis=1)/.030)**2)[:,None]; whorl=unit(w)+.9*np.cross(unit(w),[0,1.,0])
    d=t*top[:,None]+side*(1-top)[:,None]; d=d*(1-back*S(.13,.09,y))[:,None]+rear*(back*S(.13,.09,y))[:,None]; d=d*(1-crown)+whorl*crown
    L=.012+top*((.040-.012*S(.0,-.07,z))*(1-left)+.022*left); L=L*(1-.35*S(.05,.0,y))+back*.007*S(.02,.07,y); H=.0055+top*(.0225*(1-left)+.0150*left)+.0025*back*S(.03,.08,y)
    L=L*(1-top*(.18*S(.0,-.03,x)+.34*S(-.03,-.062,x))); H=H*(1-.42*S(.040,.068,np.abs(x))*S(.06,.09,y)); burn=S(.030,.0,y)*(z>.01); L=L*(1-.35*burn); H=H*(1-.55*burn); nape=S(.015,-.04,y)*(z<0); L=L*(1-.45*nape); H=H*(1-.6*nape)
    return d,L,H
def grow(roots,rng,seed):
    """walk each hair along the comb over the scalp while it rises to its own height"""
    n=len(roots); az,el,_=bearing(roots); edge=S(0,.010,roots[:,1]-line(az)); d,L,H=comb(roots); locks=rng.integers(0,n,n//9); from scipy.spatial import cKDTree
    own=cKDTree(roots[locks]*[1,1.5,1]).query(roots*[1,1.5,1])[1]; lu=rng.uniform(.35,1,len(locks))[own]; u=np.clip(.45*lu+.55*np.sqrt(rng.uniform(.03,1,n)),.12,1); L=L*(.50+.50*edge)*rng.uniform(.80,1.12,n)*(.9+.2*rng.random(len(locks))[own]); fly=rng.random(n)<.022
    Hs=H*(.35+.65*edge)*u*np.where(fly,1.18,1.); sub=6; m=(K-1)*sub; c=roots.copy(); h=np.zeros(n); P=[roots.copy()]; up=[u*0]; bend=rng.normal(0,.13,n)+rng.normal(0,.20,len(locks))[own]
    for i in range(m):
        s=(i+.5)/m; nn=normal(c); f=comb(c)[0]; f=f-(f*nn).sum(1,keepdims=True)*nn; f=unit(f); a=.24*noise(c+lu[:,None]*.02,.055,seed)+.20*noise(c+lu[:,None]*.05,.020,seed+1)*s+bend*(.4+s)+.0; f=f*np.cos(a)[:,None]+np.cross(nn,f)*np.sin(a)[:,None]
        tau=.20; h1=Hs*(1-np.exp(-(i+1)/m/tau))/(1-np.exp(-1/tau))*(1-np.where(fly,-.10,.30)*((i+1)/m)**2.2); ds=L/m; dh=np.clip(h1-h,-ds*.9,ds*.93); h=h+dh; c=scalp(c+f*np.sqrt(ds**2-dh**2)[:,None]-C)
        if (i+1)%sub==0: P.append(c+normal(c)*h[:,None])
    P=np.stack(P,1); lead=np.array([np.where(own==k)[0][0] if (own==k).any() else 0 for k in range(len(locks))])[own]; s=np.linspace(0,1,K)[None,:,None]; k=.62*s**1.4*np.where(fly,0,1)[:,None,None]; P=P+(P[lead]+(roots-roots[lead])[:,None]*.45-P)*k
    # shade: deep in the hair is dark, by how far below the top of the hair each point is
    f=P.reshape(-1,3); _,_,Hh=comb(scalp(f-C)); hh=np.linalg.norm(f-C,axis=1)-np.linalg.norm(scalp(f-C)-C,axis=1); ao=np.clip(hh/(Hh*.95+.001),0,1).reshape(n,K); return P,ao,rng.random(n)
def head(n,seed=3):
    rng=np.random.default_rng(seed); d=unit(rng.normal(size=(n*60,3))); p=scalp(d); az,el,r=bearing(p); a=r*r/np.abs((normal(p)*d).sum(1)); keep=rng.random(len(p))<a/a.max(); over=p[:,1]-line(az); ear=(np.abs(p[:,2]-.004)<.020)&(p[:,1]<.046)&(p[:,1]>-.035)&(np.abs(az)>76)&(np.abs(az)<112)
    keep&=(over>-.0015+.004*noise(p,.013,9)*(np.abs(az)<62))&(rng.random(len(p))<.16+.84*S(-.003,.0085,over))&~ear; p=p[keep]
    # evenly spread: throw out the most crowded
    from scipy.spatial import cKDTree
    while len(p)>n: dd=cKDTree(p).query(p,2)[0][:,1]; k=max(1,min(len(p)-n,len(p)//12)); p=np.delete(p,np.argsort(dd)[:k],0)
    print('hairs on his head',len(p)); return p
def shell():
    """the scalp itself, a little under where the hair starts: the dark between the hairs"""
    az=np.arange(-180,180,4.); el=np.arange(-58,87,4.); A,E=np.meshgrid(np.radians(az),np.radians(el)); d=np.stack([np.sin(A)*np.cos(E),np.sin(E),np.cos(A)*np.cos(E)],-1).reshape(-1,3); d=np.concatenate([d,[[0,1.,0]]]); V=scalp(d); N=normal(V); m,w=len(el),len(az); over=V[:,1]-line(bearing(V)[0]); V=V-N*(.0006+.0022*S(.012,-.006,over))[:,None]; T=[]
    for i in range(m-1):
        for j in range(w): a,b,c,e=i*w+j,i*w+(j+1)%w,(i+1)*w+j,(i+1)*w+(j+1)%w; T+=[[a,b,c],[b,e,c]]
    T+=[[(m-1)*w+j,(m-1)*w+(j+1)%w,m*w] for j in range(w)]; T=np.array(T); V2,az2=V,np.abs(bearing(V)[0]); hole=(az2>62)&(az2<101)&(V[:,1]<.034)&(V[:,1]>-.03); T=T[((over>.001)|hole)[T].all(1)]; over=np.where(hole,-.02,over); V=np.where(hole[:,None],V-N*.007,V); us,inv=np.unique(T,return_inverse=True); return V[us],N[us],inv.reshape(-1,3),over[us]
def on_skin(rng,nb=3000,nw=480):
    """beard, moustache and brows, rooted where the map has them, lying as the map says"""
    from hairfield import lie; z=np.load('pos.npz'); N=2048; idx=np.full((N,N),-1); idx[z['ys'],z['xs']]=np.arange(len(z['P'])); g=np.load('guides.npz'); dens=np.clip(g['dens'].astype(float),0,1); brow=g['brow'].astype(float)>.02; P=np.full((N,N,3),np.nan); P[z['ys'],z['xs']]=z['P']; Nn=np.zeros((N,N,3)); Nn[z['ys'],z['xs']]=z['N']
    du=(np.roll(P,-3,1)-np.roll(P,3,1))/6; dv=(np.roll(P,-3,0)-np.roll(P,3,0))/6; area=np.linalg.norm(np.cross(du,dv),axis=2); yy,xx=np.mgrid[0:N,0:N]/N; ok=np.isfinite(area)&(area<4e-8)&(yy>.2)
    out=[]
    for want,mask,cap in((nb,(~brow)&(yy>.57),.9),(nw,brow&(yy<.5),1.)):
        w=np.where(ok&mask,np.clip(dens*1.25-.10,0,cap)*np.nan_to_num(area),0).ravel(); pick=rng.choice(N*N,want*5,p=w/w.sum(),replace=False); py,px=pick//N,pick%N; p=P[py,px]
        from scipy.spatial import cKDTree
        while len(p)>want: dd=cKDTree(p).query(p,2)[0][:,1]*np.sqrt(dens[py,px]+.15); k=max(1,min(len(p)-want,len(p)//12)); q=np.argsort(dd)[:k]; p,py,px=[np.delete(x,q,0) for x in(p,py,px)]
        u,v=px/N,py/N; lx,ly=lie(u,v); T=unit(du[py,px]*lx[:,None]+dv[py,px]*ly[:,None]); n=Nn[py,px]; T=unit(T-(T*n).sum(1,keepdims=True)*n); a=rng.normal(0,.30 if want==nb else .16,len(p)); T=T*np.cos(a)[:,None]+np.cross(n,T)*np.sin(a)[:,None]; ax=np.abs(u-.5); d=dens[py,px]
        if want==nb: L=(1.9+1.3*d)+.9*(ax<.15)*(v<.80)*S(.13,.08,ax)+.9*(ax<.10)*(v>.79)*(v<.86); lift=(rng.uniform(26,52,len(p)),rng.uniform(2,20,len(p)))
        else: t=(ax-.045)/.17; L=4.2+3.0*S(0,.35,t)*S(1.25,.7,t); lift=(rng.uniform(16,30,len(p)),rng.uniform(-2,8,len(p)))
        L=L*rng.uniform(.65,1.15,len(p))/1000; q=p.copy(); H=[q]; tw=rng.normal(0,.25,len(p))
        for i in range(KF-1):
            f=(i+.5)/(KF-1); e=np.radians(lift[0]*(1-f)+lift[1]*f); Tt=T*np.cos(tw*f)[:,None]+np.cross(n,T)*np.sin(tw*f)[:,None]; q=q+(Tt*np.cos(e)[:,None]+n*np.sin(e)[:,None])*(L/(KF-1))[:,None]; q=q+n*.35e-3*(i==0)*0; H.append(q)
        out.append((np.stack(H,1),np.stack([u,v],1)))
    return out
def lashes(rng,nu=150,nl=44):
    """rooted along the edges of the lids, fanned out and curled"""
    from eyefit import balls; z=np.load('lids.npz'); X=np.linspace(-15,15,16); sm=np.load('shapes.npz'); from scipy.spatial import cKDTree; V=sm['V']; out=[]; E=balls()
    for k in(0,1):
        c,r=E[k]; side=1 if c[0]>0 else -1; near=np.where(np.linalg.norm(V-c,axis=1)<.03)[0]; tree=cKDTree(V[near])
        for up in(1,0):
            n=nu if up else nl; edge=z['C'][k,0,0 if up else 1]; gap=z['C'][k,0,0]-z['C'][k,0,1]; op=np.where(gap>1.0)[0]; lo,hi=X[op[0]]-.9,X[op[-1]]+.9; s=np.sort(rng.uniform(0,1,n)); x=lo+(hi-lo)*s; o=s if side>0 else 1-s      # o: 0 by the nose, 1 at the outer corner
            x=np.where((o<.10)|(o>(.95 if up else .84)),np.nan,x); keep=~np.isnan(x); x,o=x[keep],o[keep]; m=len(x); y=np.interp(x,X,edge)+(.15 if up else -.15); rr=r*1000+.9; zz=np.sqrt(np.maximum(rr*rr-x*x-y*y,1)); root=c+np.stack([x,y,zz],1)/1000; near_i=near[tree.query(root)[1]]; root=V[near_i]*.35+root*.65; uv=sm['UV'][near_i]
            out_=unit(np.stack([x*.055+side*.10*(o-.25),np.zeros(m),np.ones(m)],1)); L=((3.6+2.4*np.sin(np.clip(o*1.05,0,1)*np.pi*.72)) if up else (1.5+1.0*o))*rng.uniform(.72,1.1,m)/1000; a0,a1=(-24.,58.) if up else (-22.,-62.); q=root.copy(); H=[q]; side_=np.stack([np.ones(m),0*x,0*x],1); fan=rng.normal(0,.10,m)
            clump=np.round(o*(26 if up else 18)); fan=fan-.35*((o*(26 if up else 18))-clump)*.25*side
            for i in range(KF-1): f=(i+.5)/(KF-1); e=np.radians(a0+(a1-a0)*f**1.25); q=q+(out_*np.cos(e)+np.array([0,1.,0])*np.sin(e)+side_*(fan*f)[:,None])*(L/(KF-1))[:,None]; H.append(q)
            out.append((np.stack(H,1),uv,np.full(m,k)))
    return out
def main():
    rng=np.random.default_rng(5); r=head(7000); P,ao,sd=grow(r,rng,40); sv,sn,st,so=shell(); print('length mm',np.percentile(np.linalg.norm(np.diff(P,axis=1),axis=2).sum(1)*1000,[5,50,95]).round(1))
    o=rng.permutation(len(P)); P,ao,sd=P[o],ao[o],sd[o]; eg=S(-.002,.013,P[:,0,1]-line(bearing(P[:,0])[0]))
    (B,Bu),(W,Wu)=on_skin(rng); la=lashes(rng); F=np.concatenate([B,W]+[l[0] for l in la]); U=np.concatenate([Bu,Wu]+[l[1] for l in la]); kind=np.concatenate([np.zeros(len(B)),np.ones(len(W))]+[2+l[2] for l in la]).astype(int)      # 0 beard, 1 brow, 2 his left lashes, 3 his right
    print('beard',len(B),'brows',len(W),'lashes',[len(l[0]) for l in la]); np.savez('strands.npz',P=P,ao=ao,seed=sd,edge=eg,sV=sv,sN=sn,sT=st,sO=so,F=F,FU=U,FK=kind,count=np.array([len(B),len(W),sum(len(l[0]) for l in la)]))
def pack(P):
    """points as steps from root to tip, in hundredths of a millimetre"""
    z=np.load('strands.npz')
    for n,H in(('hair',z['P']),('face',z['F'])):
        o=np.lexsort((np.round(H[:,0,2],2),np.round(H[:,0,1],2))) if n=='hair' and False else np.arange(len(H)); P.add(n+'Root',H[:,0],'i16',2e5); d=np.diff(np.round(H*(1e5 if n=='hair' else 2e5)),axis=1); P.add(n+'Step',d.reshape(len(H),-1),'i16'); P.meta[n]={'k':1e-5 if n=='hair' else 5e-6,'points':int(H.shape[1])}
    P.add('hairAo',z['ao']*255,'u8'); P.add('hairSeed',z['seed']*255,'u8'); P.add('hairEdge',z['edge']*255,'u8'); P.add('faceUv',z['FU'],'u16',65535); P.add('faceKind',z['FK'],'u8'); P.meta['faceCount']=[int(x) for x in z['count']]
    P.add('capPos',z['sV'],'i16',2e5); P.add('capNor',z['sN'],'i8',127); P.add('capTri',z['sT'],'u16',None,True); P.add('capOver',np.clip(z['sO']*1e4,-127,127),'i8')
if __name__=='__main__': main()
