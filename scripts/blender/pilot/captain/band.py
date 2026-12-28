"""The sides and back of his head and neck: the even net of skull.py wherever his moving face does not reach, a third of a millimetre below it where they overlap, so no edge shows. It runs on under the short hair, which lets the skin through."""
import numpy as np; from scipy.ndimage import gaussian_filter
from uvras import raster
from strands import line,bearing
RECT=(.47,.010,.995,.195)       # its place on the map: left, top, right, bottom
TOP=.012; LOW=-.086      # how far it climbs past his hairline, and how far down it goes, metres
if __name__=='__main__':
    import bpy; from mathutils.bvhtree import BVHTree; from mathutils import Vector; from skull import S,net,HAIRY,AZ,UP,find,place; from jaw import normals; from scipy.spatial import cKDTree
    z=dict(np.load('skinmesh2a.npz')); V,T,UV,N=z['V'],z['T'],z['UV'],z['N']; nf=int(z['nf']); src=z['src']; isface=src<nf
    # the edge of the moving face at his hairline and temples comes down flush with the net, and so does the skirt of each ear, so neither shows a step
    from skinmesh import EAR,lay; er=np.load('ears.npz'); D_,i_=cKDTree(er['V']).query(V); isear=(src>=nf)&(D_<2e-4); ed=np.where(isear,er['edge'][i_],-99.); V[isear],N[isear]=lay(V[isear],N[isear])
    from skull import skin; az,up,rr=find(V); Sk=skin(az,up); e_=1e-3; Tn=np.cross(skin(az+.5,up)-skin(az-.5,up),skin(az,np.clip(up+.5,None,89.5))-skin(az,up-.5)); Tn/=np.linalg.norm(Tn,axis=1,keepdims=True)+1e-12; Tn*=np.sign((Tn*(V-place(az,up)[0])).sum(1))[:,None]
    rim=isface*S(.014,.004,HAIRY(az)-V[:,1])*S(78,70,np.abs(az)); fz=np.zeros(len(V))
    for s_,o_ in EAR.items(): o_=np.array(o_); fz=np.where(V[:,0]*s_>0,S(o_[:,0].max()-24,o_[:,0].max()-11,V[:,2]*1000),fz)
    wel=S(-2.6,.4,ed)*fz*(ed>-90); k=np.maximum(rim,wel)[:,None]; V=V*(1-k)+(Sk-Tn*(.0032*S(-2.6,.9,ed)*(wel>0))[:,None])*k; N=N*(1-k)+Tn*k; N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12; bk_=isear&(er['back'][i_]==1); fr_=isear&~bk_
    for s_ in EAR:      # and the back of each ear stays behind its front there
        a=np.where(bk_&(V[:,0]*s_>0)&(fz>0))[0]; e=V[fr_&(V[:,0]*s_>0)]; nb_=cKDTree(e[:,[2,1]]).query_ball_point(V[a][:,[2,1]],.0040); lo=np.array([np.min(e[b,0]*s_) if len(b) else 9. for b in nb_]); x_=np.minimum(V[a,0]*s_,lo-.0018); print('ear',s_,'back held in at',int((x_<V[a,0]*s_-1e-5).sum()),'points'); V[a,0]=x_*s_
    z['V'],z['N']=V,N; print('flush: face',int((rim>.01).sum()),'ears',int((wel>.01).sum()))
    Fa=isface[T].all(1); c=V[T].mean(1); az=np.abs(find(c)[0]); lim=np.interp(c[:,1],[-.07,-.045,-.028,-.021],[112,96,84,73]); keep=~Fa|((az<lim)&(c[:,1]<HAIRY(az)))
    T0=T[keep]; F=T0[isface[T0].all(1)]; bv=BVHTree.FromPolygons(V.tolist(),F.tolist()); A,U,P,_=net(); m,w=A.shape; o,D=place(A,U); r=((P-o)*D).sum(-1); hit=np.zeros(r.shape,bool)
    for i in np.ndindex(r.shape):
        h=bv.ray_cast(Vector(o[i]+D[i]*.3),Vector(-D[i]),.3); hit[i]=h[0] is not None and abs(.3-h[3]-r[i])<.006
        if hit[i]: r[i]=min(r[i],.3-h[3])-.00035*S(-.001,.006,HAIRY(A[i])-(o[i]+D[i]*r[i])[1])
    P=o+D*r[...,None]; over=P[...,1]-line(A); deep=gaussian_filter(hit*1.,(1.4,1.4),mode=('wrap','nearest'))>.985; k=S(-.062,-.084,P[...,1]); P=P-D*(k*np.where(np.abs(A)>110,.013,.006))[...,None]; want=(P[...,1]>np.where(np.abs(A)<78,-.066,np.where(np.abs(A)<110,-.080,-.084)))&(over<TOP)&~deep
    # the bowl of each ear lies deeper than the side of his head: the net gives way under it
    fe=V[isear&(er['back'][i_]==0)]; from matplotlib.path import Path
    for s_,o_ in EAR.items():
        e=fe[fe[:,0]*s_>0]; q=P.reshape(-1,3); in_=np.where((q[:,0]*s_>.045)&Path(np.array(o_)).contains_points(q[:,[2,1]]*1000))[0]; nb_=cKDTree(e[:,[2,1]]).query_ball_point(q[in_][:,[2,1]],.0036); lo=np.array([np.min(e[b,0]*s_) if len(b) else 9. for b in nb_]); g=np.maximum(q[in_,0]*s_-(lo-.0016),0); print('ear',s_,'net gives way at',int((g>0).sum()),'points, most',round(float(g.max()*1000),1),'mm'); q[in_,0]-=s_*g; P=q.reshape(P.shape)
    uv=np.stack([RECT[0]+.003+(RECT[2]-RECT[0]-.006)*(np.arange(m+1)/m)[:,None]*np.ones(w),RECT[3]-.003-(RECT[3]-RECT[1]-.006)*np.clip((UP+93.)/(62.+93.),0,1)*np.ones((m+1,1))],-1)
    I=np.arange((m+1)*w).reshape(m+1,w); Pc=np.concatenate([P,P[:1]]); wc=np.concatenate([want,want[:1]]).ravel(); a_,b_,c_,d_=I[:-1,:-1].ravel(),I[1:,:-1].ravel(),I[:-1,1:].ravel(),I[1:,1:].ravel(); q=np.stack([wc[a_],wc[b_],wc[c_],wc[d_]]).sum(0)>=3; Q=np.concatenate([np.stack([a_,b_,c_],1)[q],np.stack([b_,d_,c_],1)[q]]); pn=Pc.reshape(-1,3)
    g=np.pad(P,((2,2),(0,0),(0,0)),mode='wrap'); gx=np.gradient(g,axis=0)[2:-2]; gy=np.gradient(P,axis=1); nn=np.cross(gx,gy); nn/=np.linalg.norm(nn,axis=-1,keepdims=True)+1e-12; nn=np.concatenate([nn,nn[:1]]).reshape(-1,3)
    us,inv=np.unique(Q,return_inverse=True); Q=inv.reshape(-1,3); bV,bU,bN=pn[us],uv.reshape(-1,2)[us],nn[us]
    fv=np.unique(F); D_,i=cKDTree(V[fv]).query(bV,k=5); wt=1/(D_+5e-4); q=(N[fv][i]*wt[...,None]).sum(1); q/=np.linalg.norm(q,axis=1,keepdims=True); kk=np.clip((.009-D_[:,0])/.007,0,1)[:,None]; bN=bN*(1-kk)+q*kk; bN/=np.linalg.norm(bN,axis=1,keepdims=True)
    # what carries it: the same bones as the first captain's skin near it, the head alone above that
    names=[str(x) for x in z['names']]; hj=names.index('head'); nb=len(bV); fa=np.unique(T[Fa]); D_,i=cKDTree(V[fa]).query(bV,k=8); wt=1/(D_**2+4e-6); wt/=wt.sum(1,keepdims=True); full=np.zeros((nb,len(names)))
    for k in range(8):
        for c4 in range(4): np.add.at(full,(np.arange(nb),z['J'][fa[i[:,k]],c4]),wt[:,k]*z['W'][fa[i[:,k]],c4])
    t=np.clip((bV[:,1]+.03)/.03,0,1)[:,None]; full*=1-t; full[:,hj]+=t[:,0]; J=np.argsort(-full,axis=1)[:,:4]; W=np.take_along_axis(full,J,1); W/=W.sum(1,keepdims=True)
    used,inv=np.unique(T0,return_inverse=True); n0=len(used); out={**z}; T1=inv.reshape(-1,3)
    for a,b in(('V',bV),('N',bN),('UV',bU),('J',J),('W',W),('src',np.full(nb,10**6))): out[a]=np.concatenate([z[a][used],b])
    out['M']=np.concatenate([z['M'][:,used],np.zeros((len(z['M']),nb,3))],1); out['T']=np.concatenate([T1,Q+n0]); out['isband']=np.r_[np.zeros(n0,bool),np.ones(nb,bool)]; out['nf']=int(isface[used].sum()); np.savez('skinmesh2.npz',**out); print('rim',nb,'points',len(Q),'faces; all',len(out['V']),len(out['T']))
    n=2048; ti,We=raster(out['UV'][out['T']],n); ys,xs=np.where(ti>=0); f=out['T'][ti[ys,xs]]; b=We[ys,xs][...,None]; Pp=(out['V'][f]*b).sum(1); Nn=(out['N'][f]*b).sum(1); Nn/=np.linalg.norm(Nn,axis=1,keepdims=True)+1e-12
    np.savez_compressed('pos.npz',P=Pp.astype(np.float32),N=Nn.astype(np.float32),ys=ys.astype(np.int16),xs=xs.astype(np.int16)); print('texels',len(ys))
