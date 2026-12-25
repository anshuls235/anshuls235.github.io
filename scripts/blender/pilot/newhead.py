"""The finished head: lids fitted to the bust's eyes, one finer mesh laid on its skin, and the shapes that let it smile and blink."""
import bpy, numpy as np, pickle, scan, cv2, math
from mathutils import Vector
import scipy.sparse as sp, scipy.sparse.linalg as sl
from scipy.spatial import cKDTree
from wrap import vnormals,S,LID,tris,marks2d
import p2, hmass, prev
def opening(P,fs,c,r,xs,zc,mid):
    """per column: where the upper and the lower lid end, seen from the front"""
    bv=scan.tree(P,fs); u=np.full(len(xs),np.nan); l=u.copy(); zz=np.arange(-.0125,.0125,.00025)
    for i,x in enumerate(xs):
        dx=x-c[0]; o=[]
        for z in zc[i]+zz:
            h=bv.ray_cast(Vector((x,c[1]-.06,z)),Vector((0,1,0))); y=h[0].y if h[0] is not None else 9; q=r*r-dx*dx-(z-c[2])**2; ye=c[1]-math.sqrt(q) if q>0 else 9; o.append(ye<y)
        o=np.array(o)
        if o.any(): u[i]=(zc[i]+zz)[o].max()+.000125; l[i]=(zc[i]+zz)[o].min()-.000125
    return u,l
def main():
    H=pickle.load(open('H0.pkl','rb')); z=np.load('wrap.npz'); Q=z['Q'].copy(); al=np.load('align.npz'); to=lambda p:al['k']*np.asarray(p)@al['R'].T+al['t']; lm=np.load('v_f_lm.npy')[:,:2]
    fs=[f for f,x in zip(H['fs'],H['g']) if x=='body' and Q[f][:,2].min()>.60 and np.abs(Q[f][:,0]).max()<.125]; T=tris(fs); near=lambda c:T[(np.abs(Q[T].mean(1)-c)<[.035,.05,.03]).all(1)]
    s0=np.load('fit.npz'); EY=[]; info={}; blink={}
    from mh import expression_deltas; import base; ex=expression_deltas(base.SPEC,['eye-left-closure','eye-right-closure'])
    dv={}; 
    import sculpt
    H2=dict(H); H2['Q']=Q; X0=s0['X']; 
    from scipy.interpolate import RBFInterpolator
    idx=list(s0['idx']); P0=H['P'][:13380]; FT=tris([f for f,x in zip(H['fs'],H['g']) if x=='body' and tuple(f) not in H['lining']]); bv=scan.tree(P0,FT)
    def mkb(Q,i):
        if i not in idx: return None
        h=bv.find_nearest(Vector(X0[idx.index(i)])); t=FT[h[2]]; return scan.bary(np.array(h[0])[None],*[P0[j][None] for j in t])[0]@Q[t]
    mk=lambda i:mkb(Q,i)
    for sx in(1,-1):
        up,lo=LID[sx]; U=to(marks2d(lm[up],'f',2)); Lo=to(marks2d(lm[lo],'f',2)); a,b=U[0],U[-1]; x0,x1=sorted((a[0],b[0])); o=np.argsort(U[:,0]); U=U[o]; o=np.argsort(Lo[:,0]); Lo=Lo[o]
        fu=lambda x:np.interp(x,U[:,0],U[:,2])-.0011*np.sin(np.pi*np.clip((x-x0)/(x1-x0),0,1)); fl=lambda x:np.interp(x,Lo[:,0],Lo[:,2]); print('eye',sx,'width mm',(x1-x0)*1000,'open mm',((fu(x0/2+x1/2)-fl(x0/2+x1/2))*1000).round(2),'y',U[:,1].min().round(4),U[:,1].max().round(4))
        # the lids themselves are the rig's clean ones, set to the width, height, slant and depth of the bust's eye, round an eyeball of matching size
        QB=H['Q']; c0,r0=[e for e in p2.eyes(H,QB) if np.sign(e[0][0])==sx][0]; ca=[mkb(QB,i) for i in((263,362) if sx>0 else (33,133))]; bx0,bx1=sorted((ca[0][0],ca[1][0])); bz=lambda x:np.interp(x,*zip(*sorted((q[0],q[2]) for q in ca))); tz=lambda x:np.interp(x,*zip(*sorted((q[0],q[2]) for q in(a,b))))
        nb=lambda P_,c_:T[(np.abs(P_[T].mean(1)-c_)<[.035,.05,.03]).all(1)]; xb=np.linspace(bx0+.0006,bx1-.0006,45); ub,lb=opening(QB,nb(QB,c0),c0,r0,xb,bz(xb),None); k_=slice(15,30); hb=np.nanmean((ub-lb)[k_]); xs=np.linspace(x0+.0006,x1-.0006,45); hs=np.mean((fu(xs)-fl(xs))[k_]); kx=(x1-x0)/(bx1-bx0); kz=hs/hb; cb=np.nanmean((ub+lb)[k_]/2-bz(xb[k_])); ct=np.mean((fu(xs)+fl(xs))[k_]/2-tz(xs[k_])); r=r0*min(1.04,max(.98,kx)); dy=np.mean([a[1]-ca[0][1],b[1]-ca[1][1]]); print('eye scale',kx.round(3),kz.round(3),'depth shift mm',(dy*1000).round(2),'centres',cb*1000,ct*1000)
        xm,bm=(x0+x1)/2,(bx0+bx1)/2; c=np.array([xm+sx*.0009,c0[1]+dy+.0006,np.mean((fu(xs)+fl(xs))[k_])/2+.0012])
        p=QB[:13380]; e2=np.hypot((p[:,0]-bm)/.0195,(p[:,2]-bz(bm))/.0135); ids=np.where((e2<2.0)&(p[:,1]<c0[1]+.006)&(p[:,1]>c0[1]-.04)&(H['P'][:13380,2]>.6))[0]; p=p[ids]; d0=np.linalg.norm(p-c0,axis=1)
        def eyemap(p):
            d0=np.linalg.norm(p-c0,axis=1); z0=p[:,2]-bz(p[:,0])-cb; kk=np.where(np.abs(z0)<.007,kz,1+(kz-1)*.007/np.maximum(np.abs(z0),1e-6)); n_=np.stack([xm+(p[:,0]-bm)*kx,p[:,1]+dy,tz(np.clip(xm+(p[:,0]-bm)*kx,x0,x1))+ct+z0*kk],1)
            q_=(r+(d0-r0))**2-(n_[:,0]-c[0])**2-(n_[:,2]-c[2])**2; ys=c[1]-np.sqrt(np.maximum(q_,1e-9)); w=S(1.34,1.08,d0/r0)*(q_>(.3*r)**2)*(p[:,1]<c0[1]-.25*r0); n_[:,1]=n_[:,1]*(1-w)+ys*w; return n_
        n_=eyemap(p); ei,ev=ex['eye-left-closure' if sx>0 else 'eye-right-closure']; dc=np.zeros((13380,3)); k=ei<13380; dc[ei[k]]=base.bl(ev[k]); nc=eyemap(p+dc[ids])
        et=np.hypot((n_[:,0]-xm)/.0195,(n_[:,2]-tz(xm)-ct)/.0135); m=S(1.55,1.02,et)[:,None]; Q[ids]=Q[ids]*(1-m)+n_*m; bd=np.zeros((13380,3)); bd[ids]=(nc-n_)*m; blink[sx]=bd; P=Q; mid=lambda x:(fu(x)+fl(x))/2; ids=np.unique(near(c)); ids=ids[P[ids,1]<c[1]+.004]
        for it in range(4):
            u,l=opening(P,near(c),c,r,xs,mid(xs),None); ok=~np.isnan(u); u=np.where(ok,u,mid(xs)); l=np.where(ok,l,mid(xs)); f3=lambda v:np.convolve(np.pad(v,3,'edge'),np.ones(7)/7,'valid'); eu,el=f3(fu(xs)-u),f3(fl(xs)-l); wn=np.sin(np.pi*np.linspace(0,1,45))**.8; eu,el=eu*wn,el*wn
            if it in(0,3): print('lid miss mm',(np.abs(eu).mean()*1000).round(2),(np.abs(el).mean()*1000).round(2))
            if it==3: break
            p=P[ids]; X=np.clip(p[:,0],xs[0],xs[-1]); out=np.maximum(0,np.maximum(xs[0]-p[:,0],p[:,0]-xs[-1])); g=S(.005,0,out); du,dl=np.interp(X,xs,eu),np.interp(X,xs,el); zu,zl=np.interp(X,xs,u),np.interp(X,xs,l)
            f=np.where(p[:,2]>=zu,du*S(.0085,.0,p[:,2]-zu),np.where(p[:,2]<=zl,dl*S(.0075,.0,zl-p[:,2]),dl+(du-dl)*np.clip((p[:,2]-zl)/np.maximum(zu-zl,1e-5),0,1))); P[ids,2]+=.6*f*g*S(.004,-.008,p[:,1]-c[1])
        EY.append((c,r)); info[sx]=dict(x0=x0,x1=x1,U=U,L=Lo)
    # ——— one finer mesh: every face in four, the new points on the curve through the old ones
    sculpt.marks=lambda H_:mk; smile=sculpt.calm(H2)*.80
    # both corners end level: the bust's mouth leans a little, and a smile makes that lean show
    ci=[int(np.argmin(np.linalg.norm(H2['Q'][:13380]-mk(k),axis=1))) for k in(61,291)]; at_=[H2['Q'][i]+smile[i] for i in ci]; gap_=at_[0][2]-at_[1][2]; print('corners apart mm: rest',((mk(61)-mk(291))[2]*1000).round(2),'smile',(gap_*1000).round(2),'x',at_[0][0].round(4),at_[1][0].round(4))
    for i,sg in zip(ci,(-1,1)): q_=H2['Q'][:13380]-H2['Q'][i]; smile[:13380,2]+=sg*.38*gap_*np.exp(-(q_[:,0]/.016)**2-(q_[:,1]/.03)**2-(q_[:,2]/.013)**2)
    # his own mouth is a little uneven; the smile lifts it as it is
    n=13380; F=[tuple(map(int,f)) for f in fs]; prev.ears_from(H)
    # leave out what cannot be seen: the inside of the mouth and nose, and what the bust's own piece covers (the skull under the hair, the ears)
    W=z['W']; pc=np.load('piece0.npz'); P,K=pc['P'],pc['K']; edge=cKDTree(P[~K]); tp=cKDTree(P); used=np.unique(np.concatenate([list(f) for f in F])); dp,ip=tp.query(Q[:n]); deep=np.zeros(n,bool); deep[used]=(edge.query(P[ip[used]])[0]>np.where((np.abs(Q[used,0])>.045)&(Q[used,1]>-.045)&(Q[used,2]<.765),.0180,.0082))&(dp[used]<.030)&((dp[used]<.012)|(Q[used,2]>.80)|(np.abs(Q[used,0])>.06))
    TT=tris(F); par=np.repeat(np.arange(len(F)),[len(f)-2 for f in F]); order=np.concatenate([[0],np.cumsum([len(f)-2 for f in F])]); bq=scan.tree(Q,TT); N=vnormals(Q,TT); cov=np.zeros(len(F),bool); eyc=np.array([c for c,_ in EY])
    hid=z['hid']; cov=np.array([sum(hid[i] for i in f)>=len(f)-1 for f in F])
    drop=np.array([all(deep[i] for i in f) or f in H['lining'] or f in prev.EAR['f'] for f in F]); print('faces',len(F),'covered by the bust piece or lining',drop.sum(),'inside nose and lips',(cov&~drop).sum())
    F=[f for f,d,c_ in zip(F,drop,cov) if not d and not c_]; F=big(F)
    # four faces from each one, on the smooth surface through them
    ids=sorted({i for f in F for i in f}); at={i:k for k,i in enumerate(ids)}; nv=len(ids); G=[[at[i] for i in f] for f in F]; em={}; 
    for j,f in enumerate(G):
        for a_,b_ in zip(f,f[1:]+f[:1]): em.setdefault((min(a_,b_),max(a_,b_)),[]).append(j)
    E=list(em); ei={e:k for k,e in enumerate(E)}; nf=len(G); ne=len(E); M=sp.lil_matrix((nv+ne+nf,nv)); L=sp.lil_matrix((nv+ne+nf,nv))
    for j,f in enumerate(G):
        for i in f: M[nv+ne+j,i]=1/len(f); L[nv+ne+j,i]=1/len(f)
    val=np.zeros(nv,int); bnd=[[] for _ in range(nv)]; fv=[[] for _ in range(nv)]; ve=[[] for _ in range(nv)]
    for j,f in enumerate(G):
        for i in f: fv[i].append(j)
    for k,(a_,b_) in enumerate(E):
        L[nv+k,a_]=L[nv+k,b_]=.5; ve[a_].append(b_); ve[b_].append(a_); js=em[(a_,b_)]
        if len(js)!=2: M[nv+k,a_]=M[nv+k,b_]=.5; bnd[a_].append(b_); bnd[b_].append(a_)
        else:
            M[nv+k,a_]=M[nv+k,b_]=.25
            for j in js:
                for i in G[j]: M[nv+k,i]+=.25/len(G[j])
    for i in range(nv):
        L[i,i]=1
        if bnd[i]:
            M[i,i]=1 if len(bnd[i])!=2 else .75
            if len(bnd[i])==2:
                for b_ in bnd[i]: M[i,b_]+=.125
        else:
            m_=len(fv[i]); M[i,i]+=(m_-3)/m_+1/m_
            for j in fv[i]:
                for q in G[j]: M[i,q]+=1/m_/m_/len(G[j])
            for b_ in ve[i]: M[i,b_]+=1/m_/len(ve[i])
    M=M.tocsr(); L=L.tocsr(); q0=Q[ids]; V=M@q0; NF=[]; pf=[]
    for j,f in enumerate(G):
        m_=len(f)
        for t in range(m_): a_,p_,x_=f[t],f[t-1],f[(t+1)%m_]; NF.append([a_,nv+ei[(min(a_,x_),max(a_,x_))],nv+ne+j,nv+ei[(min(a_,p_),max(a_,p_))]]); pf.append(j)
    NF=np.array(NF); NT=np.concatenate([NF[:,[0,1,2]],NF[:,[0,2,3]]])
    # lay the new points on the bust's skin, away from the lids and the line of the lips
    bw=scan.tree(W,z['F']); vn=vnormals(V,NT); mc=np.array([mk(i) for i in(78,191,80,81,82,13,312,311,310,415,308) if mk(i) is not None]); mx=np.linspace(mc[:,0].min(),mc[:,0].max(),50); o=np.argsort(mc[:,0]); mz=np.interp(mx,mc[o,0],mc[o,2]); mr=np.sqrt(((V[:,0,None]-mx)**2+(V[:,2,None]-mz)**2).min(1)); mr=np.where(V[:,1]<-.1,mr,9)
    er=np.min([np.hypot((V[:,0]-i['x0']/2-i['x1']/2)/.0195,(V[:,2]-(i['U'][:,2].max()+i['L'][:,2].min())/2)/.0135) for i in info.values()],0); er=np.where(V[:,1]<-.07,er,9); wt=S(1.5,2.0,er)*S(.0015,.006,mr)*S(.640,.665,V[:,2]); mv=np.zeros_like(V); ok=np.zeros(len(V),bool)
    for i in np.where(wt>0)[0]:
        best=None
        for sg in(1,-1):
            h=bw.ray_cast(Vector(V[i]),Vector(vn[i]*sg),.0025)
            if h[0] is not None and np.dot(h[1],vn[i])>.5 and (best is None or h[3]<best[1]): best=(np.array(h[0]),h[3])
        if best: mv[i]=best[0]-V[i]; ok[i]=True
    A,d=hmass.adj(NT,len(V)); mv*=wt[:,None]
    for _ in range(2): mv=.5*mv+.5*(A@mv)/d[:,None]
    V=V+mv; print('fine points',len(V),'faces',len(NF),'laid on',ok.sum(),'mean mm',(np.linalg.norm(mv[ok],axis=1).mean()*1000).round(3))
    # tidy: the beard is trimmed even, its lumps ironed out
    Vb=V.copy()      # the colours are read before the trim, while the face still lies on the bust
    # the trim, after his own photos: the beard comes in to the jaw those photos gave, most along the jaw's corner and under it
    vn=vnormals(V,NT); old=M@H['Q'][ids]; x_=np.abs(V[:,0]); zone=S(.752,.722,V[:,2])*S(-.015,-.045,V[:,1])*S(.640,.660,V[:,2])*S(.016,.034,x_+.9*S(.690,.672,V[:,2])*.03); cut=np.clip(((V-old)*vn).sum(1),0,.0075)*.80; cut=np.maximum(cut,.0024)*zone
    for _ in range(14): cut=.5*cut+.5*(A@cut)/d
    print('trimmed mm',(cut.max()*1000).round(1)); V=V-vn*cut[:,None]; k_=(S(.0,.0012,cut)*.5)[:,None]; q=V.copy()
    for _ in range(8): q=q+k_*((A@q)/d[:,None]-q)
    V=q
    # under the rim of the still piece the face gives way, so the two never fight
    under=edge.query(V-0*vn)[0]; near=tp.query(V)[0]; vn=vnormals(V,NT); V=V-vn*((.0028*S(.0045,.0085,under)+.0045*S(.0090,.0140,under))*S(.012,.006,near)+.0055*S(.0012,.0055,cKDTree(P[~pc['h']]).query(V)[0])*S(-.060,-.045,V[:,1]))[:,None]
    UPs=L@H['Q0'][ids]; uv=[]; 
    for j,f in zip(pf,NF): uv.append(prev.headuv(UPs[f],None))
    # sew the lips: each point of one inner edge meets its opposite, in rest and in the smile, and a dark fold closes what is left
    from busthead import boundary
    dS,bl_L,bl_R=M@smile[ids],(M@blink[1][ids])*1.17,(M@blink[-1][ids])*1.17; dS=dS+.13*(bl_L+bl_R); sew=[]
    for l in boundary([tuple(f) for f in NF]):
        q=V[l]; c=q.mean(0)
        if c[1]>-.10 or abs(c[0])>.035 or not .69<c[2]<.727 or np.ptp(q[:,0])<.03: continue
        l=np.array(l); i0,i1=q[:,0].argmin(),q[:,0].argmax(); n_=len(l); a_=[l[(i0+k)%n_] for k in range((i1-i0)%n_+1)]; b_=[l[(i0-k)%n_] for k in range((i0-i1)%n_+1)]
        if V[a_][:,2].mean()<V[b_][:,2].mean(): a_,b_=b_,a_
        P1,P2=V[a_].copy(),V[b_].copy(); g=lambda P_,X_,x:np.stack([np.interp(x,X_[:,0],P_[:,k]) for k in range(3)],1); o1,o2=np.argsort(P1[:,0]),np.argsort(P2[:,0]); m1,m2=g(P2[o2],P2[o2],P1[:,0]),g(P1[o1],P1[o1],P2[:,0]); d1,d2=dS[a_].copy(),dS[b_].copy(); e1,e2=g(d2[o2],P2[o2],P1[:,0]),g(d1[o1],P1[o1],P2[:,0]); print('lips sewn',len(a_),len(b_),'gap mm',(np.abs(P1[:,2]-m1[:,2]).mean()*1000).round(2),'smile parted them by',(np.abs(d1-e1).max()*1000).round(2))
        V[a_]=(P1+m1)/2+[0,0,.00005]; V[b_]=(P2+m2)/2-[0,0,.00005]; dS[a_]=(d1+e1)/2; dS[b_]=(d2+e2)/2
        i=j=0
        while i<len(a_)-1 or j<len(b_)-1:
            if j==len(b_)-1 or (i<len(a_)-1 and V[a_[i+1]][0]<=V[b_[j+1]][0]): t_=(a_[i],a_[i+1],b_[j]); i+=1
            else: t_=(a_[i],b_[j+1],b_[j]); j+=1
            if len(set(t_))==3: sew.append(t_)
    np.savez('sew.npz',T=np.array(sew),ids=np.unique(np.array(sew)))
    np.savez('newhead.npz',V=V,Vb=Vb,F=NF,UV=np.array(uv),smile=dS,blinkL=bl_L,blinkR=bl_R,ids=np.array(ids),Ld=L.data,Li=L.indices,Lp=L.indptr,Ls=L.shape,eyes=np.array([[*c,r] for c,r in EY]),Q=Q)
    np.savez('lids.npz',Q=Q,eyes=np.array([[*c,r] for c,r in EY]))
def big(F):
    """the largest connected sheet of faces"""
    from scipy.sparse.csgraph import connected_components
    n=max(max(f) for f in F)+1; r=[];c=[]
    for f in F:
        for a,b in zip(f,f[1:]+f[:1]): r.append(a); c.append(b)
    l=connected_components(sp.coo_matrix((np.ones(len(r)),(r,c)),shape=(n,n)),directed=False)[1]; g=np.array([l[f[0]] for f in F]); k=np.bincount(g).argmax(); print('loose bits dropped',(g!=k).sum()); return [f for f,x in zip(F,g) if x==k]
main()
