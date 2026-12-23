"""Bakes the light. shell+panels+the empty seat -> one light map; props -> vertex light; captain's seat -> vertex occlusion."""
import sys; sys.path.insert(0,'.')
from view import *
RES=int(sys.argv[1]) if len(sys.argv)>1 else 1024; SPP=int(sys.argv[2]) if len(sys.argv)>2 else 64
def join(objs,name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    if len(objs)>1: bpy.ops.object.join()
    o=bpy.context.object; o.name=name; return o
def alb(o,c):
    a=o.data.color_attributes.new('Col','FLOAT_COLOR','CORNER'); a.data.foreach_set('color',np.tile([*c,1.],len(a.data)).astype(np.float32))
SC,ped=build(); 
seat('fo',SHELL,1)
for o in [o for o in SHELL if o.name.startswith('fo') and o.name not in('foot',)and not o.name.startswith(('foot','floor'))]: o.data.transform(T(CX,-.02,.60))
cap=[]; seat('cap',cap,-1)
for o in SHELL+cap: alb(o,o['col'])
A.im.save('atlas.png')
shell=join(SHELL,'shell'); caps=join(cap,'seat'); pm=panel_mesh(); pr=props_mesh(P)
# a split at sharp edges keeps the bevels crisp
for o in(shell,caps):
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
# light-map unwrap for the still surfaces
if pm.data.uv_layers.get('UVMap'): pass
shell.data.uv_layers.new(name='UVMap'); 
for o in(shell,pm):
    l=o.data.uv_layers.new(name='Light'); o.data.uv_layers.active=l
bpy.ops.object.select_all(action='DESELECT'); shell.select_set(True); pm.select_set(True); bpy.context.view_layer.objects.active=shell
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=.0025,area_weight=0,scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.003,rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
light()
blk=[]
for M,a in((T(0,-2.7,1.2),(4,.05,3)),(T(-1.6,-1.9,1.2),(.05,1.7,3)),(T(1.6,-1.9,1.2),(.05,1.7,3)),(T(0,-1.9,2.1),(4,1.8,.05))): blk.append(rbox('blk',M,*a,(.10,.11,.12),0,coll=blk if False else []))   # the bulkhead behind the camera: keeps the sky out, never shipped
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=SPP; sc.cycles.max_bounces=6; sc.cycles.use_denoising=False
def m_attr(name,layer,emi=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=.8; b.inputs['Specular IOR Level'].default_value=0
    t=nt.nodes.new('ShaderNodeVertexColor'); t.layer_name=layer; nt.links.new(t.outputs[0],b.inputs['Base Color'])
    if emi: e=nt.nodes.new('ShaderNodeVertexColor'); e.layer_name=emi; nt.links.new(e.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=1.2
    return m
img=bpy.data.images.new('lm',RES,RES,float_buffer=True,alpha=True); img.generated_color=(0,0,0,0)
def target(m): t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=img; m.node_tree.nodes.active=t; t.select=True
ms=m_attr('shell','Col'); target(ms); shell.data.materials.clear(); shell.data.materials.append(ms)
for p in shell.data.polygons: p.material_index=0
mp=bpy.data.materials.new('panels'); mp.use_nodes=True; nt=mp.node_tree; b=nt.nodes['Principled BSDF']; uvn=nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map='UVMap'; t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(os.path.abspath('atlas.png')); nt.links.new(uvn.outputs[0],t.inputs[0]); nt.links.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Specular IOR Level'].default_value=0; target(mp); pm.data.materials.append(mp)
mr=m_attr('props','Alb','Emi'); pr.data.materials.append(mr); caps.data.materials.clear(); caps.data.materials.append(m_attr('seat','Col'))
for p in caps.data.polygons: p.material_index=0
# the live displays light the deck too
for M,sz in SC:
    me=bpy.data.meshes.new('scr'); h=sz/2; me.from_pydata([tuple(M@V(q)) for q in((-h,-h,0),(h,-h,0),(h,h,0),(-h,h,0))],[],[(0,1,2,3)]); o=bpy.data.objects.new('scr',me); bpy.context.collection.objects.link(o); m=bpy.data.materials.new('scr'); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(0,0,0,1); b.inputs['Emission Color'].default_value=(.10,.45,.55,1); b.inputs['Emission Strength'].default_value=2.2; me.materials.append(m)
caps.location=(-CX,-.18,.60)      # he shades the deck a little from here
sc.render.bake.use_pass_color=False; sc.render.bake.margin=6; sc.render.bake.margin_type='EXTEND'
bpy.ops.object.select_all(action='DESELECT'); shell.select_set(True); pm.select_set(True); bpy.context.view_layer.objects.active=shell
bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},use_clear=True,target='IMAGE_TEXTURES')
a=np.array(img.pixels[:],np.float32).reshape(RES,RES,4)[::-1]; np.save('lm.npy',a) # OIDN runs in lm.py
def vbake(o,typ,pf,name):
    l=o.data.color_attributes.new(name,'FLOAT_COLOR','CORNER'); o.data.color_attributes.active_color=l
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    if pf: bpy.ops.object.bake(type=typ,pass_filter=pf,target='VERTEX_COLORS')
    else: bpy.ops.object.bake(type=typ,target='VERTEX_COLORS')
    r=np.zeros(len(l.data)*4,np.float32); o.data.color_attributes[name].data.foreach_get('color',r); return r.reshape(-1,4)[:,:3]
L=vbake(pr,'DIFFUSE',{'DIRECT','INDIRECT'},'Bk'); al=np.zeros(len(L)*4,np.float32); pr.data.color_attributes['Alb'].data.foreach_get('color',al); em=al.copy(); pr.data.color_attributes['Emi'].data.foreach_get('color',em)
c=al.reshape(-1,4)[:,:3]*L+em.reshape(-1,4)[:,:3]
print('props light',np.percentile(c,[50,95,99.9]))
AO=vbake(caps,'AO',None,'Ao'); sc_=np.zeros(len(AO)*4,np.float32); caps.data.color_attributes['Col'].data.foreach_get('color',sc_); s=sc_.reshape(-1,4)[:,:3]*(.35+.65*AO)
for l in [l.name for l in shell.data.uv_layers if l.name!='Light']: shell.data.uv_layers.remove(shell.data.uv_layers[l])
for l in [l.name for l in caps.data.uv_layers]: caps.data.uv_layers.remove(caps.data.uv_layers[l])
def final(o,c):
    for n in [a.name for a in o.data.color_attributes]: o.data.color_attributes.remove(o.data.color_attributes[n])
    a=o.data.color_attributes.new('Col','FLOAT_COLOR','CORNER'); a.data.foreach_set('color',np.concatenate([c,np.ones((len(c),1))],1).astype(np.float32).ravel()); o.data.color_attributes.active_color=a; o.data.color_attributes.render_color_index=0
final(pr,np.clip(c/2.,0,1)); final(caps,np.clip(s,0,1)); caps.location=(0,0,0)
for o in list(bpy.data.objects):
    if o not in(shell,pm,pr,caps): bpy.data.objects.remove(o)
import json; json.dump([[list(map(float,(M@V(q))))for q in((-s/2,-s/2,0),(s/2,-s/2,0),(s/2,s/2,0),(-s/2,s/2,0))] for M,s in SC],open('screens.json','w'))
bpy.ops.export_scene.gltf(filepath=os.path.abspath('deck_raw.glb'),export_format='GLB',export_image_format='NONE',export_vertex_color='ACTIVE',export_animations=False,export_yup=True,export_texcoords=True)
print({o.name:(len(o.data.vertices),len(o.data.polygons)) for o in(shell,pm,pr,caps)})
