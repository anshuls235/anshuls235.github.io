# the photos as they are, with the cut-out of the painted versions: nothing smoothed yet
import cv2, numpy as np
for src,pa,out in(('cut.png','paint.png','raw.png'),('ssq.png','spaint.png','sraw.png')):
    c=cv2.imread(src,cv2.IMREAD_UNCHANGED)[...,:3]; a=cv2.imread(pa,cv2.IMREAD_UNCHANGED)[...,3]; cv2.imwrite(out,np.dstack([c,a]))
