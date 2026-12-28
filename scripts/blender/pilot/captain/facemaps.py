"""From the baked scan to the page's maps: what is in the skin, what is left over, and none of the light it was seen in."""
import os, sys, numpy as np, cv2

import flesh
N=2048; lin=lambda c:np.where(c<.04045,c/12.92,((c+.055)/1.055)**2.4); srgb=lambda c:np.where(c<.0031308,12.92*c,1.055*np.maximum(c,1e-9)**(1/2.4)-.055)
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); G=lambda a,s:cv2.GaussianBlur(a.astype(np.float32),(0,0),s)
def nblur(a,w,s): d=G(w,s); return G(a*(w[...,None] if a.ndim==3 else w),s)/np.maximum(d if a.ndim==2 else d[...,None],1e-4)
def spread(a,m,steps=11):
    """carry colour out past the edge of the map, so nothing dark bleeds in"""
    one=a.shape[-1]==1
    if one: a=np.repeat(a,3,-1)
    o=a*m[...,None]; w=m.astype(np.float32).copy(); lv=[(o.astype(np.float32),w)]
    for _ in range(steps):
        o_,w_=lv[-1]; 
        if min(w_.shape)<2: break
        lv.append((cv2.resize(o_,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA),cv2.resize(w_,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA)))
    f=lv[-1][0]/np.maximum(lv[-1][1],1e-6)[...,None]
    for o_,w_ in lv[-2::-1]: f=cv2.resize(f,(w_.shape[1],w_.shape[0]),interpolation=cv2.INTER_LINEAR); k=np.clip(w_,0,1)[...,None]; f=f*(1-k)+np.where(k>0,o_/np.maximum(w_,1e-6)[...,None],0)*k
    return f[...,:1] if one else f
def split(rgb):
    """melanin, blood and leftover brightness of a linear colour"""
    n=96; mel=flesh.M0*(flesh.M1/flesh.M0)**(np.arange(n)/(n-1)); bl=flesh.B0*(flesh.B1/flesh.B0)**(np.arange(n)/(n-1)); T=flesh.colour(*np.meshgrid(mel,bl)); lum=lambda c:c@[.25,.65,.10]
    # look the two colour ratios up in a grid made once
    from scipy.spatial import cKDTree
    q=np.stack([np.log(T[...,0]/T[...,1]),.8*np.log(T[...,1]/T[...,2])],-1).reshape(-1,2); c=np.maximum(rgb,2e-4); p=np.stack([np.log(c[...,0]/c[...,1]),.8*np.log(c[...,1]/c[...,2])],-1); d,i=cKDTree(q).query(p.reshape(-1,2).astype(np.float32),k=4,workers=4); w=1/(d+1e-4); w/=w.sum(1,keepdims=True)
    um=((i%n)*w).sum(1)/(n-1); ub=((i//n)*w).sum(1)/(n-1); um=um.reshape(p.shape[:-1]); ub=ub.reshape(p.shape[:-1]); return um,ub
TAB=flesh.table(128).astype(np.float32); DEEP=1.2      # how much shade lies round his eyes
def back(um,ub): return cv2.remap(TAB,(np.clip(um,0,1)*127).astype(np.float32),(np.clip(ub,0,1)*127).astype(np.float32),cv2.INTER_LINEAR)
INK=(0,0)      # what the drawn hairs take off the skin, and where they are: laid on last
def charted(sid):
    """the trim of his sides laid on the map: ink of the drawn hairs, and the shade among them"""
    import trim; az,Y,k=sid; L,R=trim.drawn(); u=((np.abs(az)-trim.A0)*trim.DEG*trim.PX).astype(np.float32); v=((trim.Y1-Y)*trim.PX).astype(np.float32); s=lambda a:cv2.remap(cv2.GaussianBlur(a,(0,0),.9),u,v,cv2.INTER_AREA,borderMode=cv2.BORDER_REPLICATE); ink=np.where(az>0,s(L),s(R)); t=trim.at(0,az,Y); return np.clip(ink*1.05,0,1)*(k>0),(.27*t+.34*trim.S(.62,1.,t))*(k>0)
def groomed(d,hair,um,ub,ear,mm,lips):
    """Take the scan's long beard and heavy brows off the skin, and draw the trim he wears now, hair by hair."""
    from hairfield import lie
    g=np.load('guides.npz'); dens=g['dens'].astype(np.float32); browz=g['brow'].astype(np.float32); yy,xx=np.mgrid[0:N,0:N]/N; rng=np.random.default_rng(5)
    off=np.clip(G(np.maximum(hair,dens*.8),13)*3.2,0,1)*(1-S(.3,.8,lips))*(~ear)*(1-np.clip(G((np.abs(yy-.44)>.045)*(yy<.56)*(np.abs(xx-.5)<.24)*1.,6),0,1)); off=np.maximum(off,S(.655,.70,yy)*S(.10,.15,np.abs(xx-.5))*(~ear)*(yy<.93)*.92); w=(mm*np.clip(1-1.6*off,0,1)).astype(np.float32); clean=nblur(d,w+1e-6,26); wide=nblur(d,w+1e-8,120); k=np.clip(G(w,26)*5,0,1); clean=clean*k+wide*(1-k)
    fine=G(rng.normal(size=(N,N)).astype(np.float32),1.3)*.10+G(rng.normal(size=(N,N)).astype(np.float32),5)*.28; skin=d*(1-off)+(clean+fine)*off; skin=np.where(ear,d,skin); ck_=(np.hypot((np.abs(xx-.5)-.165)/.045,(yy-.60)/.035)<1); o2=G(np.maximum(off,S(.78,.84,yy)*(~ear)*(yy<.93)*(1-S(.2,.6,lips))).astype(np.float32),9); um,ub=[c*(1-o2)+o2*(float(np.median(c[ck_]))+a_+.35*(G(c.astype(np.float32),9)-G(c.astype(np.float32),40))) for c,a_ in((um,-.01),(ub,-.015))]; hair=np.where(ear,hair,0)
    # the shadow of hair under the skin, bluish and soft
    under=G(dens,6)*(1-browz)+G(dens*browz,5)*browz*.6; skin=skin-(.24+.30*(yy>.6))*under
    cov_=np.zeros((N,N),np.float32); SH=3; sc=1<<SH
    def draw(n,where,len_,thick,dark):
        p=(where*mm).ravel().astype(np.float64); c=np.cumsum(p); i=np.searchsorted(c,rng.random(n)*c[-1]); y,x=np.unravel_index(i,(N,N)); x=x+rng.random(n); y=y+rng.random(n); L_=len_(x/N,y/N)*rng.uniform(.55,1.25,n); bend=rng.normal(0,.30,n); lay=np.zeros((N,N),np.uint8); out=np.zeros((N,N),np.float32)
        for b in range(4):      # four layers, so hairs that cross get darker
            lay[:]=0
            for j in range(b,n,4):
                px,py=x[j],y[j]; pts=[(px,py)]; a=rng.normal(0,.24)
                for s_ in range(4):
                    u,v=lie(np.array([px/N]),np.array([py/N])); t=a+bend[j]*s_/4; ca,sa=np.cos(t),np.sin(t); u,v=u[0]*ca-v[0]*sa,u[0]*sa+v[0]*ca; px+=u*L_[j]/4; py+=v*L_[j]/4; pts.append((px,py))
                cv2.polylines(lay,[np.round(np.array(pts)*sc).astype(np.int32)],False,int(255*rng.uniform(.55,1)),1,cv2.LINE_AA,SH)
            out=1-(1-out)*(1-lay/255.*dark)
        return G(out,thick)*(1+thick*.55)
    beard=dens*(1-browz); b1=draw(15000,np.clip(beard,0,1)**1.2,lambda x,y:np.where(y<.80,22,24)*(np.where((np.abs(x-.5)<.14)&(y<.83),1.05,1)),.45,.78); b2=draw(2600,np.clip(dens*(browz>0)*1.2,0,1),lambda x,y:np.where(np.abs(x-.5)>.17,36,np.where(np.abs(x-.5)<.085,40,46))*1.,.45,.66)
    ink=np.clip(b1*np.clip(beard*2.6,0,1)*1.15+b2*.66,0,1)*(1-lips); sid=np.load('side.npy'); ks=sid[2]*(yy>.2); ci,ct=charted(sid); ink=ink*(1-ks)+ci*ks; global INK; INK=(np.log(1-.93*ink*.93)-G(np.clip(beard,0,1)*np.where((yy<.80)&(np.abs(xx-.5)<.15),.55,1.30)*(1-lips)*(1-ks),4.)-ct*ks,np.maximum(np.clip(ink*1.25,0,1),1.3*ct*ks)); INK=tuple(a*np.where((yy<.405)&(yy>.2),0,1) for a in INK); INK=(INK[0]*(1+.55*S(.60,.70,yy)*(1-.9*S(.17,.13,np.abs(xx-.5))*S(.83,.80,yy))),INK[1]); d2=skin; hair=0*hair
    for u,v,r,q in g['moles']: k=np.exp(-(((xx-u)*N/r)**2+((yy-v)*N/r)**2)**1.4); d2=d2+q*k; um=um+.18*k
    print('hairs drawn; beard darkness',np.exp((d2+INK[0])[(beard>.7)]).mean().round(3)); np.save('off.npy',off.astype(np.float16)); return d2,hair,um,ub
oval_=lambda x,y,cx,cy,rx,ry:np.exp(-(((x-cx)/rx)**2+((y-cy)/ry)**2)**1.3)
def main():
    a=np.load('bk_colour.npy').astype(np.float32); o=np.load('bk_oldface.npy').astype(np.float32); m=(o[...,3]>.5); q=np.load('pos.npz'); cv_=np.zeros((N,N),bool); cv_[q['ys'],q['xs']]=True; m=cv_ if len(sys.argv)<2 else m; yy,xx=np.mgrid[0:N,0:N]/N; ear=yy<.2
    new,old=lin(a[...,:3]),lin(o[...,:3]); hit=(a[...,3]>.5)&(a[...,:3].sum(-1)>.02)&~((a[...,2]>a[...,0]*1.25)&(a[...,2]>.2))
    # same white: his cheeks keep the tone he knows, a little pinker
    ck=[(600,1160),(1440,1160)]; med=lambda I:np.mean([np.median(I[y-50:y+50,x-50:x+50].reshape(-1,3),0) for x,y in ck],0); gain=med(old)/med(new); gain=gain/gain.mean()*1.0; gain=1+(gain-1)*.85; print('white balance',gain.round(3)); new=new*gain; old=old*(med(new)/med(old)).mean()
    # the hand-tidied map where the scan is no guide: round the lids, under the jaw, the neck
    ex=[.3595,.6405]; er=np.min([np.hypot((xx-e)/.075,(yy-.505)/.052) for e in ex],0); lid=S(1.25,.72,er)
    jaw=.905-.10*np.abs(xx-.5)**1.0/.36*.55; under=S(jaw-.018,jaw+.012,yy)*(~ear); side=np.maximum(S(.115,.095,xx),S(.885,.905,xx))*(~ear)*S(.56,.60,yy)
    k=np.maximum(lid*.75,np.maximum(under,side)); k=np.where(hit,k,1.)*(~ear); k=G(k.astype(np.float32),5); k=np.where(ear,0,k)
    c=new*(1-k[...,None])+old*k[...,None]; mm=m&(hit|(k>.5)); c=spread(c,mm); 
    um,ub=split(c); y=c@[.25,.65,.10]
    lips=S(1.12,.86,((np.abs(xx-.5)/.091)**1.55+(np.abs(yy-.770-.6*(xx-.5)**2)/np.where(yy<.770,.0345*(1-.20*np.exp(-((xx-.5)/.013)**2))*(1-.42*S(.030,.082,np.abs(xx-.5))),.034))**1.55)**(1/1.55))*(~ear)
    # hair on the skin: much darker than the skin round it
    wide=np.exp(nblur(np.log(np.maximum(y,1e-3)),mm.astype(np.float32),46)); skiny=np.percentile(y[mm],72); hairy=S(.62,.20,y/skiny); hairy=G(hairy,2.0)
    zone=S(.565,.60,yy)*(~ear)*S(1.25,1.45,np.hypot((xx-.5)/.12,(yy-.615)/.075)) ; temple=np.maximum(S(.235,.20,xx),S(.765,.80,xx))*(~ear); brow=np.max([S(1.,.75,np.hypot((xx-e)/.105,(yy-.437)/.040)) for e in(.355,.645)],0); hair=hairy*np.clip(zone+temple+brow+S(.37,.34,yy)*(~ear),0,1); hair=np.clip(hair*1.15,0,1); hair*=(1-lid*(1-brow))*(1-lips)
    # skin colour goes on under the hair; and stays in the range skin has
    w=(mm*(1-S(.05,.35,G(hair,6)))*(1-.0*lips)).astype(np.float32); sock=S(1.6,.8,np.min([np.hypot((xx-e)/.105,(yy-.485)/.075) for e in ex],0))*(~ear)
    w=w*(1-.85*sock); um_=spread(um[...,None],np.clip(w,0,1))[...,0]; ub_=spread(ub[...,None],np.clip(w,0,1))[...,0]; t=np.clip(G(hair,5)*1.4,0,1); 
    um2=um*(1-t)+um_*t; ub2=ub*(1-t)+ub_*t; um2=um2*(1-.65*sock)+um_*.65*sock; ub2=ub2*(1-.65*sock)+(ub_+.02)*.65*sock; um2,ub2=G(um2,1.6),G(ub2,1.6)
    base=back(um2,ub2); s=y/np.maximum(base@[.25,.65,.10],1e-4)
    # what is left: hair, pores and scratches stay; the soft light and shade the photos were taken in goes
    ls=np.log(np.clip(s,.02,3)); sw=(mm*(1-S(.05,.4,G(hair,4)))).astype(np.float32)*np.where(ear,1,1); low=nblur(ls,np.maximum(sw,1e-4*mm),34); lv=np.median(low[mm&(w>.8)]); keep=np.where(ear,.45,.22)+.0*lips; keep=np.maximum(keep,.75*lips); keep=G(keep.astype(np.float32),14); d=ls-low*(1-keep)-lv*keep
    d=np.where(ear,ls-lv,d) if False else d
    d=np.where((lid>.35)&(brow<.05),np.maximum(d,-.35+0*d),d); d=np.where(er<1.,G(d,.8),d)
    # an even level: 0 = the model's own skin
    d=np.clip(d,-3.2,.45); print('left over: skin sd',d[mm&(w>.8)].std().round(3),'level',lv.round(3),'melanin',np.median(um2[mm&(w>.8)]).round(3),'blood',np.median(ub2[mm&(w>.8)]).round(3))
    d=np.where(lips>.4,np.maximum(d,-1.1),d)
    op=np.max([S(1.2,.8,np.hypot((xx-u)/.065,(yy-.625)/.075)) for u in(.27,.73)],0); d=np.where(op>0,d*(1-op)+op*np.maximum(d,G(d,7)-.05),d)      # loose curls lying on the cheeks
    ub2=ub2-.045; sk2=sock*S(.055,.10,np.abs(xx-.5)); um2=um2+.02*sk2*(1-lips); d=d-.05*sk2; ub2=ub2-.05*oval_(xx,yy,.5,.60,.06,.10)      # his eyes sit deep and dark in his newest photo; and less red all over
    # what the scan's camera could not hold: pores where faces have them, and the slight unevenness of any real skin
    r_=np.random.default_rng(11); hy=np.zeros((N,N),np.float32); wh=np.clip(oval_(xx,yy,.5,.60,.055,.10)+.8*oval_(xx,yy,.33,.61,.10,.075)+.8*oval_(xx,yy,.67,.61,.10,.075)+.45*oval_(xx,yy,.5,.35,.19,.07)+.5*oval_(xx,yy,.5,.85,.10,.05)+.12,0,1)
    px_,py_=r_.integers(8,N-8,220000),r_.integers(420,N-8,220000); ok_=r_.random(220000)<wh[py_,px_]; px_,py_=px_[ok_],py_[ok_]; np.add.at(hy,(py_,px_),r_.uniform(.5,1.,len(px_))); pore=G(hy,1.15)*8.3; mot=sum(w_*(lambda q:q/q.std())(G(r_.normal(0,1,(N,N)).astype(np.float32),s_)) for s_,w_ in((3,.022),(8,.016),(22,.012))); d=d-np.clip(pore,0,1.3)*.10*(~ear)*(1-lips)+mot*(~ear)
    m2=G(r_.normal(0,1,(N,N)).astype(np.float32),14); ub2=ub2+.010*m2/m2.std()*(~ear)
    if os.path.exists('guides.npz') and len(sys.argv)<2: d,hair,um2,ub2=groomed(d,hair,um2,ub2,ear,mm,lips)
    # round the eyes: the fold of the lid, the shade under the brow bone, the dark line of the lashes, and the tired brown below (all in mm from the middle of each eye, sizes read off the photo)
    from eyefit import balls; q=np.load('pos.npz'); X_=np.full((N,N,3),99.,np.float32); X_[q['ys'],q['xs']]=q['P']; bl=lambda t:np.exp(-.5*t*t)
    for k_,(c_,r_1) in enumerate(balls()):
        sd=1 if c_[0]>0 else -1; ox=(X_[...,0]-c_[0])*1000*sd; oy=(X_[...,1]-c_[1])*1000; on=(np.abs(ox)<24)*(np.abs(oy)<26)*(X_[...,2]>.055)*(yy>.2)      # ox: away from the nose
        up=np.interp(ox,[-13,-9,-7,-5,-3,-1,1,3,5,7,9,11,14],[-1.6,.3,1.0,1.6,2.1,2.4,2.4,2.3,1.9,1.4,.7,-.6,-1.8]); dn=np.interp(ox,[-13,-9,-7,-5,-3,-1,1,3,5,7,9,11,14],[-2.4,-4.4,-4.9,-5.3,-5.5,-5.6,-5.6,-5.4,-5.0,-4.5,-3.9,-3.0,-1.9])
        cr=up+6.0-1.6*S(-6,-14,ox)-1.4*S(8,15,ox); wd=S(-15.5,-10,ox)*S(17.5,12,ox); a_=oy-cr
        d=d-on*(.62*bl(a_/.62)*wd+.42*np.where(a_>0,np.exp(-a_/4.2),bl(a_/.9))*S(-17,-9,ox)*S(19,9,ox)*(1+.35*S(2,-10,ox)))
        # deep-set: brown shade under the brow bone, deepest by the nose, and a tired hollow below
        hol=(.24+.16*S(5,-11,ox))*bl((oy-up-6.6)/4.4)*S(-21,-10,ox)*S(19,7,ox)+.20*bl((ox+14.5)/4.6)*bl((oy-1.5)/7.5)+.30*bl((oy-dn+4.6)/3.4)*S(-17,-9,ox)*S(17,7,ox)+.16*S(.4,1.6,oy-up)*S(6.4,5,oy-up)*S(-13,-8,ox)*S(15,9,ox); d=d-on*hol*DEEP; um2=um2+on*.10*hol*DEEP
        # how dark each part of the socket is against his cheek, read off both photos: under the tail of the brow, below the eye, and beside the root of the nose
        far=.80*(.62*bl((ox-10.5)/6.5)*bl((oy-9.)/4.2)+.36*bl((ox+1.)/12.)*bl((oy+12.)/5.5)+.42*bl((ox+15.)/5.2)*bl((oy+1.5)/9.)+.30*bl((ox+6.)/9.)*bl((oy+17.)/6.5)); d=d-on*far; um2=um2+on*.08*far; ub2=ub2+on*.03*far
        d=d-on*(2.0*bl((oy-up-.25)/.9)*S(-10.5,-7.5,ox)*S(14.5,11,ox)+.62*bl((oy-dn+.25)/.55)*S(-9,-5,ox)*S(13,10,ox)+.20*S(-.5,-2.5,oy-dn)*S(-12,-5,oy-dn)*S(-14,-8,ox)*S(15,8,ox))
        cn=on*S(8.8,10.2,np.abs(ox))*S(16.5,14.5,np.abs(ox))*S(.9,.0,oy-up)*S(-1.1,-.1,oy-dn)*S(9.4,8.6,X_[...,2]*1000-c_[2]*1000); d=d*(1-cn)+(-.62)*cn      # in the corners the lids fold behind each other: one plain shade
        d=d-on*.30*bl((ox+13.5)/3.6)*bl((oy-3.5)/6.5); um2=um2+on*.045*S(-.5,-2.5,oy-dn)*S(-12,-5,oy-dn)*S(-14,-8,ox)*S(15,8,ox)
    d[int(.945*N):int(.985*N),int(.965*N):]=-.62
    d=d+.17*bl(X_[...,0]*1000/7.5-.13)*bl((X_[...,1]*1000-24)/19)*(X_[...,2]>.08)      # the light on the ridge of his nose
    # lips in the shade his photo has them, and the dark line where they meet
    li=S(.35,.8,lips); d=d*(1-li)+G(d.astype(np.float32),2.6)*li; um2=um2*(1-li)+nblur(um2.astype(np.float32),li.astype(np.float32)+1e-6,14)*li; ub2=ub2*(1-li)+nblur(ub2.astype(np.float32),li.astype(np.float32)+1e-6,14)*li; lo_=li*S(.768,.780,yy); d=d-.24*lo_-.02*li; ub2=ub2+.03*li; um2=um2+.02*li; d=d-.10*li
    ab=np.exp(-((yy-.728)/.016)**2)*S(.115,.085,np.abs(xx-.5))*(1-li); ck9=(np.hypot((np.abs(xx-.5)-.165)/.03,(yy-.62)/.02)<1)
    for a_ in(um2,ub2): a_[:]=a_*(1-.8*ab)+np.median(a_[ck9])*.8*ab
    loL=(li>.9)&(yy>.782)&(np.abs(xx-.5)<.05); uL=li*S(.774,.766,yy); m_=np.median(d[loL]); d=d*(1-uL)+(m_-.06+.5*(d-G(d.astype(np.float32),9)))*uL      # the scan's moustache lay over his upper lip: give it the lower one's colour, a shade darker
    for a_,o_ in((um2,.02),(ub2,.0)): a_[:]=a_*(1-uL)+(np.median(a_[loL])+o_)*uL
    z_=np.load('skinmesh2.npz'); e_=np.sort(np.concatenate([z_['T'][:,[0,1]],z_['T'][:,[1,2]],z_['T'][:,[2,0]]]),1); q_,c_=np.unique(e_,axis=0,return_counts=True); q_=q_[c_==1]; u_=z_['UV'][q_].astype(float); b_=(np.abs(u_[...,0]-.5)<.084).all(1)&(np.abs(u_[...,1]-.775)<.03).all(1); sm_=np.zeros((N,N),np.uint8); [cv2.line(sm_,tuple(int(v) for v in np.round(a_[0]*N)),tuple(int(v) for v in np.round(a_[1]*N)),255,5) for a_ in u_[b_]]; print('lip line',int(b_.sum())); d=d-.75*np.clip(G(sm_.astype(np.float32)/255,3.6)*1.6,0,1)*S(.088,.05,np.abs(xx-.5))
    d=d-1.15*S(1.15,.40,np.hypot((np.abs(xx-.5)-.036)/.021,(yy-.657)/.013))      # inside his nostrils
    if os.path.exists('pos.npz'):      # the strips of skin along the hair line look like the face next to them
        from scipy.spatial import cKDTree
        q=np.load('pos.npz'); P,ys,xs=q['P'],q['ys'].astype(int),q['xs'].astype(int); band=ys<.2*N; from band import RECT
        # the face's own edge took on the shade of the old hair: colour it from a centimetre further in
        fc_=np.zeros((N,N),np.uint8); fc_[ys[~band],xs[~band]]=1; edge=cv2.distanceTransform(fc_,cv2.DIST_L2,5); rim=(1-S(26,52,edge))*(yy>.2)*S(.70,.62,yy)*(fc_>0); rim=np.maximum(rim,(1-S(18,40,edge))*S(.55,.62,yy)*(fc_>0)*(yy<.92)); rim=rim*(1-S(1.25,1.,np.hypot((xx-.5)/.13,(yy-.775)/.06)))*(1-S(1.4,1.,np.hypot((xx-.5)/.075,(yy-.655)/.03)));      # the gap between his lips and his nostrils are no edge
        good=(mm&(edge>50)&(yy>.2)).astype(np.float32); e1=np.where(yy>.2,rim,0)
        for a_ in(um2,ub2,d): f_=spread(a_[...,None],good)[...,0]; f_=nblur(f_.astype(np.float32),np.ones((N,N),np.float32),10); a_[:]=np.where(e1>0,a_*(1-e1)+f_*e1,a_)
        np.save('rim.npy',e1.astype(np.float16)); rc=(xs>=RECT[0]*N)&(xs<=RECT[2]*N)&(ys>=RECT[1]*N)&(ys<=RECT[3]*N)&band; own=band&~rc; st=np.where(rc)[0]; fc=np.where(~band&(ys%3==0)&(xs%3==0)&mm[ys,xs]&(edge[ys,xs]>4)&(ys<.92*N))[0]; D,i=cKDTree(P[fc]).query(P[st],k=5,workers=4); j=fc[i]; w_=1/(D+.002)**2; w_/=w_.sum(1,keepdims=True)
        for a_ in(d,um2,ub2): b_=nblur(a_.astype(np.float32),(fc_>0).astype(np.float32),4); a_[ys[st],xs[st]]=(b_[ys[j],xs[j]]*w_).sum(1)
        for a_ in(d,um2,ub2): b_=nblur(a_.astype(np.float32),(np.isin(np.arange(N*N).reshape(N,N),ys[st].astype(np.int64)*N+xs[st])).astype(np.float32),4); a_[ys[st],xs[st]]=b_[ys[st],xs[st]]
        d+=INK[0]; hair=np.maximum(hair,INK[1])
        from skull import find      # behind, both halves of his neck and head are the same skin
        ba=np.abs(find(P[st])[0]); by=np.clip((P[st][:,1]*1000+120)/4,0,79).astype(int); kb=S(92,125,ba); wb=np.maximum(kb,1e-4)
        for a_ in(d,um2,ub2):
            v_=a_[ys[st],xs[st]].astype(float); m_=np.bincount(by,v_*wb,80)/np.maximum(np.bincount(by,wb,80),1e-9); has=np.bincount(by,kb,80)>50; m_=np.interp(np.arange(80),np.where(has)[0],m_[has]); m_=np.convolve(np.pad(m_,4,mode='edge'),np.ones(9)/9,'valid'); a_[ys[st],xs[st]]=v_*(1-kb)+m_[by]*kb
        d[ys[st],xs[st]]+=mot[ys[st],xs[st]]; sid=np.load('side.npy') if len(sys.argv)<2 else np.zeros((3,N,N),np.float32); ci,ct=charted(sid) if sid.any() else (0*sid[0],0*sid[0]); y_,x_=ys[st],xs[st]; d[y_,x_]+=np.log(1-.86*ci[y_,x_])-ct[y_,x_]; hair[y_,x_]=np.clip(ci[y_,x_]*1.1+1.3*ct[y_,x_],0,1)
        Q=q['N']; ud=S(-.10,-.60,Q[:,1])*S(-.058,-.068,P[:,1])*S(-.108,-.092,P[:,1])*S(.0,.035,P[:,2])*(~band); d[ys,xs]-=.42*ud      # under his chin and jaw the light falls off, so the jaw keeps its edge
        strip=np.zeros((N,N),np.uint8); strip[ys[st],xs[st]]=1
        # the backs of his ears, which the scan never saw: plain skin like the fronts, darker toward the root
        from skinmesh import lay; er=np.load('ears.npz'); eV,eN=lay(er['V'],er['N']); w_=lambda p,n:np.concatenate([p*1000,n*5],1); oi=np.where(own)[0]; D_,I_=cKDTree(w_(eV,eN)).query(w_(P[oi],q['N'][oi]),k=6); wt=1/(D_+.15)**2; wt/=wt.sum(1,keepdims=True); pl=(er['plain'][I_]*wt).sum(1); dp=(er['deep'][I_]*wt).sum(1); No=q['N'][oi]
        pl=np.maximum(pl,S(.30,.05,No[:,0]*np.sign(P[oi][:,0])*.75+No[:,2]*.66)); pl=np.maximum(pl,S(.02,.25,dp)); fr=oi[(pl<.1)]; Y_,X_=ys[oi],xs[oi]; root=S(.080,.071,np.abs(P[oi][:,0]))*(No[:,2]<.35)
        for a_ in(um2,ub2): a_[Y_,X_]=a_[Y_,X_]*(1-pl)+np.median(a_[ys[fr],xs[fr]])*pl
        d[Y_,X_]=d[Y_,X_]*(1-pl)+(np.median(d[ys[fr],xs[fr]])-.03-.30*root+mot[Y_,X_])*pl-.35*S(.05,.5,dp)-1.9*S(.45,1.,dp); ub2[Y_,X_]+=.10*S(.05,.6,dp); hair[Y_,X_]=0; strip[Y_[pl>.5],X_[pl>.5]]=1
        # colour runs a few texels past the edge of each piece of ear, so no seam shows
        sm=np.zeros((N,N),np.float32); sm[ys[oi],xs[oi]]=1; rg=(yy<.198)&(xx<.468)&(sm<.5)&(cv2.dilate(sm,np.ones((9,9)))>.5)
        for a_ in(um2,ub2,d): a_[rg]=nblur(a_.astype(np.float32),sm+1e-9,2.)[rg]
        np.save('strip.npy',strip); d[y_,x_]-=1.5*np.exp(-(np.linalg.norm(P[st]-np.array([-.066,.017,.009]),axis=1)/.006)**2); wrap=[]
        for a_ in(d,hair,um2,ub2):      # the net closes at the back of his head: carry a few texels past the join
            x0,x1=int(np.ceil((RECT[0]+.003)*N)),int((RECT[2]-.003)*N); r0=slice(int(RECT[1]*N),int(RECT[3]*N)); w9=x1-x0
            for k in range(1,7): a_[r0,x0-k]=a_[r0,x0-k+w9]; a_[r0,x1+k-1]=a_[r0,x1+k-1-w9]
        print('strip texels',len(st))      # and the dark of his right ear's canal
    if os.path.exists('pos.npz'):      # above the hairline: scalp, dark with the roots of cut hair
        from strands import line,bearing
        ov=P[:,1]-line(bearing(P)[0]); r_=np.random.default_rng(2); jit=G(r_.normal(0,1,(N,N)).astype(np.float32),2.2); jit/=jit.std(); e_=np.clip((ov+.0012*jit[ys,xs]-.0045*S(50,30,np.abs(bearing(P)[0])))/.0125,0,1)*(~own)*(ys>.0); d[ys,xs]=d[ys,xs]*(1-e_)+(-2.3)*e_; hair[ys,xs]=np.maximum(hair[ys,xs],e_)
    # the scan smeared shadow round his nostrils: skin again, and in it the two small slots his photo shows
    for cx_,cy_,sg in((960.,1350.,-1),(1094.,1344.,1)):
        dx_,dy_=xx*N-cx_,yy*N-cy_; big=S(1.35,.85,np.hypot((dx_+sg*3)/40,(dy_+4)/38)); ok_=((big<.02)&mm&(np.hypot(dx_/75,dy_/62)<1)&(yy*N<cy_+22)).astype(np.float32); t_=np.radians(-24*sg); u_,v_=dx_*np.cos(t_)+dy_*np.sin(t_),-dx_*np.sin(t_)+dy_*np.cos(t_); slot=S(1.25,.55,np.hypot(u_/13.5,v_/(19.+0*v_)))
        for a_ in(d,um2,ub2): a_[:]=a_*(1-big)+nblur(a_.astype(np.float32),ok_+1e-9,22.)*big
        d[:]=d-.16*big-1.6*slot
    np.savez('maps.npz' if os.path.exists('guides.npz') and len(sys.argv)<2 else 'maps0.npz',um=um2.astype(np.float16),ub=ub2.astype(np.float16),d=d.astype(np.float16),lv=lv,hair=hair.astype(np.float16),m=mm,cover=m)
    out=back(um2,ub2)*np.exp(d+lv)[...,None]; cv2.imwrite('look_fm.png',(np.clip(srgb(out),0,1)[...,::-1]*255).astype(np.uint8)); cv2.imwrite('look_fm_src.png',(np.clip(srgb(c),0,1)[...,::-1]*255).astype(np.uint8)); cv2.imwrite('look_fm_mb.png',(np.stack([hair,ub2,um2],-1)*255).clip(0,255).astype(np.uint8))
if __name__=="__main__": main()
