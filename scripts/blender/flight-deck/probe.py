"""What the captain's head sees of the cockpit, as nine numbers a colour (spherical harmonics), for the page to light him with."""
from scene import *
import json
SC,ped=build(); seat('fo',SHELL,1)
for o in [o for o in SHELL if o.name.startswith('fo') and not o.name.startswith(('foot','floor'))]: o.data.transform(T(CX,-.02,.60))
A.im.save('atlas.png'); dress(SHELL); pm=panel_mesh(); pm.data.materials.append(panels_mat()); pr=props_mesh(P); pr.data.materials.append(attr_mat('props','Alb','Emi')); screens(SC); light()
for M,a in((T(0,-2.7,1.2),(4,.05,3)),(T(-1.6,-1.9,1.2),(.05,1.7,3)),(T(1.6,-1.9,1.2),(.05,1.7,3)),(T(0,-1.9,2.1),(4,1.8,.05))):
    b=rbox('blk',M,*a,(.10,.11,.12),0,coll=[]); b.data.materials.append(mats.make('blk','plain',(.10,.11,.12)))
sc=bpy.context.scene; c=bpy.data.cameras.new('c'); c.type='PANO'; c.panorama_type='EQUIRECTANGULAR'; o=bpy.data.objects.new('c',c); o.location=(-CX,-.30,1.22); o.rotation_euler=(math.pi/2,0,0); bpy.context.collection.objects.link(o); sc.camera=o
sc.render.engine='CYCLES'; sc.cycles.samples=160; sc.cycles.use_denoising=True; sc.cycles.max_bounces=5; sc.render.resolution_x=256; sc.render.resolution_y=128; sc.render.image_settings.file_format='OPEN_EXR'; sc.view_settings.view_transform='Raw'; sc.render.filepath='probe.exr'; bpy.ops.render.render(write_still=True)
q=bpy.data.images.load('probe.exr'); a=np.zeros(256*128*4,np.float32); q.pixels.foreach_get(a); a=a.reshape(128,256,4)[...,:3].astype(float); a=np.minimum(a,12)
lat=(np.arange(128)+.5)/128*math.pi-math.pi/2; lon=(np.arange(256)+.5)/256*2*math.pi-math.pi; LO,LA=np.meshgrid(lon,lat); w=np.cos(LA)*(math.pi/128)*(2*math.pi/256)
# camera looks along +Y; room axes of the page: x right, y up, -z ahead
x=np.cos(LA)*np.sin(LO); y=np.sin(LA); z=-np.cos(LA)*np.cos(LO)
B=[.282095+0*x,.488603*y,.488603*z,.488603*x,1.092548*x*y,1.092548*y*z,.315392*(3*z*z-1),1.092548*x*z,.546274*(x*x-y*y)]
S=[[round(float((a[...,c]*b*w).sum()),4) for c in range(3)] for b in B]; json.dump(S,open('probe.json','w')); print(S); print('aft',a[(z>.7)].mean(0),'ahead',a[(z<-.7)].mean(0),'left',a[x<-.7].mean(0),'right',a[x>.7].mean(0),'up',a[y>.7].mean(0))
import cv2; cv2.imwrite('probe.png',cv2.resize((np.clip(a/(a+.6),0,1)[::-1]**.45*255).astype(np.uint8)[...,::-1],(1024,512)))
