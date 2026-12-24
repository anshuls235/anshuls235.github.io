"""Even-lit skin, stubble and short hair for the head, from his photos: the light in each
photo is taken out, so the page can light him itself. Writes head_tex, smile_tex and skin_n."""
import bpy, numpy as np, cv2
from tex import N,srgb,lin,Z0,Z1
EYE={}; rng=np.random.default_rng(3); yy,xx=np.mgrid[0:N,0:N]; u=(xx+.5)/N; Zz=Z0+(1-(yy+.5)/N)*(Z1-Z0); th=np.abs(2*u-1)**(1/.8)*np.pi
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
G=lambda m,s:cv2.GaussianBlur(np.asarray(m,np.float32),(0,0),s)
def noise(s,ay=1.): n=cv2.GaussianBlur(rng.normal(size=(N,N)).astype(np.float32),(0,0),s,sigmaY=s*ay); return n/n.std()
def strokes(ang,L=9,w=1):
    k=np.zeros((25,25),np.float32); dx,dy=np.cos(ang)*L,np.sin(ang)*L; cv2.line(k,(int(round(12-dx)),int(round(12-dy))),(int(round(12+dx)),int(round(12+dy))),1,w,cv2.LINE_AA); k/=k.sum(); n=cv2.filter2D(rng.normal(size=(N,N)).astype(np.float32),-1,k); return n/n.std()
tolab=lambda rgb:cv2.cvtColor(np.asarray(np.clip(rgb,0,255)/255,np.float32),cv2.COLOR_BGR2LAB); tobgr=lambda l:np.clip(cv2.cvtColor(l.astype(np.float32),cv2.COLOR_LAB2BGR),0,1)*255
# his skin in even light: L*, a*, b*; a little redder on the cheeks, nose and ears, paler on the forehead
SK=np.array([65.0,12.9,19.0])
g2=lambda t0,z0,st,sz:np.exp(-((th-t0)/st)**2-((Zz-z0)/sz)**2)
T=np.ones((N,N,3))*SK; red=.9*g2(.62,.752,.30,.018)+.9*g2(0,.752,.16,.012)+.35*g2(0,.70,.3,.02); T[...,1]+=5.0*red; T[...,0]-=2.2*red; fore=ss(.80,.83,Zz)*ss(1.1,.6,th); T[...,0]+=1.8*fore; T[...,1]-=1.*fore
under=g2(.47,.770,.17,.007); T[...,0]-=4.5*under; T[...,1]+=.6*under; T[...,2]-=2.5*under
T[...,0]-=2.5*ss(.69,.66,Zz)      # the neck a shade deeper
shade=g2(0,.70,.75,.022); T[...,1]-=.6*shade
HAIR=np.array([12.,1.6,1.6])
LIPS=[61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146]
def poly(L,ids,mp):
    m=np.zeros((1024,1024),np.uint8); cv2.fillPoly(m,[L[ids].astype(np.int32)],255); return cv2.remap(m,mp[...,0],mp[...,1],cv2.INTER_LINEAR)/255.
def even(name,L,hot=0.):
    """one photo in texture space, its light removed: broad shading goes, hair, moles, lips and creases stay"""
    z=np.load(name+'.npz'); known=z['known']; mp=z['maps'][...,:2].astype(np.float32); im=np.clip(srgb(z['col']),0,255); im[~known]=0
    k8=known.astype(np.uint8); im=cv2.inpaint(im.astype(np.uint8),((cv2.dilate(k8,np.ones((13,13)))>0)&~known).astype(np.uint8),4,cv2.INPAINT_TELEA); lab=tolab(im)
    lips=poly(L,LIPS,mp)*known if L is not None else np.zeros((N,N)); eye=np.zeros((N,N))
    if L is not None:
        for ids in([33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],[263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249]): eye=np.maximum(eye,poly(L,ids,mp))
    eye=G(cv2.dilate(eye.astype(np.float32),np.ones((5,5))),1.5); EYE[name]=eye; EYE['lips'+name]=lips
    chroma=np.hypot(lab[...,1],lab[...,2]); core=cv2.erode(k8,np.ones((7,7)))>0; med=np.median(lab[core&(th<.8)&(Zz>.75)&(Zz<.77)|core&(th<.35)&(Zz>.81)&(Zz<.835)],0); print(name,'skin',med.round(1),'lips',np.median(lab[lips>.8],0).round(1) if (lips>.8).any() else None,(lips>.8).sum())
    sk=core&(lab[...,0]>med[0]*.60)&(chroma>.45*np.hypot(*med[1:]))&(lips<.1)&(eye<.05)
    upz=np.interp(th,[0,.22,.34,.5,.79,1.05,1.32,1.5],[.683,.684,.692,.712,.734,.752,.775,.790]); sk&=~((th>.42)&(Zz<upz+.008))
    for it in range(2):      # leave out whatever is darker than the skin round it
        w=G(sk,26)+1e-3; low=np.stack([G(np.where(sk,lab[...,j],0),26)/w for j in range(3)],-1); sk&=(lab[...,0]>low[...,0]-9)
    w=G(sk,18)+1e-3; low=np.stack([G(np.where(sk,lab[...,j],0),18)/w for j in range(3)],-1); far=np.clip(w*6,0,1)[...,None]; low=low*far+med*(1-far)
    d=lab-low; dl=d[...,0]; hairy=ss(12,26,-dl) if name=='vbake' else ss(15,32,-dl)
    fold=.95*np.exp(-((th-np.interp(Zz,[.690,.705,.72,.735,.750],[.50,.47,.40,.31,.27]))/.095)**2)*ss(.690,.700,Zz)*ss(.765,.752,Zz)*ss(.20,.29,th+.35*ss(.725,.74,Zz))
    soft=1-.72*ss(.795,.787,Zz)*ss(.758,.766,Zz)*ss(.74,.62,th)-.74*g2(.40,.727,.13,.022)-(.30*g2(0,.708,.2,.010) if name=='sbake' else 0)-(fold+.45*g2(0,.722,.09,.010))*(name=='sbake'); hairy=hairy*soft;  fine=dl-G(dl,2.6)
    o=T.copy(); keep=np.where(dl<0,.55*np.clip(soft,.25,1)+.45*hairy,.25); o[...,0]=T[...,0]*np.clip((low[...,0]+dl*keep)/low[...,0],0.05,1.25)+fine*.35*(1-hairy); 
    for j in(1,2): o[...,j]=(T[...,j]+d[...,j]*.35)*(1-hairy)+T[...,j]*np.clip(o[...,0]/T[...,0],.08,1)*(.45 if name=='vbake' else .75)*hairy
    own=T[...,0]*np.clip(lab[...,0]/np.maximum(low[...,0],20),.06,1.2); o[...,0]=o[...,0]*(1-hairy)+np.clip(own*(.74 if name=='vbake' else .95)-1,6,62)*hairy
    lp=G(lips,1.6); lk=np.median(lab[lips>.8],0) if (lips>.8).any() else med; lt=np.array([50.,24.,14.]); lo=lt+(lab-lk)*[.75,.5,.5]
    if name=='bake':
        # the front photo is evenly lit, so nearly all of it can stay: only its broad light and the camera's extra colour go
        L=lab[...,0]-.78*(low[...,0]-med[0]); L=SK[0]+(L-med[0])*np.where(L>med[0],.55,.93); A=SK[1]+(lab[...,1]-low[...,1]+.35*(low[...,1]-med[1]))*.70; Bq=SK[2]+(lab[...,2]-low[...,2]+.22*(low[...,2]-med[2]))*.75
        hr=ss(24,46,med[0]-lab[...,0])*(1-lips); A=A*(1-.45*hr)+4.*.45*hr; Bq=Bq*(1-.55*hr)+6.*.55*hr; L=L-4*hr
        n=np.stack([L,A,Bq],-1); nost=g2(.165,.7365,.075,.0065); n[...,0]=n[...,0]*(1-nost)+np.maximum(n[...,0],27+14*(1-nost))*nost; n[...,1]+=3.5*nost; n[...,2]+=2*nost
        # sockets and the skin round the eyes: calmer than the studio light made them
        so=ss(.33,.12,np.hypot((th-.44)/1.0,(Zz-.784)/.105))*(1-ss(20,40,med[0]-lab[...,0])*ss(.797,.803,Zz)); n[...,1]=n[...,1]*(1-.55*so)+(SK[1]+1.)*.55*so; n[...,2]=n[...,2]*(1-.3*so)+SK[2]*.3*so; n[...,0]+=np.clip(SK[0]-n[...,0],0,40)*.74*so
        ns=np.clip(g2(.0,.738,.30,.012)-nost,0,1); n[...,0]+=np.clip(SK[0]-n[...,0],0,30)*.50*ns; n[...,1]-=2.5*ns
        lq=G(lips,2.0)[...,None]; n=n*(1-lq)+(n*[1.,.76,.68]+[-.5,4.6,2.6])*lq
        n=n+(T-SK)*[.5,.9,.6]; n=n*(1-eye[...,None])+np.array([44,16,15.])*eye[...,None]
        q=cv2.erode(cv2.morphologyEx(k8,cv2.MORPH_CLOSE,np.ones((9,9))),np.ones((9,9))); return n,G(q,5)*q,hairy
    # brows no heavier than his, and the lip under the nose in shade, not ink
    al=np.clip(1-o[...,0]/T[...,0],0,1); br=ss(.788,.795,Zz)*ss(.826,.818,Zz)*ss(.80,.72,th); un=ss(.698,.708,Zz)*ss(.742,.732,Zz)*ss(.30,.20,th)
    a2=al*(1-br)+np.clip(al**1.7*.90,0,1)*br; a2=a2*(1-un*(.50 if name=='sbake' else .52)); f_=(1-a2)/np.maximum(1-al,.05); o[...,0]*=f_; o[...,1:]=o[...,1:]*(1-(br+un).clip(0,1)[...,None])+(T[...,1:]*(1-a2[...,None]*.8))*(br+un).clip(0,1)[...,None]
    if name=='sbake':      # teeth and shine that the lip outline caught
        bad=((lips>.3)&((lab[...,0]>lk[0]+13)|(lab[...,1]<lk[1]*.45))).astype(np.uint8); bad=cv2.dilate(bad,np.ones((5,5))); lo=tolab(cv2.inpaint(tobgr(lo).astype(np.uint8),bad,5,cv2.INPAINT_TELEA))
    
    o=o*(1-lp[...,None])+lo*lp[...,None]
    o=o*(1-eye[...,None])+np.array([46,15,15.])*eye[...,None]
    q=cv2.erode(cv2.morphologyEx(k8,cv2.MORPH_CLOSE,np.ones((9,9))),np.ones((9,9))); return o,G(q,5)*q,hairy
def main():
    LN,LS=np.load('photo/lm.npy')[:,:2],np.load('photo/slm.npy')[:,:2]
    front,wf,_=even('bake',LN); eye0=EYE['bake']*(th<.8); lips0=EYE['lipsbake']; smile,ws=front,wf; side,wd,hs=even('vbake',None)
    # short hair where no photo looks: the fade round the back and the beard under the jaw
    down=strokes(np.pi/2,8); lean=np.where(xx>511,strokes(np.pi*.62,7),strokes(np.pi*.38,7)); sweep=np.where(xx>511,strokes(np.pi*.80,9),strokes(np.pi*.20,9))
    line=np.interp(th,[0,.2,.45,.8,1.,1.15,1.35,1.6,1.8,2.1,2.4,2.8,3.2],[.848,.846,.838,.822,.806,.795,.788,.780,.768,.740,.716,.698,.694]); wid=np.interp(th,[0,.5,1.1,1.5,2.2,2.7,3.2],[.006,.008,.014,.016,.026,.038,.040])
    line=line+(.0022*np.sin(u*2*np.pi*9+1.)+.0016*np.sin(u*2*np.pi*23+.4)+.0012*np.sin(u*2*np.pi*41))*ss(1.05,.8,th)
    f=ss(-.05,1.,(Zz-line)/wid+.10*down*ss(.8,1.2,th))**.8; f=np.clip(f*(1+.22*down*(1-f)),0,1)
    f=f*(1-.28*ss(1.0,.8,th)*ss(line+.030,line+.012,Zz))
    back=T*(1-f[...,None])+HAIR*[1.25,1,1]*f[...,None]; back[...,0]+=2.2*np.clip(sweep,-1.5,2.5)*f
    up=np.interp(th,[0,.22,.34,.5,.79,1.05,1.32,1.5],[.683,.684,.692,.712,.734,.752,.775,.790]); low=np.interp(th,[0,.5,.9,1.2,1.45,1.7],[.668,.671,.682,.702,.728,.760])
    b=ss(-.010,.022,up-Zz+.0035*lean)*ss(-.006,.007,Zz-low+.002*lean)*ss(1.62,1.44,th)*(1-ss(1.27,1.42,th)*ss(.722,.735,Zz)); b=np.maximum(b,.92*ss(-.006,.010,np.interp(th,[0,.3,.5,.7,.9],[.676,.679,.692,.712,.728])-Zz+.003*lean)*ss(-.006,.007,Zz-low+.002*lean)*ss(1.,.85,th)); dens=np.clip(b*(.62+.22*lean),0,.92); beard=T*(1-dens[...,None])+np.array([20.,4.5,6.])*dens[...,None]
    # sideburn: joins the two in front of the ear
    base=np.where((Zz>line)[...,None],back,beard)
    col=ss(1.02,1.16,th+.010*down)*ss(1.42,1.26,th)*ss(.725,.745,Zz)*ss(.835,.815,Zz); sd=np.interp(Zz,[.72,.74,.765,.79,.81,.83],[.74,.64,.56,.58,.68,.74]); sb=np.clip(col*(sd+.24*down),0,.90); beard=beard*(1-sb[...,None])+np.array([19.,4.2,5.5])*sb[...,None]
    base=back*f[...,None]+beard*(1-f[...,None])
    base[...,0]+=.9*noise(1.1)*(1-f)*(1-b)+.6*noise(3)
    WD=np.clip(G(cv2.erode((wd>.5).astype(np.uint8),np.ones((21,21))),11),0,1)
    def lay(face,wt,cut0,cut1):
        a=(WD*ss(.50,.82,th)*ss(1.30,1.05,th)*ss(.876,.862,Zz)*(1-.45*ss(.95,1.05,th)*ss(.80,.79,Zz)))[...,None]; o=base*(1-a)+side*a
        c=(wt*ss(cut1,cut0,th+.16*ss(.725,.700,Zz))*ss(.668,.682,Zz)*ss(.876,.862,Zz))[...,None]; o=o*(1-c)+face*c
        crown=ss(.846,.862,Zz)[...,None]*ss(1.3,.9,th)[...,None]; return o*(1-crown)+back*crown
    stub=g2(0,.672,.55,.020)*.75+g2(0,.712,.42,.007)*.6; T0=T.copy(); shadow=np.clip(stub*(1+.5*lean),0,1.2)[...,None]
    A,B=lay(front,wf,.56,.80),lay(smile,ws,.56,.80)
    A,B=[o+shadow*np.array([-6.5,-2.2,-4.5])*np.clip((o[...,:1]-30)/30,0,1) for o in(A,B)]      # shaved stubble, a cool shade under the skin
    sl=ss(.62,.78,th)[...,None]; B=B*(1-sl)+A*sl       # the sides never change with the smile
    lid=[]
    yy_=yy+(.0034/(Z1-Z0)*N)*ss(.44,.14,th)*ss(.782,.795,Zz)*ss(.836,.824,Zz); A=cv2.remap(A.astype(np.float32),xx.astype(np.float32),yy_.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    # brows: one straight soft-ended band each, drawn hair by hair, and clean skin in the socket below
    bt=np.interp(th,[.10,.17,.30,.42,.55,.66],[.8012,.8020,.8030,.8034,.8022,.7990]); bb=np.interp(th,[.10,.17,.30,.42,.55,.66],[.7942,.7928,.7936,.7953,.7966,.7966])
    hs_=np.where(xx>511,strokes(np.pi*.20,8),strokes(np.pi*.80,8)); up_=strokes(np.pi/2,6); hs=np.where(th<.24,.5*hs_+.6*up_,hs_)
    M=ss(-.0012,.0016,bt-Zz+.0010*hs)*ss(-.0012,.0014,Zz-bb+.0008*hs)*ss(.10,.235,th+.03*hs)*ss(.72,.60,th+.015*hs)
    free=np.clip(ss(.20,.10,np.abs(th-.30)/1.6)*ss(.775,.783,Zz)*ss(.8125,.8095,Zz)*ss(.62,.50,th)*(1-G(M,1.2)),0,1)*(1-G(eye0,2.)); A[...,0]+=np.clip(SK[0]-3-A[...,0],0,60)*.64*free; A[...,1]+=(SK[1]+1.2-A[...,1])*.55*free; A[...,2]+=(SK[2]+.5-A[...,2])*.55*free
    Mb=np.clip(M*(.82+.17*hs)*(.80+.20*ss(.12,.26,th)),0,.95)[...,None]; A=A*(1-Mb)+np.array([18.,4.,6.])*Mb
    # the beard as fine stubble: how dark it was becomes how many short hairs there are, thin high on the cheek and fuller along the jaw
    fz=strokes(np.pi/2,3)*.6+noise(.8)*.5; top_=np.interp(th,[.40,.55,.79,1.05,1.32],[.690,.708,.728,.748,.772]); zone=ss(.36+.42*ss(.760,.785,Zz),.52+.42*ss(.760,.785,Zz),th)*ss(1.50,1.36,th)*ss(.655,.668,Zz)*ss(.826,.808,Zz)
    # near black and close: full along the jaw, the sideburn and under the chin, thinning to a soft edge on the cheek
    dn=G(np.clip((SK[0]-4-A[...,0])/42.,0,1),3.2); zone=zone*ss(.05,.17,G(dn,5)); zc=np.clip(G(zone,14)*1.35*ss(.02,.10,G(dn,9)),0,1)[...,None]; Lw=np.stack([G(A[...,c_].astype(np.float32),26) for c_ in range(3)],-1); tone=np.stack([np.maximum(Lw[...,0],SK[0]-2.5),np.minimum(Lw[...,1],SK[1]+2)*.5+SK[1]*.5,Lw[...,2]*.3+SK[2]*.7],-1); tone[...,0]+=.9*noise(1.1)+.7*noise(4); A=A*(1-zc)+tone*zc
    edge_=np.interp(th,[.30,.42,.55,.70,.85,.97,1.10],[.690,.694,.703,.717,.735,.758,.800])+.0022*fz; under=np.interp(th,[0,.3,.5,.9,1.2,1.38,1.5],[.658,.660,.664,.684,.704,.728,.745])
    jaw=ss(.004,-.026,Zz-edge_)**1.15*ss(.16,.34,th+.03*lean)*ss(1.47,1.36,th+.02*lean)*ss(-.004,.008,Zz-under+.002*lean)
    strap=ss(.6945,.6785,Zz+.0026*fz-.010*(th/.5)**2)*ss(.62,.45,th)*ss(-.004,.008,Zz-under+.002*lean); light=.26*ss(.700,.690,Zz)*ss(.5,.3,th)*ss(-.004,.006,Zz-under)
    dn=np.clip(np.maximum(np.maximum(jaw*(.74-.12*ss(.735,.79,Zz)),strap*.76),light),0,.95); hair_=np.clip(dn*(.98+.42*fz*(1.25-dn)),0,.95)[...,None]
    A=A*(1-hair_)+np.array([13.,2.6,3.2])*hair_
    # the sideburn runs from the hair down into the beard, thinning on its front edge
    sf=np.interp(Zz,[.745,.765,.79,.81,.83],[1.00,1.01,1.00,.97,.90]); sbn=ss(-.09,.08,th-sf+.04*lean)*ss(1.46+.18*ss(.785,.795,Zz),1.38+.16*ss(.785,.795,Zz),th)*ss(.735,.765,Zz)*ss(.850,.835,Zz); sbn=np.clip(sbn*(np.interp(Zz,[.74,.77,.80,.82],[.58,.62,.76,.90])+.26*fz),0,.93)[...,None]; A=A*(1-sbn)+np.array([12.,2.4,3.])*sbn
    mh_=strokes(np.pi*.5,3)*.8+strokes(np.pi*.42,4)*.5; mu=np.interp(th,[0,.10,.25,.40,.50],[.7272,.7276,.7238,.7140,.7060]); ml=np.interp(th,[0,.05,.12,.25,.40,.50],[.7185,.7192,.7205,.7158,.7075,.700])
    ms=ss(-.0022,.0022,mu-Zz+.0014*mh_)*ss(-.0012,.0020,Zz-ml+.0008*mh_)*ss(.50,.36,th); ms=np.clip(ms*(.72-.14*np.exp(-(th/.05)**2)+.17*mh_)*(1-.22*ss(.28,.46,th)),0,.93)[...,None]; A=A*(1-ms)+np.array([13.,3.,3.8])*ms
    # lashes: a dark soft edge along the upper lid, which draws the eye when open and closes it with a line when he blinks
    edge=np.minimum(428.4+8.8*((xx-430.)/33.)**2,428.4+8.8*((xx-593.)/34.)**2); near=ss(1.12,.98,np.minimum(np.abs(xx-430.)/33.,np.abs(xx-593.)/34.))*ss(446,442,yy)
    lid_=G(np.clip(eye0*1.6,0,1),1.)*ss(.5,-.5,yy-edge); lid_=lid_[...,None]; A=A*(1-lid_)+(SK+[-3.5,1.8,.3])*lid_
    lash=near*ss(-1.9,-.5,yy-edge+.3*up_)*ss(9.,4.,yy-edge); lash=np.clip(lash*(.80+.08*up_),0,.86)[...,None]; A=A*(1-lash)+np.array([14.,4.,5.])*lash
    red=np.clip(A[...,1]-(SK[1]+4),0,40)*g2(.0,.738,.42,.020)*(1-G(lips0,1)); A[...,1]-=red*.7; A[...,2]-=red*.25; A[...,0]+=red*.35
    sp=np.exp(-(th/.105)**4-((Zz-.6965)/.0052)**4)*(.62+.22*mh_); sp=np.clip(sp,0,.88)[...,None]; A=A*(1-sp)+np.array([14.,3.,4.])*sp
    # the moustache runs thinly down to the beard
    mt=np.exp(-((th-np.interp(Zz,[.678,.690,.702,.712],[.60,.53,.455,.43]))/.078)**2)*ss(.674,.682,Zz)*ss(.717,.704,Zz)*(.40+.26*lean+.20*fz); mt=np.clip(mt,0,.86)[...,None]; A=A*(1-mt)+np.array([14.,3.,4.])*mt
    for o,n,ao in((A,'head_tex','ao0'),):
        v=np.clip(np.load(ao+'.npy')/.93,0,1); v=np.maximum(v,.9*ss(.70,.80,th)*ss(1.35,1.2,th)*ss(.745,.735,Zz)); v=v**.55; so_=ss(.36,.10,np.hypot((th-.30)/1.0,(Zz-.785)/.10)); v=v+(1-v)*.45*so_; v=v+(1-v)*.75*np.maximum(f,ss(.838,.85,Zz)*(th<.9)); o[...,0]*=v; o[...,1]*=.55+.45*v+.35*(1-v); o[...,2]*=.6+.4*v+.2*(1-v)
        out=tobgr(o); skin=tobgr(T); s0=skin[700,500]
        e=cv2.imread('photo/raw.png',cv2.IMREAD_UNCHANGED)[490:716,762:855].astype(np.float32); a=e[...,3]/255.; a[:,-6:]=0; el=tolab(e[...,:3]); ok=cv2.erode((a>.98).astype(np.uint8),np.ones((5,5))); m0=np.median(el[ok>0],0)
        t=np.array([64.,19.,19.]); el=t+(el-m0)*[.55,.35,.35]; ec=cv2.inpaint(tobgr(el).astype(np.uint8),1-ok,5,cv2.INPAINT_TELEA); ec=cv2.resize(ec,(76,140),interpolation=cv2.INTER_AREA)
        out[866:1024,8:132]=tobgr(np.ones((158,124,3))*(SK+[-.5,.8,0])); out[878:1018,20:96]=ec; out[878:930,98:128]=tobgr(np.ones((52,30,3))*(SK+[-6,2.5,0]))
        out[872:1008,134:368]=(20,16,24); out[945:975,98:128]=(26,20,34)
        # the light on the edge of his upper lip belongs to the photo, not to the hairs over it; one nostril mirrors the other
        y1,x1=np.mgrid[0:1024,0:1024]; k=np.exp(-((x1-531)/15.)**2-((y1-586)/13.)**2)[...,None]; k=np.clip(k*1.5,0,1)*(y1<604)[...,None]; out=out*(1-k)+out[:,::-1]*k
        k=(np.clip(1-np.abs(x1-511.)/50,0,1)**.5*np.clip((y1-612)/6.,0,1)*np.clip((640-y1)/8.,0,1))[...,None]; lum=(out@np.array([.114,.587,.299]))[...,None]; red=np.clip((out[...,2:3]-out[...,1:2]-34)/22,0,1); hairc=np.array([.60,.88,1.18])*np.minimum(lum*.62,74); out=out*(1-k*(1-red))+hairc*k*(1-red)
        # the two mouth corners match: same tone left and right, and no painted hook beside them
        k=(ss(150,95,np.abs(x1-511.5))*ss(592,612,y1)*ss(742,715,y1))[...,None]; mi=out[:,::-1]; low=lambda z:np.stack([G(z[...,c_].astype(np.float32),2.2) for c_ in range(3)],-1); lo_=low(out); out=out+((low(mi)+lo_)/2-lo_)*k
        hk=np.exp(-((np.abs(x1-511.5)-74)/9.)**2-((y1-664)/11.)**2)[...,None]*.62; out=out*(1-hk)+tobgr(np.ones((1,1,3))*(SK+[-5,1.5,0]))*hk
        cv2.imwrite(n+'.png',np.clip(out,0,255).astype(np.uint8))
    np.save('skin.npy',tobgr(np.ones((1,1,3))*SK)[0,0]); np.save('skin_lin.npy',lin(tobgr(np.ones((1,1,3))*SK)[0,0][::-1])); print('skin linear rgb',np.load('skin_lin.npy'))
    # relief for the page: pores, creases, hair direction; roughness in blue
    pore=noise(.9)*.5+noise(1.8)*.5; La=[tolab(cv2.imread(n+'.png'))[...,0] for n in('head_tex','head_tex')]
    def relief(L): 
        h=G(L,1.1)-G(L,7); h=np.clip(h,-14,6)*.055; h=h+pore*.085*(1-f)+(.55*down*f+.35*lean*b); gx=cv2.Sobel(h.astype(np.float32),-1,1,0)/8; gy=cv2.Sobel(h.astype(np.float32),-1,0,1)/8; return np.stack([-gx,gy],-1)*1.6
    r=(relief(La[0])+relief(La[1]))/2; r=np.clip(r,-.55,.55)
    oil=.9*g2(0,.752,.13,.022)+.8*g2(0,.825,.55,.014)+.35*g2(.55,.757,.2,.012); ro=.60-.14*oil+.20*np.maximum(f,b*.8)+.02*noise(4); img=np.stack([ro,r[...,1]*.5+.5,r[...,0]*.5+.5],-1); 
    img[866:]= (.6,.5,.5); cv2.imwrite('skin_n.png',np.clip(img*255,0,255).astype(np.uint8))
main()
