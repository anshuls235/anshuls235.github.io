"""His smile, measured from the smiling photo: how every landmark moves from the straight face to the laugh."""
import bpy, numpy as np, cv2
from head import build, ear_faces
from scipy.interpolate import RBFInterpolator
import base, mh
UL=[61,185,40,39,37,0,267,269,270,409,291,78,191,80,81,82,13,312,311,310,415,308]; LL=[146,91,181,84,17,314,405,321,375,95,88,178,87,14,317,402,318,324]
def similarity(A,B):
    """s,R,t with s*A@R.T+t ~ B"""
    a,b=A.mean(0),B.mean(0); U,S,V=np.linalg.svd((A-a).T@(B-b)); d=np.sign(np.linalg.det(V.T@U.T)); D=np.diag([1,1,d]); R=V.T@D@U.T; s=(S*np.diag(D)).sum()/((A-a)**2).sum(); return s,R,b-s*a@R.T
def fit(H=None):
    H=H or build(); Q=H['Q']; z=np.load('fit.npz'); X,idx=z['X'],z['idx']; T=H['cam']['T']; Rn,tn,K=H['cam']['R'],H['cam']['t'],H['cam']['K']
    Xd=X+H['rbf'](X)      # landmarks on his neutral head
    N3,S3=np.load('photo/lm.npy')[idx],np.load('photo/slm.npy')[idx]
    # points that a smile leaves alone: forehead, bridge of the nose, temples, brow
    st=(Xd[:,2]>.785)|((np.abs(Xd[:,0])<.012)&(Xd[:,2]>.752))
    st&=~((np.abs(Xd[:,0])>.012)&(np.abs(Xd[:,0])<.05)&(Xd[:,2]<.80))
    s,Rr,tt=similarity(S3[st],N3[st]); d3=s*S3@Rr.T+tt-N3; print('stable',st.sum(),'rms px',np.sqrt((d3[st]**2).sum(1).mean()))
    Zc=(Xd@T.T@Rn.T+tn.T)[:,2]; D=(d3*[1,1,.8]*(Zc/K[0,0])[:,None])@Rn@T; Xs=Xd+D
    # the camera that took the smile, then the last few pixels
    W=1024; Ks=np.array([[5.0*W,0,W/2],[0,5.0*W,W/2],[0,0,1]]); r=t=None
    for it in range(10):
        _,r,t=cv2.solvePnP(Xs@T.T,S3[:,:2].copy(),Ks,None,r,t,it>0,flags=cv2.SOLVEPNP_ITERATIVE); R=cv2.Rodrigues(r)[0]; Xc=Xs@T.T@R.T+t.T
        tg=np.stack([(S3[:,0]-W/2)*Xc[:,2]/Ks[0,0],(S3[:,1]-W/2)*Xc[:,2]/Ks[0,0],Xc[:,2]],1); e=tg-Xc; 
        if it in(0,9): print('smile rms px',np.sqrt(((e[:,:2]*Ks[0,0]/Xc[:,2:])**2).sum(1).mean()))
        Xs=Xs+(e@R)@T*.8
    D=Xs-Xd; print('moves mm: corner',(D[[list(idx).index(i) for i in(61,291)]]*1000).round(1),'chin',(D[list(idx).index(152)]*1000).round(1),'cheek',(D[list(idx).index(50)]*1000).round(1))
    P=H['P']; ids=np.array([i for i in range(13380) if Q[i,2]>.655 and Q[i,1]<.0 and i not in H['ears']]); q=Q[ids]
    sk=Q[:13380]; anc=np.concatenate([sk[(sk[:,2]<.672)][::23],sk[(sk[:,1]>-.045)&(sk[:,2]>.70)][::9]]); 
    ul,ll=[list(idx).index(i) for i in UL if i in idx],[list(idx).index(i) for i in LL if i in idx]; allk=np.arange(len(idx)); 
    def field(drop):
        k=np.setdiff1d(allk,drop); c=np.concatenate([Xd[k],anc]); v=np.concatenate([D[k],anc*0]); _,u=np.unique(c.round(5),axis=0,return_index=True); return RBFInterpolator(c[u],v[u],kernel='linear',smoothing=6e-4,neighbors=90)
    fu,fl=field(ll),field([k for k in ul if idx[k] not in(61,291,78,308)])
    ex=mh.expression_deltas(base.SPEC,['mouth-open'])['mouth-open']; op=np.zeros(len(V0:=P)); op[ex[0]]=-base.bl(ex[1])[:,2]*1.; low=op[ids]
    zc=np.interp(q[:,0],Xd[[ul[0],ul[16-5],ul[-1]],0] if False else np.sort(Xd[ul][:,0]),Xd[ul][np.argsort(Xd[ul][:,0]),2])
    near=(np.abs(q[:,0])<.034)&(np.abs(q[:,2]-Xd[ul][:,2].mean())<.03)
    isl=np.where(near,low>.45*np.percentile(low[near],95),q[:,2]<Xd[ul][:,2].mean()); du,dl=fu(q),fl(q)
    fall=np.clip((q[:,2]-.655)/.02,0,1)[:,None]*np.clip((-.0-q[:,1])/.03,0,1)[:,None]; lids=np.exp(-(((np.abs(q[:,0])-.031)/.019)**2+((q[:,2]-.783)/.012)**2)**2)[:,None]; d=np.zeros((13380,3)); d[ids]=np.where(isl[:,None],dl,du)*fall*(1-.12*lids)      # eyes a little more open than in the bright sun
    # the eyes narrow as the cheeks come up: rims by the photo's own amount, fading into brow and cheek
    import p2; Q0=Q.copy(); balls=p2.eyes(H,Q)
    for (c,r1),(up,lo) in zip(sorted(balls,key=lambda b:b[0][0]),(((159,158,160),(145,153,144)),((386,385,387),(374,380,373))) if np.mean([Xd[list(idx).index(159)][0]])<0 else (((386,385,387),(374,380,373)),((159,158,160),(145,153,144)))):
        g=lambda A:np.mean([abs(A[list(idx).index(a)][1]-A[list(idx).index(b)][1]) for a,b in zip(up,lo)]); sc=lambda A:np.linalg.norm(A[list(idx).index(33)][:2]-A[list(idx).index(263)][:2])
        zu=np.mean([Xd[list(idx).index(a)][2] for a in up]); zl=np.mean([Xd[list(idx).index(a)][2] for a in lo]); k=(g(S3)/sc(S3))/(g(N3)/sc(N3)); cl=(zu-zl)*(1-max(.45,min(1,k)))*.80
        q=Q[ids]; nw=q+d[ids]; ux=np.clip(1-((q[:,0]-c[0])/.0185)**2,0,1)**.7; mid=zl+(zu-zl)*.35
        wu=np.where(q[:,2]>=mid,1-np.clip((q[:,2]-zu)/.0125,0,1),0)*ux; wl=np.where(q[:,2]<mid,1-np.clip((zl-q[:,2])/.012,0,1),0)*ux; wu=wu*wu*(3-2*wu); wl=wl*wl*(3-2*wl)
        on=np.linalg.norm(q-c,axis=1)<.034; have=np.median(d[ids][on&(wu>.9)][:,2])-np.median(d[ids][on&(wl>.9)][:,2]); need=max(0,cl+have); print('eye gap keeps',round(float(k),2),'close mm',round(cl*1000,2),'already',round(float(-have*1000),2))
        dz=np.where(on,-need*.72*wu+need*.28*wl,0); nw[:,2]+=dz; v=nw-c; R_=np.linalg.norm(v,axis=1); was=np.linalg.norm(q-c,axis=1); mv=on&(np.abs(dz)>1e-5)&(q[:,1]<c[1]); want=np.maximum(R_,np.minimum(was,r1+.0011)); nw[mv]=c+v[mv]*(want/R_)[mv][:,None]; d[ids]=nw-q
    # small ridges out, lips kept as they are
    Qs=Q.copy(); Qs[:13380]+=d
    # what is left between the moved mesh and the photo, spread smoothly
    cam=dict(R=R,t=t,K=Ks,T=T)
    def proj(p): c=(p@T.T)@R.T+t.T; return np.stack([Ks[0,0]*c[:,0]/c[:,2]+W/2,Ks[1,1]*c[:,1]/c[:,2]+W/2],1),c
    return dict(d=d,Qs=Qs,cam=cam,proj=proj,Xs=Xs,S=S3[:,:2],idx=idx,low=ids[isl&near],up=ids[~isl&near])
TX,TY,TW,TH=140,880,220,120      # where the teeth are drawn in the head picture, pixels of 1024
def teeth(F):
    """a curved strip behind the lips, carrying his own teeth"""
    L=F['S']; idx=list(F['idx']); g=lambda i:F['Xs'][idx.index(i)]; inner=[i for i in(78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95) if i in idx]
    q=np.array([g(i) for i in inner]); x0,x1=q[:,0].min()+.0015,q[:,0].max()-.0015; z0,z1=q[:,2].min()-.004,q[:,2].max()+.005; yf=np.median(q[np.abs(q[:,0])<.008][:,1])+.0085
    nx,nz=15,5; V=np.array([(x,yf+17*x*x,z) for z in np.linspace(z0,z1,nz) for x in np.linspace(x0,x1,nx)]); a,_=F['proj'](V); lo,hi=a.min(0),a.max(0); uv=(a-lo)/(hi-lo)
    uv=np.stack([(TX+1+uv[:,0]*(TW-2))/1024,1-(TY+1+uv[:,1]*(TH-2))/1024],1); f=[[r*nx+c,r*nx+c+1,(r+1)*nx+c+1,(r+1)*nx+c] for r in range(nz-1) for c in range(nx-1)]
    # the dark of the mouth behind them, so no daylight shows through at the corners
    b=len(V); bx=np.linspace(x0-.008,x1+.008,9); V=np.concatenate([V,[(x,yf+.014+9*x*x,z) for z in(z0-.007,z1+.004) for x in bx]]); f=f+[[b+c,b+c+1,b+c+10,b+c+9] for c in range(8)]; uv=np.concatenate([uv,np.tile([[136.5/1024,1-875.5/1024]],(18,1))])
    return V,f,uv,lo,hi,np.array([L[idx.index(i)] for i in inner])
def teeth_picture(F):
    V,f,uv,lo,hi,poly=teeth(F); im=cv2.imread('photo/spaint.png')[...,:3]; m=np.zeros(im.shape[:2],np.uint8); cv2.fillPoly(m,[poly.astype(np.int32)],1); m=cv2.erode(m,np.ones((3,3)))
    x0,y0,x1,y1=int(lo[0])-14,int(lo[1])-14,int(hi[0])+15,int(hi[1])+15; c=im[y0:y1,x0:x1].copy(); mk=m[y0:y1,x0:x1]
    # carry the teeth and the dark straight on under the lips
    for i in range(c.shape[1]):
        r=np.where(mk[:,i])[0]
        if len(r): c[:r[0],i]=c[r[0],i]; c[r[-1]+1:,i]=(c[r[-1],i]*.5).astype(np.uint8); mk[:,i]=1
    c=cv2.inpaint(c,1-mk,5,cv2.INPAINT_TELEA); M=np.float32([[ (hi[0]-lo[0])/TW,0,lo[0]-x0],[0,(hi[1]-lo[1])/TH,lo[1]-y0]]); o=cv2.warpAffine(c,M,(TW,TH),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP)
    lab=cv2.cvtColor(o,cv2.COLOR_BGR2LAB).astype(np.float32); t_=np.clip((lab[...,0]-120)/50,0,1)[...,None]; soft=cv2.GaussianBlur(cv2.morphologyEx(lab,cv2.MORPH_CLOSE,np.ones((3,7))),(0,0),2.4); lab=lab*(1-.6*t_)+soft*.6*t_; lab[...,0]=np.where(lab[...,0]>150,150+(lab[...,0]-150)*.8,lab[...,0]); lab[...,2]+=1*t_[...,0]; lab[...,2]=128+(lab[...,2]-128)*.8; cv2.imwrite('teeth.png',cv2.cvtColor(np.clip(lab,0,255).astype(np.uint8),cv2.COLOR_LAB2BGR))
if __name__=='__main__':
    teeth_picture(fit())
