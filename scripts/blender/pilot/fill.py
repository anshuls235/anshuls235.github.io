import bpy, numpy as np, cv2, sys
SM='smile' in sys.argv
from tex import N,srgb,lin,Z0,Z1
import hair as H
z=np.load('sbake.npz' if SM else 'bake.npz'); known=z['known'].copy(); s=z['s']
im=np.clip(srgb(z['col']),0,255).astype(np.uint8); dk=im.max(-1)<70; dk=cv2.erode(cv2.morphologyEx(dk.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((9,9))),np.ones((5,5)))>0; dk[330:]=False; im[dk]=cv2.medianBlur(im,9)[dk]*[1.05,.9,1.]
rng=np.random.default_rng(3)
yy,xx=np.mgrid[0:N,0:N]; u=(xx+.5)/N; Zz=Z0+(1-(yy+.5)/N)*(Z1-Z0); th=np.abs(2*u-1)**(1/.8)*np.pi
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def noise(s,ay=1.):
    n=cv2.GaussianBlur(rng.normal(size=(N,N)),(0,0),s,sigmaY=s*ay); return n/n.std()
def blur(m,s): return cv2.GaussianBlur(m.astype(np.float32),(0,0),s)[...,None]
def strokes(ang,L=9,w=1):
    k=np.zeros((25,25),np.float32); dx,dy=np.cos(ang)*L,np.sin(ang)*L; cv2.line(k,(int(round(12-dx)),int(round(12-dy))),(int(round(12+dx)),int(round(12+dy))),1,w,cv2.LINE_AA); k/=k.sum()
    n=cv2.filter2D(rng.normal(size=(N,N)).astype(np.float32),-1,k); return n/n.std()
skin=np.load('skin.npy') if SM else np.median(im[known&(Zz>.72)&(Zz<.76)&(th<.75)&(im.sum(-1)>430)],0); print('skin bgr',skin)
hairc=np.array([15,12,14.]); down=strokes(np.pi/2,8); lean=np.where(xx>511,strokes(np.pi*.62,7),strokes(np.pi*.38,7)); mid=ss(.9,.35,th); lean=lean*(1-mid)+down*mid
# short sides fade into the skin above the neck
line=H.line(th); wid=np.interp(th,[0,1.2,1.7,2.2,3.2],[.006,.008,.014,.030,.034])
f=ss(0,1,(Zz-line)/wid+.35+down*.22)[...,None]
base=np.ones((N,N,1))*skin*(1-.05*ss(.70,.62,Zz))[...,None]
base=base*(1-f)+(hairc*(1+.35*np.clip(down,-1,2)[...,None]*.6)+(skin*.42-hairc)*(1-ss(.0,.05,Zz-line))[...,None]*ss(1.5,1.9,th)[...,None]*.8)*f
# beard: colour and grain sampled from his own
bk=known&(th>.62)&(th<.95)&(Zz>.70)&(Zz<.73); pm,ps=np.median(im[bk],0),im[bk].std(0); print('beard',pm,ps,bk.sum())
low=np.interp(th,[0,.5,.9,1.2,1.45,1.6],[.672,.674,.684,.700,.722,.745]); back=1.52
# inner edge of the beard, read off the photo row by row
inn=np.interp(Zz,[.676,.684,.691,.706,.7232,.7385,.752,.770,.786,.803,.815],[-.2,.10,.45,.52,.55,.68,.82,1.17,1.33,1.36,1.34])
bm=ss(0,1,(Zz-low+.010)/.022+lean*.08)*ss(0,1,(th-inn)/.34+.30+lean*.14)*ss(0,1,(back-th)/.10+.5+lean*.15)*ss(0,1,(line+.006-Zz)/.010)
tone=np.interp(Zz,[.660,.675,.69,.74,.775,.80],[.95,.72,.78,1.0,.82,.45])[...,None]; bc=(pm+lean[...,None]*np.clip(ps,5,12)*.9)*tone
bk_=(.88-.16*ss(1.5,.8,th)*ss(.69,.72,Zz)*(1+.35*lean))[...,None]; base=base*(1-bm[...,None]*bk_)+bc*bm[...,None]*bk_
# slivers of eye white that the unwrap smeared outside the lids
lb=cv2.cvtColor(im,cv2.COLOR_BGR2LAB).astype(int); mq=z['maps']; near_eye=np.zeros((N,N),bool)
for cx,cy in(((412,508),(601,494)) if SM else ((360,535),(608,522))): near_eye|=(np.abs(mq[...,0]-cx)<78)&(np.abs(mq[...,1]-cy)<44)
grey=near_eye&known&(lb[...,1]<137)&(lb[...,0]>70); grey=cv2.dilate(grey.astype(np.uint8),np.ones((5,5))); im=cv2.inpaint(im,grey,6,cv2.INPAINT_TELEA)
# the drawn face, its pin holes closed
fc=(th<1.2)&(Zz>.672)&(Zz<.875); hole=(fc&~known).astype(np.uint8); hole=cv2.dilate(hole,np.ones((5,5)))
near=cv2.morphologyEx(((th<.97)&(Zz>.690)&(Zz<.868)|known&(th<1.15)&(Zz>.68)).astype(np.uint8),cv2.MORPH_CLOSE,np.ones((9,9)))>0
g=cv2.inpaint(im,(hole&near).astype(np.uint8),4,cv2.INPAINT_TELEA)
good=cv2.erode((near&(cv2.blur(s.astype(np.float32),(9,9))>.06)|near&(th<.6)).astype(np.uint8),np.ones((9,9)))
w=blur(good,7); w=np.clip((w-.15)/.7,0,1); w*=ss(1.16,.98,th)[...,None]
out=g*w+base*(1-w)
dk_=(1-ss(38,80,out.max(-1)))*ss(-.012,.0,Zz-line); out=out*(1-dk_[...,None])+hairc*dk_[...,None]
# eye sockets behind the lids: plain warm shade, never a second iris
L=np.load('photo/slm.npy' if SM else 'photo/lm.npy')[:,:2]; mp=z['maps'][...,:2].astype(np.float32)
em=np.zeros((N,N),np.uint8)
for ids in([33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],[263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249]):
    pm_=np.zeros((1024,1024),np.uint8); cv2.fillPoly(pm_,[L[ids].astype(np.int32)],255); pm_=cv2.erode(pm_,np.ones((5,5)))
    em|=(cv2.remap(pm_,mp[...,0],mp[...,1],cv2.INTER_LINEAR)>100).astype(np.uint8)
em=cv2.dilate(cv2.morphologyEx(em,cv2.MORPH_CLOSE,np.ones((15,15))),np.ones((3,3)))
lid=np.array([84,112,160.]); ew=blur(em,1.2); out=out*(1-ew)+lid*ew
cv2.imwrite('/tmp/w.png',w*255)
# his ear, its own little picture
e=cv2.imread('photo/paint.png',cv2.IMREAD_UNCHANGED)[490:716,762:855]; a=e[...,3:]/255.; ec=e[...,:3].astype(np.float32); a[:,-6:]=0
lab=cv2.cvtColor(ec.astype(np.uint8),cv2.COLOR_BGR2LAB).astype(np.float32); sl=cv2.cvtColor(np.uint8([[skin]]),cv2.COLOR_BGR2LAB)[0,0].astype(np.float32)
lab[...,1]=sl[1]+4+(lab[...,1]-sl[1])*.35; lab[...,2]=sl[2]+(lab[...,2]-sl[2])*.5; lab[...,0]=sl[0]*.97+(lab[...,0]-np.median(lab[...,0][a[...,0]>.9]))*.8; ec=cv2.cvtColor(np.clip(lab,0,255).astype(np.uint8),cv2.COLOR_LAB2BGR)
ok=cv2.erode((a[...,0]>.98).astype(np.uint8),np.ones((5,5))); ec=cv2.inpaint(ec,1-ok,5,cv2.INPAINT_TELEA); ec=cv2.resize(ec,(76,140),interpolation=cv2.INTER_AREA)
out[866:1024,8:132]=skin*.97; out[878:1018,20:96]=ec; out[878:930,98:128]=skin*.84
if SM:      # same skin tone as the straight face
    o8=np.clip(out,0,255).astype(np.uint8); a_=cv2.cvtColor(o8,cv2.COLOR_BGR2LAB).astype(np.float32); r_=cv2.cvtColor(cv2.imread('head_tex.png'),cv2.COLOR_BGR2LAB).astype(np.float32); k_=(th<.75)&(th>.25)&(Zz>.735)&(Zz<.765)|(th<.4)&(Zz>.81)&(Zz<.835); k_&=(a_[...,0]>110)&(r_[...,0]>110)
    sh=np.median(r_[k_],0)-np.median(a_[k_],0); sh=sh+[7,1,0]; print('shift',sh); a_+=sh*np.clip((a_[...,:1]-20)/80,0,1)*w; out=cv2.cvtColor(np.clip(a_,0,255).astype(np.uint8),cv2.COLOR_LAB2BGR).astype(np.float32)
t_=cv2.imread('teeth.png'); out[872:1008,134:368]=(20,16,24); out[880:1000,140:360]=t_; out[945:975,98:128]=(26,20,34)
cv2.imwrite('smile_tex.png' if SM else 'head_tex.png',np.clip(out,0,255).astype(np.uint8)); SM or np.save('skin.npy',skin)
