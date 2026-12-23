"""Bakes the finished look: colour, creases, wear and light together, one picture for everything
that stands still; one for the captain's chair (it turns, so only its colour and shade)."""
from scene import *
RES=int(sys.argv[1]) if len(sys.argv)>1 else 1024; SPP=int(sys.argv[2]) if len(sys.argv)>2 else 64
import json
def sel(*o):
    bpy.ops.object.select_all(action='DESELECT')
    for x in o: x.select_set(True)
    bpy.context.view_layer.objects.active=o[0]
SC,ped=build(); seat('fo',SHELL,1)
for o in [o for o in SHELL if o.name.startswith('fo') and not o.name.startswith(('foot','floor'))]: o.data.transform(T(CX,-.02,.60))
# the co-pilot's seat foot carries the same name as other parts: move it by where it is
cap=[]; seat('cap',cap,-1)
A.im.save('atlas.png'); dress(SHELL+cap)
# sheen of each part, kept per vertex: how rough, how shiny
SH=dict(leather=(.55,.55),fleece=(1.,.0),floor=(1.,.0),belt=(.9,.15),metal=(.25,1.),black=(.45,.45),dark=(.5,.35),panel=(.5,.35),shell=(.7,.22),trim=(.45,.4),pad=(.6,.35),teal=(.4,.5))
for o in SHELL+cap:
    r,s=SH.get(o['mat'],(.6,.3)); a=o.data.color_attributes.new('Col','FLOAT_COLOR','CORNER'); a.data.foreach_set('color',np.tile([r,s,{'leather':1.,'fleece':.5}.get(o['mat'],0.),1.],len(a.data)).astype(np.float32))
    # how much of the picture each part deserves
    w=1.
    if o.name.startswith(('floor','bulk','foot','base','pedal','cons','low')): w=.55
    if o.name.startswith(('fo','btop','fl','head','shell','pocket')) and not o.name.startswith(('floor','foot')): w=1.5
    o['w']=w
from mathutils.bvhtree import BVHTree
def path():
    """every place the page's camera can stand, wide and narrow screens"""
    ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(min(1,max(0,(x-a)/(b-a)))); out=[]
    for sh in([(-.1,1.27,-.5,-.12,1.16,-5),(-.1,1.33,1.78,-.27,1.0,-.6),(-.24,1.28,1.62,-.5,.95,.3)],[(-.1,1.27,-.5,-.14,1.16,-5),(.1,1.36,1.62,-.1,1.05,-.6),(.02,1.27,1.86,-.22,1.03,.1)],[(-.1,1.27,-.5,-.14,1.16,-5),(.1,1.36,1.62,-.1,1.05,-.6),(.02,1.27,1.86,-.42,1.03,.1)]):
        A=[np.array(x) for x in sh]
        for q in np.linspace(0,1,17):
            b=ss(.04,.42,q); c=ss(.44,.76,q); v=(A[0]*(1-b)+A[1]*b)*(1-c)+A[2]*c; out.append((V((v[0],-v[2],v[1])),V((v[3],-v[5],v[4]))))
    return out
def seen(objs):
    """per object, how near the camera comes to each face it can see; 0 for never"""
    vs=[];fs=[]
    for o in objs:
        b=len(vs); M=o.matrix_world; vs+=[M@v.co for v in o.data.vertices]; fs+=[[b+i for i in p.vertices] for p in o.data.polygons]
    bv=BVHTree.FromPolygons(vs,fs); cams=path(); res=[]
    for o in objs:
        me=o.data; r=np.zeros(len(me.polygons)); 
        for k,p in enumerate(me.polygons):
            pts=[p.center]+([(p.center*.25+me.vertices[i].co*.75) for i in p.vertices] if p.area>2e-5 else [])
            best=9.
            for e,t in cams[::1]:
                ax=(t-e).normalized()
                for c in pts:
                    d=c-e; L=d.length
                    if L>best or d.dot(ax)<.42*L: continue
                    h=bv.ray_cast(e,d/L,L-.004)
                    if h[0] is None: best=L; break
            r[k]=0 if best==9. else best
        res.append(r)
    return res
import time; t0=time.time()
pm=panel_mesh(); pm.data.materials.append(panels_mat()); pr=props_mesh(P); pr.data.materials.append(attr_mat('props','Alb','Emi'))
allo=SHELL+[pm,pr]; S_=seen(allo); print('visibility',time.time()-t0,sum((r>0).sum() for r in S_),sum(len(r) for r in S_))
HID=[]
def split(o,r):
    """keep the seen faces and one ring around them; the rest only shades the bake"""
    me=o.data; vk=set()
    for p,x in zip(me.polygons,r):
        if x>0: vk.update(p.vertices)
    keep=[any(i in vk for i in p.vertices) and (x>0 or sum(i in vk for i in p.vertices)>=2) for p,x in zip(me.polygons,r)]
    h=o.copy(); h.data=me.copy(); bpy.context.collection.objects.link(h); HID.append(h)
    for ob,flip in((o,False),(h,True)):
        bm=bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm,geom=[f for f,k in zip(bm.faces,keep) if k==flip],context='FACES'); bm.to_mesh(ob.data); bm.free()
    return len(o.data.polygons)
for o,r in zip(allo[:-2],S_[:-2]):
    o['w']=min(2.4,(2.0/np.percentile(r[r>0],25))) if (r>0).any() else 0
    if split(o,r)==0: SHELL.remove(o); bpy.data.objects.remove(o)
pm['w']=1.3
prs=S_[-1]>0
def uvs(objs,name):
    """unwrap each part, scaled by its weight, then pack"""
    for o in objs:
        for l in [l.name for l in o.data.uv_layers if l.name!='UVMap']: o.data.uv_layers.remove(o.data.uv_layers[l])
        l=o.data.uv_layers.new(name=name); o.data.uv_layers.active=l
    sel(*objs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=.002,area_weight=0,scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    for o in objs:
        w=o.get('w',1.); d=o.data.uv_layers[name].data; a=np.zeros(len(d)*2,np.float32); d.foreach_get('uv',a); d.foreach_set('uv',a*w)
    sel(*objs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0022,rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
uvs(SHELL+[pm],'Light'); uvs(cap,'Light')
def join(objs,name): sel(*objs); bpy.ops.object.join(); o=bpy.context.object; o.name=name; return o
shell=join(SHELL,'shell'); caps=join(cap,'seat')
for o in(shell,caps): sel(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
screens(SC); light()
for M,a in((T(0,-2.7,1.2),(4,.05,3)),(T(-1.6,-1.9,1.2),(.05,1.7,3)),(T(1.6,-1.9,1.2),(.05,1.7,3)),(T(0,-1.9,2.1),(4,1.8,.05))): 
    b=rbox('blk',M,*a,(.10,.11,.12),0,coll=[]); b.data.materials.append(mats.make('blk','plain',(.10,.11,.12)))
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=SPP; sc.cycles.max_bounces=6; sc.cycles.use_denoising=False; sc.cycles.sample_clamp_indirect=6
def target(o,img):
    for s in o.material_slots:
        n=s.material.node_tree.nodes; t=n.new('ShaderNodeTexImage'); t.image=img; 
        u=n.new('ShaderNodeUVMap'); u.uv_map='Light'; s.material.node_tree.links.new(u.outputs[0],t.inputs[0])
        for x in n: x.select=False
        t.select=True; n.active=t
def bake(objs,res,typ,pf,out,color=True,spp=None):
    img=bpy.data.images.new(out,res,res,float_buffer=True,alpha=True); img.generated_color=(0,0,0,0)
    for o in objs: target(o,img); o.data.uv_layers.active=o.data.uv_layers['Light']
    if spp: sc.cycles.samples=spp
    sc.render.bake.margin=6; sc.render.bake.margin_type='EXTEND'; sel(*objs)
    k=dict(type=typ,use_clear=True,target='IMAGE_TEXTURES')
    if pf: k['pass_filter']=pf
    bpy.ops.object.bake(**k); a=np.array(img.pixels[:],np.float32).reshape(res,res,4)[::-1]; np.save(out+'.npy',a); print('baked',out,a[...,:3].mean())
caps.location=(-CX,-.34,.60); caps.rotation_euler=(0,0,-1.91)      # he shades the deck from where the shot rests
bpy.context.view_layer.update()
bake([pm],RES,'DIFFUSE',{'DIRECT','INDIRECT'},'lm_panels'); bake([shell],RES,'DIFFUSE',{'DIRECT','INDIRECT'},'lm_shell'); bake([shell],RES,'DIFFUSE',{'COLOR'},'lm_color',spp=24)
def vbake(o,typ,pf,name):
    l=o.data.color_attributes.new(name,'FLOAT_COLOR','CORNER'); o.data.color_attributes.active_color=l; sel(o)
    if pf: bpy.ops.object.bake(type=typ,pass_filter=pf,target='VERTEX_COLORS')
    else: bpy.ops.object.bake(type=typ,target='VERTEX_COLORS')
    r=np.zeros(len(l.data)*4,np.float32); o.data.color_attributes[name].data.foreach_get('color',r); return r.reshape(-1,4)[:,:3]
L=vbake(pr,'DIFFUSE',{'DIRECT','INDIRECT'},'Bk'); al=np.zeros(len(L)*4,np.float32); pr.data.color_attributes['Alb'].data.foreach_get('color',al); em=al.copy(); pr.data.color_attributes['Emi'].data.foreach_get('color',em)
c=al.reshape(-1,4)[:,:3]*L+em.reshape(-1,4)[:,:3]; print('props light',np.percentile(c,[50,95,99.9]))
# the chair: colour in even light, with its own shade, so the page can light it as it turns
for h in HID: h.hide_render=True
shell.hide_render=pm.hide_render=pr.hide_render=True
for o in bpy.data.objects:
    if o.type=='LIGHT' or o.name.startswith(('scr','blk')): o.hide_render=True
nt=sc.world.node_tree; bg=nt.nodes['Background']; [nt.links.remove(l) for l in list(bg.inputs[0].links)]; bg.inputs[0].default_value=(1,1,1,1); bg.inputs[1].default_value=1.
bake([caps],1024,'DIFFUSE',{'DIRECT','INDIRECT','COLOR'},'lm_seat')
def final(o,c):
    for n in [a.name for a in o.data.color_attributes]: o.data.color_attributes.remove(o.data.color_attributes[n])
    a=o.data.color_attributes.new('Col','FLOAT_COLOR','CORNER'); a.data.foreach_set('color',np.concatenate([c,np.ones((len(c),1))],1).astype(np.float32).ravel()); o.data.color_attributes.active_color=a; o.data.color_attributes.render_color_index=0
final(pr,np.clip(c/2.,0,1))
bm=bmesh.new(); bm.from_mesh(pr.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm,geom=[f for f,k in zip(bm.faces,prs) if not k],context='FACES'); bm.to_mesh(pr.data); bm.free(); pr.data.color_attributes.active_color=pr.data.color_attributes['Col']
caps.location=(0,0,0); caps.rotation_euler=(0,0,0)
for o in(shell,caps):
    for l in [l.name for l in o.data.uv_layers if l.name!='Light']: o.data.uv_layers.remove(o.data.uv_layers[l])
    o.data.color_attributes.active_color=o.data.color_attributes['Col']
for o in list(bpy.data.objects):
    if o not in(shell,pm,pr,caps): bpy.data.objects.remove(o)
for o in(shell,pm,pr,caps):
    m=bpy.data.materials.new(o.name+'_m'); o.data.materials.clear(); o.data.materials.append(m)
    for p in o.data.polygons: p.material_index=0
bpy.ops.export_scene.gltf(filepath=os.path.abspath('deck_raw.glb'),export_format='GLB',export_image_format='NONE',export_vertex_color='ACTIVE',export_animations=False,export_yup=True,export_texcoords=True)
print({o.name:(len(o.data.vertices),len(o.data.polygons)) for o in(shell,pm,pr,caps)})
