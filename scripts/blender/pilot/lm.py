import cv2, mediapipe as mp, numpy as np, sys
from mediapipe.tasks import python as T
from mediapipe.tasks.python import vision as V
def detect(path):
    im=cv2.imread(path); h,w=im.shape[:2]
    o=V.FaceLandmarkerOptions(base_options=T.BaseOptions(model_asset_path='photo/face_landmarker.task'),output_facial_transformation_matrixes=True,min_face_detection_confidence=0.15,min_face_presence_confidence=0.1)
    d=V.FaceLandmarker.create_from_options(o)
    r=d.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(im,cv2.COLOR_BGR2RGB)))
    if not r.face_landmarks: return im,None,None
    return im,np.array([[p.x*w,p.y*h,p.z*w] for p in r.face_landmarks[0]]),r.facial_transformation_matrixes[0]
if __name__=='__main__':
    im,P,M=detect(sys.argv[1]); print('found',P is not None)
    np.save(sys.argv[2],P); print(M)
    for p in P: cv2.circle(im,(int(p[0]),int(p[1])),2,(0,255,0),-1)
    cv2.imwrite(sys.argv[2]+'.png',im)
