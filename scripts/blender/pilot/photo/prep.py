# his own photo, squared to 1024 with a cut-out, for measuring
import cv2, numpy as np, sys
sys.path.insert(0,'.')
im=cv2.imread('../../../profile.jpg')
S=1400; c=np.full((S,S,3),(236,240,240),np.uint8); y0=60; c[:, 52:52+1295]=im[y0:y0+S]; c[:,:66]=(236,240,240); c[:,1318:]=(236,240,240)
c=cv2.resize(c,(1024,1024),interpolation=cv2.INTER_AREA); cv2.imwrite('photo/sq.png',c)
m=np.full((1024,1024),cv2.GC_PR_FGD,np.uint8); lab=cv2.cvtColor(c,cv2.COLOR_BGR2LAB).astype(int); w=(lab[...,0]>205)&(abs(lab[...,1]-128)<9)&(abs(lab[...,2]-128)<12)
n,l,st,_=cv2.connectedComponentsWithStats(w.astype(np.uint8)); big=l==(1+st[1:,4].argmax()); 
for k in range(1,n):
    if st[k,4]>3000: big|=l==k
m[big]=cv2.GC_BGD; b,f=np.zeros((1,65)),np.zeros((1,65)); cv2.grabCut(c,m,None,b,f,4,cv2.GC_INIT_WITH_MASK)
a=((m==1)|(m==3)).astype(np.uint8)*255; a=cv2.morphologyEx(a,cv2.MORPH_OPEN,np.ones((5,5))); a=cv2.GaussianBlur(a,(0,0),1)
cv2.imwrite('photo/cut.png',np.dstack([c,a]))
from lm import detect
i,P,M=detect('photo/sq.png'); print(P is not None); print(M); np.save('photo/lm.npy',P)
v=c.copy(); v[a<128]=(255,0,255)
for p in P: cv2.circle(v,(int(p[0]),int(p[1])),2,(0,255,0),-1)
for g in range(0,1024,64): cv2.line(v,(g,0),(g,1023),(255,200,0) if g%256==0 else (120,120,120),1); cv2.line(v,(0,g),(1023,g),(255,200,0) if g%256==0 else (120,120,120),1)
cv2.imwrite('/tmp/v.png',v)
