# plain grey head: front, three-quarter, side; and from the restaurant photos' cameras. grey.py [smile]
from finish import *
import cv2, smile
sm=float(sys.argv[1]) if len(sys.argv)>1 else 0
OUT=sys.argv[2] if len(sys.argv)>2 else '/tmp/grey.png'; sc=setup(620,8); H=build(); Q=H['Q'].copy(); z=np.load('fit.npz')
if sm: Q[:13380]+=__import__('sculpt').calm(H)*sm
fs=[f for f,x in zip(H['fs'],H['g']) if x=='body' and Q[f][:,2].min()>.60 and np.abs(Q[f][:,0]).max()<.13]
o=obj('h',Q,fs,comic('g',col=(.5,.42,.36),emit=0.,rough=.55)); m=o.modifiers.new('s','SUBSURF'); m.render_levels=1
p2.eyetex(); em=comic('eye','eye_tex.png',rough=.15,emit=.2)
for i,(c,r) in enumerate(p2.eyes(H,H['Q'])): p2.eyeball(f'e{i}',c,r,em)
area((-1.0,-1.4,1.5),(0,0,.8),20,.6); area((1.2,-1.0,1.0),(0,0,.8),5,1.2); area((.5,1.4,1.4),(0,0,.8),10,.8)
GN='gr'+str(int(sm)); shots(GN,(0,-.045,.765),1.5,[0,-45,-90],lens=190,h=0); T=H['cam']['T']; rows=[]
for v,f in((2,'p4296_c'),(3,'p4295_c')):
    q=z[f'cam{v}']; R=cv2.Rodrigues(q[:3])[0]; t=q[3:6]; fo,px,py=q[6:]; W=1024
    c=bpy.data.cameras.new('c'); c.sensor_fit='HORIZONTAL'; c.sensor_width=36; c.lens=fo/W*36; c.shift_x=(W/2-px)/W; c.shift_y=(py-W/2)/W; c.clip_start=.01; o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o)
    pos=(-R.T@t)@T; Rw=T.T@R.T@np.diag([1,-1,-1.]); M=np.eye(4); M[:3,:3]=Rw; M[:3,3]=pos; o.matrix_world=__import__('mathutils').Matrix(M.tolist()); sc.camera=o
    sc.render.filepath=f'/tmp/sh{GN}{v}.png'; bpy.ops.render.render(write_still=True); r=cv2.imread(f'/tmp/sh{GN}{v}.png'); ph=cv2.resize(cv2.imread(f'photo/{f}.png')[...,:3],(620,620)); rows+=[ph,r]
g=cv2.imread(GN+'.png'); ph=cv2.resize(cv2.imread('photo/sq.png')[...,:3],(620,620)); cv2.imwrite(OUT,np.vstack([np.hstack([g[:620,:1860],ph]),np.hstack(rows)]))
