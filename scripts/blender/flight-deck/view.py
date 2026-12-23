import sys; sys.path.insert(0,'.'); sys.path.insert(0,'../pilot')
from deck import *
def look():
    for o in SHELL+SEATS:
        m=bpy.data.materials.new(o.name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*o['col'],1); b.inputs['Roughness'].default_value=.62; o.data.materials.clear(); o.data.materials.append(m)
    A.im.save('atlas.png')
    m=bpy.data.materials.new('panels'); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(os.path.abspath('atlas.png')); nt.links.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.6
    pm=panel_mesh(); pm.data.materials.append(m)
    m=bpy.data.materials.new('props'); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; t=nt.nodes.new('ShaderNodeVertexColor'); t.layer_name='Alb'; nt.links.new(t.outputs[0],b.inputs['Base Color']); e=nt.nodes.new('ShaderNodeVertexColor'); e.layer_name='Emi'; nt.links.new(e.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=1.; b.inputs['Roughness'].default_value=.45
    pr=props_mesh(P); pr.data.materials.append(m); return pm,pr
def light():
    sc=bpy.context.scene; w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; nt=w.node_tree; bg=nt.nodes['Background']
    # warm band low ahead, cool above
    tc=nt.nodes.new('ShaderNodeTexCoord'); s=nt.nodes.new('ShaderNodeSeparateXYZ'); r=nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'],s.inputs[0]); mr=nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value=-.3; mr.inputs['From Max'].default_value=.8; nt.links.new(s.outputs['Z'],mr.inputs['Value']); nt.links.new(mr.outputs['Result'],r.inputs[0]); nt.links.new(r.outputs[0],bg.inputs[0])
    e=r.color_ramp.elements; e[0].color=(.50,.34,.26,1); e[0].position=0; e[1].color=(.10,.22,.36,1); e[1].position=1; x=e.new(.27); x.color=(1.,.52,.26,1); x=e.new(.45); x.color=(.60,.50,.46,1); bg.inputs[1].default_value=1.7
    d=bpy.data.lights.new('sun','SUN'); d.energy=13; d.angle=math.radians(1.2); d.color=(1,.74,.48); o=bpy.data.objects.new('sun',d); az,el=math.radians(-31),math.radians(15); v=V((math.sin(az)*math.cos(el),math.cos(az)*math.cos(el),math.sin(el))); o.rotation_euler=v.to_track_quat('Z','Y').to_euler(); bpy.context.collection.objects.link(o)
    # cabin glow behind and the panels' own light
    for l,t,en,sz,c in(((0,-2.3,1.20),(0,0,.95),15,.9,(1,.84,.70)),((0,-.62,1.80),(0,-.2,0),6,.5,(1,.84,.66)),((0,.50,1.12),(0,.72,.75),3.2,.9,(.55,1,.9))):
        d=bpy.data.lights.new('a','AREA'); d.energy=en; d.size=sz; d.color=c; o=bpy.data.objects.new('a',d); o.location=l; o.rotation_euler=(V(t)-V(l)).to_track_quat('-Z','Y').to_euler(); bpy.context.collection.objects.link(o)
def shot(name,loc,tgt,fov,w,h,spp=48,exp=0):
    sc=bpy.context.scene; c=bpy.data.cameras.new('c'); c.sensor_fit='VERTICAL'; c.angle=math.radians(fov); c.clip_start=.02; o=bpy.data.objects.new('c',c); o.location=loc; o.rotation_euler=(V(tgt)-V(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.collection.objects.link(o); sc.camera=o
    sc.render.engine='CYCLES'; sc.cycles.samples=spp; sc.cycles.use_denoising=True; sc.cycles.max_bounces=5; sc.render.resolution_x=w; sc.render.resolution_y=h; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=exp; sc.render.filepath=os.path.abspath(name); bpy.ops.render.render(write_still=True)
SEATS=[]
if __name__=='__main__':
    SC,ped=build()
    for sx in(-1,1):
        n=len(SEATS); seat(f's{sx}',SEATS,sx)
        for o in SEATS[n:]: o.data.transform(T(sx*CX,-.02 if sx>0 else -.10,.60))
    look(); 
    for M,sz in SC:
        me=bpy.data.meshes.new('scr'); h=sz/2; me.from_pydata([tuple(M@V(q)) for q in((-h,-h,0),(h,-h,0),(h,h,0),(-h,h,0))],[],[(0,1,2,3)]); o=bpy.data.objects.new('scr',me); bpy.context.collection.objects.link(o); m=bpy.data.materials.new('scr'); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(0,0,0,1); b.inputs['Emission Color'].default_value=(.05,.35,.45,1); b.inputs['Emission Strength'].default_value=1.; me.materials.append(m)
    light(); print('shell faces',sum(len(o.data.polygons) for o in SHELL),'seat',sum(len(o.data.polygons) for o in SEATS)/2,'props',len(P.f))
    shot('d1.png',(.10,-1.62,1.36),(-.12,.6,1.06),50,960,555,24)
