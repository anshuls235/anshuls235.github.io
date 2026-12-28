"""His trim on a chart of the head unrolled: across is the bearing (0 ahead, 90 the ear), down is height in mm. The sideburn, the fade over the ears, the nape and the sides of the beard, with edges read off his newest side photo as plain numbers; both sides alike. Gives how thick hair stands, how long it is, which way it lies, and draws it hair by hair."""
import numpy as np, cv2
from scipy.ndimage import gaussian_filter,map_coordinates
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
PX=8; A0,A1,Y1,Y0=0.,180.,104.,-96.; DEG=1.45      # pixels a mm; a degree is about 1.45 mm of skin
W_,H_=int((A1-A0)*DEG*PX),int((Y1-Y0)*PX)
# front edge of temple, sideburn and beard from the top down, then the line below the jaw back up to the corner, then the back edge of the sideburn up to the ear
BURN=[(33.5,97),(35.5,89),(38,82),(41.5,76.5),(46,71.5),(50,65.5),(53,58),(54.5,48),(55,36),(54.5,24),(53,12),(50,2),(46,-6),(40,-13),(33,-20),(26,-28),(20,-37),(17,-46),(14,-60),(0,-66),(0,-84),(20,-79),(30,-75),(40,-69),(50,-62),(58,-54),(63.5,-46),(66,-38),(65.5,-26),(64,-12),(62.5,2),(62,14),(63,26),(66,35),(72,41.5),(82,47),(92,50),(102,47),(108,37),(112,26),(115,12),(118,-4),(121,-18),(125,-29),(133,-37),(145,-43),(160,-46),(180,-47),(180,110),(33,110)]
def grid(): return np.meshgrid(A0+(np.arange(W_//4)+.5)*4/PX/DEG,Y1-(np.arange(H_//4)+.5)*4/PX)
_t=None
def table():
    """thickness, length in mm and the way it lies (back, down), on a coarse chart"""
    global _t
    if _t is not None: return _t
    a,y=grid(); m=np.zeros((H_//4,W_//4),np.uint8); cv2.fillPoly(m,[np.round(np.array([((p-A0)*DEG*PX/4,(Y1-q)*PX/4) for p,q in BURN])).astype(np.int32)],255); m=m/255.
    soft=gaussian_filter(m,2.3*PX/4); cheek=gaussian_filter(m,6.0*PX/4); low=S(8,-14,y)*S(75,60,a); nape=S(8,-20,y)*S(100,115,a); e=soft*(1-np.maximum(low,nape))+cheek*np.maximum(low,nape); nk=gaussian_filter(m,(5.5*PX/4,4*PX/4)); e=e*(1-nape)+nk*nape; edge=S(.18,.80,e)
    side=.50+.30*S(55,90,y)+.10*S(30,-5,y)*S(75,60,a); back=.42+.18*S(-35,0,y)+.36*S(5,62,y); b=S(100,122,a); th=side*(1-b)+back*b; beard=S(2,-30,y)*S(80,66,a); corner=np.exp(-((a-54)/13.)**2-((y+46)/12.)**2); th=th*(1-beard)+(.56+.16*corner+.22*S(-54,-70,y)-.10*S(-20,-5,y))*beard
    dens=np.clip(th,0,1)*edge; stub=.13*S(-100,-70,y)*S(100,60,a)*np.maximum(S(-52,-70,y),S(56,64,a)*S(-26,-46,y))*(1-m); dens=np.maximum(dens,gaussian_filter(stub,6))
    L=3.0+1.6*S(20,55,y)+4.2*S(58,84,y); L=L*(1-b)+(2.6+1.6*S(-30,15,y)+4.5*S(15,66,y))*b; L=L*(1-beard)+(4.0+1.0*corner)*beard
    # the way it lies: down the sideburn, back over the ear, round toward the nape; on the jaw down and then back along the edge
    back_=.30*S(60,52,a)*0+.55*S(42,66,y)*S(48,66,a)+.35*S(66,80,a)*S(35,50,y); down=1-.35*S(60,84,y); nb=S(110,124,a); back_=back_*(1-nb)+(.35+.9*S(20,-25,y))*nb; down=down*(1-nb)+(1-.62*S(20,-25,y))*nb
    mid=S(178,150,a); back_=back_*mid; down=down*mid+(1-mid)      # down the middle of his nape it falls straight, so the two sides meet without a parting
    jb=beard*S(-28,-52,y); back_=back_*(1-beard)+(.10+1.15*jb*S(18,34,a)-.35*S(30,15,a)*(1-jb))*beard; down=down*(1-beard)+(1-.55*jb*S(18,34,a))*beard; _t=dens,L,back_,down; return _t
def at(k,a,y):
    """look the chart up at bearings (either side) and heights in mm"""
    f=table()[k]; x=(np.abs(a)-A0)*DEG*PX/4-.5; v=(Y1-y)*PX/4-.5; return map_coordinates(f.astype(np.float32),[np.asarray(v,np.float32),np.asarray(x,np.float32)],order=1,mode='nearest')
def drawn(seed=4):
    """both sides, each its own hairs: how much ink lies at each point of the chart, 0 to 1. A hair that runs past the middle of his nape goes on on the other side."""
    dens,L,bk,dn=table(); w=dens.ravel(); area=W_*H_/PX/PX; n=int(w.mean()*area*1.35); f=lambda t,x,y:t[np.clip((y/4).astype(int),0,t.shape[0]-1),np.clip((x/4).astype(int),0,t.shape[1]-1)]; hairs=[]; out=[]
    for s in(0,1):
        rng=np.random.default_rng(seed+s); i=rng.choice(len(w),n,p=w/w.sum()); py,px=np.unravel_index(i,dens.shape); x=(px+rng.random(n))*4; y=(py+rng.random(n))*4
        l=f(L,x,y)*rng.uniform(.55,1.05,n)*PX; turn=rng.normal(0,.20,n); bend=rng.normal(0,.30,n); pts=[np.stack([x,y],1)]
        for k in range(4): u,v=f(bk,x,y),f(dn,x,y); q=np.hypot(u,v)+1e-6; u,v=u/q,v/q; t=turn+bend*k/4; c,s_=np.cos(t),np.sin(t); x=x+(u*c-v*s_)*l/4; y=y+(u*s_+v*c)*l/4; pts.append(np.stack([x,y],1))
        hairs.append(np.stack(pts,1))
    for s in(0,1):
        o=hairs[1-s]; o=o[o[...,0].max(1)>W_-1]*[-1,1]+[2*W_,0]; pts=np.round(np.concatenate([hairs[s],o])*16).astype(np.int32); lay=np.zeros((H_,W_),np.float32)
        for g in range(6):
            one=np.zeros((H_,W_),np.uint8); sel=np.arange(len(pts))%6==g; cv2.polylines(one,list(pts[sel]),False,255,1,cv2.LINE_AA,4); lay=1-(1-lay)*(1-one/255.*(.60+.07*g))
        out.append(lay)
    return out
if __name__=='__main__': 
    d=drawn(); cv2.imwrite('look_trim.png',np.concatenate([255-d[0]*255,(1-cv2.resize(table()[0].astype(np.float32),(W_,H_)))*255],0)[::2,::2])
