import numpy as np
def _each(uv3,n):
    p=uv3.copy()*n-.5
    for k,t in enumerate(p):
        x0,y0=np.floor(t.min(0)).astype(int); x1,y1=np.ceil(t.max(0)).astype(int); x0,y0=max(x0,0),max(y0,0); x1,y1=min(x1,n-1),min(y1,n-1)
        if x1<x0 or y1<y0: continue
        X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1)); d=(t[1,1]-t[2,1])*(t[0,0]-t[2,0])+(t[2,0]-t[1,0])*(t[0,1]-t[2,1])
        if abs(d)<1e-9: continue
        a=((t[1,1]-t[2,1])*(X-t[2,0])+(t[2,0]-t[1,0])*(Y-t[2,1]))/d; b=((t[2,1]-t[0,1])*(X-t[2,0])+(t[0,0]-t[2,0])*(Y-t[2,1]))/d; c=1-a-b; yield k,X,Y,a,b,c
def raster(uv3,n,e=-1e-4):
    ti=np.full((n,n),-1); W=np.zeros((n,n,3),np.float32)
    for k,X,Y,a,b,c in _each(uv3,n):
        m=(a>=e)&(b>=e)&(c>=e); ti[Y[m],X[m]]=k; W[Y[m],X[m]]=np.stack([a,b,c],-1)[m]
    return ti,W
def count(uv3,n):
    o=np.zeros(len(uv3))
    for k,X,Y,a,b,c in _each(uv3,n): o[k]=((a>=0)&(b>=0)&(c>=0)).sum()
    return o
