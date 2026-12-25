"""Put the head made from his 3D bust on the rig: the moving face, the still piece with hair and ears, loose strands, eyes, and the shapes for smile and blink."""
import bpy, numpy as np, math, scipy.sparse as sp
from mathutils import Vector
import p2
from prev import comic
from rig import skel, upd
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def boundary(F):
    from collections import defaultdict
    e={}; 
    for f in F:
        for a,b in zip(f,list(f[1:])+[f[0]]): e[(a,b)]=1
    nx=defaultdict(list); [nx[a].append(b) for a,b in e if (b,a) not in e]; L=[]
    while nx:
        s=next(iter(nx)); l=[s]; c=s
        while nx.get(c):
            n=nx[c].pop()
            if not nx[c]: del nx[c]
            if n==s: break
            l.append(n); c=n
        L.append(l)
    return L
def ride(o,ro):
    mw=o.matrix_world.copy(); o.parent=ro; o.parent_type='BONE'; o.parent_bone='head'; upd(); o.matrix_world=mw
def mesh(name,V,F,UV,mat):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in V],[],[tuple(int(i) for i in f) for f in F]); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); l=me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',np.asarray(UV,np.float32).ravel()); me.materials.append(mat); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); return o
def put(H,O):
    ro=O['rig']; z=np.load('newhead.npz'); V=z['V'].copy(); F=[tuple(map(int,f)) for f in z['F']]
    c=np.array([V[list(f)].mean(0) for f in F]); keep=(c[:,2]>.585)&((np.hypot(c[:,0],c[:,1]+.018)<.069)|(c[:,2]>.692)|((np.abs(c[:,0])<.060)&(c[:,1]<-.03))); F=[f for f,k in zip(F,keep) if k]; UVh=z['UV'][keep]; sw=np.load('sew.npz')['T']; sw=np.concatenate([sw,sw[:,::-1]]); F+=[tuple(map(int,t)) for t in sw]; UVh=np.concatenate([UVh.reshape(-1,2),np.tile([[256/1024,1-950/1024]],(3*len(sw),1))])
    for p in [O['head']]+O['parts']: bpy.data.objects.remove(p)
    k=np.clip((.622-V[:,2])/.030,0,1)*np.clip((V[:,1]+.055)/.02,0,1); V[:,0]*=1-.24*k; V[:,1]+=(-.015-V[:,1])*.24*k      # the root of the neck stays well inside the collar
    hd=O['head']=mesh('head',V,F,UVh,comic('skinhead','head_tex.png')); hd.name='head'
    B,W=skel(H); ids=z['ids']; N=sorted({b for i in ids for b in W.get(int(i),{'head':1.})}); M=np.zeros((len(ids),len(N))); 
    for r,i in enumerate(ids):
        for b,x in W.get(int(i),{'head':1.}).items(): M[r,N.index(b)]=x
    M=sp.csr_matrix((z['Ld'],z['Li'],z['Lp']),shape=tuple(z['Ls']))@M; h=S(.655,.697,V[:,2])[:,None]; M*=1-h; M[:,[N.index('head')]]+=h; M/=M.sum(1,keepdims=True)
    for j,b in enumerate(N):
        q=np.where(M[:,j]>.004)[0]
        if len(q):
            g=hd.vertex_groups.new(name=b); [g.add([int(i)],float(M[i,j]),'REPLACE') for i in q]
    m=hd.modifiers.new('arm','ARMATURE'); m.object=ro; hd.shape_key_add(name='Basis')
    for n in('smile','blinkL','blinkR'):
        sk=hd.shape_key_add(name=n); sk.value=0; sk.data.foreach_set('co',(V+z[n]).astype(np.float32).ravel())
    w_=np.load('wrap.npz'); from wrap import vnormals as vn_; from scipy.spatial import cKDTree; import numpy as _n; T_=_n.array([[f[0],f[1],f[2]] for f in F]+[[f[0],f[2],f[3]] for f in F if len(f)>3]); nh=vn_(V,T_); pc=np.load('piece0.npz'); wn=vn_(w_['W'],w_['F']); sn=wn[cKDTree(w_['W']).query(V,k=20)[1]].mean(1); sn/=np.linalg.norm(sn,axis=1,keepdims=True)+1e-9; a_=S(.006,.002,cKDTree(pc['P'][pc['K']]).query(V)[0])[:,None]; a_[np.load('sew.npz')['ids']]=1; nn=nh*(1-a_)+sn*a_; nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-9; hd.data.normals_split_custom_set_from_vertices([tuple(n) for n in nn])
    # a dark backing behind the lips and in the nostrils, so no daylight shows through
    bpy.data.objects.remove(O['teeth']); tv=[];tf=[]
    for L in boundary(F):
        q=V[L]; c=q.mean(0)
        if c[1]>-.10 or abs(c[0])>.035 or not .69<c[2]<.762: continue
        b=len(tv); mouth=c[2]<.727 and np.ptp(q[:,0])>.03; print('backing','mouth' if mouth else 'nostril',len(L),c.round(3),(np.ptp(q,axis=0)*1000).round(1)); back=np.array([0,.0022 if mouth else .0030,0]); tv+=[tuple(p*np.array([1.,1,1])+back*[0,1,0]+(p-c)*[.0,0,.0]+np.array([0,0,np.sign(p[2]-np.interp(p[0],*[a[np.argsort(q[:,0])] for a in(q[:,0],q[:,2])]))*0])) for p in q]
        # a strip a little taller than the gap itself
        ex_=.0045 if mouth else 0; x0,x1=q[:,0].min()-ex_,q[:,0].max()+ex_; n=11; del tv[b:]
        for x in np.linspace(x0,x1,n):
            near=q[np.argsort(np.abs(q[:,0]-x))[:5]]; zl,zh=near[:,2].min(),near[:,2].max(); y=near[:,1].max()+(.0030+.0045*abs(2*(x-x0)/(x1-x0)-1)**3 if mouth else .0045); e_=.0022+.003*abs(2*(x-x0)/(x1-x0)-1)**2; tv+=[(x,y,zl-e_),(x,y,zh+e_)]
        tf+=[(b+2*i,b+2*i+2,b+2*i+3,b+2*i+1) for i in range(n-1)]
    te=O['teeth']=mesh('teeth',tv,tf,np.zeros((sum(len(f) for f in tf),2)),comic('teeth',col=(.02,.01,.01))); ride(te,ro)
    q=np.load('piece.npz'); mn=O['mane']=mesh('mane',q['V'],q['F'],q['UV'],comic('mane','hair_tex.png')); mn.data.normals_split_custom_set_from_vertices([tuple(n) for n in q['N']]); ride(mn,ro)
    k=np.load('locks.npz',allow_pickle=True); lo=p2.colobj('locks',k['V'],[list(f) for f in k['F']],k['C'],UV=k['UV']); p2.eyetex(); em=comic('eye','eye_tex.png',rough=.15,emit=.4); ey=[p2.eyeball(f'eye{i}',e[:3],e[3],em) for i,e in enumerate(z['eyes'])]
    for p in [lo]+ey: ride(p,ro)
    O['parts']=[lo]+ey; return O
