import cv2, numpy as np, sys
sys.path.insert(0,'.')
im=cv2.imread('photo/smile_full.png'); cx,cy,S=672,1228,600; c=im[cy-S//2:cy+S//2,cx-S//2:cx+S//2]; c=cv2.resize(c,(1024,1024),interpolation=cv2.INTER_LANCZOS4); cv2.imwrite('photo/ssq.png',c)
from lm import detect
i,P,M=detect('photo/ssq.png'); print(P is not None); print(M); np.save('photo/slm.npy',P)
v=c.copy()
for p in P: cv2.circle(v,(int(p[0]),int(p[1])),2,(0,255,0),-1)
cv2.imwrite('/tmp/v.png',np.hstack([c,v]))
