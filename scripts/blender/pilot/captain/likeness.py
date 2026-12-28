"""How close a render comes to his photo: 468 face landmarks, laid over each other, as a share of face width.  likeness.py RENDER.png PHOTO.jpg"""
from where import MARKS
import sys, numpy as np, mediapipe as mp, cv2
from mediapipe.tasks import python as P; from mediapipe.tasks.python import vision as v
d=v.FaceLandmarker.create_from_options(v.FaceLandmarkerOptions(base_options=P.BaseOptions(model_asset_path=MARKS),num_faces=1))
def lm(im): r=d.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(im))); return np.array([[p.x*im.shape[1],p.y*im.shape[0]] for p in r.face_landmarks[0]])[:468]
a=cv2.cvtColor(cv2.imread(sys.argv[1]),cv2.COLOR_BGR2RGB); b=cv2.cvtColor(cv2.resize(cv2.imread(sys.argv[2]),(1100,966),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2RGB); A,B=lm(a),lm(b)
W=np.ptp(B[:,0]); ca,cb=A.mean(0),B.mean(0); U,S,Vt=np.linalg.svd((A-ca).T@(B-cb)); R=U@Vt; s=S.sum()/((A-ca)**2).sum(); A2=(A-ca)@R*s+cb; e=np.linalg.norm(A2-B,axis=1)/W*100
g=dict(outline=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109],eyes=[33,133,159,145,263,362,386,374,160,144,158,153,385,380,387,373],brows=[70,63,105,66,107,336,296,334,293,300,46,53,52,65,55,285,295,282,283,276],nose=[1,2,4,5,6,168,129,358,98,327,64,294],mouth=[61,291,0,17,13,14,37,267,84,314,40,270,91,321])
print('mean miss % of face width',e.mean().round(2),{k:float(e[i].mean().round(2)) for k,i in g.items()},'before alignment',(np.linalg.norm(A-B,axis=1).mean()/W*100).round(2))
f=lambda Q,i,j:np.linalg.norm(Q[i]-Q[j])/np.ptp(Q[:,0])*100
for n,i,j in(('brow low to lid top R',52,159),('L',282,386),('lid opening R',159,145),('L',386,374),('eye width R',33,133),('brow top to low',105,52),('brow gap',55,285),('mouth width',61,291),('lips height',0,17),('nose to lip',2,0),('lip to chin',17,152),('hair to brow',10,105)): print(n.ljust(24),'render',f(A,i,j).round(2),'photo',f(B,i,j).round(2))
