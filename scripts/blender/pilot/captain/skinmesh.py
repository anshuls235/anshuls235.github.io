"""One skin mesh: the moving face, and his ears cut whole from the scan, on one roomier map. (band.py adds the sides and back of the head.)"""
from where import PRIVATE
import sys
from load_pilot import *; from bv import *; from mathutils.bvhtree import BVHTree
import cv2
BUST=PRIVATE
def scan():
    z=G(BUST+'bust.glb'); al=np.load('align.npz'); P=z.j['meshes'][0]['primitives']; V=[];N=[];U=[];T=[];M=[];n=0
    for m,p in enumerate(P[:2]):
        a=p['attributes']; v=z.acc(a['POSITION'])@al['R'].T*al['k']+al['t']; V.append(v); N.append(z.acc(a['NORMAL'])@al['R'].T); U.append(z.acc(a['TEXCOORD_0'])); t=z.acc(p['indices']).astype(int).reshape(-1,3); T.append(t+n); M.append(np.full(len(t),m)); n+=len(v)
    return map(np.concatenate,(V,N,U,T,M))
def ramp(x,X,Y):
    """monotone smooth map through the given points"""
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(X,Y,extrapolate=True)(x)
def roomy(uv):      # uv with v counted from the top, as the page reads it
    return np.stack([ramp(uv[:,0],[-.02,0,.22,.50,.78,1,1.02],[-.009,0,.10,.50,.90,1,1.009]),ramp(uv[:,1],[0,.185,.50,.80,1],[.10,.215,.60,.915,1.])],1)
SKIRT=5.      # mm, in front of the ear and under it: it dips 5 mm at its edge
EAR={1:[(z*-1+4+52.4,12+52.4-y) for z,y in np.array([(410,140),(345,170),(325,235),(318,300),(290,360),(285,440),(290,520),(305,575),(345,606),(400,580),(450,540),(505,480),(540,400),(552,320),(545,250),(510,185),(460,148)])*.131],-1:[(z+4-52.4,12+52.4-y) for z,y in np.array([(344,116),(420,135),(462,190),(478,260),(505,320),(535,390),(535,470),(530,560),(500,610),(464,628),(400,590),(330,520),(270,440),(228,350),(214,270),(235,190),(280,140)])*.131]}
EAR={k:np.array(v) for k,v in EAR.items()}      # their outlines from the side, mm ahead and up
BACK=[None]; PLAIN=[None]; DEEP=[None]; S_=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
LAY=13.      # degrees his ears lie closer to the head than on the scan, which has them stand out more than in any photo
def lay(V,N):
    """turn each ear about the upright line where its front meets the cheek"""
    V,N=V.copy(),N.copy(); c,s=np.cos(np.radians(LAY)),np.sin(np.radians(LAY))
    for side in(1,-1):
        zf=EAR[side][:,0].max()/1000-.006; m=V[:,0]*side>0; q=V[m]; x,z=q[:,0]*side-.070,zf-q[:,2]; k=np.clip(z/.006,0,1); k=k*k*(3-2*k); q[:,0]=side*(.070+x*(1-k)+(x*c-z*s)*k); q[:,2]=zf-(z*(1-k)+(z*c+x*s)*k); V[m]=q
        n=N[m]; a,b=n[:,0]*side,-n[:,2]; n[:,0]=side*(a*(1-k)+(a*c-b*s)*k); n[:,2]=-(b*(1-k)+(b*c+a*s)*k); N[m]=n/np.linalg.norm(n,axis=1,keepdims=True)
    return V,N
def loops(f):
    """the open edges of a sheet of triangles, as closed rings, longest first"""
    e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); have={(a,b) for a,b in e.tolist()}; nx={}
    for a,b in e.tolist():
        if (b,a) not in have: nx.setdefault(a,[]).append(b)
    out=[]
    while nx:
        a=next(iter(nx)); path=[a]; at={a:0}
        while True:
            q=nx.get(path[-1]);
            if not q: path.pop(); break
            b=q.pop(); 
            if not q: del nx[path[-1]]
            if b in at: out.append(path[at[b]:]); break
            at[b]=len(path); path.append(b)
        if not nx.get(a,1): nx.pop(a,None)
    return sorted([o for o in out if len(o)>2],key=len)[::-1]
def whole(v,f,n,side,R=8):
    """The scan has only the front of an ear. Even out its rim and carry it round the back to the head, sunk a few millimetres under the skin, so it is joined on every side; close the holes in it."""
    from scipy.spatial import cKDTree; from jaw import normals; v=v.copy(); L=loops(f); ring=np.array(L[0]); nv=len(v); print('ear',side,'open rings',[len(l) for l in L][:8]); L=L[:1]+L[1:]
    while True:      # a slit running in from the rim, where the scan had hair over the root of the ear: sew it shut
        q=v[ring]; m=len(ring); st=np.linalg.norm(q-np.roll(q,1,0),axis=1); c=np.r_[0,np.cumsum(st[1:])]; D=np.linalg.norm(q[:,None]-q[None],axis=2); A=np.abs(c[:,None]-c[None]); A=np.minimum(A,st.sum()-A); ok=(D<.009)&(A>1.9*D)&(A>.007)&(A<.045)
        if not ok.any(): break
        i,j=np.unravel_index(np.argmax(np.where(ok,A,0)),A.shape); i,j=min(i,j),max(i,j); inner=ring[i:j+1]
        if c[j]-c[i]>st.sum()/2: inner=np.r_[ring[j:],ring[:i+1]]; ring=ring[i:j+1]
        else: ring=np.r_[ring[:i+1],ring[j:]]
        L.append(list(inner)); print('  slit of',len(inner),'points sewn, at',(v[inner].mean(0)*1000).round(0))
    p=v[ring].copy()
    for i in range(14): p=.5*p+.25*(np.roll(p,1,0)+np.roll(p,-1,0))
    v[ring]=p; add=[]; src=[]; tri=[]; back=[]; dp=[]; mid=p.mean(0)
    for l in L[1:]:      # a hole: the big one is the bowl round the ear canal, which the scan could not see into; any other is closed flat
        w=len(l); c=v[l].mean(0); long=np.linalg.norm(v[l]-np.roll(v[l],1,0),axis=1).sum(); bowl=long>.022 and np.linalg.norm((c-mid)[1:])<.016; print('  hole',w,'round',(long*1000).round(1),'mm, at',(c*1000).round(1),'bowl' if bowl else 'flat')
        rows=[(.45,.0050,.45),(.75,.0075,.8)] if bowl else []; last=list(l)
        for f_,deep,k_ in rows: b=nv+len(add); add+=list(v[l]+(c+[0,-.001,.0015]-v[l])*f_-np.array([side*deep,0,0])); src+=list(l); back+=[2]*w; dp+=[k_]*w; new=list(range(b,b+w)); tri+=[t for j in range(w) for t in([last[(j+1)%w],last[j],new[j]],[last[(j+1)%w],new[j],new[(j+1)%w]])]; last=new
        k=nv+len(add); add.append(c-np.array([side*(.0085 if bowl else 0),0,0])); src.append(l[0]); back.append(2 if bowl else 1); dp.append(1. if bowl else 0.); tri+=[[last[(j+1)%w],last[j],k] for j in range(w)]
    z1,z0=p[:,2].max(),p[:,2].min(); y1,y0=p[:,1].max(),p[:,1].min(); zc,yc=z1-.42*(z1-z0),(y0+y1)/2; q=np.stack([np.full(len(p),side*.062),yc+(p[:,1]-yc)*.52,zc+(p[:,2]-zc)*.22],1); m=len(p); base=nv+len(add); G_=np.zeros((R+1,m,3)); G_[0]=p; tree=cKDTree(v[:nv][:,[2,1]])
    for j in range(1,R+1):
        t=j/R; g=p+(q-p)*np.array([t**.8,t**.85,t**1.3]); near=tree.query_ball_point(g[:,[2,1]],.0028); lim=np.array([np.min(v[i,0]*side) if len(i) else 9. for i in near])-.0014-.0012*min(1,2*t); g[:,0]=side*np.minimum(g[:,0]*side,np.maximum(lim,.060)); G_[j]=g
    for it in range(10): G_[1:-1]=.4*G_[1:-1]+.15*(G_[:-2]+G_[2:]+np.roll(G_,1,1)[1:-1]+np.roll(G_,-1,1)[1:-1])
    add=np.array(add).reshape(-1,3); V2=np.concatenate([v,add,G_[1:].reshape(-1,3)]); id_=lambda j,i:ring[i%m] if j==0 else base+(j-1)*m+i%m
    for j in range(R):
        for i in range(m): a,b,c,d=id_(j,i),id_(j,i+1),id_(j+1,i),id_(j+1,i+1); tri+=[[b,a,c],[b,c,d]]
    F2=np.concatenate([f,np.array(tri)]); N2=normals(V2,F2); far=np.setdiff1d(np.arange(nv),ring); N2[far]=n[far]; BACK[0]=np.concatenate([np.zeros(nv,int),np.array(back,int),np.ones(R*m,int)]); PLAIN[0]=np.concatenate([1-S_(.0008,.0040,cKDTree(p).query(v[:nv])[0]),np.array(back,float)*0+(np.array(back)==1),np.ones(R*m)]); DEEP[0]=np.concatenate([np.zeros(nv),np.array(dp,float),np.zeros(R*m)]); return V2,F2,N2,np.concatenate([np.arange(nv),np.array(src,int),np.tile(ring,R)]).astype(int)
if __name__=='__main__':
    sV,sN,sU,sT,sM=scan(); bv=BVHTree.FromPolygons(sV.tolist(),sT.tolist()); tex=cv2.imread(BUST+'scan_bust_color.png'); th,tw=tex.shape[:2]
    def colour(P):
        o=np.zeros((len(P),3))
        for i,p in enumerate(P):
            h=bv.find_nearest(Vector(p)); f=sT[h[2]]; A=sV[f]; q=np.array(h[0]); v0,v1,v2=A[1]-A[0],A[2]-A[0],q-A[0]; a,b,c,d,e=v0@v0,v0@v1,v1@v1,v2@v0,v2@v1; k=a*c-b*b+1e-20; v=(c*d-b*e)/k; w=(a*e-b*d)/k; u=(sU[f]*np.array([1-v-w,v,w])[:,None]).sum(0); o[i]=tex[int(np.clip(u[1]%1*th,0,th-1)),int(np.clip(u[0]%1*tw,0,tw-1))][::-1]
        return o
    M=ridden('mane'); c=colour(M['V'].astype(float)); sc=c[:,0]; red=c[:,0]-c[:,2]
    T=M['T']; f=M['V'][T].mean(1); fr=np.median(sc[T],axis=1); fd=np.median(red[T],axis=1)
    skin=(fr>105)&(fd>28); x=np.abs(f[:,0])
    ear=(x>.066)&(f[:,1]>-.028)&(f[:,1]<.060)&(f[:,2]>-.040)&(f[:,2]<.040)
    # smooth the verdict over neighbours, so no lone hair faces are left in the skin and the other way round
    from collections import defaultdict
    vf=defaultdict(list); key={}; wid=np.array([key.setdefault(tuple(np.round(p,5)),len(key)) for p in M['V']]); WT=wid[T]
    for i,t in enumerate(WT): [vf[a].append(i) for a in t]
    s=(skin).astype(float)
    for it in range(4): v=np.array([np.mean(s[vf[a]]) for a in range(len(key))]); s=.4*s+.6*v[WT].mean(1)
    pick=s>.5; print('mane faces',len(T),'skin',pick.sum(),'in ears',(pick&ear).sum())
    np.savez('mane_split.npz',pick=pick,col=c,ear=ear)
    keep=pick
    # his ears, whole: everything of the scan inside their outline seen from the side, with a skirt that sinks under the skin round them
    from jaw import graph,normals; from matplotlib.path import Path; g=np.load('scanw.npz'); gv,gt=g['v'],g['t']; pV=[];pN=[];pT=[];n0=0; out_=[]; idx_=[]; bk_=[]; pl_=[]; dp_=[]
    for side in(1,-1):
        o=np.array(EAR[side])*1.; pg=Path(o); m=((gv[:,0]*side)>.052)&(np.abs(gv[:,1]-.012)<.06); q=gv[:,[2,1]]*1000; edge=np.full(len(gv),99.); near=np.where(m)[0]; a_,b_=o,np.roll(o,-1,0); ab=b_-a_; k=np.clip(((q[near][:,None]-a_)*ab).sum(2)/(ab**2).sum(1),0,1); dist=np.linalg.norm(q[near][:,None]-a_-k[...,None]*ab,axis=2).min(1); edge[near]=np.where(pg.contains_points(q[near]),-dist,dist)
        hairy=(g['col'][:,0]<112)&((g['col'][:,0]-g['col'][:,2])<44)&(edge>-4.5)&((q[:,1]>30)|(q[:,0]<o[:,0].min()+16)); keep_=m&~hairy&(edge<np.where(q[:,0]>o[:,0].max()-9,np.where(q[:,1]<o[:,1].min()+5,2.,SKIRT),np.where(q[:,1]<o[:,1].min()+9,1.8,.7))); f=gt[keep_[gt].all(1)]; import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components
        lab=connected_components(sp.coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),shape=(len(gv),)*2),directed=False)[1]; f=f[lab[f[:,0]]==np.bincount(lab[f[:,0]]).argmax()]
        us,inv=np.unique(f,return_inverse=True); f=inv.reshape(-1,3); v=gv[us]-np.array([side,0,0])*(np.clip(edge[us]/SKIRT,0,1)**1.3*.0048)[:,None]; n=normals(gv,gt)[us]; v,f,n,k_=whole(v,f,n,side); us=us[k_]; ed_=np.where(BACK[0]>0,-50.,edge[us]); out_.append(ed_); idx_.append(us); bk_.append(BACK[0]); pl_.append(np.maximum(PLAIN[0],np.where(BACK[0]>0,0,S_(-3.,-.2,edge[us])))); dp_.append(DEEP[0]); pV.append(v); pN.append(n); pT.append(f+n0); n0+=len(v); print('ear',side,'points',len(v),'faces',len(f))
    S=reset(); eV,eN,eT=np.concatenate(pV),np.concatenate(pN),np.concatenate(pT); np.savez('ears.npz',V=eV,N=eN,T=eT,edge=np.concatenate(out_),idx=np.concatenate(idx_),back=np.concatenate(bk_),plain=np.concatenate(pl_),deep=np.concatenate(dp_))
    o=mesh('ears',eV,eT); bpy.context.view_layer.objects.active=o; o.select_set(True); o.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(80),island_margin=.004); bpy.ops.object.mode_set(mode='OBJECT')
    me=o.data; me.calc_loop_triangles(); P=np.array([v.co for v in me.vertices]); lt=np.array([t.loops for t in me.loop_triangles]); vt=np.array([t.vertices for t in me.loop_triangles]); u=np.array([l.uv for l in me.uv_layers[0].data])[lt]
    from scipy.spatial import cKDTree
    near=cKDTree(eV).query(P)[1]; nn=eN[near]
    # islands into the band: shelf packing at one scale
    import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components
    ids={}; ui=np.array([[ids.setdefault((int(a),round(float(q[0]),5),round(float(q[1]),5)),len(ids)) for a,q in zip(t,r)] for t,r in zip(vt,u)]); m=len(ids); lab=connected_components(sp.coo_matrix((np.ones(len(ui)*2),(np.r_[ui[:,0],ui[:,1]],np.r_[ui[:,1],ui[:,2]])),shape=(m,m)),directed=False)[1]
    uvv=np.zeros((m,2)); vi=np.zeros(m,int); uvv[ui.ravel()]=u.reshape(-1,2); vi[ui.ravel()]=vt.ravel()
    A3=np.linalg.norm(np.cross(P[vt[:,1]]-P[vt[:,0]],P[vt[:,2]]-P[vt[:,0]]),axis=1).sum()/2; e1,e2=u[:,1]-u[:,0],u[:,2]-u[:,0]; A2=np.abs(e1[:,0]*e2[:,1]-e1[:,1]*e2[:,0]).sum()/2; mm=np.sqrt(A3/A2)      # metres per uv
    isl=[np.where(lab==k)[0] for k in range(lab.max()+1)]; best=None
    for px in np.arange(6.0,1.5,-.1):      # texels a millimetre at 2048
        k=mm*1000*px/2048; x=y=.004; row=0; pos=[]; ok=True
        for I in sorted(isl,key=lambda I:-np.ptp(uvv[I][:,1])):
            q=uvv[I]*k; w,h=np.ptp(q,axis=0)
            if x+w>.462: x=.004; y+=row+.005; row=0
            if y+h>.192: ok=False; break
            pos.append((I,q-q.min(0)+[x,y])); x+=w+.005; row=max(row,h)
        if ok: break
    print('ear islands',len(isl),'texels a mm',px.round(1)); nu=np.zeros((m,2))
    for I,q in pos: nu[I]=q
    eV2,eN2,eT2=P[vi],nn[vi],ui
    # the moving face
    nf=len(HB); fu=roomy(H['UV']); V=np.concatenate([HB,eV2]); N=np.concatenate([HN,eN2]); UV=np.concatenate([fu,nu]); TT=np.concatenate([H['T'],eT2+nf]); hj=hi
    Jn=np.concatenate([H['J'],np.tile([hj,0,0,0],(len(eV2),1))]); W=np.concatenate([H['W'],np.tile([1.,0,0,0],(len(eV2),1))]); mo=[np.concatenate([a,np.zeros((len(eV2),3))]) for a in HM]
    a=np.cross(V[TT[:,1]]-V[TT[:,0]],V[TT[:,2]]-V[TT[:,0]]); print('verts',len(V),'faces',len(TT),'wound outward',((a*N[TT].mean(1)).sum(1)>0).mean())
    np.savez('skinmesh0.npz',V=V,N=N,UV=UV,T=TT,J=Jn,W=W,M=np.array(mo),nf=nf,names=np.array(H['names']),IB=IB)
    q=T[~pick]; used,inv=np.unique(q,return_inverse=True); np.savez('cap.npz',V=M['V'][used],N=M['N'][used],T=inv.reshape(-1,3))
    im=np.zeros((1024,1024,3),np.uint8)
    for t in UV[TT]: cv2.polylines(im,[(t*1024).astype(int)],True,(90,200,90),1)
    cv2.imwrite('look_uvnew.png',im)
