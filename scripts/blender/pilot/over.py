# the head seen through the very camera that took the photo, flat light, next to the photo and laid over it
from p2 import *
import cv2
from mathutils import Matrix
H=build(); sc=setup(1024,16); assemble(H); R,t,T=H['cam']['R'],H['cam']['t'],H['cam']['T']
A=(R@T).T; C=(-R.T@t).ravel()@T; c=bpy.data.cameras.new('c'); c.lens=2.6*36; o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o); sc.camera=o
M=np.eye(4); M[:3,0]=A[:,0]; M[:3,1]=-A[:,1]; M[:3,2]=-A[:,2]; M[:3,3]=C; o.matrix_world=Matrix(M.tolist())
sc.world.node_tree.nodes['Background'].inputs[0].default_value=(.8,.8,.8,1); sc.world.node_tree.nodes['Background'].inputs[1].default_value=.35
area((-.5,-1.8,1.3),(0,0,.8),13,1.6); area((.5,-1.8,1.1),(0,0,.8),13,1.6)
sc.render.filepath='/tmp/ov.png'; bpy.ops.render.render(write_still=True)
a=cv2.imread('/tmp/ov.png'); q=cv2.imread('photo/sq.png'); cv2.imwrite('/tmp/ov3.png',np.hstack([q,a]))
