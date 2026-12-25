from finish import *
from mathutils import Matrix as Mx
def join(objs,name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); o=bpy.context.object; o.name=name; return o
def paint(o,c):
    a=o.data.color_attributes.get('Col') or o.data.color_attributes.new('Col','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.tile([*c,1.],len(o.data.vertices)).astype(np.float32))
if __name__=='__main__':
    sc=setup(700,12); H,O=build_all(); ro=O['rig']
    SK=tuple(np.load('skin_lin.npy')*[.96,.96,.96])
    paint(O['jacket'],NAVY); paint(O['tee'],TEE); paint(O['pants'],PANTS); paint(O['hands'],SK)
    # nails and knuckles stay plain at this size; feet become shoes
    P=O['pants']; col=P.data.color_attributes['Col']; 
    for i,v in enumerate(P.data.vertices):
        if v.co.z<-.72: col.data[i].color=(.02,.018,.017,1)
    def deci(o,r):
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
        m=o.modifiers.new('d','DECIMATE'); m.ratio=r; bpy.ops.object.modifier_move_to_index(modifier='d',index=0); bpy.ops.object.modifier_apply(modifier='d')
    def cut(o,test):
        bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[f for f in bm.faces if test(f.calc_center_median())],context='FACES'); bm.to_mesh(o.data); bm.free()
    cut(O['tee'],lambda c:c.y>(-.02 if c.z<.55 else -.052) or abs(c.x)>(.075 if c.z<.54 else .11) or c.z<.07 or (c.z>.575 and abs(c.x)>.068)); cut(O['pants'],lambda c:(c.z>.10 and c.y>.06) or c.z<-.745 or (c.z<-.70 and c.y<-.06))
    # the fine cloth keeps every fold; the page gets a light mesh with those folds painted on
    parts=[O['jacket'],O['tee'],O['pants'],O['hands'],O['bits']]; hi=[]
    for o in parts:
        h=o.copy(); h.data=o.data.copy(); bpy.context.collection.objects.link(h); h.modifiers.clear(); h.parent=None; h.name='hi_'+o.name; hi.append(h)
    J=O['jacket']; P0=np.array([v.co for v in J.data.vertices]); fj=[list(p.vertices) for p in J.data.polygons]; edge=set(i for L in boundary(fj) for i in L)
    P1=lsmooth(P0,fj,14,fix=edge); J.data.vertices.foreach_set('co',P1.ravel()); J.data.update()
    deci(J,.14); deci(O['pants'],.30); deci(O['tee'],.5)
    for o in parts:
        for l in list(o.data.uv_layers): o.data.uv_layers.remove(l)
        o.data.uv_layers.new(name='UVMap'); o.data.uv_layers.active=o.data.uv_layers[0]
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.003); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
        k={'jacket':1.,'hands':1.1,'tee':.7,'pants':.55,'bits':.35}[[n for n in('jacket','tee','pants','hands','bits') if O[n]==o][0]]
        d=o.data.uv_layers[0].data; a=np.zeros(len(d)*2,np.float32); d.foreach_get('uv',a); d.foreach_set('uv',a*k)
    body=join(parts,'body')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.003,rotate=False); bpy.ops.object.mode_set(mode='OBJECT')
    m=bpy.data.materials.new('body'); body.data.materials.clear(); body.data.materials.append(m)
    for p in body.data.polygons: p.material_index=0
    import cloth; cloth.bake(sc,body,hi,1024)
    # how the jacket hangs with his hands on the controls, as a shape the page can fade out
    at=body.data.attributes['hang'].data; d=np.zeros(len(at)*3,np.float32); at.foreach_get('vector',d); d=d.reshape(-1,3); print('hang mm',np.abs(d).max(0)*1000)
    body.shape_key_add(name='Basis'); sk=body.shape_key_add(name='controls'); sk.value=0
    for i,v in enumerate(body.data.vertices): sk.data[i].co=v.co+Vector(d[i])
    body.data.attributes.remove(body.data.attributes['hang'])
    eyes_=[p for p in O['parts'] if p.name.startswith('eye')]; hairp=[p for p in O['parts'] if not p.name.startswith('eye')]
    hr=hairp[0]; hr.name='hair'; m=bpy.data.materials.new('hair'); hr.data.materials.clear(); hr.data.materials.append(m)
    for p in hr.data.polygons: p.material_index=0
    O['head'].name='head'
    O['teeth'].data.materials.clear(); O['teeth'].data.materials.append(bpy.data.materials.new('teeth'))
    for e in eyes_: e.data.materials.clear(); e.data.materials.append(bpy.data.materials.new('eye'))
    O['mane'].data.materials.clear(); O['mane'].data.materials.append(bpy.data.materials.new('mane'))
    O['head'].data.materials.clear(); O['head'].data.materials.append(bpy.data.materials.new('face'))
    N=37; sc.render.fps=24; sc.frame_start=0; sc.frame_end=N-1; ro.animation_data_clear()
    for i in range(N):
        pose(ro,i/(N-1)); 
        for p in ro.pose.bones: p.keyframe_insert('rotation_quaternion',frame=i)
        for b in('root',): ro.pose.bones[b].keyframe_insert('location',frame=i)
    for o in list(bpy.data.objects):
        if o.type in('LIGHT','CAMERA') or o.name.startswith(('col','cap')): bpy.data.objects.remove(o)
    sc.frame_set(0)
    print({o.name:(len(o.data.vertices),sum(len(p.vertices)-2 for p in o.data.polygons)) for o in bpy.data.objects if o.type=='MESH'})
    bpy.ops.export_scene.gltf(filepath=os.path.abspath('pilot_raw.glb') if 'os' in globals() else 'pilot_raw.glb',export_format='GLB',export_animations=True,export_frame_range=True,export_force_sampling=True,export_optimize_animation_size=True,export_image_format='NONE',export_vertex_color='ACTIVE',export_all_influences=False,export_morph_normal=False,export_materials='EXPORT',export_texcoords=True,export_yup=True,export_def_bones=False)
