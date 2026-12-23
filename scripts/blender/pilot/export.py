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
    SK=(.52,.245,.125)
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
    cut(O['tee'],lambda c:c.y>-.02 or abs(c.x)>.11); cut(O['pants'],lambda c:c.z>.10 or (c.z>.06 and c.y>.02) or c.z<-.745 or (c.z<-.70 and c.y<-.06))
    deci(O['jacket'],.55); deci(O['pants'],.30); deci(O['tee'],.5)
    # clothes that nobody can see go: the tee behind the back, trousers under the jacket
    body=join([O['jacket'],O['tee'],O['pants'],O['hands'],O['bits']],'body')
    m=bpy.data.materials.new('body'); body.data.materials.clear(); body.data.materials.append(m)
    for p in body.data.polygons: p.material_index=0
    eyes_=[p for p in O['parts'] if p.name.startswith('eye')]; hairp=[p for p in O['parts'] if not p.name.startswith('eye')]
    hr=join(hairp,'hair'); m=bpy.data.materials.new('hair'); hr.data.materials.clear(); hr.data.materials.append(m)
    for p in hr.data.polygons: p.material_index=0
    O['head'].name='head'
    O['teeth'].data.materials.clear(); O['teeth'].data.materials.append(bpy.data.materials.new('teeth'))
    for e in eyes_: e.data.materials.clear(); e.data.materials.append(bpy.data.materials.new('eye'))
    O['head'].data.materials.clear(); O['head'].data.materials.append(bpy.data.materials.new('face'))
    N=25; sc.render.fps=24; sc.frame_start=0; sc.frame_end=N-1; ro.animation_data_clear()
    for i in range(N):
        pose(ro,i/(N-1)); 
        for p in ro.pose.bones: p.keyframe_insert('rotation_quaternion',frame=i)
        for b in('root',): ro.pose.bones[b].keyframe_insert('location',frame=i)
    for o in list(bpy.data.objects):
        if o.type in('LIGHT','CAMERA') or o.name.startswith(('col','cap')): bpy.data.objects.remove(o)
    sc.frame_set(0)
    print({o.name:(len(o.data.vertices),sum(len(p.vertices)-2 for p in o.data.polygons)) for o in bpy.data.objects if o.type=='MESH'})
    bpy.ops.export_scene.gltf(filepath=os.path.abspath('pilot_raw.glb') if 'os' in globals() else 'pilot_raw.glb',export_format='GLB',export_animations=True,export_frame_range=True,export_force_sampling=True,export_optimize_animation_size=True,export_image_format='NONE',export_vertex_color='ACTIVE',export_all_influences=False,export_morph_normal=False,export_materials='EXPORT',export_yup=True,export_def_bones=False)
