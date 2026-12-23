"""The jacket again, draped over him in the chair turned round, so its shoulders sit right where the page ends."""
from finish import *
import time
def simulate(O,H,F0=1,F1=30,F2=58):
    sc=bpy.context.scene; ro=O['rig']; Q=H['Q']
    # body to bump into
    B,W=skel(H); 
    for i in range(13380): W.setdefault(i,{'head':1.})
    F=[f for f,x in zip(H['fs'],H['g']) if x=='body' and -.1<Q[f][:,2].mean()<.64]
    col=skinned('col',Q+normals(Q,[f for f,x in zip(H['fs'],H['g']) if x=='body'])*.002,F,W,comic('c'),ro); col.modifiers.new('hit','COLLISION'); col.collision.thickness_outer=.003; col.collision.cloth_friction=8
    col.hide_render=True
    key(ro,F0); pose(ro,1); key(ro,F1)
    for fc in ro.animation_data.action.layers[0].strips[0].channelbags[0].fcurves:
        for k in fc.keyframe_points: k.interpolation='LINEAR'
    jk=O['jacket']; c=jk.modifiers.new('cloth','CLOTH'); s=c.settings
    s.quality=9; s.mass=.16; s.tension_stiffness=22; s.compression_stiffness=14; s.shear_stiffness=5; s.bending_stiffness=.035; s.tension_damping=8; s.compression_damping=8; s.shear_damping=6; s.air_damping=3
    s.vertex_group_mass='pin'; s.pin_stiffness=1.2; s.use_sewing_springs=False
    s.shrink_min=-.085
    c.collision_settings.distance_min=.004; c.collision_settings.collision_quality=3; c.collision_settings.use_self_collision=True; c.collision_settings.self_distance_min=.0025
    c.point_cache.frame_start=F0; c.point_cache.frame_end=F2; sc.frame_start=F0; sc.frame_end=F2
    t=time.time()
    for f in range(F0,F2+1): sc.frame_set(f)
    print('sim s',time.time()-t)
if __name__=='__main__':
    H=build(); sc=setup(700,12); O=make(H); m=O['jacket'].modifiers['sub']; m.levels=m.render_levels=2; simulate(O,H)
    dg=bpy.context.evaluated_depsgraph_get(); jk=O['jacket']; e=jk.evaluated_get(dg); me=e.to_mesh()
    vs=np.array([v.co for v in me.vertices]); fs=[list(p.vertices) for p in me.polygons]; names=[g.name for g in jk.vertex_groups]
    ww=np.zeros((len(vs),len(names)),np.float32)
    for v in me.vertices:
        for g in v.groups: ww[v.index,g.group]=g.weight
    ro=O['rig']; mats={b.name:np.array(b.matrix@b.bone.matrix_local.inverted()) for b in ro.pose.bones}
    import pickle; pickle.dump(dict(v=vs,f=fs,names=names,w=ww,mats=mats),open('sim-turned.pkl','wb')); print('jacket',vs.shape,len(fs))
    area((-.8,-1.2,1.3),(0,0,.5),30); area((1.2,-.6,1.0),(0,0,.5),14,c=(.7,.9,1)); area((.6,1.2,1.4),(0,0,.5),22)
    shots('b4',(0,-.12,.40),3,[0,-40,60,150],lens=85)
