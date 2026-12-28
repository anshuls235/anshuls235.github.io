"""Bakes the scan onto the new skin mesh in Cycles. facebake.py colour|normal|ao|thick|oldface SIZE"""
from where import PRIVATE, FIRST
import sys
from bv import *; import cv2
what,N=sys.argv[1],int(sys.argv[2]); S=reset()
z=np.load('skinmesh2.npz'); fl=lambda uv:np.stack([uv[:,0],1-uv[:,1]],1)
o=mesh('skin',z['V'],z['T'],fl(z['UV']),z['N']); im=bpy.data.images.new('b',N,N,float_buffer=True,alpha=True); im.colorspace_settings.name='Non-Color'
m=mat('t'); o.data.materials.append(m); t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=im; m.node_tree.nodes.active=t
B=S.render.bake; B.margin=0; B.use_clear=True; S.render.bake.target='IMAGE_TEXTURES'
def emit(m,out): n=m.node_tree; e=n.nodes.new('ShaderNodeEmission'); n.links.new(out,e.inputs[0]); n.links.new(e.outputs[0],n.nodes['Material Output'].inputs[0])
if what in('colour','normal'):
    from skinmesh import scan
    V,Nn,U,T,M=scan(); s=mesh('scan',V,T,fl(U),Nn); sm=mat('s',PRIVATE+'scan_bust_color.png',emit=what=='colour'); 
    sm.node_tree.nodes['Image Texture'].image.colorspace_settings.name='Non-Color'
    bc=mat('cloth',col=(.05,.1,.3),emit=False)
    if what=='colour': emit(bc,bc.node_tree.nodes.new('ShaderNodeRGB').outputs[0])
    else:
        n=sm.node_tree; x=n.nodes.new('ShaderNodeTexImage'); x.image=bpy.data.images.load(PRIVATE+'scan_norm.png'); x.image.colorspace_settings.name='Non-Color'; nm=n.nodes.new('ShaderNodeNormalMap'); nm.inputs[0].default_value=.9; n.links.new(x.outputs[0],nm.inputs['Color']); n.links.new(nm.outputs[0],n.nodes['Principled BSDF'].inputs['Normal'])
    s.data.materials.append(sm); s.data.materials.append(bc); s.data.polygons.foreach_set('material_index',M.astype(int))
    B.use_selected_to_active=True; B.cage_extrusion=.012; B.max_ray_distance=.030; s.select_set(True); S.cycles.samples=1 if what=='colour' else 4
elif what=='oldface':
    # what the page wears now, carried to the new map (its lids, lips and neck were tidied by hand)
    from load_pilot import H; old=np.concatenate([H['UV'],np.zeros((len(z['V'])-len(H['UV']),2))]); src=z['src']; full=np.zeros((len(z['V']),2)); base=np.concatenate([H['UV'],np.full((int(len(src)-len(H['UV'])),2),.5)]); full=base[src] if src.max()<len(base) else base
    l=o.data.uv_layers.new(name='old'); l.data.foreach_set('uv',fl(full)[z['T'].ravel()].astype(np.float32).ravel()); n=m.node_tree; x=n.nodes.new('ShaderNodeTexImage'); x.image=bpy.data.images.load(FIRST+'face_full.png'); x.image.colorspace_settings.name='Non-Color'; u=n.nodes.new('ShaderNodeUVMap'); u.uv_map='old'; n.links.new(u.outputs[0],x.inputs[0]); emit(m,x.outputs[0]); m.node_tree.nodes.active=t; S.cycles.samples=1
else:
    c=dict(np.load('cap.npz')); c['T']=c['T'][c['V'][c['T']][:,:,1].min(1)>.080]      # his hair is short below that now
    if what=='ao':
        from load_pilot import skinned,J,g; mesh('cap',c['V'],c['T']); b=skinned('body'); k=b['names'].index('head'); I=b['ibm'][k]; mesh('body',b['V']@I[:3,:3].T+I[:3,3],b['T'])
        for e in('eye0','eye1'):
            from load_pilot import ridden; q=ridden(e); mesh(e,q['V'],q['T'])
        w=bpy.data.worlds.new('w'); S.world=w; w.light_settings.distance=.16; S.cycles.samples=96
    else:
        n=m.node_tree; a=n.nodes.new('ShaderNodeAmbientOcclusion'); a.inside=True; a.samples=16; a.inputs['Distance'].default_value=.022; emit(m,a.outputs['AO']); m.node_tree.nodes.active=t; S.cycles.samples=8
        # the ears are thin sheets on the still piece: close them against the face behind
o.select_set(True); bpy.context.view_layer.objects.active=o
bpy.ops.object.bake(type={'normal':'NORMAL','ao':'AO'}.get(what,'EMIT'))
a=np.array(im.pixels[:],np.float32).reshape(N,N,4)[::-1]; np.save(f'bk_{what}.npy',a.astype(np.float16)); cv2.imwrite(f'look_bk_{what}.png',(np.clip(a[...,[2,1,0]],0,1)*255).astype(np.uint8)); print(what,a.mean((0,1)))
