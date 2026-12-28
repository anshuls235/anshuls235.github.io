"""The bare head, evenly lit, straight on: where his features are on the mesh. refview.py TEX out"""
from where import FIRST
import sys
from bv import *
z=np.load('skinmesh2.npz'); S=reset(); light(S,.9,.6,(0,.3,1)); fl=np.stack([z['UV'][:,0],1-z['UV'][:,1]],1); o=mesh('s',z['V'],z['T'],fl,z['N']); o.data.materials.append(mat('m',sys.argv[1]))
from load_pilot import ridden
for e in('eye0','eye1'):
    q=ridden(e); x=mesh(e,q['V'],q['T'],np.stack([q['UV'][:,0],1-q['UV'][:,1]],1)); x.data.materials.append(mat(e,FIRST+'eye_full.png'))
c=np.load('cap.npz'); x=mesh('cap',c['V'],c['T'],None,c['N']); x.data.materials.append(mat('cap',col=(.02,.02,.02)))
cam(S,(0,.03,.0),0,0,1.0,16,1000); S.camera.matrix_world.translation.x=0; shoot(S,sys.argv[2],12)
