"""What shows when he laughs: two rows of teeth set along the arch, the gum above them, the dark behind and his tongue. Built by rule, in millimetres round the head bone, sized to his smile."""
import numpy as np
A,B,Z0=29.0,40.,106.2      # the arch from above: half width, depth, how far ahead the front teeth stand
UPPER=[(8.7,10.0,-27.4),(6.9,8.9,-26.5),(7.7,9.6,-26.6),(6.9,8.2,-25.3),(6.7,7.4,-24.3),(9.6,6.6,-23.4),(9.4,6.0,-22.8)]; LOWER=[(5.3,8.2,-30.5),(5.8,8.2,-30.4),(6.7,9.0,-29.8),(6.8,7.8,-29.6),(6.9,7.4,-29.1),(10.4,6.5,-28.4)]      # width, height, biting edge
def arch(s,a=A,b=B,z0=Z0):
    """a place along the arch, s mm from the middle: x, z and the way out"""
    t=np.linspace(0,np.pi/2*.98,600); x,z=a*np.sin(t),z0-b*(1-np.cos(t)); L=np.r_[0,np.cumsum(np.hypot(np.diff(x),np.diff(z)))]; q=np.interp(np.abs(s),L,t); X,Z=a*np.sin(q),z0-b*(1-np.cos(q)); nx,nz=np.sin(q)/a,np.cos(q)/b; l=np.hypot(nx,nz); g=np.sign(s)+(np.asarray(s)==0); return X*g,Z,nx/l*g,nz/l
def build():
    V=[];T=[];K=[];O=[]; n0=0; rng=np.random.default_rng(3)
    def put(P,kind,ao,flip=False):
        nonlocal n0; r,c=P.shape[:2]; I=np.arange(r*c).reshape(r,c)+n0; a,b,d,e=I[:-1,:-1].ravel(),I[:-1,1:].ravel(),I[1:,:-1].ravel(),I[1:,1:].ravel(); t=np.r_[np.c_[a,b,d],np.c_[b,e,d]]; T.append(t[:,::-1] if flip else t); V.append(P.reshape(-1,3)); K.append(np.full(r*c,kind)); O.append(np.broadcast_to(ao,(r,c)).ravel()); n0+=r*c
    for up,row,back in((1,UPPER,0.),(-1,LOWER,2.6)):
        for sg in(1,-1):
            s=0.
            for i,(w,h,e) in enumerate(row):
                mid=s+w/2; s+=w; u=np.linspace(-1,1,9); v=np.linspace(0,1,9); U,Q=np.meshgrid(u,v); wide=1-.16*Q**1.8; round_=1-(.05+.05*(i==2))*np.maximum(0,1-Q*5)**2
                j=rng.normal(0,.18,2)*(i>0); x=U*w/2*wide*round_*1.0; px,pz,nx,nz=arch(sg*(mid+x),z0=Z0-back); edge=np.abs(U)**6; out=1.15*np.sin(np.clip(.25+Q*.9,0,1)*np.pi)*(1-U**2*.55)-edge*2.1-1.0*Q**3-.5*np.maximum(0,1-Q*6)+j[0]
                tip=.9*(i==2)*(1-np.abs(U))*np.maximum(0,1-Q*4)+.35*U**2*np.maximum(0,1-Q*6)*-1; y=e+up*(h*Q)-up*tip+j[1]*.6; y=y if up>0 else e-(h*Q)+tip+j[1]*.4
                P=np.stack([px+nx*out,y,pz+nz*out],-1); far=np.abs(px); ao=np.clip(1-.88*np.clip((far-7)/16,0,1)**1.0,.10,1)*(1-.45*np.clip((Q-.55)/.45,0,1)**1.5)*(1-.45*np.abs(U)**8)*(1. if up>0 else .50); put(P,0,ao,flip=(sg*up)>0)
        # gum, a little behind the necks of the teeth
        s=np.linspace(-52,52,70); q=np.linspace(0,1,6); SS,Q=np.meshgrid(s,q); px,pz,nx,nz=arch(SS,z0=Z0-back); base=np.interp(np.abs(SS),np.r_[0,np.cumsum([r[0] for r in row])],[row[0][2]+up*row[0][1]]+[r[2]+up*r[1] for r in row]); o=-1.35+1.9*np.sin(Q*np.pi*.6); y=base+up*(-1.9+9*Q); put(np.stack([px+nx*o,y,pz+nz*o],-1),1,np.clip(1-.8*np.clip((np.abs(px)-9)/17,0,1),.15,1)*(1-.5*Q)*(1 if up>0 else .6),flip=up<0)
    # the dark behind, closed all round, and the tongue
    a,b=np.meshgrid(np.linspace(-np.pi/2,np.pi/2,14),np.linspace(-1,1,10)); c=np.sqrt(np.clip(1-b**2*.92,0,1)); put(np.stack([27.5*np.sin(a)*c**.3,-27+13*b,90.5-28*np.cos(a)*c],-1),2,.5,flip=True)
    a,b=np.meshgrid(np.linspace(0,2*np.pi,15),np.linspace(0,np.pi,9)); put(np.stack([47*np.sin(b)*np.cos(a),-4+38*np.cos(b),40+44*np.sin(b)*np.sin(a)],-1),2,.0)      # and a blind inside his head, so no window behind him shows through
    a,b=np.meshgrid(np.linspace(-1,1,14),np.linspace(0,1,8)); put(np.stack([15*a*(1-.35*(1-b)**2),-34.5+4.2*np.sqrt(np.clip(1-a**2,0,1))*np.sin(np.pi*(.25+.6*b))-1.2*np.exp(-(a*7)**2),70+28*(1-b)],-1),3,.42)
    V=np.concatenate(V)/1000; T=np.concatenate(T); from jaw import normals; return V,normals(V,T),T,np.concatenate(K),np.concatenate(O)
def pack(P):
    import smile; from jaw import normals; V,N,T,K,O=build(); z=np.load('shapes.npz'); v,m,t,a=smile.lining(z); n0=len(V); from tune import bend,turned,LAUGH; N=turned(V,N,LAUGH); V=bend(V,LAUGH); m=bend(v+m,LAUGH)-bend(v); v=bend(v); V=np.concatenate([V,v]); N=np.concatenate([N,normals(v+m,t)]); T=np.concatenate([T,t+n0]); K=np.r_[K,np.full(len(v),4)]; O=np.clip(np.r_[O,a],0,1); print('mouth points',len(V),'faces',len(T)); P.add('lipMove',m,'i16','fit',True); P.add('teethPos',V,'i16','fit',True); P.add('teethNor',N,'i8',127); P.add('teethTri',T,'u16',None,True); P.add('teethKind',K,'u8'); P.add('teethAo',O*255,'u8')
if __name__=='__main__':
    V,N,T,K,O=build(); print(len(V),len(T),V.min(0)*1000,V.max(0)*1000)
