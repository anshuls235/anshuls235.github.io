"""One head against five photos: a camera for each, one shape, left and right alike."""
import numpy as np, cv2
z=np.load('fit_old.npz'); X,C,D0,idx=z['X'],z['C'],z['D'],z['idx']; n=len(X); T=np.array([[1,0,0],[0,0,-1],[0,1,0]],float); W=1024
M=X*[-1,1,1]; pair=((M[:,None]-X[None])**2).sum(-1).argmin(1)
Xs=X+D0[:n]; lm=lambda f:np.load(f'photo/{f}.npy')[idx][:,:2]
mouth=(np.abs(Xs[:,0])<.036)&(Xs[:,2]<.750); low=Xs[:,2]<.735; f_main=1398*1024/660
cap={}; 
V=[ # name, points, focal, centre, weight per point
 ('front',lm('lm'),2.6*W,(512,512),np.ones(n)),
 ('smile',lm('slm'),5.0*W,(512,512),np.where(mouth|low,0,.8)),
 ('side',lm('p4296_lm'),f_main,(-37,788),np.where(mouth,.8,1.)*1.0),
 ('side cut',lm('p4295_lm'),f_main,(-394,757),np.ones(n)),
 ('selfie',lm('p5305_lm'),.78*3220*.966,(933,703),np.where(mouth|low,0,.35))]
from scipy.optimize import minimize_scalar
def visible(Xs,R,t):
    """points on the near side of the head, by the direction the surface looks"""
    c=(-R.T@t).ravel()@T; ax=np.stack([Xs[:,0]*0,np.full(n,-.035),Xs[:,2]],1); nm=(Xs-ax)*[1,1,.25]; nm/=np.linalg.norm(nm,axis=1,keepdims=True); d=c-Xs; d/=np.linalg.norm(d,axis=1,keepdims=True); return np.clip(((nm*d).sum(1)-.05)/.35,0,1)
cams=[None]*len(V); X0=Xs.copy()
for it in range(40):
    A=np.zeros((n,3,3)); b=np.zeros((n,3)); msg=[]
    for v,(nm,u,f,pp,w) in enumerate(V):
        w=w.copy(); 
        if nm=='side cut': w[u[:,0]>745]=0
        K=np.array([[f,0,pp[0]],[0,f,pp[1]],[0,0,1.]]); P=Xs@T.T
        r,t=cams[v] if cams[v] is not None else (None,None)
        vis=np.ones(n) if r is None else visible(Xs,cv2.Rodrigues(r)[0],t)
        k=(w*vis)>.3; _,r,t=cv2.solvePnP(P[k].copy(),u[k].copy(),K,None,r,t,r is not None,flags=cv2.SOLVEPNP_ITERATIVE if r is not None or True else 0); cams[v]=(r,t); R=cv2.Rodrigues(r)[0]
        vis=visible(Xs,R,t); c=P@R.T+t.T; e=u-np.stack([f*c[:,0]/c[:,2]+pp[0],f*c[:,1]/c[:,2]+pp[1]],1)
        J=np.zeros((n,2,3)); J[:,0,0]=f/c[:,2]; J[:,0,2]=-f*c[:,0]/c[:,2]**2; J[:,1,1]=f/c[:,2]; J[:,1,2]=-f*c[:,1]/c[:,2]**2; J=J@R@T
        pxm=f/c[:,2].mean(); J/=pxm; e=e/pxm      # metres on the face, so near and far photos count alike
        ww=w*vis; rob=1/(1+(np.linalg.norm(e,axis=1)/.004)**2); ww=ww*rob; A+=ww[:,None,None]*np.einsum('nki,nkj->nij',J,J); b+=ww[:,None]*np.einsum('nki,nk->ni',J,e)
        msg.append(f"{nm} {np.sqrt((ww*(e**2).sum(1)).sum()/ww.sum())*1000:.1f}mm yaw {np.degrees(np.arctan2(R[0,2],R[2,2])):.0f}")
    S=np.diag([-1.,1,1]); A=A+S@A[pair]@S; b=b+(b[pair]*[-1,1,1])
    lam=.06; dX=np.linalg.solve(A+lam*np.eye(3),(b+lam*(X0-Xs))[...,None])[...,0]
    # a face is smooth: average the step over near neighbours
    if it==0: dist=((X[:,None]-X[None])**2).sum(-1); Nw=np.exp(-dist/(2*.004**2)); Nw/=Nw.sum(1,keepdims=True)
    dX=Nw@dX; Xs=Xs+dX*.6; Xs=(Xs+Xs[pair]*[-1,1,1])/2
    if it in(0,5,39): print(it,'; '.join(msg))
d=(Xs-X0)*1000; 
for i,nm in((10,'top'),(151,'forehead'),(168,'nasion'),(195,'bridge'),(4,'nose tip'),(2,'under nose'),(0,'upper lip'),(17,'lower lip'),(199,'chin'),(152,'chin base'),(172,'jaw'),(234,'temple'),(50,'cheek'),(129,'nose wing')):
    if i in idx: print(nm,d[list(idx).index(i)].round(1))
D=D0.copy(); D[:n]=Xs-X; r,t=cams[0]; R=cv2.Rodrigues(r)[0]
np.savez('fit.npz',C=C,D=D,R=R,t=t,K=z['K'],idx=idx,Xs=Xs,X=X,**{f'cam{v}':np.concatenate([cams[v][0].ravel(),cams[v][1].ravel(),[V[v][2],*V[v][3]]]) for v in range(5)})
