"""The rim of skin round his hairline and nape, made new and even: it carries the face's own surface on under the hair, a third of a millimetre below where they overlap, so no edge shows. Replaces the ragged strips cut from the old hair piece."""
import sys
import bpy, numpy as np; from mathutils.bvhtree import BVHTree; from mathutils import Vector; from scipy.ndimage import gaussian_filter
from uvras import raster
from strands import scalp,line,bearing,C
RECT=(.47,.035,.99,.195)       # its place on the map: left, top, right, bottom
if __name__=='__main__':
    z=dict(np.load('skinmesh2a.npz')); V,T,UV,N=z['V'],z['T'],z['UV'],z['N']; nf=int(z['nf']); src=z['src']; isface=src<nf
    own=(np.abs(V[:,0])>.066)&(V[:,1]>-.030)&(V[:,1]<.062)&(V[:,2]>-.042)&(V[:,2]<.036); keep=(isface[T].all(1))|(own[T].all(1)); u=UV[T[keep&~isface[T].all(1)]].reshape(-1,2); print('ear islands',u.min(0).round(3),u.max(0).round(3),'past',RECT[0],((u[:,0]>RECT[0])&(u[:,1]>RECT[1])).sum())
    T0=T[keep]; F=T0[isface[T0].all(1)]; bv=BVHTree.FromPolygons(V.tolist(),F.tolist()); az=np.arange(-180,181,2.5); el=np.arange(-60,62,2.); A,E=np.meshgrid(np.radians(az),np.radians(el)); d=np.stack([np.sin(A)*np.cos(E),np.sin(E),np.cos(A)*np.cos(E)],-1); s=scalp(d.reshape(-1,3)).reshape(d.shape); r=np.linalg.norm(s-C,axis=2); hit=np.full(r.shape,np.nan)
    for i in np.ndindex(r.shape):
        h=bv.ray_cast(Vector(C+d[i]*.3),Vector(-d[i]),.3)
        if h[0] is not None and abs((.3-h[3])-r[i])<.03: hit[i]=.3-h[3]
    ok=~np.isnan(hit); D=np.where(ok,hit-r,0); near=gaussian_filter(D*ok,(2.5,2.5),mode=('nearest','wrap'))/np.maximum(gaussian_filter(ok*1.,(2.5,2.5),mode=('nearest','wrap')),1e-4); k=np.clip(gaussian_filter(ok*1.,(2.5,2.5),mode=('nearest','wrap'))*4,0,1); inner=ok&(gaussian_filter(ok*1.,(.8,.8),mode=('nearest','wrap'))>.97)
    r2=np.where(ok,hit-.00035,r+near*k); r2=np.where(ok,r2,.5*r2+.5*gaussian_filter(r2,(.8,.8),mode=('nearest','wrap'))); P=C+d*r2[...,None]; over=P[...,1]-line(np.broadcast_to(az,r.shape)); m,w=r.shape
    aa=np.abs(np.broadcast_to(az,r.shape)); ear=(aa>72)&(aa<97)&(P[...,1]<.030)&(P[...,1]>-.030); want=((over>-.055)|((aa>95)&(aa<130)&(P[...,1]>-.058)))&(P[...,1]>-.066)&(over<.016)&~ear&~((aa<74)&(P[...,1]<.0)); deep=gaussian_filter(ok*1.,(1.6,1.6),mode=('nearest','wrap'))>.985; want&=~deep
    uv=np.stack([RECT[0]+.004+(RECT[2]-RECT[0]-.008)*(np.broadcast_to(az,r.shape)+180)/360,RECT[3]-.004-(RECT[3]-RECT[1]-.008)*(np.broadcast_to(el[:,None],r.shape)-el[0])/(el[-1]-el[0])],-1)
    I=np.arange(m*w).reshape(m,w); Q=[]
    for i in range(m-1):
        for j in range(w-1):
            a,b,c,e=I[i,j],I[i,j+1],I[i+1,j],I[i+1,j+1]; f=want.ravel()[[a,b,c,e]]
            if f.sum()>=3: Q+=[[a,b,c],[b,e,c]]
    Q=np.array(Q); pn=P.reshape(-1,3); Q=Q[np.max([np.linalg.norm(pn[Q[:,a]]-pn[Q[:,b]],axis=1) for a,b in((0,1),(1,2),(2,0))],0)<.018];      # no slivers across a jump
    us,inv=np.unique(Q,return_inverse=True); Q=inv.reshape(-1,3); bV,bU=pn[us],uv.reshape(-1,2)[us]
    G=lambda a:np.gradient(a,axis=1); gx=np.gradient(P,axis=1); gy=np.gradient(P,axis=0); bN=np.cross(gx,gy).reshape(-1,3)[us]; bN/=np.linalg.norm(bN,axis=1,keepdims=True)
    from scipy.spatial import cKDTree
    fv=np.unique(F); t=cKDTree(V[fv]); D_,i=t.query(bV,k=5); wt=1/(D_+5e-4); q=(N[fv][i]*wt[...,None]).sum(1); q/=np.linalg.norm(q,axis=1,keepdims=True); kk=np.clip((.010-D_[:,0])/.008,0,1)[:,None]; bN=bN*(1-kk)+q*kk; bN/=np.linalg.norm(bN,axis=1,keepdims=True); j=fv[i[:,0]]
    # below his hairline at the back the neck carries it, above it the head
    names=[str(x) for x in z['names']]; hj=names.index('head'); nb=len(bV); J=z['J'][j].copy(); W=z['W'][j].copy(); top=bV[:,1]>-.05; J[top]=[hj,0,0,0]; W[top]=[1,0,0,0]
    used,inv=np.unique(T0,return_inverse=True); n0=len(used); out={**z}; T1=inv.reshape(-1,3)
    for a,b in(('V',bV),('N',bN),('UV',bU),('J',J),('W',W),('src',np.full(nb,10**6))): out[a]=np.concatenate([z[a][used],b])
    out['M']=np.concatenate([z['M'][:,used],np.zeros((len(z['M']),nb,3))],1); out['T']=np.concatenate([T1,Q+n0]); out['isband']=np.r_[np.zeros(n0,bool),np.ones(nb,bool)]; out['nf']=int(isface[used].sum()); np.savez('skinmesh2.npz',**out); print('rim',nb,'points',len(Q),'faces; all',len(out['V']),len(out['T']))
    n=2048; ti,We=raster(out['UV'][out['T']],n); ys,xs=np.where(ti>=0); f=out['T'][ti[ys,xs]]; b=We[ys,xs][...,None]; Pp=(out['V'][f]*b).sum(1); Nn=(out['N'][f]*b).sum(1); Nn/=np.linalg.norm(Nn,axis=1,keepdims=True)+1e-12
    np.savez_compressed('pos.npz',P=Pp.astype(np.float32),N=Nn.astype(np.float32),ys=ys.astype(np.int16),xs=xs.astype(np.int16)); print('texels',len(ys))
