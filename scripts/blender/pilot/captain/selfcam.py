"""the camera his front photo was taken with, in the head's own metres, so a render can stand in the same place"""
import numpy as np, cv2, json
X=np.load('lm3.npy'); b=np.load('lm_photo.npy')[:468,:2]; ok=~np.isnan(X[:,0]); H,W=2263,2576; flip=np.diag([1.,-1,-1]); f=.85*W; K=np.array([[f,0,W/2],[0,f,H/2],[0,0,1]]); r,rv,tv=cv2.solvePnP(X[ok]@flip,b[ok],K,None,flags=cv2.SOLVEPNP_ITERATIVE); R=cv2.Rodrigues(rv)[0]; pos=flip@(-R.T@tv).ravel(); A=(R@flip)      # rows: camera x right, y down, z ahead, in head metres
M=np.eye(4); M[:3,0],M[:3,1],M[:3,2],M[:3,3]=A[0],-A[1],-A[2],pos; json.dump({'m':M.T.ravel().tolist(),'fov':float(np.degrees(2*np.arctan(H/2/f))),'asp':W/H},open('selfcam.json','w')); print(pos,np.degrees(2*np.arctan(H/2/f)))
