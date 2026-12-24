import sys; sys.path.insert(0,'.')
from prev import *
import hair, cv2
def colobj(name,V,F,C,rough=.45,emit=.35,UV=None):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V],[],F); me.update(); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    a=me.color_attributes.new('Col','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.concatenate([C,np.ones((len(C),1))],1).ravel())
    if UV is not None:
        l=me.uv_layers.new(name='UVMap'); vi=np.zeros(len(me.loops),int); me.loops.foreach_get('vertex_index',vi); l.data.foreach_set('uv',np.asarray(UV,float)[vi].ravel())
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; t=nt.nodes.new('ShaderNodeVertexColor'); t.layer_name='Col'
    nt.links.new(t.outputs[0],b.inputs['Base Color']); nt.links.new(t.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=emit; b.inputs['Roughness'].default_value=rough; b.inputs['Specular IOR Level'].default_value=.4
    me.materials.append(m); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); return o
def eyes(H,Q,look=(0,0)):
    """eyeballs that sit behind his lids exactly as they do on the base head"""
    out=[]; P=H['P']; B=np.arange(13380)
    for s in('l','r'):
        vi=sorted(set(i for f,x in zip(H['fs'],H['g']) if x==f'helper-{s}-eye' for i in f)); c0=(P[vi].max(0)+P[vi].min(0))/2; r=(P[vi,2].max()-P[vi,2].min())/2
        d=np.linalg.norm(P[B]-c0,axis=1); k=B[(d<1.16*r)&(P[B,1]<c0[1])]; w=np.linalg.norm(Q[k].max(0)-Q[k].min(0))/np.linalg.norm(P[k].max(0)-P[k].min(0)); r1=r*min(1.,w)
        c=Q[k].mean(0)+(c0-P[k].mean(0))*r1/r
        # never through a lid: move back until every nearby lid point clears it
        for _ in range(60):
            q=Q[k]-c; gap=(np.linalg.norm(q,axis=1)-r1)[q[:,1]<-.35*r1]
            if np.percentile(gap,12)>-.0002: break
            c=c+[0,.0002,0]
        c=c+[0,.0009,0]; out.append((c,r1))      # and a touch deeper under the brow
    return out
def eyetex(path='eye_tex.png',n=256):
    # azimuthal map around the gaze axis; disc radius n/2 = 90 degrees
    im=np.zeros((n,n,3),np.float32); y,x=np.mgrid[0:n,0:n]; X=(x-n/2+.5)/(n/2); Y=(y-n/2+.5)/(n/2); r=np.hypot(X,Y)*90
    scl=np.array([158,172,186.]); im[:]=scl; im*= ((1-.50*np.clip((-Y+.05)/.24,0,1)**.8)*(1-.34*np.clip((np.abs(X)-.26)/.35,0,1)))[...,None]        # lid shadow
    I=27.5; r0=r; r=np.hypot(X,Y-1.0/90)*90      # his gaze sits a touch below the middle of the eyeball
    aa=lambda e,w=1.2: np.clip((e-r)/w+.5,0,1)[...,None]
    ir=np.array([17,28,47.]); im=im*(1-aa(I+1.6))+np.array([14,16,22.])*aa(I+1.6)
    rad=np.cos(np.arctan2(Y,X)*22)*.5+.5
    ic=ir*(1.18-.62*np.clip(-Y/.25,-.45,1))[...,None]*(1+.10*rad[...,None]); im=im*(1-aa(I-1.2))+ic*aa(I-1.2)
    im=im*(1-aa(12.5))+np.array([9,9,10.])*aa(12.5)
    hl=np.clip((4.2-np.maximum(np.hypot(X*90+9,Y*90+5),1.12*np.maximum(np.abs(X*90+9),np.abs(Y*90+5))))/1.1+.5,0,1)[...,None]; im=im*(1-hl*.95)+250*hl*.95
    hl=np.clip((3.2-np.hypot(X*90-9,Y*90-14))/2.2+.5,0,1)[...,None]; im=im*(1-hl*.34)+np.array([150,175,205.])*hl*.34
    cv2.imwrite(path,im.clip(0,255).astype(np.uint8))
def eyeball(name,c,r,mat):
    seg,ring=24,12; V=[];F=[];UV=[]
    V.append((0,-1,0));UV.append((.5,.5))
    for i in range(1,ring+1):
        a=math.pi/2*1.15*i/ring
        for k in range(seg):
            t=2*math.pi*k/seg; bul=1+.035*max(0,1-(math.degrees(a)/28)**2); V.append((math.sin(a)*math.cos(t)*bul,-math.cos(a)*bul,math.sin(a)*math.sin(t)*bul)); rr=math.degrees(a)/90*.5; UV.append((.5+rr*math.cos(t),.5+rr*math.sin(t)))
    for k in range(seg): F.append((0,1+k,1+(k+1)%seg))
    for i in range(ring-1):
        for k in range(seg): a=1+i*seg+k;b=1+i*seg+(k+1)%seg; F.append((a,a+seg,b+seg,b))
    me=bpy.data.meshes.new(name); me.from_pydata([(v[0]*r,v[1]*r,v[2]*r) for v in V],[],F); me.update(); l=me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        p.use_smooth=True
        for li,vi in zip(p.loop_indices,p.vertices): l.data[li].uv=UV[vi]
    me.materials.append(mat); o=bpy.data.objects.new(name,me); o.location=c; bpy.context.collection.objects.link(o); return o
def assemble(H):
    Q=H['Q']; fs=[f for f,x in zip(H['fs'],H['g']) if x=='body' and Q[f][:,2].min()>.60 and np.abs(Q[f][:,0]).max()<.125]
    obj('head',Q,fs,comic('h','head_tex.png'),headuv,UP=H['Q0'])
    h=hair.build(Q,fs,H['sil'],H['ears']); print('locks tris',len(h['F'])*2)
    colobj('cap',h['cap'],h['capF'],h['capC'],.8); colobj('locks',h['V'],h['F'],h['C'])
    eyetex(); m=comic('eye','eye_tex.png',rough=.15,emit=.4)
    for i,(c,r) in enumerate(eyes(H,Q)): print('eye',c,r); eyeball(f'eye{i}',c,r,m)
if __name__=='__main__':
    H=build(); setup(560); assemble(H)
    area((-.8,-1.2,1.3),(0,0,.8),18); area((1.2,-.6,1.0),(0,0,.8),8,c=(.7,.9,1)); area((.6,1.2,1.4),(0,0,.8),14)
    shots('h2',(0,-.04,.805),1.5,[0,-25,50,90,160],lens=150)
