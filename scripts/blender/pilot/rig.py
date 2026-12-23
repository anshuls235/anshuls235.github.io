import bpy, numpy as np, math, json, base, mh
from mathutils import Vector, Matrix, Quaternion
import base
KEEP_PREFIX=('root','spine','neck','head','clavicle','shoulder01','upperarm','lowerarm','wrist','finger','pelvis','upperleg','lowerleg','foot')
def skel(H):
    V=H['V']; bones,w=mh.skeleton(V); B={}
    keep=[b for b in bones if b.startswith(KEEP_PREFIX)]
    def up(b):
        while b not in keep: b=bones[b]['parent']
        return b
    for b in keep:
        p=bones[b]['parent']; p=up(p) if p else None
        B[b]=dict(head=base.bl(bones[b]['head']),tail=base.bl(bones[b]['tail']),parent=p)
    W={}
    for b,l in w.items():
        t=up(b)
        for i,x in l: W.setdefault(int(i),{}); W[int(i)][t]=W[int(i)].get(t,0)+x
    return B,W
def armature(B):
    a=bpy.data.armatures.new('rig'); o=bpy.data.objects.new('rig',a); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active=o
    bpy.ops.object.mode_set(mode='EDIT')
    for n,b in B.items():
        e=a.edit_bones.new(n); e.head=b['head']; e.tail=b['tail']
        if (e.tail-e.head).length<1e-3: e.tail=e.head+Vector((0,0,.02))
    for n,b in B.items():
        if b['parent']: a.edit_bones[n].parent=a.edit_bones[b['parent']]
    bpy.ops.object.mode_set(mode='POSE'); 
    for p in o.pose.bones: p.rotation_mode='QUATERNION'
    bpy.ops.object.mode_set(mode='OBJECT'); return o
def upd(): bpy.context.view_layer.update()
def rot(o,b,R):
    """turn a posed bone about its own head by R (armature space)"""
    p=o.pose.bones[b]; h=p.matrix.translation.copy(); p.matrix=Matrix.Translation(h)@R.to_matrix().to_4x4()@Matrix.Translation(-h)@p.matrix; upd()
def aim(o,b,frm,to): rot(o,b,Vector(frm).rotation_difference(Vector(to)))
def head(o,b): return o.pose.bones[b].matrix.translation.copy()
def arm_ik(o,s,target,pole):
    S,E,Wp=head(o,f'upperarm01.{s}'),head(o,f'lowerarm01.{s}'),head(o,f'wrist.{s}'); T=Vector(target); P=Vector(pole)
    a=(E-S).length; b=(Wp-E).length; d=T-S; L=min(d.length,(a+b)*.999); d.normalize(); T=S+d*L
    ca=(a*a+L*L-b*b)/(2*a*L); n=P-S; n-=d*n.dot(d); n.normalize(); e=S+d*(a*ca)+n*(a*math.sqrt(max(0,1-ca*ca)))
    aim(o,f'upperarm01.{s}',E-S,e-S); E,Wp=head(o,f'lowerarm01.{s}'),head(o,f'wrist.{s}'); aim(o,f'lowerarm01.{s}',Wp-E,T-E)
def leg_ik(o,s,target,pole):
    S,E,Wp=head(o,f'upperleg01.{s}'),head(o,f'lowerleg01.{s}'),head(o,f'foot.{s}'); T=Vector(target); P=Vector(pole)
    a=(E-S).length; b=(Wp-E).length; d=T-S; L=min(d.length,(a+b)*.999); d.normalize(); T=S+d*L
    ca=(a*a+L*L-b*b)/(2*a*L); n=P-S; n-=d*n.dot(d); n.normalize(); e=S+d*(a*ca)+n*(a*math.sqrt(max(0,1-ca*ca)))
    aim(o,f'upperleg01.{s}',E-S,e-S); E,Wp=head(o,f'lowerleg01.{s}'),head(o,f'foot.{s}'); aim(o,f'lowerleg01.{s}',Wp-E,T-E)
def hand(o,s,fingers,palm):
    """fingers: direction the fingers point; palm: direction the palm faces"""
    w=f'wrist.{s}'; f0=(head(o,f'finger3-1.{s}')-head(o,w)).normalized()
    aim(o,w,f0,Vector(fingers)); f=(head(o,f'finger3-1.{s}')-head(o,w)).normalized()
    side=(head(o,f'finger2-1.{s}')-head(o,f'finger5-1.{s}')).normalized(); n=side.cross(f) if s=='R' else f.cross(side); n.normalize()
    # split the twist with the forearm so the wrist does not candy-wrap
    p=Vector(palm); p-=f*p.dot(f); p.normalize(); ang=math.atan2(n.cross(p).dot(f),n.dot(p)); 
    axis=(head(o,w)-head(o,f'lowerarm02.{s}')).normalized(); rot(o,f'lowerarm01.{s}',Quaternion(axis,ang*.34)); rot(o,f'lowerarm02.{s}',Quaternion(axis,ang*.42))
    f1=(head(o,f'finger3-1.{s}')-head(o,w)).normalized(); aim(o,w,f1,Vector(fingers))
    f=(head(o,f'finger3-1.{s}')-head(o,w)).normalized(); side=(head(o,f'finger2-1.{s}')-head(o,f'finger5-1.{s}')).normalized(); n=side.cross(f) if s=='R' else f.cross(side); n.normalize()
    p=Vector(palm); p-=f*p.dot(f); p.normalize(); rot(o,w,Quaternion(f,math.atan2(n.cross(p).dot(f),n.dot(p))))
def curl(o,s,amt,thumb=.3):
    side=(head(o,f'finger2-1.{s}')-head(o,f'finger5-1.{s}')).normalized(); sg=1 if s=='R' else -1
    am=[amt*(1+.08*(k-3)) for k in range(2,6)] if np.isscalar(amt) else amt
    for k in range(2,6):
        for j,a in enumerate((.9,1.1,.8)): rot(o,f'finger{k}-{j+1}.{s}',Quaternion(side,sg*am[k-2]*a))
    f=(head(o,f'finger3-1.{s}')-head(o,f'wrist.{s}')).normalized()
    for j in(2,3): rot(o,f'finger1-{j}.{s}',Quaternion(f,-sg*thumb*.6))
def twist(o,bones,deg,axis=(0,0,1)):
    for b in bones: rot(o,b,Quaternion(Vector(axis),math.radians(deg)/len(bones)))
if __name__=='__main__':
    from head import build
    H=build(); B,W=skel(H); print(len(B)); 
    for b in('root','spine05','spine01','neck01','head','upperarm01.L','lowerarm01.L','wrist.L','finger3-1.L','upperleg01.L','lowerleg01.L','foot.L'): print(b,B[b]['head'].round(3),B[b]['parent'])
