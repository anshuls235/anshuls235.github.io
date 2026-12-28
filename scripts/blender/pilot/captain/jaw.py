"""The skin under his beard. The scan wears a full beard as if it were flesh: here it is taken off, a few millimetres on the cheek and more than a centimetre under the chin, as far as his newest front and side photos show. Leaves target.npz: the scan with a shaved jaw, cloth and all still on."""
import numpy as np, cv2, sys
from where import PRIVATE
from skinmesh import scan
from scipy.spatial import cKDTree; import scipy.sparse as sp
MID=.001; CHEEK,CHIN=7.5,9.0      # how thick the scan wore its beard, in mm
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def graph(V,T):
    key={}; w=np.array([key.setdefault(tuple(p),len(key)) for p in np.round(V*1e6).astype(int)]); n=len(key); t=w[T]; e=np.concatenate([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]); e=np.concatenate([e,e[:,::-1]]); A=sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(n,n)).tocsr(); A.data[:]=1; D=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1)); rep=np.zeros(n,int); rep[w]=np.arange(len(V)); return w,rep,D@A
def normals(V,T): 
    f=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); n=np.zeros_like(V); [np.add.at(n,T[:,i],f) for i in range(3)]; return n/(np.linalg.norm(n,axis=1,keepdims=True)+1e-15)
if __name__=='__main__':
    V,N,U,T,M=scan(); T=T[M==0]; tex=cv2.imread(PRIVATE+'scan_bust_color.png'); h,w_=tex.shape[:2]; tex=cv2.GaussianBlur(tex,(0,0),4); c=tex[np.clip((U[:,1]%1*h).astype(int),0,h-1),np.clip((U[:,0]%1*w_).astype(int),0,w_-1)][:,::-1].astype(float)
    w,rep,A=graph(V,T); v=V[rep]; t=w[T]; t=t[(t[:,0]!=t[:,1])&(t[:,1]!=t[:,2])&(t[:,0]!=t[:,2])]; col=np.stack([np.bincount(w,c[:,i],len(rep))/np.bincount(w,minlength=len(rep)) for i in range(3)],1); print('scan points',len(v),'faces',len(t))
    x,y,z=v.T; ax=np.abs(x); red=col[:,0]-col[:,2]; dark=S(120,75,col[:,0])*S(60,35,red)
    zone=S(.028,.0,y)*S(-.112,-.100,y)*S(-.012,.006,z-.35*np.maximum(-y-.03,0)*0)*S(.012,.020,np.hypot(ax/1.35,(y+.031))*1.*(z>.085)+(z<=.085)); m=dark*zone
    near=S(.034,.024,ax)*S(.070,.085,z)*S(-.074,-.062,y); m*=1-near      # his mouth and the front of his chin are bare or nearly
    for i in range(40): m=np.maximum(.5*m+.5*(A@m),m*.995)
    for i in range(60): m=.5*m+.5*(A@m)
    np.savez('scanw.npz',v=v,t=t,col=col,m=m)
    n=normals(v,t); nn=n.copy()
    for i in range(80): nn=.4*nn+.6*(A@nn)
    nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-12; k=np.clip(m*1.25,0,1)*(1-near); k=np.where(near>.02,np.minimum(k,1-near),k)
    down=S(-.30,-.85,nn[:,1])*S(-.050,-.068,y); p=v-nn*(k*(CHEEK+(CHIN-CHEEK)*down)/1000)[:,None]
    kk=np.clip(k*1.6,0,1)[:,None]      # the beard's lumps, smoothed away without shrinking the rest
    for i in range(420): q=p+.5*((A@p)-p); q=q-.53*((A@q)-q); p=p*(1-kk)+q*kk
    for i in range(12): q=.5*p+.5*(A@p); p=p*(1-kk)+q*kk
    # hair hid each side in its own way: the bone below is taken as the middle of the two
    import bpy; from mathutils.bvhtree import BVHTree; from mathutils import Vector; mir=np.array([-1,1,1.])
    bv=BVHTree.FromPolygons(p.tolist(),t.tolist()); i=np.where(kk[:,0]>.02)[0]; q=p.copy(); q[i]=np.array([bv.find_nearest(Vector(x*mir+[2*MID,0,0]))[0] for x in p[i]])*mir+[2*MID,0,0]; d=np.zeros_like(p); d[i]=(q[i]-p[i])*.5; d*=np.minimum(1,.006/np.maximum(np.linalg.norm(d,axis=1,keepdims=True),1e-9))
    for j in range(25): d=.5*d+.5*(A@d)
    p=p+d*kk
    for j in range(200): q=p+.5*((A@p)-p); q=q-.52*((A@q)-q); p=p*(1-kk)+q*kk
    np.savez('target.npz',V=p,T=t,N=normals(p,t),m=m,col=col); print('moved, mm',np.percentile(np.linalg.norm(p-v,axis=1)[k>.5]*1000,[10,50,90]).round(1))
