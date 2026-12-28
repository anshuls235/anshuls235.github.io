"""Where the edges of his lids cross each eyeball, column by column, at rest and for every face shape: the eye shader shades itself by it."""
import sys
import numpy as np
XS=np.linspace(-15,15,16)      # mm, from the middle of the eye, toward his left
def pack(P):
    z=np.load('lids.npz'); P.add('lids',z['C'].reshape(-1,1),'i16',1000.); P.meta['lidShapes']=[str(s) for s in z['names']]; P.meta['iris']=float(z['iris'])
if __name__=='__main__':
    import bpy, os; from mathutils.bvhtree import BVHTree; from mathutils import Vector; from eyefit import balls
    f='shapes.npz' if os.path.exists('shapes.npz') else 'skinmesh2.npz'; z=np.load(f); V,T,M=z['V'],z['T'],z['M']; names=[str(x) for x in z['mnames']] if 'mnames' in z else ['smile','blinkL','blinkR']
    E=balls(); near=np.array([(np.abs(V[T].mean(1)-e[0])<[.024,.02,.03]).all(1) for e in E])
    def curve(P,k):
        c,r=E[k]; bv=BVHTree.FromPolygons(P.tolist(),T[near[k]].tolist()); out=np.full((2,len(XS)),np.nan); ys=np.arange(-11,11,.1)
        for i,x in enumerate(XS/1000):
            o=[]
            for y in ys/1000:
                q=r*r-x*x-y*y; h=bv.ray_cast(Vector((c[0]+x,c[1]+y,c[2]+.05)),Vector((0,0,-1)),.2); zs=h[0][2]-c[2] if h[0] is not None else -1; o.append(q>0 and np.sqrt(q)>zs)
            o=np.array(o)&(np.abs(ys)<9)
            if o.any():      # the longest open run
                d=np.diff(np.concatenate([[0],o.astype(int),[0]])); a,b=np.where(d==1)[0],np.where(d==-1)[0]; j=(b-a).argmax(); out[:,i]=[ys[b[j]-1]+.05,ys[a[j]]-.05]
        ok=~np.isnan(out[0]); return out,ok
    C=np.zeros((2,len(names)+1,2,len(XS)))
    for k in(0,1):
        a,ok=curve(V,k); xs=XS[ok]; print('eye',k,'open from',xs.min(),'to',xs.max(),'height',(a[0]-a[1])[ok].max().round(2)); mid=np.interp(XS,xs,((a[0]+a[1])/2)[ok]); rest=np.where(ok,a,mid); C[k,0]=rest
        for s,m in enumerate(M):
            if not (np.linalg.norm(m,axis=1)[np.unique(T[near[k]])]>1e-4).any(): continue
            w=.5 if names[s].startswith('blink') else 1.; b,o2=curve(V+m*w,k); midb=np.interp(XS,XS[o2],((b[0]+b[1])/2)[o2]) if o2.any() else mid; b=np.where(o2,b,midb); C[k,s+1]=(b-rest)/w
    X=np.load('lm3.npy'); w=[np.linalg.norm(X[33]-X[133])*1000,np.linalg.norm(X[362]-X[263])*1000]; print('eye width mm',np.round(w,1)); iris=.43*np.mean(w)/2; print('iris radius',iris.round(2)); print(C[0,0].round(1)); np.savez('lids.npz',C=C,names=np.array(names),iris=iris)
