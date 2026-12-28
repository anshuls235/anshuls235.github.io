"""The bare head all round, as one even net: rings of bearings (0 ahead, 90 his left) climbing from the collar to the crown. Up to the middle of his head the rings lie level round the neck's own axis, above it they close like a globe round C. Where the scan or his face shows skin the net is that; under the hair it carries on over a skull read off the scan. Leaves skull.npz."""
import numpy as np
C=np.array([.001,.055,0.]); STEP=2.5; AZ=np.arange(-180,180,STEP); UP=np.arange(-110,90.1,STEP); MM=.0016      # UP: degrees above C, or below it so many steps of MM metres down
_E=np.array([-30,-20,-10,0,10,20,30,45,60,75,90.]); _A=np.array([0,20,40,60,80,100,120,140,160,180.])
_R=np.array([[134,137,109,112,110,108,107,102,96,88,84.5],[117,104,99,109,106,107,105,101,95,88,84.5],[105,97,92,94,93.5,95,96,95,92,87,84.5],[91,84,76,79,82,84,86,88,88,86,84.5],[84,80,75,74,75,77,80,84,86,85.5,84.5],[82,79,73,71,73,76,80,84,86,85.5,84.5],[80,71,68,69,74,80,84,87,87.5,86,84.5],[85,73,73,74,79,85,89,91,89.5,86.5,84.5],[91,77,77,79,84,90,94,94,91,87,84.5],[94,81,82,84,88,93,96,95.5,92,87,84.5]])/1000
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
HAIRY=lambda az:np.interp(np.abs(az),[0,18,30,40,47,55,61,64,70,90,110,180],[.101,.100,.086,.070,.056,.045,.034,.026,.018,.016,-.01,-.05])      # above this his face mesh is old hair
def axis(y):
    """the middle of the head or neck at a height: straight down from C, then back along the neck"""
    y=np.minimum(y,C[1]); return np.stack([np.full(np.shape(y),C[0]),y,-.30*np.maximum(-.015-y,0)],-1)
def place(az,up):
    """where a line of the net starts and which way it goes out"""
    a,e=np.radians(az),np.radians(np.maximum(up,0)); return axis(C[1]+np.minimum(up,0)*MM),np.stack([np.sin(a)*np.cos(e),np.sin(e),np.cos(a)*np.cos(e)],-1)
def find(p):
    """the other way: bearing, height on the net and distance out, for points"""
    o=axis(p[...,1]); q=p-o; r=np.linalg.norm(q,axis=-1); up=np.where(p[...,1]>C[1],np.degrees(np.arcsin(np.clip(q[...,1]/np.maximum(r,1e-9),-1,1))),(p[...,1]-C[1])/MM); return np.degrees(np.arctan2(q[...,0],q[...,2])),up,r
_f=None
def skin(az,up):
    global _f
    if _f is None:
        from scipy.interpolate import RectBivariateSpline; z=np.load('skull.npz'); _f=RectBivariateSpline(np.r_[AZ[-6:]-360,AZ,AZ[:6]+360],UP,np.concatenate([z['R'][-6:],z['R'],z['R'][:6]]),kx=3,ky=3)
    o,d=place(az,np.clip(up,UP[0],90)); return o+d*_f.ev(az,np.clip(up,UP[0],90))[...,None]
def net():
    A,U=np.meshgrid(AZ,UP,indexing='ij'); P=skin(A,U); n,m=A.shape; I=np.arange(n*m).reshape(n,m); a,b,c,d=I[:,:-1],np.roll(I,-1,0)[:,:-1],I[:,1:],np.roll(I,-1,0)[:,1:]; return A,U,P,np.concatenate([np.stack([a,b,c],-1).reshape(-1,3),np.stack([b,d,c],-1).reshape(-1,3)])
if __name__=='__main__':
    import bpy; from mathutils.bvhtree import BVHTree; from mathutils import Vector; from scipy.interpolate import RectBivariateSpline; from scipy.ndimage import gaussian_filter; from scipy.spatial import cKDTree; from jaw import graph,normals
    A,U=np.meshgrid(AZ,UP,indexing='ij'); a=np.abs(A); o,D=place(A,U); y=o[...,1]; t0=RectBivariateSpline(_A,_E,_R,kx=3,ky=3); tab=t0.ev(a,np.maximum(U,0)); E=np.degrees(np.arctan2(y-C[1],.08)); tab=np.where(U<0,t0.ev(a,np.maximum(E,-30))*np.cos(np.radians(np.maximum(E,-30))),tab); tab=tab-.0045*S(35,60,a)*S(135,110,a)*S(18,38,U)*S(88,66,U)
    z=np.load('skinmesh.npz'); nf=int(z['nf']); F=z['T'][(z['T']<nf).all(1)]; g=np.load('target.npz'); V,T,col,m=g['V'],g['T'],g['col'],g['m']; ears=np.load('ears.npz')
    isear=np.zeros(len(V),bool); isear[ears['idx'][ears['edge']<3.]]=True; hair=(S(135,95,col[:,0])>.35)&(m<.02)&((V[:,1]>.0)|(V[:,2]<.0)); Ad=graph(V,T)[2]; h=hair*1.
    for i in range(6): h=np.maximum(h*.5+(Ad@h)*.5,hair*1.)
    Ts=T[~(isear|(h>.3))[T].any(1)]; fc=z['V'][F].mean(1); fa=np.abs(find(fc)[0]); F=F[~((fc[:,1]>HAIRY(fa)))]; bF=BVHTree.FromPolygons(z['V'].tolist(),F.tolist()); bS=BVHTree.FromPolygons(V.tolist(),Ts.tolist()); r=np.full(A.shape,np.nan)
    for i in np.ndindex(A.shape):
        for b in((bF,bS) if a[i]<70 else (bS,bF)):
            q=b.ray_cast(Vector(o[i]+D[i]*.3),Vector(-D[i]),.3)
            if q[0] is not None and (abs(.3-q[3]-tab[i])<.028 or y[i]<-.02) and np.dot(q[1],D[i])>.12: r[i]=.3-q[3]; break
    ok=~np.isnan(r); print('directions with skin',ok.mean().round(2)); W=lambda x,s:gaussian_filter(x,s,mode=('wrap','nearest')); df=np.where(ok,r-tab,0); k=ok*1.; fill=np.zeros_like(df); wt=np.zeros_like(df)
    for s in(1,2,4,8): w_=W(k,s); v=W(df*k,s)/np.maximum(w_,1e-6); u=np.clip(w_*3,0,1)*(1-wt); fill+=u*v; wt+=u      # carry the difference from the plain skull out under the hair, fading
    out=np.where(ok,r,tab+fill); sm=out.copy()
    for i in range(30): q=W(sm,.8); sm=np.where(ok,out,q)
    edge=W(ok*1.,1.2); q=W(sm,.7); k=np.clip(1-np.abs(edge-.5)*2,0,1); np.savez('skull.npz',R=sm*(1-k)+q*k,ok=ok)
    A,U,P,T=net(); V=P.reshape(-1,3); T=np.concatenate([T,ears['T']+len(V)]); V=np.concatenate([V,ears['V']]); np.savez('look_skull.npz',V=V,T=T,N=normals(V,T))
