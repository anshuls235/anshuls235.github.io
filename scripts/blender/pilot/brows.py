"""His brows, drawn hair by hair on the outline the scan shows from the front, over clean skin.
In the scan the shade between brow and eye runs into the brow; seen at an angle that reads as a dark patch."""
import numpy as np, cv2
from scipy.spatial import cKDTree
from wrap import S
X_=np.array([.0125,.015,.0175,.020,.024,.028,.032,.036,.040,.044,.048,.0515,.054,.056])
TOP=np.array([.7972,.7982,.7990,.7996,.8003,.8007,.8008,.8007,.8003,.7995,.7979,.7959,.7941,.7928])
BOT=np.array([.7914,.7906,.7901,.7900,.7902,.7907,.7913,.7919,.7925,.7929,.7928,.7924,.7920,.7918])
top=lambda x:np.interp(x,X_,TOP); bot=lambda x:np.interp(x,X_,BOT)
G=lambda m,s:cv2.GaussianBlur(np.asarray(m,np.float32),(0,0),s)
def draw(o,pos,TONE,seed=11):
    """o: Lab, pos: where each texel sits on his head"""
    rng=np.random.default_rng(seed); was=o.copy(); x=pos[...,0]; ax=np.abs(x); y=pos[...,1]; z=pos[...,2]; front=S(-.080,-.095,y)
    # clean skin from the brow down to the fold of the lid, with only a soft shade toward the nose
    fold=np.interp(ax,[.010,.018,.030,.042,.055],[.7790,.7815,.7850,.7850,.7815]); m=S(.0085,.0125,ax)*S(.064,.058,ax)*S(-.0015,.0012,z-fold)*S(.8045,.8025,z)*front
    src=(m<.02)&(o[...,0]>TONE[0]-16)&(front>.5); w=G(src,26)+1e-4; sk=np.stack([G(np.where(src,o[...,j],0),26)/w for j in range(3)],-1); sk[...,0]=np.clip(sk[...,0],TONE[0]-7,TONE[0]+3); sk[...,1:]=sk[...,1:]*.6+TONE[1:]*.4
    sk[...,0]-=5.*np.exp(-((ax-.0165)/.007)**2-((z-.7845)/.007)**2)+2.5*S(.793,.786,z); sk[...,1]-=3.2*S(.796,.788,z)+1.6*np.exp(-((ax-.018)/.010)**2-((z-.785)/.007)**2); sk[...,2]-=1.2*S(.796,.788,z); sk[...,0]+=G(rng.normal(size=ax.shape),1.)*1.6
    a=np.clip(G(m,2.2),0,1)[...,None]; o=o*(1-a)+sk*a
    q=4
    for sx in(-1,1):
        k=(x*sx>.006)&(x*sx<.066)&(z>.782)&(z<.812)&(front>.3); ys,xs=np.where(k); y0,x0=ys.min()-6,xs.min()-6; h,w_=ys.max()+7-y0,xs.max()+7-x0; tr=cKDTree(np.stack([x[k]*sx,z[k]],-1)); im=np.zeros((h*q,w_*q),np.float32); lite=np.zeros_like(im)
        def uv(p):
            d,i=tr.query(p,k=4); wt=1/(d+1e-5); wt/=wt.sum(-1,keepdims=True); return np.stack([(xs[i]*wt).sum(-1)-x0+.5,(ys[i]*wt).sum(-1)-y0+.5],-1)
        # the tint between the hairs
        px=x*sx; mid=(top(px)+bot(px))/2; half=(top(px)-bot(px))/2; e=np.abs(z-mid)/np.maximum(half,1e-4); tint=S(1.15,.40,e)*S(.0120,.0265,px)*S(.0560,.047,px)*front*(x*sx>0)
        # each hair: root, lean and length change along the brow
        n=820; r=rng.random(n)**.92; hx=.0112+(.0545-.0112)*r; v=rng.random(n); keep=rng.random(n)<np.interp(hx,[.0120,.015,.019,.025,.043,.050,.0545],[.16,.32,.62,1,1,.75,.45]); hx=hx[keep]; v=v[keep]; hz=bot(hx)+(top(hx)-bot(hx))*(v*1.04-.08)
        up=np.interp(hx,[.010,.015,.022,.030,.040,.050,.058],[1.35,1.1,.72,.42,.16,-.18,-.42]); an=up*np.where(v<.55,1.,.35)-np.where(v>.62,.42,0)*S(.017,.026,hx)+rng.normal(0,.17,len(hx)); ln=np.interp(hx,[.010,.018,.030,.050,.058],[.0040,.0058,.0070,.0062,.0045])*rng.uniform(.7,1.12,len(hx)); bend=rng.normal(-.22,.12,len(hx))
        for i in range(len(hx)):
            s=np.linspace(0,1,7); t=an[i]+bend[i]*s; p=np.stack([hx[i]+np.concatenate([[0],np.cumsum(np.cos(t[1:]))])*ln[i]/6,hz[i]+np.concatenate([[0],np.cumsum(np.sin(t[1:]))])*ln[i]/6],-1); u=np.round(uv(p)*q*8).astype(np.int32)
            c=im if rng.random()<.86 else lite; tmp=np.zeros((0,)); 
            for j in range(6): cv2.line(c,tuple(int(v_) for v_ in u[j]),tuple(int(v_) for v_ in u[j+1]),float(rng.uniform(.40,.95)*(1-.55*(j/6)**2)),3 if j<4 else 2,cv2.LINE_AA,3)
        im=cv2.resize(im,(w_,h),interpolation=cv2.INTER_AREA); lite=cv2.resize(lite,(w_,h),interpolation=cv2.INTER_AREA); sl=(slice(y0,y0+h),slice(x0,x0+w_)); al=np.clip(.46*tint[sl]+.82*np.clip(im*1.1,0,1)*(1-.46*tint[sl]),0,.94)[...,None]
        c=o[sl]; kp=(.60*tint[sl]*S(TONE[0]-10,TONE[0]-24,was[sl][...,0]))[...,None]; w0=was[sl].copy(); w0[...,0]=np.clip(w0[...,0]-7,11,60); c=c*(1-kp)+w0*kp; al=np.stack([G(al[...,0],.45)]*3,-1); c=c*(1-al)+np.array([14.,1.6,3.0])*al; lt=(np.clip(lite,0,1)*.30*S(.2,.6,tint[sl]))[...,None]; c=c*(1-lt)+np.array([30.,4.,8.])*lt; o[sl]=c
    return o
