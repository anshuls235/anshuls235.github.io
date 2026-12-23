# the photo turned into flat, hand-painted colour: even light, no pores, clean edges
import cv2, numpy as np
c=cv2.imread('photo/cut.png',cv2.IMREAD_UNCHANGED); im=c[...,:3].copy(); a=c[...,3]
hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV); yy,xx=np.mgrid[0:1024,0:1024]
shirt=((hsv[...,0]<8)|(hsv[...,0]>165))&(hsv[...,1]>185)&(yy>900); shirt=cv2.dilate(shirt.astype(np.uint8),np.ones((15,15)))>0
ok=(a>200)&~shirt&(yy<1005)
lab=cv2.cvtColor(im,cv2.COLOR_BGR2LAB).astype(np.float32)
skin=ok&(lab[...,0]>118)&(lab[...,2]>138); 
for bx in((300,480,445,590),(540,480,680,570)): skin[bx[1]:bx[3],bx[0]:bx[2]]=False      # eyes
skin&=~((yy>740)&(yy<880)&(xx>380)&(xx<615))
w=cv2.GaussianBlur(skin.astype(np.float32),(0,0),55)+1e-4
med=np.array([np.median(lab[...,k][skin&(xx>250)&(xx<730)&(yy>270)&(yy<800)]) for k in range(3)]); print('skin lab',med)
for k,s in((0,.60),(1,.65),(2,.65)):
    lo=cv2.GaussianBlur(np.where(skin,lab[...,k],0).astype(np.float32),(0,0),55)/w; g=np.clip(w*2.2,0,1)
    amt=np.clip((lab[...,0]-45)/70,0,1) if k==0 else np.clip((lab[...,0]-30)/60,0,1)
    lab[...,k]+=(med[k]-lo)*s*g*amt
# red shadows round the eyes, nose and hairline print hot; calm them
hot=np.clip((lab[...,1]-med[1]-3)/10,0,1)*(~((yy>735)&(yy<850)&(xx>380)&(xx<615))); hot=hot*np.clip((lab[...,0]-55)/30,0,1); lab[...,1]-=hot*(lab[...,1]-med[1]-3)*.65; lab[...,2]-=np.clip(lab[...,2]-med[2]-4,0,99)*.5*np.clip((lab[...,0]-55)/30,0,1)
im=cv2.cvtColor(np.clip(lab,0,255).astype(np.uint8),cv2.COLOR_LAB2BGR)
p=im.copy()
for _ in range(5): p=cv2.bilateralFilter(p,9,22,7)
p=cv2.edgePreservingFilter(p,flags=1,sigma_s=12,sigma_r=.18)
d=im.astype(np.float32)-cv2.GaussianBlur(im,(0,0),2.2); keep=np.clip((105-lab[...,0])/40,0,1)[...,None]      # brows and beard keep their strokes
o=p+d*keep*.9
cv2.imwrite('photo/paint.png',np.dstack([np.clip(o,0,255).astype(np.uint8),(ok*255).astype(np.uint8)]))
cv2.imwrite('/tmp/paint.png',np.hstack([c[...,:3],np.clip(o,0,255).astype(np.uint8)]))
