import bpy, numpy as np, math, sys
sys.path.insert(0,'.')
from mathutils import Vector
from head import build
from tex import uvof
def setup(res=600,samples=16):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=samples; sc.cycles.use_denoising=True
    sc.render.resolution_x=sc.render.resolution_y=res
    sc.view_settings.view_transform='Standard'
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.10,.12,.14,1)
    return sc
def area(l,tgt,e,size=1,c=(1,1,1)):
    d=bpy.data.lights.new('a','AREA'); d.energy=e; d.size=size; d.color=c; o=bpy.data.objects.new('a',d); o.location=l; o.rotation_euler=(Vector(tgt)-Vector(l)).to_track_quat('-Z','Y').to_euler(); bpy.context.collection.objects.link(o)
def comic(name,img=None,col=(1,1,1),emit=.55,rough=.7):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=rough; b.inputs['Specular IOR Level'].default_value=.2
    if img:
        t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(__import__('os').path.abspath(img)); nt.links.new(t.outputs[0],b.inputs['Base Color']); nt.links.new(t.outputs[0],b.inputs['Emission Color'])
    else: b.inputs['Base Color'].default_value=(*col,1); b.inputs['Emission Color'].default_value=(*col,1)
    b.inputs['Emission Strength'].default_value=emit
    return m
def obj(name,P,F,mat,uv=None,smooth=True,UP=None):
    UP=P if UP is None else UP
    used=sorted(set(i for f in F for i in f)); m={u:i for i,u in enumerate(used)}
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(P[u]) for u in used],[],[[m[i] for i in f] for f in F]); me.update()
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    if uv is not None:
        l=me.uv_layers.new(name='UVMap'); 
        for p,f in zip(me.polygons,F):
            c=uv(np.array([UP[i] for i in f]),f)
            for k,li in enumerate(p.loop_indices): l.data[li].uv=c[k]
    me.materials.append(mat); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); return o
EAR=None
def ears():
    # the base mesh unwraps each ear on its own island; those faces read their own little picture
    global EAR
    from head import build
    from head import ear_faces
    H=build(); Q=H['Q0']; S={tuple(f):1 for f in ear_faces(H['P'],H['fs'],H['g'])}
    ids=sorted({i for f in S for i in f}); p=Q[ids]; k=np.abs(p[:,0])+.25*(p[:,1]-p[:,1].mean()); EAR=dict(lin=H['lining'],f=S,x0=np.percentile(k,3),x1=k.max(),z0=p[:,2].min(),z1=p[:,2].max(),ym=p[:,1].mean()); print('ear faces',len(S),EAR['x0'],EAR['x1'],EAR['z0'],EAR['z1'])
def ears_from(H):
    global EAR
    from head import ear_faces
    Q=H['Q0']; S={tuple(f):1 for f in ear_faces(H['P'],H['fs'],H['g'])}; ids=sorted({i for f in S for i in f}); p=Q[ids]; k=np.abs(p[:,0])+.25*(p[:,1]-p[:,1].mean()); EAR=dict(lin=H['lining'],f=S,x0=np.percentile(k,3),x1=k.max(),z0=p[:,2].min(),z1=p[:,2].max(),ym=p[:,1].mean())
EX,EY,EW,EH=(4,108,816,920),874,100,148      # his ears: right front, right back, left back, left front; pixels of 1024
DARK=(256,950)
def headuv(q,f=None):
    if EAR is None: ears()
    if f is not None and tuple(f) in EAR['lin']: return np.tile([[DARK[0]/1024,1-DARK[1]/1024]],(len(q),1))
    if f is not None and tuple(f) in EAR['f']:
        n=np.cross(q[2]-q[0],q[-1]-q[1]); n/=np.linalg.norm(n)+1e-12; left=q[:,0].mean()>0; back=n[1]>.25
        s=(np.abs(q[:,0])+.25*(q[:,1]-EAR['ym'])-EAR['x0'])/(EAR['x1']-EAR['x0']); t=(q[:,2]-EAR['z0'])/(EAR['z1']-EAR['z0']); x0=EX[(2 if back else 3) if left else (1 if back else 0)]
        return np.stack([(x0+2+np.clip(s,0,1)*(EW-4))/1024,1-(EY+EH-2-np.clip(t,0,1)*(EH-4))/1024],1)
    uv,th=uvof(q)
    if th.max()-th.min()>math.pi: uv[:,0]=np.where(uv[:,0]<.5,uv[:,0]+1,uv[:,0])
    return uv
def cam(loc,tgt,lens=85):
    c=bpy.data.cameras.new('c'); c.lens=lens; o=bpy.data.objects.new('c',c); o.location=loc; o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.collection.objects.link(o); bpy.context.scene.camera=o; return o
def shots(pref,tgt,dist,angs,lens=85,h=.02):
    import cv2; ims=[]
    for a in angs:
        r=math.radians(a); cam((tgt[0]+dist*math.sin(r),tgt[1]-dist*math.cos(r),tgt[2]+h),tgt,lens)
        bpy.context.scene.render.filepath=f'/tmp/{pref}_{a}.png'; bpy.ops.render.render(write_still=True); ims.append(cv2.imread(f'/tmp/{pref}_{a}.png'))
    n=len(ims); 
    cv2.imwrite(f'{pref}.png',np.hstack(ims))
if __name__=='__main__':
    H=build(); Q=H['Q']; setup(480)
    fs=[f for f,x in zip(H['fs'],H['g']) if x=='body' and Q[f][:,2].min()>.60 and np.abs(Q[f][:,0]).max()<.125]
    obj('head',Q,fs,comic('h','head_tex.png'),headuv,UP=H['Q0'])
    area((-.8,-1.2,1.3),(0,0,.8),18); area((1.2,-.6,1.0),(0,0,.8),8,c=(.7,.9,1))
    shots('h1',(0,-.04,.79),1.5,[0,-20,45,90,150],lens=140)
