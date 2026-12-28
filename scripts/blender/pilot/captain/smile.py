"""How his face moves when he laughs: 468 landmarks in a photo of his smile against the straight-faced one, both turned back to the head's own frame, and the difference spread over the skin. The upper and lower lip are kept apart, so the mouth opens. Leaves smile_fit.npz (moves in mm)."""
from where import PRIVATE
import numpy as np
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
RIGID=[33,133,362,263,168,6,197,195,5,4,1,10,109,338,67,297,127,356,234,454,162,389,21,251,54,284,103,332,93,323,8,9,151]
UP=[61,185,40,39,37,0,267,269,270,409,291,78,191,80,81,82,13,312,311,310,415,308]; LOW=[146,91,181,84,17,314,405,321,375,95,88,178,87,14,317,402,318,324]; CORNER={61,291,78,308}
MOUTH=(22.0,); MID=.8      # half his mouth's width at rest, and where its middle is
LIDS={33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246,130,25,110,24,23,22,26,112,243,190,56,28,27,29,30,247,263,249,390,373,374,380,381,382,362,398,384,385,386,387,388,466,359,255,339,254,253,252,256,341,463,414,286,258,257,259,260,467}
def fit():
    import cv2; from lmk import detect; X=np.load('lm3.npy')*1000; ok=~np.isnan(X[:,0]); flip=np.array([1.,-1,-1]); rigid=[i for i in RIGID if ok[i]]; out={}
    for n in('smile','groomed'):
        im=cv2.imread(PRIVATE+n+'.jpg'); H,W=im.shape[:2]; off=np.zeros(2); k=1.; c=im
        if n=='smile': y0,y1,x0,x1=int(H*.47),int(H*.76),int(W*.28),int(W*.62); c=cv2.resize(im[y0:y1,x0:x1],None,fx=2,fy=2,interpolation=cv2.INTER_CUBIC); off=np.array([x0,y0]); k=.5
        p=detect(c)[:468,:2]*k+off; best=None
        for f in np.geomspace(.6,6,60)*W:
            K=np.array([[f,0,W/2],[0,f,H/2],[0,0,1.]]); r=cv2.solvePnP(X[rigid]*flip,p[rigid],K,None,flags=cv2.SOLVEPNP_ITERATIVE); q=cv2.projectPoints(X[rigid]*flip,r[1],r[2],K,None)[0][:,0]; e=np.sqrt((np.minimum(np.linalg.norm(q-p[rigid],axis=1),40)**2).mean())
            if best is None or e<best[0]*.997: best=(e,K,r[1],r[2])
        e,K,rv,tv=best; R=cv2.Rodrigues(rv)[0]; C=-R.T@tv.ravel(); d=(np.c_[p,np.ones(468)]@np.linalg.inv(K).T)@R; t=(-X[:,2]-C[2])/d[:,2]; out[n]=(C+d*t[:,None])*flip; print(n,'pose fits to',round(float(e),1),'px')
    D=(out['smile']-out['groomed'])[:,:2]; D[:,1]-=np.maximum(33-X[:,1],0)*.092      # what is left of a nod: his chin drops as the jaw opens, it cannot rise
    D[:,0]-=(D[0,0]+D[17,0])/2*S(20,-30,X[:,1])      # and of a turn
    Xs=X.copy(); Xs[~ok]=99999; from scipy.spatial import cKDTree; side=np.array([1 if i in UP else -1 if i in LOW else 0 for i in range(468)]); key=np.c_[Xs,side*40]; tr=cKDTree(key); mir=tr.query(np.c_[-(Xs[:,0]-1.),Xs[:,1:],side*40])[1]; E=D[mir]*[-1,1]; D=.75*(D+E)/2+.25*D      # mostly even, with a quarter of his own lopsidedness
    import os
    if os.path.exists('smile_fix.npy'):      # what smilecheck.py still found off, round the mouth, nose and cheeks only
        e=np.load('smile_fix.npy'); e=.75*(e+e[mir]*[-1,1])/2+.25*e; near=S(16,2,X[:,1])*S(62,50,np.abs(X[:,0])); D+=e*near[:,None]
    D[:,1]*=1-.42*S(38,44,X[:,1])*S(34,24,np.abs(X[:,0]))      # not all of the frown the sun gave him there
    np.savez('smile_fit.npz',X=X,D=D,ok=ok)
def away(p,line):
    from scipy.spatial import cKDTree; t=np.linspace(0,len(line)-1,len(line)*6); return cKDTree(np.stack([np.interp(t,np.arange(len(line)),line[:,k]) for k in range(3)],1)).query(p)[0]
def cut(z):
    """The scan's lips are one skin. Part them along the crease between them, corner to corner: every point there becomes two. Adds `lip`, +1 for what goes with the upper lip and -1 with the lower."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import dijkstra
    V,T=z['V']*1000,z['T']; key={}; wd=np.array([key.setdefault(tuple(np.round(p*1e3).astype(int)),len(key)) for p in V]); rp=np.zeros(len(key),int); rp[wd]=np.arange(len(V)); P=V[rp]; F=wd[T]; good=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2])
    near=(np.abs(P[:,0])<27)&(np.abs(P[:,1]+31)<9)&(P[:,2]>85); X=np.linspace(-26,26,53); C=[]
    for x in X:      # the crease: where the skin stands furthest behind a line laid from one lip to the other
        m=near&(np.abs(P[:,0]-x)<1.3)&(np.abs(P[:,1]+31)<2.2); q=P[m]; a,b=[P[near&(np.abs(P[:,0]-x)<1.6)&(np.abs(P[:,1]-y)<1.2)].mean(0) for y in(-25.5,-37.)]; C.append(q[np.argmax((a[2]+(b[2]-a[2])*(q[:,1]-a[1])/(b[1]-a[1]))-q[:,2])])
    C=np.array(C); from scipy.ndimage import median_filter,gaussian_filter1d; C=np.stack([X,*[gaussian_filter1d(median_filter(C[:,k],5),1.0) for k in(1,2)]],1)
    lm=np.load('lm3.npy')*1000; a,b=[lm[i] for i in([61,78,191,80,81,82,13,312,311,310,415,308,291],[61,78,95,88,178,87,14,317,402,318,324,308,291])]; k=S(12,16,np.abs(X-MID)); g=[(np.interp(X,a[:,0],a[:,i])+np.interp(X,b[:,0],b[:,i]))/2 for i in(1,2)]; C[:,1]=C[:,1]*(1-k)+g[0]*k; C[:,2]=C[:,2]*(1-k)+g[1]*k      # toward the corners there is no crease to find: there the landmarks lead
    ids=np.where(near)[0]; dc=np.full(len(P),99.); dc[ids]=np.min(np.linalg.norm(P[ids][:,None]-np.stack([np.interp(np.linspace(-26,26,261),X,C[:,k]) for k in range(3)],1)[None],axis=2),1)
    e=np.concatenate([F[good][:,[0,1]],F[good][:,[1,2]],F[good][:,[2,0]]]); e=np.unique(np.sort(e[near[e].all(1)],1),axis=0); w=np.linalg.norm(P[e[:,0]]-P[e[:,1]],axis=1)*(1+(dc[e].mean(1)/.35)**2)+1e-4; G=coo_matrix((np.r_[w,w],(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(len(P),)*2).tocsr()
    st,en=[ids[np.argmin(np.linalg.norm(P[ids]-[s,np.interp(s,X,C[:,1]),np.interp(s,X,C[:,2])],axis=1))] for s in(MID-MOUTH[0],MID+MOUTH[0])]
    _,pr=dijkstra(G,indices=st,return_predecessors=True); path=[en]
    while path[-1]!=st: path.append(pr[path[-1]])
    path=np.array(path[::-1]); on={p:i for i,p in enumerate(path)}; pe={(path[i],path[i+1]) for i in range(len(path)-1)}; pe|={(b,a) for a,b in pe}
    # round each inner point of the line, the faces on its lower side get a point of their own
    inc={}; [inc.setdefault(p,[]).append(t) for t in np.where(good)[0] for p in F[t] if p in on]; T2=T.copy(); new=[]; tw={}; U=set(); L=set()
    for i in range(1,len(path)-1):
        p=path[i]; fs=inc[p]; seen=set(); groups=[]
        for f0 in fs:
            if f0 in seen: continue
            g=[f0]; seen.add(f0); k=0
            while k<len(g):
                A=set(F[g[k]])-{p}; k+=1
                for h in fs:
                    if h not in seen:
                        c=(set(F[h])-{p})&A
                        if c and (p,next(iter(c))) not in pe: seen.add(h); g.append(h)
            groups.append(g)
        for g in groups:
            with_=sum((q==(p,path[i+1]))+(q==(path[i-1],p))-(q==(path[i+1],p))-(q==(p,path[i-1])) for t in g for q in(tuple(F[t][[k,(k+1)%3]]) for k in range(3)))      # the skin winds one way everywhere, so this alone tells above from below
            if with_==0: print('unsure at',P[p].round(2),len(g),len(groups))
            if with_>0: [U.add(t) for t in g]; continue
            for t in g:
                L.add(t)
                for k in range(3):
                    if F[t][k]==p:
                        o=T[t][k]
                        if (o,p) not in tw: tw[(o,p)]=len(V)+len(new); new.append(o)
                        T2[t][k]=tw[(o,p)]
    src=np.r_[np.arange(len(V)),np.array(new,int)]; z=dict(z)
    for k in('V','N','UV','J','W','src','isband'): z[k]=z[k][src]
    z['M']=z['M'][:,src]; z['T']=T2
    # which side each point is on: spread both ways from the cut
    from collections import deque; n=len(src); Vn=z['V']*1000; k2={}; w2=np.array([k2.setdefault((*np.round(p*1e3).astype(int),i>=len(V)),len(k2)) for i,p in enumerate(Vn)]); F2=w2[T2]; lab=np.zeros(len(k2)); up=np.array([w2[i] for i in range(len(V)) if wd[i] in on and 0<on[wd[i]]<len(path)-1]); lo=w2[len(V):]; dist=np.full(len(k2),1e9); e=np.concatenate([F2[:,[0,1]],F2[:,[1,2]],F2[:,[2,0]]]); R=np.zeros(len(k2),int); R[w2]=np.arange(n); Q=Vn[R]; from scipy.spatial import cKDTree; pq=cKDTree(Q).query_pairs(.04,output_type='ndarray'); iu,il=np.isin(pq,up),np.isin(pq,lo); pq=pq[~((iu[:,0]&il[:,1])|(il[:,0]&iu[:,1]))]; e=np.unique(np.sort(np.concatenate([e,pq]),1),axis=0); w=np.linalg.norm(Q[e[:,0]]-Q[e[:,1]],axis=1)+1e-4; G=coo_matrix((np.r_[w,w],(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(len(k2),)*2).tocsr()
    a,b=[dijkstra(G,indices=np.unique(q),min_only=True) for q in(up,lo)]; s=np.sign(b-a)[w2]; ok=np.isfinite(np.minimum(a,b)[w2]); line=P[path]; z['lip']=np.where(ok,np.nan_to_num(s),0.); z['lipd']=away(z['V']*1000,line); l_=z['lip'][T2]; bad=(l_.max(1)>0)&(l_.min(1)<0)&(np.abs(z['V'][T2][:,:,0].mean(1)*1000-MID)<18)&(z['lipd'][T2].max(1)<3); z['T']=T2[~bad]; print('slivers dropped',bad.sum()); print('lips parted along',len(path),'points,',len(new),'new; corners',line[0].round(1),line[-1].round(1),'faces above',len(U),'below',len(L)); np.savez('lips.npz',x=line[:,0],y=line[:,1],z=line[:,2]); used=np.zeros(n,bool); used[z['T']]=True; near_=cKDTree(z['V']*1000)
    for name,sg in(('edgeU',1),('edgeL',-1)):
        E=[]
        for q in line: c=[k for k in near_.query_ball_point(q,.03) if used[k]]; g=[k for k in c if z['lip'][k]==sg]; E.append(g[0] if g else -1)
        E[0],E[-1]=[near_.query(line[k])[1] for k in(0,-1)]; z[name]=np.array([e for e in E if e>=0]); print(name,len(z[name]),'of',len(line))
    return z
def sheet(x,s):
    """how far apart the two lips are at x, one up, one down, none at the corners"""
    return s*np.clip(1-((x-MID)/MOUTH[0])**2,0,1)**.8*30
CREASE=np.array([(21.5,3),(25,-3),(30,-10.5),(34.5,-18.5),(37,-26),(37.5,-33),(36.5,-40)],float)      # from the wing of the nose out round the corner of the mouth, at rest
def fold(v):
    """how far outside the crease each point lies, in mm, and how deep the crease runs there"""
    y=v[:,1]; o=np.argsort(CREASE[:,1]); x=np.interp(y,CREASE[o,1],CREASE[o,0]); g=np.gradient(np.interp(np.linspace(-45,8,107),CREASE[o,1],CREASE[o,0]),.5); sl=np.interp(y,np.linspace(-45,8,107),g); return (np.abs(v[:,0]-MID)-x)/np.hypot(1,sl),S(7,0,y)*S(-43,-30,y)*(v[:,2]>40)
def moves(V,lip,lipd):
    """the whole smile as a move of every point of the skin, metres"""
    from scipy.interpolate import RBFInterpolator; z=np.load('smile_fit.npz'); X,D,ok=z['X'],z['D'],z['ok']; L=np.load('lips.npz'); o=np.argsort(L['x']); seam=lambda x:np.interp(x,L['x'][o],L['y'][o])
    use=[i for i in range(468) if ok[i] and i not in LIDS]; P=X[use]; sd=np.array([0. if i in CORNER else 1. if i in UP else -1. if i in LOW else (1. if X[i,1]>seam(X[i,0]) else -1.) for i in use]); ax=np.abs(P[:,0]-MID); y=P[:,1]
    c_=4.2*np.minimum(ax/21,1.1)**2; tab={**dict.fromkeys(UP[:11],-5.2),**dict.fromkeys(UP[11:],-1.0),**dict.fromkeys((72,73,74,11,302,303,304),-3.6),**dict.fromkeys((38,41,42,12,268,271,272),-2.2),**dict.fromkeys((164,167,393,165,391,92,322),-3.8),**dict.fromkeys(LOW,-1.0),**dict.fromkeys((17,84,314,16,85,315),.6)}      # lips drawn back flat against the teeth
    dz=np.where([i in tab for i in use],np.array([tab.get(i,0.) for i in use])-c_*np.array([.5 if i in UP[:11] else 1. for i in use]),1.6*np.exp(-((ax-40)/13)**2-((y-2)/13)**2)-1.6*np.exp(-((ax-31)/6)**2-((y+22)/9)**2)-2.0*np.exp(-(ax/22)**2-((y+58)/12)**2))
    # laughing, his upper lip all but disappears: it rolls in under itself, and a line of red is left along the teeth
    Du=D.copy(); at=dict(zip(use,range(len(use)))); outer,mid1,mid2,inner=[61,185,40,39,37,0,267,269,270,409,291],[None,184,74,73,72,11,302,303,304,408,None],[None,183,42,41,38,12,268,271,272,407,None],[78,191,80,81,82,13,312,311,310,415,308]
    for j,w_ in enumerate([0,.45,.75,.95,1,1,1,.95,.75,.45,0]):
        i_=inner[j]; edge=X[i_,1]+D[i_,1]
        for row,h,d in((outer,2.5,-5.2),(mid1,1.2,-4.0),(mid2,.1,-2.6),(inner,.7,-3.6)):
            i=row[j]
            if i is None or w_==0: continue
            Du[i,1]=(edge+h*w_-X[i,1]); Du[i,0]=D[i_,0]
            if i in at: dz[at[i]]=d-c_[at[i]]*.6
    M=np.c_[Du[use],dz]*(S(66,50,y)*S(76,60,ax))[:,None]; fall=lambda d:np.clip(1-d/26,0,1)      # the parting matters less the further from the mouth
    pin=np.array([[a,b,c,0] for a in(-72,-40,0,40,72) for b,c in((75,85),(-95,45),(-112,40))]+[[a,b,c,0] for a in(-74,74) for b,c in((40,20),(10,20),(-20,15))],float)
    f=RBFInterpolator(np.r_[np.c_[P,sheet(P[:,0],sd)*fall(away(P,np.stack([L['x'],L['y'],L['z']],1)))],pin],np.r_[M,np.zeros((len(pin),3))],kernel='thin_plate_spline',smoothing=4.)
    v=V*1000; out=f(np.c_[v,sheet(v[:,0],np.where(v[:,2]<60,0,lip))*fall(lipd)]); k=S(35,62,v[:,2])*S(80,64,np.abs(v[:,0]))*S(-104,-80,v[:,1])*S(72,54,v[:,1]); s_,t_=fold(v); up_=S(-1.5,2.5,s_)*np.exp(-np.maximum(s_-3,0)**2/60.); out[:,2]+=t_*(2.6*up_-1.9*np.exp(-((s_+1.2)/2.4)**2)); out[:,0]+=np.sign(v[:,0])*t_*.9*up_; low=S(-38,-56,v[:,1])*S(20,45,v[:,2]); out[:,0]-=.050*(v[:,0]-MID)*low      # as the jaw drops the chin draws in
    tip=np.exp(-.5*((v[:,0]-MID)/9.)**2-.5*((v[:,1]+3)/6.)**2)*S(106,114,v[:,2]); out[:,1]-=2.3*tip; out[:,2]-=.5*tip      # smiling draws the tip of his nose down over the nostrils
    return out*k[:,None]/1000
def lining(z):
    """the inside of the lips, seen only while they are parted: a band from each edge back along the gum. Points at rest, their smile move, faces, how dark"""
    P=[];M=[];K=[];A=[]; n=0; V=z['V']; move=z['M'][[str(x) for x in z['mnames']].index('smile')]
    from scipy.interpolate import LinearNDInterpolator; W=(V+move)*1000; k=(W[:,2]>82)&(np.abs(W[:,0])<45)&(W[:,1]>-60)&(W[:,1]<-5)&(z['N'][:,2]>-.2); f=LinearNDInterpolator(W[k][:,:2],W[k][:,2]); skin=lambda p:np.nan_to_num(f(p),nan=999.)
    for s in(1,-1):
        i=z['edgeU' if s>0 else 'edgeL']; q=V[i]*1000; m=move[i]*1000; w=len(i); t=np.sqrt(np.clip(1-((q[:,0]-MID)/MOUTH[0])**2,0,1))
        rows=[(-.45,.45,.15),(.9,1.1,.35),(3.2,1.9,.8),(7.5,2.6,1.),(9.,None,1.2)]      # the last runs back to the dark behind the teeth, so no light comes in at the corners
        for up,back,d in rows:      # never in front of the skin it lines
            c_=q+m+np.stack([0*t,s*up*(np.maximum(t,.5) if up<0 else t),0*t],1); c_[:,2]=np.minimum(c_[:,2]-back*min(1,back),skin(c_[:,:2])-1.0*(back>.5)) if back else 87.; c_[:,0]*=1 if back else .93; P.append(c_-m); M.append(m); A.append(np.full(w,1-.75*d))
        g=np.arange(5*w).reshape(5,w)+n; a,b,c,d=[x.ravel() for x in(g[:-1,:-1],g[:-1,1:],g[1:,:-1],g[1:,1:])]; K.append(np.r_[np.c_[a,b,c],np.c_[b,d,c]][:,::1 if s<0 else -1]); n+=5*w
    return np.concatenate(P)/1000,np.concatenate(M)/1000,np.concatenate(K),np.concatenate(A)
if __name__=='__main__': fit()
