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
EAR={1:[(z*-1+4+52.4,12+52.4-y) for z,y in np.array([(410,140),(345,170),(325,235),(318,300),(290,360),(285,440),(290,520),(305,575),(345,606),(400,580),(450,540),(505,480),(540,400),(552,320),(545,250),(510,185),(460,148)])*.131],-1:[(z+4-52.4,12+52.4-y) for z,y in np.array([(344,116),(420,135),(462,190),(478,260),(505,320),(535,390),(535,470),(530,560),(500,610),(464,628),(400,590),(330,520),(270,440),(228,350),(214,270),(235,190),(280,140)])*.131]}      # their outlines from the side, mm ahead and up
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
    from jaw import graph,normals; from matplotlib.path import Path; g=np.load('scanw.npz'); gv,gt=g['v'],g['t']; pV=[];pN=[];pT=[];n0=0; out_=[]; idx_=[]
    for side in(1,-1):
        o=np.array(EAR[side])*1.; pg=Path(o); m=((gv[:,0]*side)>.052)&(np.abs(gv[:,1]-.012)<.06); q=gv[:,[2,1]]*1000; edge=np.full(len(gv),99.); near=np.where(m)[0]; a_,b_=o,np.roll(o,-1,0); ab=b_-a_; k=np.clip(((q[near][:,None]-a_)*ab).sum(2)/(ab**2).sum(1),0,1); dist=np.linalg.norm(q[near][:,None]-a_-k[...,None]*ab,axis=2).min(1); edge[near]=np.where(pg.contains_points(q[near]),-dist,dist)
        hairy=(g['col'][:,0]<112)&((g['col'][:,0]-g['col'][:,2])<44)&(edge>-4.5)&((q[:,1]>30)|(q[:,0]<o[:,0].min()+16)); keep_=m&~hairy&(edge<np.where(q[:,0]>o[:,0].max()-9,np.where(q[:,1]<o[:,1].min()+5,2.,SKIRT),np.where(q[:,1]<o[:,1].min()+9,1.8,.7))); f=gt[keep_[gt].all(1)]; import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components
        lab=connected_components(sp.coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),shape=(len(gv),)*2),directed=False)[1]; f=f[lab[f[:,0]]==np.bincount(lab[f[:,0]]).argmax()]
        us,inv=np.unique(f,return_inverse=True); f=inv.reshape(-1,3); v=gv[us]-np.array([side,0,0])*(np.clip(edge[us]/SKIRT,0,1)**1.3*.0048)[:,None]; n=normals(gv,gt)[us]; out_.append(edge[us]); idx_.append(us); pV.append(v); pN.append(n); pT.append(f+n0); n0+=len(v); print('ear',side,'points',len(v),'faces',len(f))
    S=reset(); eV,eN,eT=np.concatenate(pV),np.concatenate(pN),np.concatenate(pT); np.savez('ears.npz',V=eV,N=eN,T=eT,edge=np.concatenate(out_),idx=np.concatenate(idx_))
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
