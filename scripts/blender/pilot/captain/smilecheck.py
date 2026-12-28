"""smilecheck.py render.png out.png [learn]: a picture of him smiling, taken from the smile photo's own viewpoint, laid beside the photo and measured against it. `learn` hands what is still off to smile.py for the next build. The pair is for looking only: it holds his photo and never leaves the working folder."""
import sys, os, cv2, numpy as np; from lmk import detect; from where import PRIVATE
r=cv2.imread(sys.argv[1])[:,:1000]; s=cv2.imread(PRIVATE+'smile.jpg'); H,W=s.shape[:2]; y0,y1,x0,x1=int(H*.45),int(H*.78),int(W*.24),int(W*.66); c=cv2.resize(s[y0:y1,x0:x1],None,fx=2,fy=2,interpolation=cv2.INTER_CUBIC)
a,b=detect(r)[:468,:2],detect(c)[:468,:2]; use=[33,133,362,263,168,6,1,127,356,234,454,10]; A=cv2.estimateAffinePartial2D(b[use].astype(np.float32),a[use].astype(np.float32),method=cv2.LMEDS)[0]; q=cv2.warpAffine(c,A,(1000,1000),flags=cv2.INTER_CUBIC); b=b@A[:,:2].T+A[:,2]
k=136/np.linalg.norm(a[234]-a[454]); o=lambda p:(p-(p[33]+p[263])/2)*k; a,b=o(a),o(b)
for n,i in dict(cR=61,cL=291,utop=0,uin=13,lin=14,lbot=17,chin=152,nose=2,wingR=129,wingL=358,eR_up=159,eR_lo=145,eL_up=386,eL_lo=374,eRin=133,eRout=33,brR=105,brRin=55,brRout=46,brL=334,brLin=285,brLout=276,brRlow=52,jawR=172,jawL=397,smR=216,ckR=205).items(): print(n.ljust(7),'him',b[i].round(1),'now',a[i].round(1),'off',(a[i]-b[i]).round(1))
if len(sys.argv)>3:
    e=(b-a)*[1,-1]; e[:,0]-=np.median(e[[1,4,5,195,6,168],0]); f=np.load('smile_fix.npy') if os.path.exists('smile_fix.npy') else 0; np.save('smile_fix.npy',f+.8*e)
cv2.imwrite(sys.argv[2],np.hstack([r[120:880,170:830],q[120:880,170:830]]))
