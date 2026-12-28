"""The page's maps, from maps.npz and the bakes: laptop size and phone size."""
import sys, numpy as np, cv2, os; from PIL import Image
from facemaps import S,G,spread,nblur
OUT=sys.argv[1]; z=np.load('maps.npz'); f=lambda k:z[k].astype(np.float32); d,um,ub,hair,cov=f('d'),f('um'),f('ub'),f('hair'),z['cover']; N=2048; yy,xx=np.mgrid[0:N,0:N]/N; ear=yy<.2
sz=lambda a,n:cv2.resize(a.astype(np.float32),(n,n),interpolation=cv2.INTER_AREA)
def save(name,a,n,q,gray=False,lossless=False):
    b=np.clip(np.round(sz(a,n)*255),0,255).astype(np.uint8); im=Image.fromarray(b if gray else b); p=os.path.join(OUT,name); im.convert('RGB').save(p,quality=q,method=6,exact=True); print(name,n,os.path.getsize(p)//1024,'KB')
cov=cov.copy(); cov[int(.010*N):int(.195*N),int(.470*N):int(.996*N)]|=True
tone=np.clip(np.sqrt(np.exp(np.clip(d+float(z['lv']),-4,np.log(1.96)))/2.),0,1)       # page: 2*t*t
flesh=np.stack([um,ub,hair],-1)
# relief: what the scan's surface does, plus the hairs and creases its picture shows
b=np.load('bk_normal.npy').astype(np.float32); nx,ny=b[...,0]*2-1,-(b[...,1]*2-1); ok=(b[...,3]>.5)&(b[...,2]>.6)&cov; ex=[.3595,.6405]; er=np.min([np.hypot((xx-e)/.080,(yy-.500)/.062) for e in ex],0); fade=S(.9,1.3,er)*ok; low=yy>.89; fade=fade*(~low); fade=G(fade.astype(np.float32),6)*ok
broad=lambda a:nblur(a,np.maximum(ok,1e-4).astype(np.float32),40); nx,ny=(nx-broad(nx)*.6)*fade,(ny-broad(ny)*.6)*fade
off=np.load('off.npy').astype(np.float32); off=np.maximum(off,S(36,50,np.abs(np.load('side.npy')[0]))*(yy>.2)); nx,ny=nx*(1-off),ny*(1-off)
st=np.load('strip.npy')>0; nx[st]=0; ny[st]=0; rm=np.load('rim.npy').astype(np.float32); nx=nx*(1-rm); ny=ny*(1-rm)
h=G(d,1.0)-G(d,7); h=np.clip(h,-.8,.4); h[(yy<.2)&(xx<.465)]*=.0; gx,gy=cv2.Sobel(h,cv2.CV_32F,1,0,ksize=3)/8,cv2.Sobel(h,cv2.CV_32F,0,1,ksize=3)/8; k=1.6*(1-.35*hair); nx=nx*.8-gx*k*fade; ny=ny*.8-gy*k*fade
# how matt he is: forehead, nose and lips shine a little, cheeks less, beard least
oval=lambda cx,cy,rx,ry:np.exp(-(((xx-cx)/rx)**2+((yy-cy)/ry)**2)); lips=oval(.5,.772,.09,.028); rough=.56-.05*oval(.5,.36,.17,.08)-.17*oval(.5,.60,.045,.10)-.02*(oval(.27,.58,.08,.06)+oval(.73,.58,.08,.06))-.07*lips-.10*sum(oval(e,.50,.07,.03) for e in ex)+.22*np.clip(hair,0,1)-.35*np.clip(G(d,1.2)-G(d,9),-.25,.25); rough=np.where(ear,.5,rough); rough=np.where(cov,rough,.55)
relief=np.stack([nx*.5+.5,ny*.5+.5,rough],-1)
# where light gets to, how thin the flesh is, and how much blood shows under strain
ao=np.load('bk_ao.npy').astype(np.float32); c1=ao[...,3]>.5; a=ao[...,0]; seen=c1&(a>.02); a=spread(a[...,None],seen)[...,0]; a=np.where(seen,a,np.where(c1,np.minimum(a,.35),a)); a=cv2.resize(a,(N,N)); a=np.clip(a,0,1); cut=int(.940*N); a[cut:]=G(a[cut-60:cut].mean(0)[None].repeat(3,0).astype(np.float32),30)[1]*np.linspace(1,.62,N-cut)[:,None]; q=np.load('pos.npz')      # low on the throat the body underneath shuts out all light in the bake: carry on what is above, darker toward the shirt
ys,xs,P=q['ys'].astype(int),q['xs'].astype(int),q['P']; s_=(ys<.2*N)&(xs>.465*N); from scipy.spatial import cKDTree; fc=np.where((ys>.2*N)&(ys%4==0)&(xs%4==0))[0]; D,i=cKDTree(P[fc]).query(P[s_],workers=4); k=np.clip((.013-D)/.009,0,1); b_=G(a,3); a[ys[s_],xs[s_]]=a[ys[s_],xs[s_]]*(1-k)+b_[ys[fc[i]],xs[fc[i]]]*k; a=G(a,1.5)      # where the net dips under the face it takes the face's light
nx,ny=0,0
mm=np.load('bk_thickmm.npy').astype(np.float32); mc=np.load('bk_cover512.npy'); mm=spread(mm[...,None],mc)[...,0]; thin=cv2.resize(np.exp(-np.maximum(mm-1,0)/5.5),(N,N))
er_=(yy<.198)&(xx<.468); a=np.where(er_,.40+.60*a,a)      # behind his ears it is dim, not black
cav=np.clip(.5+1.2*(G(d,1.0)-G(d,5)),0,1); depth=np.stack([a,G(thin,2),cav],-1)
np.savez_compressed('ready.npz',ao=sz(a,512),thin=sz(thin,512))
for n,s in((2048,''),(1024,'-1024')):
    save(f'tone{s}.webp',np.repeat(tone[...,None],3,-1),n,80 if n>1500 else 76,True); save(f'flesh{s}.webp',flesh,n//2,88); save(f'relief{s}.webp',relief,n if n<1500 else 2048,80)
save('depth.webp',depth,512,86)
