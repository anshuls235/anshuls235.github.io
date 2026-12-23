import sys; sys.path.insert(0,'.')
from deck import *
import mats
SEATS=[]; SUN_AZ,SUN_EL=math.radians(-13),math.radians(5)
def dress(objs):
    ms={}
    for o in objs:
        k=o['mat']; key=(k,tuple(round(x,3) for x in o['col']))
        if key not in ms: ms[key]=mats.make('m_'+k,mats.KIND.get(k,'plastic'),tuple(o['col']),mats.ROUGH.get(k,.6))
        o.data.materials.clear(); o.data.materials.append(ms[key])
        for p in o.data.polygons: p.material_index=0
def panels_mat(name='panels'):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; u=nt.nodes.new('ShaderNodeUVMap'); u.uv_map='UVMap'; t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(os.path.abspath('atlas.png')); nt.links.new(u.outputs[0],t.inputs[0]); nt.links.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.5; return m
def attr_mat(name,layer,emi=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=.42
    t=nt.nodes.new('ShaderNodeVertexColor'); t.layer_name=layer; nt.links.new(t.outputs[0],b.inputs['Base Color'])
    if emi: e=nt.nodes.new('ShaderNodeVertexColor'); e.layer_name=emi; nt.links.new(e.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=1.2
    return m
def light(sun=30,sky=1.9):
    sc=bpy.context.scene; w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; nt=w.node_tree; bg=nt.nodes['Background']
    # the sky as the page draws it: gold round the sun, dusty rose at the horizon, deep blue above
    v=V((math.sin(SUN_AZ)*math.cos(SUN_EL),math.cos(SUN_AZ)*math.cos(SUN_EL),math.sin(SUN_EL)))
    n=lambda t: nt.nodes.new(t); L=nt.links.new
    tc=n('ShaderNodeTexCoord'); s=n('ShaderNodeSeparateXYZ'); L(tc.outputs['Generated'],s.inputs[0]); mr=n('ShaderNodeMapRange'); mr.inputs['From Min'].default_value=-.3; mr.inputs['From Max'].default_value=.8; L(s.outputs['Z'],mr.inputs['Value']); r=n('ShaderNodeValToRGB'); L(mr.outputs['Result'],r.inputs[0])
    e=r.color_ramp.elements; e[0].color=(.40,.28,.24,1); e[0].position=0; e[1].color=(.05,.12,.22,1); e[1].position=1; x=e.new(.27); x.color=(.80,.46,.30,1); x=e.new(.45); x.color=(.42,.36,.38,1)
    d=n('ShaderNodeVectorMath'); d.operation='DOT_PRODUCT'; L(tc.outputs['Generated'],d.inputs[0]); d.inputs[1].default_value=v; p=n('ShaderNodeMath'); p.operation='POWER'; p.use_clamp=True; mx=n('ShaderNodeMath'); mx.operation='MAXIMUM'; L(d.outputs['Value'],mx.inputs[0]); mx.inputs[1].default_value=0; L(mx.outputs[0],p.inputs[0]); p.inputs[1].default_value=9
    m=n('ShaderNodeMix'); m.data_type='RGBA'; L(p.outputs[0],m.inputs[0]); L(r.outputs[0],m.inputs[6]); m.inputs[7].default_value=(2.6,1.35,.55,1); L(m.outputs[2],bg.inputs[0]); bg.inputs[1].default_value=sky
    d=bpy.data.lights.new('sun','SUN'); d.energy=sun; d.angle=math.radians(1.0); d.color=(1,.66,.36); o=bpy.data.objects.new('sun',d); o.rotation_euler=v.to_track_quat('Z','Y').to_euler(); bpy.context.collection.objects.link(o)
    # a warm dome lamp behind, the panels' own light in front
    for l,t,en,sz,c in(((0,-2.2,1.55),(0,-.2,.9),13,.8,(1,.80,.62)),((0,-.62,1.80),(0,-.2,0),5,.4,(1,.82,.62)),((0,.50,1.12),(0,.72,.75),3.0,.9,(.55,1,.92))):
        d=bpy.data.lights.new('a','AREA'); d.energy=en; d.size=sz; d.color=c; o=bpy.data.objects.new('a',d); o.location=l; o.rotation_euler=(V(t)-V(l)).to_track_quat('-Z','Y').to_euler(); bpy.context.collection.objects.link(o)
def screens(SC,e=(.10,.45,.55,1),k=2.2):
    for M,sz in SC:
        me=bpy.data.meshes.new('scr'); h=sz/2; me.from_pydata([tuple(M@V(q)) for q in((-h,-h,0),(h,-h,0),(h,h,0),(-h,h,0))],[],[(0,1,2,3)]); o=bpy.data.objects.new('scr',me); bpy.context.collection.objects.link(o); m=bpy.data.materials.new('scr'); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(0,0,0,1); b.inputs['Emission Color'].default_value=e; b.inputs['Emission Strength'].default_value=k; me.materials.append(m)
def shot(name,loc,tgt,fov,w,h,spp=48,exp=0):
    sc=bpy.context.scene; c=bpy.data.cameras.new('c'); c.sensor_fit='VERTICAL'; c.angle=math.radians(fov); c.clip_start=.02; o=bpy.data.objects.new('c',c); o.location=loc; o.rotation_euler=(V(tgt)-V(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.collection.objects.link(o); sc.camera=o
    sc.render.engine='CYCLES'; sc.cycles.samples=spp; sc.cycles.use_denoising=True; sc.cycles.max_bounces=5; sc.render.resolution_x=w; sc.render.resolution_y=h; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=exp; sc.render.filepath=os.path.abspath(name); bpy.ops.render.render(write_still=True)
if __name__=='__main__':
    SC,ped=build()
    for sx in(-1,1):
        n=len(SEATS); seat('cap' if sx<0 else 'fo',SEATS,sx)
        for o in SEATS[n:]: o.data.transform(T(sx*CX,-.02 if sx>0 else -.34,.60)@(RZ(0) if sx>0 else RZ(-1.91)))
    A.im.save('atlas.png')
    for o in SHELL+SEATS:
        o.data.shade_smooth()
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
    dress(SHELL+SEATS); pm=panel_mesh(); pm.data.materials.append(panels_mat()); pr=props_mesh(P); pr.data.materials.append(attr_mat('props','Alb','Emi')); screens(SC); light()
    print('faces',sum(len(o.data.polygons) for o in SHELL),'props',len(P.f))
    # blender: x right, y ahead, z up
    a=sys.argv[1:] or ['end']
    if 'end' in a: shot('v_end.png',(.02,-1.86,1.27),(-.22,-.1,1.03),36.5,960,540,40)
    if 'wide' in a: shot('v_wide.png',(.1,-1.62,1.36),(-.1,.6,1.05),50,960,540,40)
    if 'phone' in a: shot('v_phone.png',(-.24,-1.62,1.28),(-.5,-.3,.95),58,400,866,40)
