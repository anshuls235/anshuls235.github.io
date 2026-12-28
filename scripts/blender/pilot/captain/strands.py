"""Every hair the captain has, as guide hairs: his cut (short sides, a side parting on his left, the top swept across to his right), beard, moustache, brows and lashes. The page grows more hairs round each guide. Metres round the head bone: x to his left, y up, z ahead."""
import bpy
import sys
import numpy as np
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
unit=lambda v:v/(np.linalg.norm(v,axis=-1,keepdims=True)+1e-12)
K=8; KF=5
from skull import C,find,skin,net
def bearing(p): return find(p)
def scalp(d): a,u,_=find(C+d); return skin(a,u)      # d: a place near the head, from C
def normal(p):
    d=p-C; u=unit(np.cross(unit(d),np.where(np.abs(unit(d)[...,1:2])>.9,[[1.,0,0]],[[0,1.,0]]))); v=np.cross(unit(d),u); e=.0018; return unit(np.cross(scalp(d+u*e)-scalp(d-u*e),scalp(d+v*e)-scalp(d-v*e)))
HL=np.array([[0,.0998],[10,.0998],[18,.0988],[27,.0940],[34,.0920],[45,.0905],[58,.0890],[75,.0865],[92,.0845],[110,.0795],[130,.0725],[150,.0645],[180,.0580]])
def line(az): return np.interp(np.abs(az),HL[:,0],HL[:,1])      # where the long hair of the top begins: his hairline in front, the end of the fade at the sides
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
    L=L*(1-top*(.18*S(.0,-.03,x)+.34*S(-.03,-.062,x))); H=H*(1-.42*S(.040,.068,np.abs(x))*S(.06,.09,y)); burn=S(.030,.0,y)*(z>.01); L=L*(1-.35*burn); H=H*(1-.55*burn); az=bearing(c)[0]; e=y-line(az); sd=S(28,40,np.abs(az)); L=L*(1-sd)+np.minimum(L,.0065+.46*np.maximum(e+.004,0))*sd; H=H*(1-sd)+np.minimum(H,.0016+.17*np.maximum(e+.004,0))*sd      # cut shorter and closer toward the fade
    return d,L,H
def grow(roots,rng,seed):
    """walk each hair along the comb over the scalp while it rises to its own height"""
    n=len(roots); az,el,_=bearing(roots); edge=S(0,.010,roots[:,1]-line(az)); d,L,H=comb(roots); locks=rng.integers(0,n,n//9); from scipy.spatial import cKDTree
    own=cKDTree(roots[locks]*[1,1.5,1]).query(roots*[1,1.5,1])[1]; lu=rng.uniform(.35,1,len(locks))[own]; u=np.clip(.45*lu+.55*np.sqrt(rng.uniform(.03,1,n)),.12,1); L=L*(.50+.50*edge)*rng.uniform(.80,1.12,n)*(.9+.2*rng.random(len(locks))[own]); fly=rng.random(n)<.022
    Hs=H*(.35+.65*edge)*u*np.where(fly,1.18,1.); sub=6; m=(K-1)*sub; c=roots.copy(); h=np.zeros(n); P=[roots.copy()]; up=[u*0]; bend=rng.normal(0,.13,n)+rng.normal(0,.20,len(locks))[own]
    for i in range(m):
        s=(i+.5)/m; nn=normal(c); f=comb(c)[0]; f=f-(f*nn).sum(1,keepdims=True)*nn; f=unit(f); a=.24*noise(c+lu[:,None]*.02,.055,seed)+.20*noise(c+lu[:,None]*.05,.020,seed+1)*s+bend*(.4+s)+.0; f=f*np.cos(a)[:,None]+np.cross(nn,f)*np.sin(a)[:,None]
        tau=.20; h1=Hs*(1-np.exp(-(i+1)/m/tau))/(1-np.exp(-1/tau))*(1-np.where(fly,-.10,.30)*((i+1)/m)**2.2); ds=L/m; az_,_,_=bearing(c); sd=S(28,42,np.abs(az_)); ov=c[:,1]-line(az_); top_=.0014+.155*np.maximum(ov+.004,0)+.0022*u; h1=np.where(fly,h1,h1*(1-sd)+np.minimum(h1,top_)*sd); dh=np.clip(h1-h,-ds*.9,ds*.93); h=h+dh; c=scalp(c+f*np.sqrt(ds**2-dh**2)[:,None]-C)
        if (i+1)%sub==0: P.append(c+normal(c)*h[:,None])
    P=np.stack(P,1); lead=np.array([np.where(own==k)[0][0] if (own==k).any() else 0 for k in range(len(locks))])[own]; s=np.linspace(0,1,K)[None,:,None]; k=.62*s**1.4*np.where(fly,0,1)[:,None,None]; P=P+(P[lead]+(roots-roots[lead])[:,None]*.45-P)*k
    # shade: deep in the hair is dark, by how far below the top of the hair each point is
    f=P.reshape(-1,3); _,_,Hh=comb(scalp(f-C)); hh=np.linalg.norm(f-C,axis=1)-np.linalg.norm(scalp(f-C)-C,axis=1); ao=np.clip(hh/(Hh*.95+.001),0,1).reshape(n,K); return P,ao,rng.random(n)
def head(n,seed=3):
    rng=np.random.default_rng(seed); _,_,q,t=net(); q=q.reshape(-1,3); w=np.linalg.norm(np.cross(q[t[:,1]]-q[t[:,0]],q[t[:,2]]-q[t[:,0]]),axis=1); i=rng.choice(len(t),n*12,p=w/w.sum()); b=rng.dirichlet([1,1,1],n*12); p=scalp((q[t[i]]*b[...,None]).sum(1)-C); az,el,r=bearing(p); keep=np.ones(len(p),bool); over=p[:,1]-line(az); ear=np.zeros(len(p),bool)
    side=S(30,42,np.abs(az)); keep&=(over>-.0015+.004*noise(p,.013,9)*(1-side)-.007*side)&(rng.random(len(p))<(.16+.84*S(-.003,.0085,over))*(1-side)+S(-.007,.012,over)*side)&~ear; p=p[keep]
    # evenly spread: throw out the most crowded
    from scipy.spatial import cKDTree
    while len(p)>n: dd=cKDTree(p).query(p,2)[0][:,1]; k=max(1,min(len(p)-n,len(p)//12)); p=np.delete(p,np.argsort(dd)[:k],0)
    print('hairs on his head',len(p)); return p
def shell():
    """the scalp itself under the long hair, a little below where it starts: the dark between the hairs"""
    A,U,P,T=net(); n,m=A.shape; k=np.arange(0,m); I=np.arange(n*m).reshape(n,m); V=P.reshape(-1,3); N=normal(V+1e-7); N[~np.isfinite(N).all(1)]=[0,1,0]; over=V[:,1]-line(bearing(V)[0]); V=V-N*(.0006+.0022*S(.012,-.004,over))[:,None]; T=T[(over>-.0035)[T].all(1)]; us,inv=np.unique(T,return_inverse=True); return V[us],N[us],inv.reshape(-1,3),over[us]
def on_skin(rng,nb=7400,nw=480):
    """beard, moustache, brows and the short hair of the fade, rooted where the maps have them, lying as they say"""
    from hairfield import lie; import trim; from band import RECT; z=np.load('pos.npz'); N=2048; idx=np.full((N,N),-1); idx[z['ys'],z['xs']]=np.arange(len(z['P'])); g=np.load('guides.npz'); dens=np.clip(g['dens'].astype(float),0,1); brow=g['brow'].astype(float)>.02; P=np.full((N,N,3),np.nan); P[z['ys'],z['xs']]=z['P']; Nn=np.zeros((N,N,3)); Nn[z['ys'],z['xs']]=z['N']
    du=(np.roll(P,-3,1)-np.roll(P,3,1))/6; dv=(np.roll(P,-3,0)-np.roll(P,3,0))/6; area=np.linalg.norm(np.cross(du,dv),axis=2); yy,xx=np.mgrid[0:N,0:N]/N; rect=(yy<.2)&(xx>RECT[0]); ok=np.isfinite(area)&(area<np.where(rect,4e-6,4e-8*4))&((yy>.2)|rect)
    dens=dens*(1-.9*S(.092,.102,np.nan_to_num(P[...,1]))*(yy<.3))
    out=[]
    for want,mask,cap in((nb,(~brow)&((yy>.57)|(np.abs(np.nan_to_num(P[...,0]))>.040)),.95),(nw,brow&(yy<.5)&~rect,.72)):
        w=np.where(ok&mask,np.clip(dens*1.25-.10,0,cap)*np.nan_to_num(area),0).ravel(); pick=rng.choice(N*N,want*5,p=w/w.sum()); py,px=pick//N,pick%N; j=rng.random((len(pick),2))-.5; p=P[py,px]+du[py,px]*j[:,:1]+dv[py,px]*j[:,1:]
        from scipy.spatial import cKDTree
        while len(p)>want: dd=cKDTree(p).query(p,2)[0][:,1]*np.sqrt(dens[py,px]+.15); k=max(1,min(len(p)-want,len(p)//12)); q=np.argsort(dd)[:k]; p,py,px=[np.delete(x,q,0) for x in(p,py,px)]
        u,v=px/N,py/N; lx,ly=lie(u,v); T=unit(du[py,px]*lx[:,None]+dv[py,px]*ly[:,None]); n=Nn[py,px]; ax=np.abs(u-.5); d=dens[py,px]
        if want==nb:      # at the sides the chart knows the way
            az=bearing(p)[0]; Y=p[:,1]*1000; ks=np.maximum(S(20,30,np.abs(az)),v<.2)[:,None]; ra=np.radians(np.abs(az)); sd=np.where(az>0,1,-1); bk=np.stack([sd*np.cos(ra),0*ra,-np.sin(ra)],1); dn=np.array([[0,-1.,0]]); bk=unit(bk-(bk*n).sum(1,keepdims=True)*n); dn=unit(dn-(dn*n).sum(1,keepdims=True)*n); T=unit(T*(1-ks)+unit(bk*trim.at(2,az,Y)[:,None]+dn*trim.at(3,az,Y)[:,None])*ks)
        T=unit(T-(T*n).sum(1,keepdims=True)*n); a=rng.normal(0,.26 if want==nb else .16,len(p)); T=T*np.cos(a)[:,None]+np.cross(n,T)*np.sin(a)[:,None]
        if want==nb: L=(1.9+1.3*d)+.9*(ax<.15)*(v<.80)*S(.13,.08,ax)+.9*(ax<.10)*(v>.79)*(v<.86); L=L*(1-ks[:,0])+trim.at(1,az,Y)*ks[:,0]*1.05; up=S(20,55,Y)*ks[:,0]; lift=(rng.uniform(26,50,len(p))-6*up,rng.uniform(2,20,len(p))+4*up)
        else: t=(ax-.045)/.17; L=2.9+3.4*S(0,.40,t)*S(1.25,.7,t); lift=(rng.uniform(20,40,len(p)),rng.uniform(0,12,len(p)))
        L=L*rng.uniform(.65,1.15,len(p))/1000; q=p.copy(); H=[q]; tw=rng.normal(0,.25,len(p))
        for i in range(KF-1):
            f=(i+.5)/(KF-1); e=np.radians(lift[0]*(1-f)+lift[1]*f); Tt=T*np.cos(tw*f)[:,None]+np.cross(n,T)*np.sin(tw*f)[:,None]; q=q+(Tt*np.cos(e)[:,None]+n*np.sin(e)[:,None])*(L/(KF-1))[:,None]; H.append(q)
        out.append((np.stack(H,1),np.stack([u,v],1)))
    return out
def lashes(rng,nu=190,nl=44):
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
    from tune import bend,turned; z=dict(np.load('strands.npz')); z['sN']=turned(z['sV'],z['sN']); z['P'],z['F'],z['sV']=bend(z['P']),bend(z['F']),bend(z['sV'])
    for n,H in(('hair',z['P']),('face',z['F'])):
        o=np.lexsort((np.round(H[:,0,2],2),np.round(H[:,0,1],2))) if n=='hair' and False else np.arange(len(H)); P.add(n+'Root',H[:,0],'i16',2e5); d=np.diff(np.round(H*(1e5 if n=='hair' else 2e5)),axis=1); P.add(n+'Step',d.reshape(len(H),-1),'i16'); P.meta[n]={'k':1e-5 if n=='hair' else 5e-6,'points':int(H.shape[1])}
    P.add('hairAo',z['ao']*255,'u8'); P.add('hairSeed',z['seed']*255,'u8'); P.add('hairEdge',z['edge']*255,'u8'); P.add('faceUv',z['FU'],'u16',65535); P.add('faceKind',z['FK'],'u8'); P.meta['faceCount']=[int(x) for x in z['count']]
    P.add('capPos',z['sV'],'i16',2e5); P.add('capNor',z['sN'],'i8',127); P.add('capTri',z['sT'],'u16',None,True); P.add('capOver',np.clip(z['sO']*1e4,-127,127),'i8')
if __name__=='__main__': main()
