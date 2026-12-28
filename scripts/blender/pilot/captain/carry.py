"""Bring the moving face's jaw and neck onto the shaved scan. The first captain's jaw had been melted into his neck; the points slide to the nearest place on the scan, evenly, so the map and the face shapes still fit. Writes skinmesh.npz again in place (V, N)."""
import numpy as np, bpy; from mathutils.bvhtree import BVHTree; from mathutils import Vector; from jaw import S,graph,normals
z=dict(np.load('skinmesh0.npz')); V,T,nf=z['V'],z['T'],int(z['nf']); t=np.load('target.npz'); bv=BVHTree.FromPolygons(t['V'].tolist(),t['T'].tolist()); F=T[(T<nf).all(1)]
w,rep,A=graph(V[:nf],F); v=V[rep]; x,y,f=v.T; ax=np.abs(x); q=v.copy()
near=lambda P:np.array([bv.find_nearest(Vector(p))[0] for p in P])
mouth=np.maximum(S(1.25,1.,np.hypot(ax/.040,(y+.034)/.026))*(f>.06),S(.040,.030,ax)*S(-.074,-.062,y)*(f>.06)); W=S(.006,-.014,y)*(1-mouth); W=np.maximum(W,S(.055,.066,ax)*S(.050,.030,y)*(f<.070)); W*=S(-.100,-.076,y)
for i in range(3): W=.5*W+.5*(A@W)
for k in range(30):
    d=near(q)-q; l=np.linalg.norm(d,axis=1,keepdims=True); d*=np.minimum(1,.004/np.maximum(l,1e-9)); d*=W[:,None]
    for i in range(6): d=.4*d+.6*(A@d)
    q=q+d*.6; o=q.copy()
    for i in range(1): q=q*(1-.25*W[:,None])+(A@q)*.25*W[:,None]
d=near(q)-q; q=q+d*W[:,None]*.9
print('left over, mm',np.percentile(np.linalg.norm(near(q)-q,axis=1)[W>.9]*1000,[50,90,99]).round(2),'moved',np.percentile(np.linalg.norm(q-v,axis=1)[W>.5]*1000,[50,90,99]).round(1))
V2=V.copy(); V2[:nf]=q[w]; k=S(.0002,.0012,np.linalg.norm(V2-V,axis=1))[:nf,None]; k=np.maximum(k,W[w][:,None]*.999); Fw=w[F]; n=normals(q,Fw); N=z['N'].copy(); s=np.sign((n[w]*N[:nf]).sum(1)); print('normals agree',(s>0).mean()); N[:nf]=N[:nf]*(1-k)+n[w]*k; N[:nf]/=np.linalg.norm(N[:nf],axis=1,keepdims=True); z['V'],z['N']=V2,N; np.savez('skinmesh.npz',**z)
