# the smiling photo as flat, painted colour, matched to the straight-face painting
import cv2, numpy as np
im=cv2.imread('photo/ssq.png'); L=np.load('photo/slm.npy')[:,:2]; yy,xx=np.mgrid[0:1024,0:1024]
m=np.full((1024,1024),cv2.GC_BGD,np.uint8); hull=cv2.convexHull(L.astype(np.int32)); 
pr=np.zeros((1024,1024),np.uint8); cv2.ellipse(pr,(512,480),(320,420),0,0,360,1,-1); m[pr>0]=cv2.GC_PR_BGD
k=np.zeros((1024,1024),np.uint8); cv2.fillConvexPoly(k,hull,1); m[k>0]=cv2.GC_FGD; hr=np.zeros_like(k); cv2.ellipse(hr,(502,235),(215,130),0,0,360,1,-1); m[(hr>0)]=cv2.GC_FGD
nk=np.zeros_like(k); cv2.fillPoly(nk,[np.array([[380,860],[660,860],[610,960],[500,1010],[420,950]])],1); m[(nk>0)&(k==0)]=cv2.GC_PR_FGD
hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV); blue=(hsv[...,0]>95)&(hsv[...,0]<130)&(hsv[...,1]>40)&(hsv[...,2]>120); m[blue&(yy>700)]=cv2.GC_BGD
b,f=np.zeros((1,65)),np.zeros((1,65)); cv2.grabCut(im,m,None,b,f,5,cv2.GC_INIT_WITH_MASK); a=((m==1)|(m==3)).astype(np.uint8)
n,l,st,_=cv2.connectedComponentsWithStats(a); a=(l==1+st[1:,4].argmax()).astype(np.uint8)*255; cv2.imwrite('photo/scut.png',np.dstack([im,a]))
ok=cv2.erode(a,np.ones((5,5)))>0
lab=cv2.cvtColor(im,cv2.COLOR_BGR2LAB).astype(np.float32); rgb0=im.copy()
mouth=np.zeros((1024,1024),np.uint8); cv2.fillPoly(mouth,[L[[61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146]].astype(np.int32)],1); mouth=cv2.dilate(mouth,np.ones((9,9)))>0
eyes=np.zeros((1024,1024),bool)
for i in(33,263): 
    c=L[[33,133]].mean(0) if i==33 else L[[263,362]].mean(0); eyes|=(np.abs(xx-c[0])<62)&(np.abs(yy-c[1])<26)
skin=ok&~mouth&~eyes&(lab[...,0]>78)&(lab[...,2]>133)&(k>0); med=np.array([np.median(lab[...,j][skin]) for j in range(3)]); print('skin',med)
ref=cv2.imread('photo/paint.png')[...,:3]; rl=cv2.cvtColor(ref,cv2.COLOR_BGR2LAB); r=rl[560:680,270:400].reshape(-1,3); rm=np.median(r,0).astype(np.float32); rm[1]-=1; print('ref',rm)
w=cv2.GaussianBlur(skin.astype(np.float32),(0,0),60)+1e-4
for j,s in((0,.42),(1,.5),(2,.5)):
    lo=cv2.GaussianBlur(np.where(skin,lab[...,j],0).astype(np.float32),(0,0),60)/w; g=np.clip(w*2.2,0,1); amt=np.clip((lab[...,0]-30)/50,0,1); lab[...,j]+=(med[j]-lo)*s*g*amt
# tone curve: skin to the same skin, blacks stay black
x=lab[...,0]; lab[...,0]=np.where(x<med[0],x*(rm[0]/med[0])**(np.clip(x/med[0],0,1)**1.2),rm[0]+(x-med[0])*(235-rm[0])/(235-med[0]))
t=np.clip((x-25)/50,0,1)
for j in(1,2): lab[...,j]+=(rm[j]-med[j])*t*np.where(mouth&(lab[...,0]>190),.15,1.)
ch=np.hypot(lab[...,1]-128,lab[...,2]-128); q=np.clip((ch-9)/8,0,1)*np.clip((lab[...,0]-45)/40,0,1)*(k>0)*~mouth; q=cv2.GaussianBlur(q.astype(np.float32),(0,0),2.5); ew=sum(np.exp(-(((xx-cx)/75)**2+((yy-cy)/42)**2)) for cx,cy in((412,515),(601,500))); lab[...,0]+=q*(.40+.25*ew)*np.clip(rm[0]-lab[...,0],0,99)      # open up the shadows of a sunny day
lab[...,1][mouth&(lab[...,1]>136)]+=5
im=cv2.cvtColor(np.clip(lab,0,255).astype(np.uint8),cv2.COLOR_LAB2BGR); p=im.copy()
for _ in range(3): p=cv2.bilateralFilter(p,9,16,6)
p=cv2.edgePreservingFilter(p,flags=1,sigma_s=10,sigma_r=.12); d=im.astype(np.float32)-cv2.GaussianBlur(im,(0,0),2.4); keep=np.clip((125-lab[...,0])/45,.25,1)[...,None]; keep[mouth]=.9; o=np.clip(p+d*keep,0,255).astype(np.uint8)
cv2.imwrite('photo/spaint.png',np.dstack([o,(ok*255).astype(np.uint8)])); v=o.copy(); v[~ok]=(200,80,200); cv2.imwrite('/tmp/v.png',np.hstack([v,ref]))
