"""small bpy helpers: make meshes from arrays, look at them. Axes: head-bone frame (x left, y up, z ahead)."""
import bpy,sys,math,numpy as np
from mathutils import Vector,Matrix
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.device='CPU'; S.view_settings.view_transform='Standard'; S.render.threads_mode='AUTO'; return S
def mesh(name,V,T,UV=None,N=None):
    me=bpy.data.meshes.new(name); me.from_pydata(np.asarray(V).tolist(),[],np.asarray(T).tolist()); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    if UV is not None:
        l=me.uv_layers.new(name='UVMap'); uv=np.asarray(UV); uv=uv[np.asarray(T).ravel()] if uv.ndim==2 else uv.reshape(-1,2); l.data.foreach_set('uv',uv.astype(np.float32).ravel())
    if N is not None: me.normals_split_custom_set_from_vertices(np.asarray(N).tolist())
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); return o
def mat(name,img=None,col=(.8,.8,.8),emit=False,rough=.6,flip=True,alpha=False):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree; b=n.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=rough; b.inputs['Base Color'].default_value=(*col,1)
    if img is not None:
        t=n.nodes.new('ShaderNodeTexImage'); t.image=img if not isinstance(img,str) else bpy.data.images.load(img); n.links.new(t.outputs[0],b.inputs['Base Color'])
        if emit: e=n.nodes.new('ShaderNodeEmission'); n.links.new(t.outputs[0],e.inputs[0]); n.links.new(e.outputs[0],n.nodes['Material Output'].inputs[0])
    return m
def cam(S,at,yaw,pitch=0,dist=1.2,fov=16,size=700):
    a,p=math.radians(yaw),math.radians(pitch); d=Vector((math.sin(a)*math.cos(p),math.sin(p),math.cos(a)*math.cos(p))); c=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); S.collection.objects.link(c); z=d; x=Vector((0,1,0)).cross(z).normalized(); y=z.cross(x); M=Matrix((x,y,z)).transposed().to_4x4(); M.translation=Vector(at)+d*dist; c.matrix_world=M; c.data.angle=math.radians(fov); S.camera=c; S.render.resolution_x=S.render.resolution_y=size; return c
def light(S,world=.6,sun=2.5,d=(-.5,.6,.8)):
    w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[1].default_value=world; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1)
    l=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN')); S.collection.objects.link(l); l.data.energy=sun; l.data.angle=.35; l.rotation_euler=Vector(d).to_track_quat('Z','Y').to_euler()
def shoot(S,out,spp=16): S.cycles.samples=spp; S.cycles.use_denoising=False; S.render.filepath=out; bpy.ops.render.render(write_still=True)
