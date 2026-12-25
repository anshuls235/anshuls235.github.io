"""Carry the bust's own colour onto the rigged head's skin map, texel by texel."""
import bpy, numpy as np, cv2, pickle, scan
from mathutils import Vector
import prev
N=2048
def raster(uv3,n):
    """triangles in uv -> per texel triangle id and barycentric weights"""
    ti=np.full((n,n),-1); W=np.zeros((n,n,3),np.float32); p=uv3.copy(); p[...,0]=p[...,0]*n-.5; p[...,1]=(1-p[...,1])*n-.5
    for shift in(0,-n):
        for k,t in enumerate(p):
            t=t+[shift,0]; x0,y0=np.floor(t.min(0)).astype(int); x1,y1=np.ceil(t.max(0)).astype(int)
            if x1<0 or y1<0 or x0>=n or y0>=n or x1-x0>n//2: continue
            x0,y0=max(x0,0),max(y0,0); x1,y1=min(x1,n-1),min(y1,n-1); X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1)); d=(t[1,1]-t[2,1])*(t[0,0]-t[2,0])+(t[2,0]-t[1,0])*(t[0,1]-t[2,1])
            if abs(d)<1e-9: continue
            a=((t[1,1]-t[2,1])*(X-t[2,0])+(t[2,0]-t[1,0])*(Y-t[2,1]))/d; b=((t[2,1]-t[0,1])*(X-t[2,0])+(t[0,0]-t[2,0])*(Y-t[2,1]))/d; c=1-a-b; e=-.02; m=(a>=e)&(b>=e)&(c>=e)
            ti[Y[m],X[m]]=k; W[Y[m],X[m]]=np.stack([a,b,c],-1)[m]
    return ti,W
def main():
    z=np.load('newhead.npz'); w=np.load('wrap.npz'); Q=z['Vb']; W,F,UV=w['W'],w['F'],w['UV']; bv=scan.tree(W,F); G=z['F']; u=z['UV']; T=np.concatenate([G[:,[0,1,2]],G[:,[0,2,3]]]); U=np.concatenate([u[:,[0,1,2]],u[:,[0,2,3]]])
    from wrap import vnormals,S
    c=Q[T].mean(1); bq=scan.tree(Q,T); rk=np.zeros(len(T))      # where two bits share a spot on the map, the one you can see is painted last
    for i in range(len(T)):
        r=np.array([c[i,0],c[i,1]+.045,0.]); r/=np.linalg.norm(r)+1e-9; h=bq.ray_cast(Vector(c[i]+r*.2),Vector(-r)); rk[i]=2 if h[0] is not None and abs(.2-h[3])<.0012 else 0
    o=np.argsort(rk,kind='stable'); T=T[o]; U=U[o]; print('covered',(rk==0).sum())
    n=vnormals(Q,T); ti,w=raster(U,N); ys,xs=np.where(ti>=0); t=T[ti[ys,xs]]; b=w[ys,xs]; P=(Q[t]*b[...,None]).sum(1); Nn=(n[t]*b[...,None]).sum(1); Nn/=np.linalg.norm(Nn,axis=1,keepdims=True)+1e-9
    # every other texel is enough for the search; the picture itself is read in full
    fi=np.full(len(P),-1); hp=P.copy(); dd=np.zeros(len(P))
    for i in range(len(P)):
        p=Vector(P[i]); d=Vector(Nn[i]); a=bv.ray_cast(p+d*.006,-d,.012)
        if a[0] is None or a[1].dot(d)<.2: 
            a=bv.find_nearest(p)
        hp[i]=a[0]; fi[i]=a[2]; dd[i]=np.linalg.norm(hp[i]-P[i])
    f=F[fi]; bb=np.clip(scan.bary(hp,W[f[:,0]],W[f[:,1]],W[f[:,2]]),0,1); bb/=bb.sum(1,keepdims=True); col=scan.color((UV[fi]*bb[...,None]).sum(1))
    im=np.zeros((N,N,3),np.float32); im[ys,xs]=col; pos=np.zeros((N,N,3),np.float32); pos[ys,xs]=P; dist=np.full((N,N),9.,np.float32); dist[ys,xs]=dd; m=ti>=0; np.savez('bake.npz',im=im.astype(np.uint8),pos=pos,dist=dist,m=m); cv2.imwrite('bake.png',im); print('texels',m.sum(),'off the bust >3mm',(dd>.003).mean())
if __name__=='__main__': main()
