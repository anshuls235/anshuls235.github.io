from where import MARKS
import cv2, mediapipe as mp, numpy as np
from mediapipe.tasks import python as T; from mediapipe.tasks.python import vision as V
_d=None
def detect(im):
    global _d
    if isinstance(im,str): im=cv2.imread(im)
    if _d is None: _d=V.FaceLandmarker.create_from_options(V.FaceLandmarkerOptions(base_options=T.BaseOptions(model_asset_path=MARKS),min_face_detection_confidence=.1,min_face_presence_confidence=.1))
    h,w=im.shape[:2]; r=_d.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(im,cv2.COLOR_BGR2RGB).copy()))
    return None if not r.face_landmarks else np.array([[p.x*w,p.y*h,p.z*w] for p in r.face_landmarks[0]])
