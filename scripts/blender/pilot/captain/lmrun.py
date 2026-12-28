from where import PRIVATE
import sys
from lmk import detect; import cv2,numpy as np
a=detect('look_ref.png'); b=detect(PRIVATE+'groomed.jpg'); print(a is not None,b is not None); np.save('lm_ref.npy',a); np.save('lm_photo.npy',b)
im=cv2.imread('look_ref.png'); [cv2.circle(im,(int(p[0]),int(p[1])),1,(0,255,0),-1) for p in a]
im2=cv2.imread(PRIVATE+'groomed.jpg'); [cv2.circle(im2,(int(p[0]),int(p[1])),4,(0,255,0),-1) for p in b]; x0,y0=b[:,:2].min(0).astype(int)-150; im2=cv2.resize(im2[y0:y0+1700,x0:x0+1300],(765,1000)); cv2.imwrite('look_lm.jpg',np.concatenate([im,im2],1))
