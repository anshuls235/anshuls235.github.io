# neutral turntable of the head in rest pose, smile on: front, 3/4, side, back
from finish import *
import cv2
sm=float(sys.argv[1]) if len(sys.argv)>1 else 1
sc=setup(480,16); H,O=build_all(); ro=O['rig']
for o in list(bpy.data.objects):
    if o.type=='MESH' and o.name.startswith(('pants','hands')): o.hide_render=True
area((-1.0,-1.4,1.5),(0,0,.8),22,.8); area((1.2,-1.0,1.0),(0,0,.8),7,1.2); area((.5,1.4,1.4),(0,0,.8),14,.8)
O['head'].data.shape_keys.key_blocks['smile'].value=sm
shots('turn',(0,-.03,.78),1.5,[0,-40,-90,-140,90],lens=150,h=0)
