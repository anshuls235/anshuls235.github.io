"""quick look at the guides with the skin, in Blender: python hairlook.py out.png yaw pitch"""
import sys
from bv import *; import numpy as np
S=reset(); z=np.load('shapes.npz'); mesh('skin',z['V'],z['T']).data.materials.append(mat('s',col=(.55,.36,.27)))
s=np.load('strands.npz'); P=s['P']; mesh('scalp',s['sV'],s['sT'],N=s['sN']).data.materials.append(mat('k',col=(.05,.03,.025))); rng=np.random.default_rng(1); n=len(P); Q=[]
for c in range(7):
    o=rng.normal(size=(n,3)); o*=.0011/np.linalg.norm(o,axis=1,keepdims=True)*rng.random((n,1))**.5*1.5; k=np.linspace(1,.45,P.shape[1])[None,:,None]; Q.append(P+o[:,None]*k)
Q=np.concatenate(Q); Z=s['F'];  cu=bpy.data.hair_curves.new('h'); cu.add_curves([Q.shape[1]]*len(Q)); cu.points.foreach_set('position',Q.astype(np.float32).ravel()); cu.set_types(type='CATMULL_ROM')
ra=cu.attributes.new('radius','FLOAT','POINT'); ra.data.foreach_set('value',np.tile(np.linspace(1,.4,Q.shape[1])*.00011,len(Q)).astype(np.float32)); Z=s['F']; Z=np.stack([Z[:,0],Z[:,1]*.6+Z[:,0]*.4,Z[:,1],Z[:,1]*.5+Z[:,2]*.5,Z[:,2],Z[:,3],Z[:,3]*.5+Z[:,4]*.5,Z[:,4]],1); fc=bpy.data.hair_curves.new('f'); fc.add_curves([8]*len(Z)); fc.points.foreach_set('position',Z.astype(np.float32).ravel()); fc.set_types(type='CATMULL_ROM'); q=fc.attributes.new('radius','FLOAT','POINT'); q.data.foreach_set('value',np.tile(np.linspace(1,.3,8)*.00008,len(Z)).astype(np.float32)); S.collection.objects.link(bpy.data.objects.new('f',fc)); ob=bpy.data.objects.new('h',cu); S.collection.objects.link(ob); m=bpy.data.materials.new('hair'); m.use_nodes=True; nt=m.node_tree; b=nt.nodes.new('ShaderNodeBsdfHairPrincipled'); b.parametrization='MELANIN'; b.inputs['Melanin'].default_value=.93; nt.links.new(b.outputs[0],nt.nodes['Material Output'].inputs[0]); cu.materials.append(m); fc.materials.append(m)
light(S,.9,3.); V=eval(sys.argv[2])
for i,(y,p) in enumerate(V): cam(S,(0,(.0 if len(V)<4 else .055),0),y,p,1.2,(9 if len(V)<4 else 15),560); shoot(S,f'look_hl{i}.png',24)
from PIL import Image; I=[Image.open(f'look_hl{i}.png').convert('RGB') for i in range(len(V))]; o=Image.new('RGB',(560*len(I),560)); [o.paste(x,(560*i,0)) for i,x in enumerate(I)]; o.save(sys.argv[1])
