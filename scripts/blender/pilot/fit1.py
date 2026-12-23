# render base head frontal + get landmark->surface correspondences
import bpy, numpy as np, sys, math
sys.path.insert(0,'.'); sys.path.insert(0,'..')
import base
from mathutils import Vector
from mathutils.bvhtree import BVHTree
V0,V,fs,g,uvs,fuv=base.get()
B=[f for f,x in zip(fs,g) if x=='body']
eyes=[f for f,x in zip(fs,g) if x in('helper-l-eye','helper-r-eye')]
P=base.bl(V)
bpy.ops.wm.read_factory_settings(use_empty=True)
def mesh(name,P,F,col,rough=.6):
    used=sorted(set(i for f in F for i in f)); m={u:i for i,u in enumerate(used)}
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(P[u]) for u in used],[],[[m[i] for i in f] for f in F]); me.update()
    for p in me.polygons: p.use_smooth=True
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    mt=bpy.data.materials.new(name); mt.use_nodes=True; b=mt.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; me.materials.append(mt); return o
body=mesh('b',P,B,(.55,.33,.22))
lips=[f for f in B]
mesh('e',P,eyes,(.8,.8,.8),.2)
# iris discs
for s in('l','r'):
    vi=sorted(set(i for f,x in zip(fs,g) if x==f'helper-{s}-eye' for i in f)); c=P[vi].mean(0); r=(P[vi,1].max()-P[vi,1].min())/2; print('eye',s,c,r)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.0065,location=(c[0],c[1]-r+.0035,c[2])); o=bpy.context.object; mt=bpy.data.materials.new('i'); mt.use_nodes=True; mt.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.01,.01,.01,1); o.data.materials.append(mt)
hz=P[:13380,2].max(); print('top',hz)
cx=Vector((0,-3,hz-.115)); cam=bpy.data.cameras.new('c'); cam.lens=200; cam.sensor_width=36; co=bpy.data.objects.new('c',cam); bpy.context.collection.objects.link(co); co.location=cx; co.rotation_euler=(math.pi/2,0,0)
sc=bpy.context.scene; sc.camera=co
for l,e in(((-1,-2,hz+.6),60),((1.5,-2,hz+.2),30)):
    d=bpy.data.lights.new('a','AREA'); d.energy=e; d.size=1; o=bpy.data.objects.new('a',d); o.location=l; o.rotation_euler=(Vector((0,0,hz-.12))-Vector(l)).to_track_quat('-Z','Y').to_euler(); bpy.context.collection.objects.link(o)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.2,.2,.22,1)
sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.render.resolution_x=sc.render.resolution_y=800; sc.render.filepath='base_front.png'
bpy.ops.render.render(write_still=True)
import lm
im,L,M=lm.detect('base_front.png'); print('found',L is not None); print(M)
# raycast
me=body.data; bvh=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get())
used=sorted(set(i for f in B for i in f))
f=200/36*800
cor=np.zeros((len(L),3)); ok=np.zeros(len(L),bool)
for i,p in enumerate(L):
    d=Vector(((p[0]-400)/f,1,-(p[1]-400)/f)).normalized()
    h=bvh.ray_cast(cx,d)
    if h[0] is not None: cor[i]=h[0]; ok[i]=True
np.savez('corr.npz',cor=cor,ok=ok); print(ok.sum(),len(ok))
import cv2
for p in L: cv2.circle(im,(int(p[0]),int(p[1])),1,(0,255,0),-1)
cv2.imwrite('base_front_lm.png',im)
