"""cloth.png -> cloth.webp: folds in red and green, shade in blue; gaps the bake missed, and places where cloth lies on cloth, are made flat."""
import cv2, numpy as np, sys
from PIL import Image
n=cv2.imread('cloth_n.png')[...,::-1].astype(float); c=cv2.imread('cloth.png')[...,::-1].astype(float)
bad=cv2.dilate((n[...,2]<192).astype(np.uint8),np.ones((5,5)))>0; c[bad]=(127.5,127.5,235); c[...,2]=np.clip(c[...,2],77,255)
Image.fromarray(c.clip(0,255).astype(np.uint8)).save(sys.argv[1],quality=88,method=6)
