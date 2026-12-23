# straight face and smile, neutral light, from the front and from the left
from finish import *
import cv2
sc=setup(560,8); H,O=build_all(); ro=O['rig']
for o in list(bpy.data.objects):
    if o.type=='MESH' and o.name.startswith(('jacket','pants','hands')): o.hide_render=True
area((-.8,-1.6,1.3),(0,0,.8),16,1.4); area((1.0,-1.4,1.1),(0,0,.8),12,1.4); sc.world.node_tree.nodes['Background'].inputs[0].default_value=(.3,.3,.3,1)
ims=[]; nt=O['head'].data.materials[0].node_tree; ti=next(n for n in nt.nodes if n.type=='TEX_IMAGE')
for v in(0,1):
    O['head'].data.shape_keys.key_blocks['smile'].value=v; ti.image=bpy.data.images.load(os.path.abspath(['head_tex.png','smile_tex.png'][v])); shots('sm',(0,-.04,.79),1.5,[0,-35],lens=200,h=0); ims.append(cv2.imread('sm.png'))
cv2.imwrite('/tmp/sm.png',np.vstack(ims))
