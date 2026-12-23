# plain grey head from the photos' own angles, laid beside the photos
from finish import *
import cv2, tex
sc=setup(512,12); H=build(); Q=H['Q']; z=np.load('fit.npz'); fs=[f for f,x in zip(H['fs'],H['g']) if x=='body' and Q[f][:,2].min()>.60 and np.abs(Q[f][:,0]).max()<.13]
o=obj('h',Q,fs,comic('g',col=(.5,.42,.36),emit=0.,rough=.55)); m=o.modifiers.new('s','SUBSURF'); m.render_levels=1
for i,(c,r) in enumerate(p2.eyes(H,Q)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r,location=tuple(c),segments=48,ring_count=24); bpy.context.object.data.materials.append(comic('w',col=(.7,.7,.7),emit=0,rough=.3)); bpy.ops.object.shade_smooth()
area((-1.0,-1.4,1.5),(0,0,.8),20,.6); area((1.2,-1.0,1.0),(0,0,.8),5,1.2); area((.5,1.4,1.4),(0,0,.8),10,.8)
rows=[]; T=H['cam']['T']
for v,f in((0,'sq'),(1,'ssq'),(2,'p4296_c'),(3,'p4295_c'),(4,'p5305_c')):
    q=z[f'cam{v}']; R=cv2.Rodrigues(q[:3])[0]; t=q[3:6]; fo,px,py=q[6:]; W=1024
    c=bpy.data.cameras.new('c'); c.sensor_fit='HORIZONTAL'; c.sensor_width=36; c.lens=fo/W*36; c.shift_x=(W/2-px)/W; c.shift_y=(py-W/2)/W; c.clip_start=.01; o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o)
    pos=(-R.T@t)@T; Rw=T.T@R.T@np.diag([1,-1,-1.]); M=np.eye(4); M[:3,:3]=Rw; M[:3,3]=pos; o.matrix_world=__import__('mathutils').Matrix(M.tolist()); sc.camera=o
    sc.render.filepath=f'sh{v}.png'; bpy.ops.render.render(write_still=True); r=cv2.imread(f'sh{v}.png'); ph=cv2.resize(cv2.imread(f'photo/{f}.png')[...,:3],(512,512)); rows.append(np.vstack([ph,r,cv2.addWeighted(ph,.5,r,.5,0)]))
cv2.imwrite('shape.png',np.hstack(rows)); shots('shs',(0,-.03,.78),1.5,[0,-45,-90],lens=150,h=0)
