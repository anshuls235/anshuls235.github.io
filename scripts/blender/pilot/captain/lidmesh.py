"""Round his lids: the skin within 2.6 cm of each eye gets four faces for one, each new point placed by its eight neighbours (butterfly rule), so the lids' edges run as curves. The face shapes are carried along by the same rule."""
import sys
import numpy as np
def once(z,near):
    V,T=z['V'],z['T']; key={}; w=np.array([key.setdefault(tuple(np.round(p*1e6).astype(int)),len(key)) for p in V]); rep=np.zeros(len(key),int); rep[w]=np.arange(len(V)); W=w[T]; pick=near(V[T].mean(1)); E={}      # edge (welded) -> the corner opposite, for each face
    for f,t in enumerate(W):
        for a,b,c in((0,1,2),(1,2,0),(2,0,1)): E.setdefault((min(t[a],t[b]),max(t[a],t[b])),[]).append(t[c])
    want=set()
    for f in np.where(pick)[0]:
        t=W[f]
        for a,b in((0,1),(1,2),(2,0)): want.add((min(t[a],t[b]),max(t[a],t[b])))
    st={}
    for e in want:
        a,b=e; o=E[e]; s={a:.5,b:.5}
        if len(o)==2 and o[0]!=o[1]:
            wing=[]
            for c in o:
                for q in(a,b):
                    k=[x for x in E[(min(q,c),max(q,c))] if x not in(a,b)]; wing.append(k[0] if len(k)==1 else None)
            if all(x is not None for x in wing):
                for c in o: s[c]=s.get(c,0)+.125
                for x in wing: s[x]=s.get(x,0)-.0625
        st[e]=s
    new={}; idx=[];ws=[];src=[]
    def mid(i,j):
        k=(min(i,j),max(i,j))
        if k not in new: a,b=w[i],w[j]; new[k]=len(V)+len(src); src.append(k); idx.append([rep[x] for x in st[(min(a,b),max(a,b))]]); ws.append(list(st[(min(a,b),max(a,b))].values()))
        return new[k]
    out=[]
    for f,t in enumerate(T):
        q=W[f]; m=[(min(q[a],q[b]),max(q[a],q[b])) in want for a,b in((0,1),(1,2),(2,0))]; n=sum(m)
        if n==0: out.append(t); continue
        M=[mid(t[a],t[b]) if m[i] else None for i,(a,b) in enumerate(((0,1),(1,2),(2,0)))]; a,b,c=t
        if n==3: out+=[[a,M[0],M[2]],[M[0],b,M[1]],[M[2],M[1],c],[M[0],M[1],M[2]]]
        elif n==1: i=m.index(True); p,q_,r=t[i],t[(i+1)%3],t[(i+2)%3]; out+=[[p,M[i],r],[M[i],q_,r]]
        else: i=m.index(False); p,q_,r=t[i],t[(i+1)%3],t[(i+2)%3]; m1,m2=M[(i+1)%3],M[(i+2)%3]; out+=[[p,q_,m1],[p,m1,m2],[m2,m1,r]]
    src=np.array(src); st_=lambda A:np.stack([sum(A[i]*k for i,k in zip(I,K)) for I,K in zip(idx,ws)])
    half=lambda A:(A[src[:,0]]+A[src[:,1]])/2; z=dict(z); nV=st_(V); nM=np.stack([st_(m) for m in z['M']]); n=half(z['N']); n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-12
    z['M']=np.concatenate([z['M'],nM],1); z['V']=np.concatenate([V,nV]); z['N']=np.concatenate([z['N'],n]); z['UV']=np.concatenate([z['UV'],half(z['UV'])]); z['J']=np.concatenate([z['J'],z['J'][src[:,0]]]); z['W']=np.concatenate([z['W'],z['W'][src[:,0]]]); z['T']=np.array(out)
    for k in('src','isband'): z[k]=np.concatenate([z[k],z[k][src[:,0]]])
    return z
if __name__=='__main__':
    from eyefit import balls; E=[c for c,_ in balls()]; z=dict(np.load('skinmesh2.npz')); n=len(z['V']); z=once(z,lambda c:np.min([np.hypot((c[:,0]-e[0])/.026,(c[:,1]-e[1])/.018)+10*(c[:,2]<.06) for e in E],0)<1); np.savez('skinmesh2.npz',**z); print('points',n,'to',len(z['V']))
