"""Folds, weave and shade of the clothes: fine mesh -> one picture (normal x, normal y, shade)."""
import bpy, sys, numpy as np, cv2, math
sys.path.insert(0,'../flight-deck')
import mats
def cloth_mat(name,kind):
    m=bpy.data.materials.new(name); m.use_nodes=True; g=mats.N(m); b=m.node_tree.nodes['Principled BSDF']
    if kind=='pants':   # stretched creases at the hip and behind the knee
        w=g.noise(9,3,.5,1.2,g.scale(.35,1.5,1.)); k=g.ramp(g.math('ABSOLUTE',g.math('SUBTRACT',w,.5)),.09,.0); h=g.math('ADD',g.math('MULTIPLY',k,-.5),g.noise(6,2)); n=g.bump(h,.006,.5)
    elif kind=='hands':  # knuckle lines and tendons, very light
        n=g.bump(g.noise(70,4,.6),.0012,.8)
    elif kind=='jacket': n=g.bump(g.noise(16,3,.5,.4),.0035,.6)
    else: n=g.bump(g.noise(40,2),.001,.5)
    m.node_tree.links.new(n,b.inputs['Normal']); return m
def bake(sc,low,hi,res):
    for h in hi: h.data.materials.clear(); h.data.materials.append(cloth_mat(h.name,h.name.split('_')[1].split('.')[0]))
    for h in hi:
        for p in h.data.polygons: p.material_index=0
    m=low.data.materials[0]; m.use_nodes=True; nt=m.node_tree; low.data.uv_layers.active=low.data.uv_layers[0]
    hide=[o for o in bpy.data.objects if o.type=='MESH' and o!=low and o not in hi]; old=[o.hide_render for o in hide]
    for o in hide: o.hide_render=True
    arm=[x for x in low.modifiers if x.type=='ARMATURE']; 
    for a in arm: a.show_render=a.show_viewport=False
    sc.render.engine='CYCLES'; sc.cycles.use_denoising=False; out=[]
    for typ,spp in(('NORMAL',4),('AO',48)):
        img=bpy.data.images.new(typ,res,res,float_buffer=True,alpha=False); img.colorspace_settings.name='Non-Color'; img.generated_color=(.5,.5,1,1) if typ=='NORMAL' else (1,1,1,1); t=nt.nodes.new('ShaderNodeTexImage'); t.image=img; nt.nodes.active=t
        bpy.ops.object.select_all(action='DESELECT'); [h.select_set(True) for h in hi]; low.select_set(True); bpy.context.view_layer.objects.active=low; sc.cycles.samples=spp
        if sc.world: sc.world.light_settings.distance=.07
        bpy.ops.object.bake(type=typ,use_selected_to_active=True,cage_extrusion=.014,max_ray_distance=.03,use_clear=False,margin=8,target='IMAGE_TEXTURES',**({'normal_space':'TANGENT'} if typ=='NORMAL' else {}))
        out.append(np.array(img.pixels[:],np.float32).reshape(res,res,4)[::-1,:,:3].copy())
    n,a=out; a=cv2.GaussianBlur(a[...,0],(0,0),1.0); im=np.stack([n[...,0],n[...,1],a],-1); cv2.imwrite('cloth.png',(np.clip(im,0,1)*255+.5).astype(np.uint8)[...,::-1])
    cv2.imwrite('cloth_n.png',(np.clip(n,0,1)*255).astype(np.uint8)[...,::-1])
    for o,h in zip(hide,old): o.hide_render=h
    for a_ in arm: a_.show_render=a_.show_viewport=True
    for h in hi: bpy.data.objects.remove(h)
    for t in [t for t in nt.nodes if t.type=='TEX_IMAGE']: nt.nodes.remove(t)
