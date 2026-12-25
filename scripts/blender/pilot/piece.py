"""The still piece of the bust (hair, ears, the skin round them): tidied, made light, unwrapped and given the bust's own colours."""
import bpy, bmesh, numpy as np, math, cv2, scan, sys
from mathutils import Vector
from scipy.spatial import cKDTree
from wrap import vnormals,S
import hmass
from sbake import raster
NP=2048
def main():
    z=np.load('piece0.npz'); P,G,UV0,h,K,ear=z['P'],z['G'],z['UV'],z['h'],z['K'],z['ear']; w=np.load('wrap.npz'); W,F,UV=w['W'],w['F'],w['UV']; bv=scan.tree(W,F)
    f=G[K[G].all(1)]; ids=np.unique(f); m=-np.ones(len(P),int); m[ids]=np.arange(len(ids)); T=m[f]; V=P[ids].copy(); A,d=hmass.adj(T,len(V)); hh=h[ids]&~ear[ids]; V0=V.copy()
    # comb it: the scan's lumps and stray tufts go, the waves and the outline of the cut stay
    into=cKDTree(P[~h]).query(V)[0]; k=S(.002,.010,into)*hh; q=V.copy()
    for _ in range(6): q+=(.55*k)[:,None]*((A@q)/d[:,None]-q)
    big_=q.copy()
    for _ in range(110): big_+=(.6*k)[:,None]*((A@big_)/d[:,None]-big_)
    n=vnormals(big_,T); off=((q-big_)*n).sum(1); up_=.0040-.0022*S(.050,.064,np.abs(q[:,0])); lim=np.where(off>0,up_*np.tanh(off/up_),.0046*np.tanh(off/.0046)); q=q+n*((lim-off)*k)[:,None]
    V=q; print('combed mm, mean and most',(np.linalg.norm(V-V0,axis=1)[hh].mean()*1000).round(2),(np.linalg.norm(V-V0,axis=1).max()*1000).round(1))
    # the sides and the nape cut closer, tapering to the skin above the ear and at the neck, as in his photos
    x_=np.abs(V[:,0]); side=S(.050,.066,x_)*S(.862,.835,V[:,2]); nape=S(-.02,.02,V[:,1])*S(.775,.735,V[:,2]); tap=np.maximum(side*(.0042+.0022*S(.830,.800,V[:,2])),nape*.0045)*S(.001,.012,into)*hh; n=vnormals(V,T); 
    for _ in range(20): tap=.5*tap+.5*(A@tap)/d
    tapv=tap*hh; n_t=n; Vt=V-n*tapv[:,None]; 
    for _ in range(25): # a tuft folded over by the comb would stick out as a needle
        m_=(A@Vt)/d[:,None]; e_=np.linalg.norm(Vt-m_,axis=1); bad=(e_>.0009)&(into>.0035); Vt[bad]=m_[bad]
    print('needles left',int(bad.sum()),'worst mm',(e_[into>.0035].max()*1000).round(2)); tkd=cKDTree(Vt); V=Vt; print('sides trimmed mm',(tap.max()*1000).round(1))
    # its rim dips just under the face, the rest lies a hair's breadth above it
    from collections import Counter
    ec=Counter(tuple(sorted(e)) for t in T for e in((t[0],t[1]),(t[1],t[2]),(t[2],t[0]))); rim=np.unique([i for e,c in ec.items() if c==1 for i in e]); rd=cKDTree(V[rim]).query(V)[0]; P0r=V[rim].copy(); rimT=V[rim]+n_t[rim]*tapv[rim][:,None]; n=vnormals(V,T); V=V+n*(-.0009+.0012*S(.0005,.0045,rd))[:,None]
    bpy.ops.wm.read_factory_settings(use_empty=True); me=bpy.data.meshes.new('piece'); me.from_pydata([tuple(p) for p in V],[],[tuple(int(i) for i in t) for t in T]); o=bpy.data.objects.new('piece',me); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active=o; o.select_set(True)
    g=o.vertex_groups.new(name='d'); wt=np.where(ear[ids],.80,np.where(into<.012,.65,1.)); [g.add([i],float(x),'REPLACE') for i,x in enumerate(wt)]
    mo=o.modifiers.new('d','DECIMATE'); mo.ratio=float(sys.argv[1]) if len(sys.argv)>1 else .20; mo.vertex_group='d'; mo.vertex_group_factor=1.; bpy.ops.object.modifier_apply(modifier='d')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(70),island_margin=.004); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.004); bpy.ops.object.mode_set(mode='OBJECT')
    me=o.data; me.calc_loop_triangles(); V=np.array([v.co for v in me.vertices]); T=np.array([t.vertices for t in me.loop_triangles]); L=np.array([t.loops for t in me.loop_triangles]); uv=np.array([x.uv for x in me.uv_layers[0].data])[L]; print('piece',len(V),len(T))
    N=vnormals(V,T); ti,w3=raster(uv,NP); ys,xs=np.where(ti>=0); t=T[ti[ys,xs]]; b=w3[ys,xs]; X=(V[t]*b[...,None]).sum(1); Nn=(N[t]*b[...,None]).sum(1); Nn/=np.linalg.norm(Nn,axis=1,keepdims=True)+1e-9; fi=np.zeros(len(X),int); hp=X.copy()
    fc=W[F].mean(1); fn=np.cross(W[F[:,1]]-W[F[:,0]],W[F[:,2]]-W[F[:,0]]); fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-15; near_f=cKDTree(fc).query(X,k=24)[1]; nearear=cKDTree(P[ear&~h]).query(X)[0]<.003
    d_,i_=tkd.query(V,k=6); tv=tapv[i_].mean(1); X=X+Nn*(tv[t]*b).sum(1)[:,None]
    near_f=cKDTree(fc).query(X,k=24)[1]
    for i in range(len(X)):
        p=Vector(X[i]); dd=Vector(Nn[i]); a=bv.ray_cast(p+dd*.006,-dd,.014)
        if a[0] is None or a[1].dot(dd)<.35 or (nearear[i] and a[3]>.0075):
            # take the nearest bit of the bust that faces the same way, so an ear never picks up the hair behind it
            c_=near_f[i]; g_=fn[c_]@Nn[i]; g_=np.where(g_>.35)[0]; j=c_[g_[0]] if len(g_) else c_[0]; hp[i]=fc[j]; fi[i]=j; continue
        hp[i]=a[0]; fi[i]=a[2]
    f=F[fi]; bb=np.clip(scan.bary(hp,W[f[:,0]],W[f[:,1]],W[f[:,2]]),0,1); bb/=bb.sum(1,keepdims=True); im=np.zeros((NP,NP,3),np.float32); im[ys,xs]=scan.color((UV[fi]*bb[...,None]).sum(1)); pos=np.zeros((NP,NP,3),np.float32); pos[ys,xs]=X; nr=np.zeros((NP,NP,3),np.float32); nr[ys,xs]=Nn
    wn=vnormals(W,F); kw=cKDTree(W); rim2=cKDTree(P0r); di,ii=kw.query(V,k=20); sn=wn[ii].mean(1); sn/=np.linalg.norm(sn,axis=1,keepdims=True); rr=rim2.query(V)[0]; a_=S(.010,.004,rr)[:,None]; Ns=N*(1-a_)+sn*a_; Ns/=np.linalg.norm(Ns,axis=1,keepdims=True)
    rng=np.random.default_rng(0); D=rng.normal(size=(60,3)); D/=np.linalg.norm(D,axis=1,keepdims=True); bp=scan.tree(V,T); ao=np.ones(len(V)); en=cKDTree(P[ear]).query(V)[0]<.008
    for i in np.where(en)[0]:
        o_=Vector(V[i]+N[i]*.0006); k=w_=0
        for e_ in D:
            c_=e_@N[i]
            if c_<=0: continue
            w_+=c_; h_=bp.ray_cast(o_,Vector(e_),.02); k+=c_*(h_[0] is not None)
        ao[i]=1-k/max(w_,1e-6)
    np.savez('piece.npz',V=V,F=T,UV=uv,N=Ns,rim=rimT); aot=np.ones((NP,NP),np.float32); aot[ys,xs]=(ao[t]*b).sum(1); np.savez('pbake.npz',im=im.astype(np.uint8),pos=pos,nr=nr,ao=aot,m=ti>=0); cv2.imwrite('piece_raw.png',im); print('filled',(ti>=0).mean().round(2))
main()
