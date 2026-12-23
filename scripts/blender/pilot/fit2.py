import numpy as np, cv2, base
from scipy.interpolate import RBFInterpolator
V0,V,fs,g,uvs,fuv=base.get(); P=base.bl(V)
z=np.load('corr.npz'); cor,ok=z['cor'],z['ok']
A=np.load('photo/lm.npy')[:,:2]
# drop iris landmarks (468+) from shape fit
idx=np.array([i for i in range(468) if ok[i]])
X=cor[idx].copy(); 
# to cam-friendly coordinates: x right, y down, z forward (camera looks along +y in blender from -y)
T=np.array([[1,0,0],[0,0,-1],[0,1,0]],float)  # blender->cv
def cv(p): return p@T.T
W=1024; F=2.6*W   # ~ 85mm-equivalent portrait lens
K=np.array([[F,0,W/2],[0,F,W/2],[0,0,1]])
# mirror pairs
M=X*[-1,1,1]; d=((M[:,None]-X[None])**2).sum(-1); pair=d.argmin(1); print('pair err',np.sqrt(d.min(1)).max())
# ear points
bodyv=np.arange(13380)
E=np.array([v for v in bodyv if abs(P[v,0])>.071 and .72<P[v,2]<.83])
def ear(s):
    e=E[np.sign(P[E,0])==s]; top=e[P[e,2].argmax()]; bot=e[P[e,2].argmin()]; out=e[(s*P[e,0]).argmax()]; back=e[P[e,1].argmax()]
    return [top,bot,out,back]
eL,eR=ear(1),ear(-1); print('earL',P[eL],'earR',P[eR])
earV=[eL[0],eL[1],eL[2],eR[0],eR[1],eR[2]]
earA=np.array([[835,494],[795,712],[852,535],[160,523],[212,738],[134,580]],float)
Xe=P[earV]
Xs=X.copy(); 
r=t=None
for it in range(12):
    _,r,t=cv2.solvePnP(cv(Xs),A[idx],K,None,r,t,it>0,flags=cv2.SOLVEPNP_ITERATIVE)
    R=cv2.Rodrigues(r)[0]
    Xc=cv(Xs)@R.T+t.T
    u=A[idx]; tgt=np.stack([(u[:,0]-W/2)*Xc[:,2]/F,(u[:,1]-W/2)*Xc[:,2]/F,Xc[:,2]],1)
    dX=((tgt-Xc)@R)@T   # back to blender
    dm=dX[pair]*[-1,1,1]; dX=(dX+dm)/2
    print(it,'rms px',np.sqrt((((tgt-Xc)[:,:2]*F/Xc[:,2:])**2).sum(1).mean()),'maxd mm',np.abs(dX).max()*1000)
    if it<11: Xs=Xs+dX*.7
yaw=np.degrees(np.arctan2(R[0,2],R[2,2])); print('R',R,'t',t.ravel(),'yaw',yaw)
# ears: solve target by position, symmetrised
Xce=cv(Xe)@R.T+t.T
tg=np.stack([(earA[:,0]-W/2)*Xce[:,2]/F,(earA[:,1]-W/2)*Xce[:,2]/F,Xce[:,2]],1); de=((tg-Xce)@R)@T
de=(de+np.roll(de,3,0)*[-1,1,1])/2; print('ear d mm',de*1000)
D=np.concatenate([Xs-X,de]); C=np.concatenate([X,Xe])
np.savez('fit.npz',C=C,D=D,R=R,t=t,K=K,idx=idx,Xs=Xs,X=X)
