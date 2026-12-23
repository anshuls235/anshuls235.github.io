import bpy, numpy as np, cv2
def denoise(name):
    a=np.load(name+'.npy').copy(); h,w=a.shape[:2]; m=a[...,3]>0; c=a[...,:3]; f=c.copy(); k=m.astype(np.float32)
    for s in(3,9,27):
        b=cv2.GaussianBlur(c*k[...,None],(0,0),s); n=cv2.GaussianBlur(k,(0,0),s)[...,None]; g=(n[...,0]>1e-3)&~m&(f.sum(-1)==0); f[g]=(b/np.maximum(n,1e-4))[g]
    return f,m
def oidn(f):
    h,w=f.shape[:2]; bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
    i=bpy.data.images.new('i',w,h,float_buffer=True); i.pixels.foreach_set(np.concatenate([f,np.ones((h,w,1),np.float32)],-1)[::-1].astype(np.float32).ravel()); i.filepath_raw='/tmp/lm_in.exr'; i.file_format='OPEN_EXR'; i.save()
    t=bpy.data.node_groups.new('c','CompositorNodeTree'); sc.compositing_node_group=t
    n=t.nodes.new('CompositorNodeImage'); n.image=bpy.data.images.load('/tmp/lm_in.exr'); d=t.nodes.new('CompositorNodeDenoise'); o=t.nodes.new('NodeGroupOutput'); t.interface.new_socket('Image',in_out='OUTPUT',socket_type='NodeSocketColor'); t.links.new(n.outputs[0],d.inputs[0]); t.links.new(d.outputs[0],o.inputs[0])
    cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera=cam
    sc.render.resolution_x=w; sc.render.resolution_y=h; sc.render.engine='CYCLES'; sc.cycles.samples=1; sc.render.image_settings.file_format='OPEN_EXR'; sc.render.image_settings.color_depth='32'; sc.view_settings.view_transform='Raw'; sc.render.filepath='/tmp/lm_out.exr'; bpy.ops.render.render(write_still=True)
    q=bpy.data.images.load('/tmp/lm_out.exr'); r=np.zeros(w*h*4,np.float32); q.pixels.foreach_get(r); r=r.reshape(h,w,4)[::-1,:,:3]; print('mean',f.mean(),r.mean())
    return r if abs(r.mean()/f.mean()-1)<.1 else f
def save(x,out,rng): x=np.clip(x/rng,0,1); s=np.where(x<=.0031308,x*12.92,1.055*x**(1/2.4)-.055); cv2.imwrite(out,(s*255+.5).astype(np.uint8)[...,::-1])
fs,ms=denoise('lm_shell'); fp,mp=denoise('lm_panels'); 
both=np.where(mp[...,None],fp,fs); r=oidn(both); 
col=np.load('lm_color.npy')[...,:3]; mc=np.load('lm_color.npy')[...,3]>0; r=np.where(mp[...,None],r,r*col)
print('pct shell',np.percentile(r[ms],[5,50,95,99.5]),'panels',np.percentile(r[mp],[5,50,99]))
r=r*.75+both*.25 if False else r
save(r,'light.png',3.); s,m=denoise('lm_seat'); s=oidn(s); print('seat',np.percentile(s[m],[5,50,95])); save(s,'seat.png',1.)
