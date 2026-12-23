# the sharp side photo without the hand, the background and the cut edge
import cv2, numpy as np
c=cv2.imread('p4295_c.png')[...,:3]; m=np.zeros((1024,1024),np.uint8)
cv2.fillPoly(m,[np.array([[232,500],[250,330],[330,190],[520,130],[765,150],[765,960],[640,925],[520,890],[400,800],[352,690],[352,640],[418,628],[418,520],[392,505],[300,480]])],255)
cv2.imwrite('side.png',np.dstack([c,m])); v=c.copy(); v[m==0]=v[m==0]//3; cv2.imwrite('v.png',v)
