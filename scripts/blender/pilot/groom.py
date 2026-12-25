"""Groom him: one calm skin tone, clean neck and cheek line, near-black hair without grey glints, whole beard. His moles, brows, lips and hairs stay."""
import bpy, numpy as np, cv2, scan
from wrap import S
from scipy.spatial import cKDTree
rng=np.random.default_rng(4)
lab=lambda im:cv2.cvtColor(np.asarray(im,np.float32)/255,cv2.COLOR_BGR2LAB); bgr=lambda l:np.clip(cv2.cvtColor(l.astype(np.float32),cv2.COLOR_LAB2BGR),0,1)*255
G=lambda m,s:cv2.GaussianBlur(np.asarray(m,np.float32),(0,0),s)
def fillout(im,m,it=24):
    """carry the colours past the edge of each patch, so no seam shows"""
    im=im.copy(); m=m.copy(); 
    for _ in range(it):
        k=np.ones((3,3),np.float32); w=cv2.filter2D(m.astype(np.float32),-1,k); c=cv2.filter2D(im*m[...,None],-1,k)/np.maximum(w,1)[...,None]; n=(w>0)&~m; im[n]=c[n]; m=m|n
    return im,m
def lowpass(x,m,s): w=G(m,s)+1e-4; return np.stack([G(np.where(m,x[...,j],0),s)/w for j in range(x.shape[2])],-1) if x.ndim==3 else G(np.where(m,x,0),s)/w
def strokes(n,ang,L=9):
    k=np.zeros((31,31),np.float32); dx,dy=np.cos(ang)*L,np.sin(ang)*L; cv2.line(k,(int(round(15-dx)),int(round(15-dy))),(int(round(15+dx)),int(round(15+dy))),1,1,cv2.LINE_AA); k/=k.sum(); o=cv2.filter2D(rng.normal(size=(n,n)).astype(np.float32),-1,k); return o/o.std()
TONE=None
def groom(im,pos,m,px,face):
    """im BGR, pos where each texel sits on him, m which texels count, px texels per mm"""
    global TONE
    n=len(im); L=lab(im); x,y,z=np.abs(pos[...,0]),pos[...,1],pos[...,2]; mm=px
    shirt=((L[...,2]<-14)&(L[...,0]>14)&(z<np.where(y<-.09,.655,.70))&m)|((z<.657)&(y<-.02)&m&(L[...,0]<42)); shirt=(cv2.dilate(shirt.astype(np.uint8),np.ones((9,9)))>0)|(cv2.erode((~m).astype(np.uint8),np.ones((25,25)))>0); good=m&~shirt
    skin=good&(L[...,0]>42)&(np.hypot(L[...,1],L[...,2])>14)
    if TONE is None: k=skin&(z>.745)&(z<.835)&(y<-.085); TONE=np.median(L[k],0); print('his skin, L a b',TONE.round(1))
    for _ in range(2): low=lowpass(L,skin,9*mm); skin&=L[...,0]>low[...,0]-7
    low=lowpass(L,skin,9*mm); far=np.clip(G(skin,9*mm)*5,0,1)[...,None]; low=low*far+TONE*(1-far)
    broad=lowpass(L,skin,22*mm); far=np.clip(G(skin,22*mm)*5,0,1)[...,None]; broad=broad*far+TONE*(1-far)
    d=L-low; lum=G(L[...,0],1.6*mm); lips=S(5,9,L[...,1]-.25*L[...,2])*(np.hypot((pos[...,0]-.001)/.027,(z-.7125)/.0085)<1)*(y<-.12) if face else 0.*x; lips=G(lips,.5*mm)
    dark=S(9,27,-d[...,0])*(1-S(48,58,L[...,0]))*(1-lips); dark=np.maximum(dark,S(40,27,lum))if not face else dark; ear=(x>.072)&(y>-.068)&(y<-.022)&(z>.726)&(z<.792)
    # skin: the broad light and blotches come closer to his own tone, the fine grain stays
    o=L.copy(); pull=np.where(ear,.18,.36)[...,None]*np.array([1.,1.,1.]); o=o+(TONE-low)*pull*(1-dark)[...,None]*(1-.8*lips)[...,None]
    if face:
        so=np.exp(-((x-.028)/.022)**2-((z-.787)/.0135)**2)*S(-.08,-.10,y)*(1-S(24,42,-d[...,0])); o[...,0]+=np.clip(TONE[0]-1-o[...,0],0,40)*.74*so; o[...,1]+=(TONE[1]-o[...,1])*.45*so; o[...,2]+=(TONE[2]-1-o[...,2])*.55*so      # tired shadows round the eyes
    # hair and beard: near black, a touch warm, no purple edge and no grey glints
    hb=dark; Lh=o[...,0]; top=22 if face else 15; Lh=np.where(Lh>top,top+(Lh-top)*(.72 if face else .50),Lh); big_=G(np.minimum(L[...,0],34),3.5*mm); cap=big_*.98+(5. if face else 6.); hairy=S(36,26,big_) if not face else S(.3,.9,G(hb,2.*mm)); Lh=np.where(Lh>cap,Lh+(cap+(Lh-cap)*.15-Lh)*hairy,Lh); Lh=Lh*(.97 if face else 1.0); hb=np.maximum(hb,hairy*S(60,50,L[...,0])*(.0 if face else 1)) if True else hb; edge=S(.35,1.,hb)
    o[...,0]=o[...,0]*(1-edge)+Lh*edge; o[...,1]=o[...,1]*(1-.55*hb)+.6*hb; o[...,2]=o[...,2]*(1-.35*hb)+(1.4+.30*np.maximum(0,o[...,1]))*hb
    # the cool edge the camera left round hair and sockets
    cool=np.clip(o[...,1]*np.where(lips>.3,.62,.80)-o[...,2],0,14)*np.where(ear,0,1); o[...,2]+=cool*.75; o[...,1]-=cool*.25; o[...,1]-=(1.2*(1-lips)+2.5*lips)*(1-hb)*np.where(ear,.3,1)
    brow=(S(.012,.018,x)*S(.066,.056,x)*S(.786,.792,z)*S(.826,.818,z)*S(-.08,-.1,y)) if face else 0.; o[...,0]+=hb*((3.+10.*brow) if face else 5.)
    sw=(1-hb)*(1-.55*lips); o[...,0]+=6.5*sw*np.clip(o[...,0]/50,0,1); o[...,1]-=np.where(ear,3.0,4.2)*sw
    # shaved below the beard and above its line on the cheek: only thin strays go
    neck=S(.700,.688,z)*S(-.045,-.06,y)*0+S(.735,.72,z)*S(-.075,-.055,y)*S(.0,.02,.72+.35*(y+.06)*-1-z); thin=S(3,9,G(o[...,0],1.6*mm)-o[...,0])
    tone2=TONE+[6.5,-4.2,0]; sm=lowpass(o,skin,2.5*mm); wide=np.clip(G(skin.astype(np.float32),2.5*mm)*1.25-.25,0,1)      # how much bare skin lies round here
    line=np.interp(x,[0,.030,.045,.055,.065,.072],[.700,.706,.722,.736,.752,.768]) if face else 0
    cheek=(S(.001,.006,z-line)*S(.030,.036,x)*S(.782,.774,z)*S(-.04,-.06,y)) if face else 0.
    st=np.clip(np.maximum(cheek*.85,S(.700,.690,z)*.0+S(.695,.680,z)*(.80 if True else 0)*S(.0,.35,wide)),0,1)*S(.15,.6,wide)*S(2.5,8,sm[...,0]-o[...,0]); o=o*(1-st[...,None])+(sm+(o-sm)*.12)*st[...,None]
    if face:
        th=np.abs(np.arctan2(pos[...,0],-(y+.045))); back=y+.150      # below the jaw the beard stops on a clean line, with faint stubble under it
        ln=np.interp(th,[0,.35,.6,.9,1.15,1.4,1.7],[.664,.665,.669,.681,.700,.728,.760]); below=np.maximum(S(.004,-.003,z-ln),S(-.108,-.098,y)*S(.050,.040,x)*S(.690,.680,z))*S(.014,-.004,y); st_=np.clip(G((rng.random(x.shape)>.90).astype(np.float32),.8)*4.2,0,1); t_=TONE+np.array([4.0,-3.2,-.5]); t_=TONE+np.array([6.0,-7.0,-.6]); base=np.stack([t_[0]+G(rng.normal(size=x.shape),1.1)*2.,np.full(x.shape,t_[1]),np.full(x.shape,t_[2])],-1); base[...,0]-=11*st_*(.25+.6*S(-.012,.0,z-ln))+2.5*S(-.012,0,z-ln); dk=S(TONE[0]-6,TONE[0]-16,o[...,0]); w_=np.clip(below*dk,0,1)[...,None]; w_=np.stack([G(w_[...,0],1.2)]*3,-1); o=o*(1-w_)+base*w_
        nb=np.clip(G(below*(1-S(-.004,.002,z-ln)*S(.018,.03,x+(y+.15)*0)),4),0,1)*(1-S(.3,.8,G(S(TONE[0]-12,TONE[0]-24,o[...,0])*(1-below),2))); ok_=good&(o[...,0]>TONE[0]-7)&(y<.02); sm_=lowpass(o,ok_,6*mm); sm_[...,0]+=G(rng.normal(size=x.shape),1.)*1.7; nb=(np.clip(nb*1.3,0,1)*.92)[...,None]; o=o*(1-nb)+sm_*nb
        # thinner where a trimmed beard is thin: high on the cheek, and in the moustache under the nose
        s_=lowpass(o,skin&(below<.1),5*mm); fz=strokes(n,np.pi/2,5); hi=S(-.016,.002,z-line)*S(.028,.036,x)*S(.790,.775,z); mo=S(.037,.031,x)*S(.7165-.0085*S(.019,.025,x),.7195-.0085*S(.019,.025,x),z)*S(.742,.738,z)*S(-.12,-.13,y); tip=np.exp(-((x-.0315)/.0065)**2-((z-.7130)/.0070)**2)*S(-.10,-.115,y); a_=np.clip((.40*hi+.30*mo+.16*tip)*dk*(1+.22*fz),0,.75)[...,None]; o=o*(1-a_)+(s_*[.93,1,1])*a_
    return o,dict(good=good,skin=skin,dark=dark,ear=ear,low=low,shirt=shirt)
def neckfill(o,pos,bad,mm):
    TONE=globals()['TONE']+np.array([6.5,-4.2,0])
    """where his shirt was, his own neck goes on"""
    b=cv2.dilate(bad.astype(np.uint8),np.ones((5,5)))>0; g=~b; s=12*mm; f=np.clip(G(g,s)*4,0,1)[...,None]; w=lowpass(o,g,s)*f+(TONE+[-3,.5,0])*(1-f); w[...,0]=np.clip(w[...,0],TONE[0]-9,TONE[0]+2); w[...,1:]=w[...,1:]*.4+TONE[1:]*.6; w[...,0]+=G(rng.normal(size=b.shape),1.)*2.2; a=np.clip(G(b,3),0,1)[...,None]; a=np.where(b[...,None],1,a); return o*(1-a)+w*a
def relief(L,dark,mm):
    """pores and hairs as slopes in red and green, how matt it is in blue"""
    h=G(L,.35*mm)-G(L,2.2*mm); h=np.clip(h,-16,9)*.05; pore=G(rng.normal(size=L.shape),.9); pore/=pore.std(); h=h+pore*.040*(1-dark); gx=cv2.Sobel(h.astype(np.float32),-1,1,0)/8; gy=cv2.Sobel(h.astype(np.float32),-1,0,1)/8; r=np.clip(np.stack([-gx,gy],-1)*1.5*mm/3.2,-.55,.55); return r
if __name__=='__main__':
    # ——— the face
    z=np.load('bake.npz'); im=z['im'].astype(np.float32); pos=z['pos']; m=z['m']; N=len(im); im,_=fillout(im,m); pos,_=fillout(pos,m); px=3.3
    o,a=groom(im,pos,m,px,True); o=neckfill(o,pos,a['shirt'],px)
    # inside the opening of the eye the lid's own skin goes on, for when he blinks
    from wrap import LID,marks2d; al=np.load('align.npz'); lm=np.load('v_f_lm.npy')[:,:2]; to=lambda p:al['k']*np.asarray(p)@al['R'].T+al['t']; eye=np.zeros((N,N),bool); lash=np.zeros((N,N))
    for sx in(1,-1):
        U,Lo=[to(marks2d(lm[i],'f',2)) for i in LID[sx]]; U=U[np.argsort(U[:,0])]; Lo=Lo[np.argsort(Lo[:,0])]; X=pos[...,0]; u=np.interp(X,U[:,0],U[:,2]); l=np.interp(X,Lo[:,0],Lo[:,2]); k=(X>U[0,0]+.0004)&(X<U[-1,0]-.0004)&(pos[...,1]<-.09); eye|=k&(pos[...,2]<u-.0004)&(pos[...,2]>l+.0002)
    # and any spot on the lids whose colour came from the eye itself: whites and iris
    from sbake import raster
    nh=np.load('newhead.npz'); f_=nh['F']; u_=nh['UV']; T=np.concatenate([f_[:,[0,1,2]],f_[:,[0,2,3]]]); U_=np.concatenate([u_[:,[0,1,2]],u_[:,[0,2,3]]]); bm=np.linalg.norm(nh['blinkL']+nh['blinkR'],axis=1); k=bm[T].max(1)>1e-4; ti,w3=raster(U_[k],N); mv=np.where(ti>=0,(bm[T[k]][ti]*w3).sum(-1),0); mv=G(mv,2.)
    TONE=TONE+np.array([6.5,-4.2,0]); lid=np.maximum(S(.0006,.0022,mv),cv2.dilate(eye.astype(np.uint8),np.ones((5,5)))); hole=(cv2.dilate((lid>.15).astype(np.uint8),np.ones((9,9)))>0)&(pos[...,1]<-.08); src=~hole; sk=lowpass(o,src&(o[...,0]>TONE[0]-20),4*px); sk[...,0]=np.clip(sk[...,0],TONE[0]-9,TONE[0]+2)-1.5; sk[...,1:]=sk[...,1:]*.6+(TONE[1:]+[1.,0])*.4; sk[...,0]+=G(rng.normal(size=lid.shape),1.)*1.6; a_=np.clip(G(lid,2.5),0,1)[...,None]; o=o*(1-a_)+sk*a_
    # lashes along the edge of the upper lid, finer under the lower one
    for sx in(1,-1):
        U,Lo=[to(marks2d(lm[i],'f',2)) for i in LID[sx]]; U=U[np.argsort(U[:,0])]; Lo=Lo[np.argsort(Lo[:,0])]; X=pos[...,0]; inx=S(U[0,0]-.001,U[0,0]+.002,X)*S(U[-1,0]+.001,U[-1,0]-.002,X)*(pos[...,1]<-.09); q_=np.polyfit(U[:,0],U[:,2],4); up=np.polyval(q_,X); q_=np.polyfit(Lo[:,0],Lo[:,2],4); dn=np.polyval(q_,X); jit=.00012*strokes(N,np.pi/2,5)
        la=inx*np.exp(-((pos[...,2]-up+.0003+jit)/.00050)**2)*.80; lo_=inx*np.exp(-((pos[...,2]-dn+jit)/.00045)**2)*.38; la=np.clip(np.maximum(la,lo_),0,.9)[...,None]; o=o*(1-la)+np.array([12.,3.,3.])*la
    import brows; o=brows.draw(o,pos,TONE)
    # what the bust never showed (skin under his hair) is painted as hair, in case a sliver of it is ever seen
    far=(z['dist']>.0032)&(pos[...,2]>.697)&(pos[...,1]>-.055); far|=(z['dist']>.0032)&(pos[...,2]>.81); far=np.clip(G(cv2.morphologyEx(far.astype(np.uint8),cv2.MORPH_OPEN,np.ones((5,5))),2.)*1.4,0,1)[...,None]; o=o*(1-far)+np.array([15.,1.,2.])*far
    out=bgr(o); q_=N//1024; out[930*q_:970*q_,236*q_:276*q_]=(24,22,48); cv2.imwrite('head_tex.png',out)
    r=relief(o[...,0],a['dark'],px); x,y,zz=np.abs(pos[...,0]),pos[...,1],pos[...,2]; g2=lambda cx,cz,sx,sz:np.exp(-((x-cx)/sx)**2-((zz-cz)/sz)**2)*S(-.08,-.1,y)
    ro=.60-.13*g2(0,.752,.014,.022)-.11*g2(0,.822,.045,.015)-.05*g2(.04,.757,.016,.012)-.14*g2(0,.712,.024,.008)+.18*a['dark']; ro=ro+.015*G(rng.normal(size=ro.shape),4)*8
    cv2.imwrite('skin_n.png',np.clip(np.stack([ro,r[...,1]*.5+.5,r[...,0]*.5+.5],-1)*255,0,255).astype(np.uint8)); np.savez('groomed.npz',L=o[...,0].astype(np.float32),dark=np.clip((40-G(o[...,0],2.5))/14,0,1).astype(np.float32),pos=pos.astype(np.float32),m=m)
    t=np.ones((1,1,3))*(TONE+[-1,0,0]); s=bgr(t)[0,0]; from tex import lin; np.save('skin.npy',s); np.save('skin_lin.npy',lin(s[::-1])); print('hands',lin(s[::-1]))
    # ——— the still piece
    z=np.load('pbake.npz'); im=z['im'].astype(np.float32); m=z['m']; im,m2=fillout(im,m,30); pos,_=fillout(z['pos'],m,30); px=2.9; o,a=groom(im,pos,m2,px,False); o=neckfill(o,pos,a['shirt']&m2&(pos[...,2]<.70),px); 
    # along the rim the two pieces share one colour: the face's
    hp_=np.load('bake.npz'); hm=hp_['m']; ht=lab(cv2.imread('head_tex.png').astype(np.float32)); rimP=np.load('piece.npz')['rim']; rk=cKDTree(rimP); ys_,xs_=np.where(z['m']); rd_=rk.query(pos[ys_,xs_])[0]; near=rd_<.0125; hy,hx=np.where(hm[::2,::2]); hP=hp_['pos'][::2,::2][hy,hx]; kk=rk.query(hP)[0]<.016; hT=cKDTree(hP[kk]); hc=ht[::2,::2][hy,hx][kk]; dq,iq=hT.query(pos[ys_[near],xs_[near]]); okd=dq<.0009; dl=np.zeros_like(o); wm=np.zeros(o.shape[:2],np.float32); yy_,xx_=ys_[near][okd],xs_[near][okd]; dl[yy_,xx_]=hc[iq[okd]]-o[yy_,xx_]; wm[yy_,xx_]=1; w_=G(wm,14); dl=np.stack([G(dl[...,j],14) for j in range(3)],-1)/np.maximum(w_,.02)[...,None]; ww=np.zeros(o.shape[:2],np.float32); ww[ys_,xs_]=S(.0120,.0040,rd_); ww=np.where(cv2.dilate(ww,np.ones((9,9)))>0,np.maximum(ww,cv2.dilate(ww,np.ones((9,9)))*(~z['m'])),0)*np.clip(w_*6,0,1); o=o+np.clip(dl,-14,14)*ww[...,None]
    # behind the ears and at the nape the scan is lumpy: plain skin there, so it runs into the neck
    nk=np.zeros(o.shape[:2],np.float32); pe_=pos[ys_,xs_]; import pickle as pk_; er_=np.load('wrap.npz')['Q'][sorted(pk_.load(open('H0.pkl','rb'))['ears'])]; nk[ys_,xs_]=S(.0190,.0110,rd_)*S(-.036,-.026,pe_[:,1])*S(.768,.752,pe_[:,2])*S(.002,.006,cKDTree(er_).query(pe_)[0]); nk=G(nk,3)*(1-S(.55,.9,G(a['dark'],4))); sm=np.stack([G(o[...,j]*z['m'],16) for j in range(3)],-1)/np.maximum(G(z['m'].astype(np.float32),16),.02)[...,None]; o=o+(sm-o)*(.9*nk)[...,None]
    md=cv2.medianBlur(np.clip(o*[2.55,1,1]+[0,128,128],0,255).astype(np.uint8),31).astype(np.float32); md=(md-[0,128,128])/[2.55,1,1]; ax_=np.abs(pos[...,0]); tr=np.exp(-((pos[...,1]+.062)/.010)**2-((pos[...,2]-.760)/.014)**2)*S(.060,.066,ax_)*z['m']; zone=np.clip(G(np.maximum(S(.1,.5,nk),S(.35,.7,tr)),2),0,1)*S(5,12,md[...,0]-o[...,0]); zone=np.clip(G(zone,1.2)*1.5,0,1)[...,None]; o=o*(1-zone)+md*zone
    ao=z['ao']; ao=np.where(z['m'],ao,1); f_=np.clip(ao*1.5,0,1)**.8; f_=G(f_,1.5); o[...,0]*=.30+.70*f_; o[...,1]*=.55+.45*f_; cv2.imwrite('hair_tex.png',bgr(o)); r=relief(o[...,0],a['dark'],px); r=r*(1-.85*nk[...,None]); ro=.58+.02*a['dark']; cv2.imwrite('hair_n.png',np.clip(np.stack([ro,r[...,1]*.5+.5,r[...,0]*.5+.5],-1)*255,0,255).astype(np.uint8))
