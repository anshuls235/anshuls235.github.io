"""Where hair grows on his face and how thick, his moles and his lips: measured from the front photo and the scan as soft maps and a few numbers. No picture of him goes any further than this."""
import sys, numpy as np, cv2; 
from facemaps import S,G,nblur,lin,spread,srgb
N=2048; yy,xx=np.mgrid[0:N,0:N]/N; ear=yy<.2
s=np.load('bk_selfie.npy').astype(np.float32); w=s[...,3]; Y=lin(s[...,:3])@np.array([.3,.6,.1],np.float32); z=np.load('maps0.npz'); scan=z['hair'].astype(np.float32); cov=z['cover']
ex=[.3595,.6405]; eye=np.min([np.hypot((xx-e)/.062,(yy-.512)/.030) for e in ex],0); lips=np.hypot((xx-.5)/.100,(yy-.770)/np.where(yy<.77,.036,.040)); nost=np.hypot((np.abs(xx-.5)-.035)/.03,(yy-.655)/.014)
# places that are surely skin, to judge the light by
oval=lambda cx,cy,rx,ry:np.hypot((xx-cx)/rx,(yy-cy)/ry)<1
sure=(oval(.5,.36,.20,.06)|oval(.32,.60,.09,.055)|oval(.68,.60,.09,.055)|oval(.5,.59,.03,.06)|oval(.405,.815,.03,.022)|oval(.595,.815,.03,.022)|oval(.5,.845,.035,.012)|oval(.5,.43,.022,.03)|oval(.27,.68,.02,.015)|oval(.73,.665,.02,.015))&(w>.5)
lg=np.log(np.maximum(Y,1e-3)); near=nblur(lg,(sure*w).astype(np.float32)+1e-7,60); far=nblur(lg,(sure*w).astype(np.float32)+1e-9,170); k=np.clip(G((sure*w).astype(np.float32),60)*8,0,1); low=near*k+far*(1-k); dark=np.exp(lg-low)      # 1 on skin, falling where hair covers it
# creases and shade are soft, hair is fine: mix how dark with how streaky
fine=G(np.abs(G(lg,1.)-G(lg,4)),7); print('streaks skin',np.median(fine[sure]).round(4),'beard',np.median(fine[oval(.30,.80,.03,.02)&(w>.4)]).round(4))
d=S(.93,.40,G(dark,2.5))*S(.012,.035,fine); browz=np.max([S(1.1,.95,np.hypot((xx-e)/.110,(yy-(.436+.35*np.abs(xx-e)**1.5))/.034)) for e in(.352,.648)],0)
beardz=S(.655,.675,yy)*(~ear); db=S(.78,.42,G(dark,2.))*S(.02,.05,fine)*S(.462,.440,.5-np.abs(xx-.5)); ax=np.abs(xx-.5); mid=np.interp(ax,[.04,.07,.10,.14,.17,.20,.23,.25],[.4500,.4420,.4366,.4322,.4312,.4342,.4400,.4460]); hh=np.interp(ax,[.050,.062,.078,.10,.14,.17,.195,.215,.229],[.0072,.0100,.0112,.0109,.0106,.0100,.0080,.0046,.0]); browz=S(1.65,.30,np.abs(yy-mid)/(hh*.90))*S(.040,.078,ax)*(ax<.25); photo=np.clip(np.maximum(browz*(.55+.45*db)*(.12+.88*S(.062,.112,ax))*(.50+.50*S(.238,.200,ax)),d*beardz),0,1)*S(.95,1.05,lips)*np.maximum(S(.8,1.1,eye),browz>0)*S(.9,1.2,nost)
# the sides the photo cannot see: the scan's beard, cut down to the same trim; the neck is shaved below the jaw
trim=scan*.8*S(.565,.60,yy)*(~ear); jaw=.905-.10*np.abs(xx-.5)/.36*.55; trim*=S(jaw+.022,jaw-.004,yy)
k=np.clip(w*1.5,0,1)*(~ear)*S(jaw-.004,jaw-.022,yy); k=G(k.astype(np.float32),10); beard=photo*k+np.maximum(trim,0)*(1-k); beard=np.where(yy<.56,np.where(browz>0,photo,np.maximum(scan*(np.maximum(S(.235,.21,xx),S(.765,.79,xx))*(~ear)+S(.37,.34,yy)*(~ear)*S(.12,.2,np.abs(xx-.5))),0)),beard)
dens=G(np.clip(beard,0,1).astype(np.float32),4)
# moustache and soul patch by a few numbers read off the photo (middle line and half height, from the middle of the face out), the jaw even on both sides
low=yy>.60; jw=dens*low*S(.135,.175,np.abs(xx-.5)+.19*S(.858,.880,yy)); ai=np.interp(yy,[.60,.66,.77,.83,.858,.875,.89],[.285,.262,.200,.150,.080,.0,-.12]); jw=jw*S(ai,ai+.095,np.abs(xx-.5)); jw=np.maximum(jw,jw[:,::-1])*.5+.5*(jw+jw[:,::-1])/2; jw=np.maximum(jw,G(jw.astype(np.float32),22)*.95); jw*=.92*(.62+.38*S(.63,.82,yy))
A=np.abs(xx-.5); my=np.interp(A,[0,.02,.05,.08,.105,.125,.136],[.7060,.7055,.7105,.7255,.7440,.7585,.7650]); mh=np.interp(A,[0,.012,.03,.06,.085,.108,.122,.134],[.028,.032,.0300,.0235,.0215,.0190,.0160,.004]); mo_=S(1.3,.45,np.abs(yy-my)/mh)*S(.126,.110,A)*(.50+.50*S(.0,.024,A))*S(.655,.678,yy)
sp=S(1.25,.35,A/.046)*S(.808,.817,yy)*S(.840-.012*(A/.046)**2,.820,yy)*.62
dens=np.where(low,np.clip(np.maximum(np.maximum(jw,mo_*.46),sp),0,1),dens).astype(np.float32); dens=G(dens,2.5)
import trim; from skull import find; q=np.load('pos.npz'); az=np.full((N,N),0.); Y=np.full((N,N),0.); az[q['ys'],q['xs']],up,_=find(q['P'].astype(float)); Y[q['ys'],q['xs']]=q['P'][:,1]*1000; on=np.zeros((N,N),bool); on[q['ys'],q['xs']]=True      # at the sides, the trim read off his side photo
sidek=np.where(yy<.2,(xx>.465)*1.,S(18,28,np.abs(az)))*on*(browz<.02); dens=(dens*(1-sidek)+trim.at(0,az,Y)*sidek).astype(np.float32); np.save('side.npy',np.stack([az,Y,sidek]).astype(np.float32))
# moles: small, darker than what is round them, on open skin
mo=[(.398,.633,3.6,-.62),(.671,.582,4.2,-.42),(.464,.486,3.,-.5),(.265,.684,3.,-.25),(.300,.649,2.6,-.2)]      # read off the photo by eye: across, down, radius in texels, how dark
# lips against cheek, as two numbers a colour
c=lin(s[...,:3]); lp=np.median(c[(np.hypot((xx-.5)/.06,(yy-.792)/.010)<1)],0); ch=np.median(c[oval(.40,.70,.02,.02)|oval(.60,.70,.02,.02)],0); up=np.median(c[(np.hypot((xx-.5)/.05,(yy-.750)/.008)<1)],0); print('lower lip/cheek',(lp/ch).round(3),'upper',(up/ch).round(3))
np.savez('guides.npz',dens=dens.astype(np.float16),brow=browz.astype(np.float16),moles=np.array(mo),lower=lp/ch,upper=up/ch); cv2.imwrite('look_dens.png',(dens*255).astype(np.uint8)); cv2.imwrite('look_dark.png',(np.clip(dark,0,1.2)*200).astype(np.uint8))
