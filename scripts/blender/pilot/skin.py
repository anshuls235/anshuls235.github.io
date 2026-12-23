"""Even-lit skin, stubble and short hair for the head, from his photos: the light in each
photo is taken out, so the page can light him itself. Writes head_tex, smile_tex and skin_n."""
import bpy, numpy as np, cv2
from tex import N,srgb,lin,Z0,Z1
rng=np.random.default_rng(3); yy,xx=np.mgrid[0:N,0:N]; u=(xx+.5)/N; Zz=Z0+(1-(yy+.5)/N)*(Z1-Z0); th=np.abs(2*u-1)**(1/.8)*np.pi
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
G=lambda m,s:cv2.GaussianBlur(np.asarray(m,np.float32),(0,0),s)
def noise(s,ay=1.): n=cv2.GaussianBlur(rng.normal(size=(N,N)).astype(np.float32),(0,0),s,sigmaY=s*ay); return n/n.std()
def strokes(ang,L=9,w=1):
    k=np.zeros((25,25),np.float32); dx,dy=np.cos(ang)*L,np.sin(ang)*L; cv2.line(k,(int(round(12-dx)),int(round(12-dy))),(int(round(12+dx)),int(round(12+dy))),1,w,cv2.LINE_AA); k/=k.sum(); n=cv2.filter2D(rng.normal(size=(N,N)).astype(np.float32),-1,k); return n/n.std()
tolab=lambda rgb:cv2.cvtColor(np.asarray(np.clip(rgb,0,255)/255,np.float32),cv2.COLOR_BGR2LAB); tobgr=lambda l:np.clip(cv2.cvtColor(l.astype(np.float32),cv2.COLOR_LAB2BGR),0,1)*255
# his skin in even light: L*, a*, b*; a little redder on the cheeks, nose and ears, paler on the forehead
SK=np.array([66.5,12.6,18.2])
g2=lambda t0,z0,st,sz:np.exp(-((th-t0)/st)**2-((Zz-z0)/sz)**2)
T=np.ones((N,N,3))*SK; red=.9*g2(.62,.752,.30,.018)+.9*g2(0,.752,.16,.012)+.35*g2(0,.70,.3,.02); T[...,1]+=4.0*red; T[...,0]-=2.2*red; fore=ss(.80,.83,Zz)*ss(1.1,.6,th); T[...,0]+=1.8*fore; T[...,1]-=1.*fore
under=g2(.47,.770,.17,.007); T[...,0]-=4.5*under; T[...,1]+=.6*under; T[...,2]-=2.5*under
T[...,0]-=2.5*ss(.69,.66,Zz)      # the neck a shade deeper
shade=g2(0,.70,.75,.022); T[...,1]-=.6*shade
HAIR=np.array([9.,.8,-.6])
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
    eye=G(cv2.dilate(eye.astype(np.float32),np.ones((5,5))),1.5)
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
    if name=='sbake':      # teeth and shine that the lip outline caught
        bad=((lips>.3)&((lab[...,0]>lk[0]+13)|(lab[...,1]<lk[1]*.45))).astype(np.uint8); bad=cv2.dilate(bad,np.ones((5,5))); lo=tolab(cv2.inpaint(tobgr(lo).astype(np.uint8),bad,5,cv2.INPAINT_TELEA))
    
    o=o*(1-lp[...,None])+lo*lp[...,None]
    o=o*(1-eye[...,None])+np.array([46,15,15.])*eye[...,None]
    q=cv2.erode(cv2.morphologyEx(k8,cv2.MORPH_CLOSE,np.ones((9,9))),np.ones((9,9))); return o,G(q,5)*q,hairy
def main():
    LN,LS=np.load('photo/lm.npy')[:,:2],np.load('photo/slm.npy')[:,:2]
    front,wf,_=even('bake',LN); smile,ws,_=even('sbake',LS); side,wd,hs=even('vbake',None)
    # short hair where no photo looks: the fade round the back and the beard under the jaw
    down=strokes(np.pi/2,8); lean=np.where(xx>511,strokes(np.pi*.62,7),strokes(np.pi*.38,7)); sweep=np.where(xx>511,strokes(np.pi*.80,9),strokes(np.pi*.20,9))
    line=np.interp(th,[0,.2,.45,.8,1.12,1.25,1.42,1.6,2.0,2.25,2.6,3.2],[.848,.846,.838,.818,.788,.772,.768,.770,.762,.744,.724,.714]); wid=np.interp(th,[0,.5,1.1,1.5,2.2,2.7,3.2],[.006,.008,.034,.044,.048,.050,.050])
    f=ss(-.05,1.,(Zz-line)/wid+.10*down*ss(.8,1.2,th))**.8; f=np.clip(f*(1+.22*down*(1-f)),0,1)
    back=T*(1-f[...,None])+HAIR*[1.25,1,1]*f[...,None]; back[...,0]+=2.2*np.clip(sweep,-1.5,2.5)*f
    up=np.interp(th,[0,.22,.34,.5,.79,1.05,1.32,1.5],[.683,.684,.692,.712,.734,.752,.775,.790]); low=np.interp(th,[0,.5,.9,1.2,1.45,1.7],[.668,.671,.682,.702,.728,.760])
    b=ss(-.004,.016,up-Zz+.0025*lean)*ss(-.006,.007,Zz-low+.002*lean)*ss(1.62,1.44,th)*(1-ss(1.27,1.42,th)*ss(.722,.735,Zz)); dens=np.clip(b*(.66+.20*lean),0,.94); beard=T*(1-dens[...,None])+np.array([17.,2.,2.])*dens[...,None]
    # sideburn: joins the two in front of the ear
    base=np.where((Zz>line)[...,None],back,beard)
    sb=ss(1.08,1.17,th+.012*down)*ss(1.44,1.28,th)*ss(.742,.754,Zz)*ss(.822,.808,Zz)*(.58+.22*down); sb=np.clip(sb,0,.92); beard=beard*(1-sb[...,None])+np.array([15.,2.,2.])*sb[...,None]
    base=back*f[...,None]+beard*(1-f[...,None])
    base[...,0]+=.9*noise(1.1)*(1-f)*(1-b)+.6*noise(3)
    def lay(face,wt,cut0,cut1):
        a=(wd*ss(.52,.80,th)*ss(1.44,1.27,th)*ss(.876,.862,Zz))[...,None]; o=base*(1-a)+side*a
        c=(wt*ss(cut1,cut0,th)*ss(.668,.682,Zz)*ss(.876,.862,Zz))[...,None]; o=o*(1-c)+face*c
        crown=ss(.846,.862,Zz)[...,None]*ss(1.3,.9,th)[...,None]; return o*(1-crown)+back*crown
    stub=g2(0,.672,.55,.020)*.75+g2(0,.712,.42,.007)*.6; T0=T.copy(); shadow=np.clip(stub*(1+.5*lean),0,1.2)[...,None]
    A,B=lay(front,wf,.56,.80),lay(smile,ws,.56,.80)
    A,B=[o+shadow*np.array([-6.5,-2.2,-4.5])*np.clip((o[...,:1]-30)/30,0,1) for o in(A,B)]      # shaved stubble, a cool shade under the skin
    sl=ss(.62,.78,th)[...,None]; B=B*(1-sl)+A*sl       # the sides never change with the smile
    lid=[]
    for o,n,ao in((A,'head_tex','ao0'),(B,'smile_tex','ao1')):
        v=np.clip(np.load(ao+'.npy')/.93,0,1); v=np.maximum(v,.9*ss(.70,.80,th)*ss(1.35,1.2,th)*ss(.745,.735,Zz)); v=v**.62; v=v+(1-v)*.75*np.maximum(f,ss(.838,.85,Zz)*(th<.9)); o[...,0]*=v; o[...,1]*=.55+.45*v+.35*(1-v); o[...,2]*=.6+.4*v+.2*(1-v)
        out=tobgr(o); skin=tobgr(T); s0=skin[700,500]
        e=cv2.imread('photo/raw.png',cv2.IMREAD_UNCHANGED)[490:716,762:855].astype(np.float32); a=e[...,3]/255.; a[:,-6:]=0; el=tolab(e[...,:3]); ok=cv2.erode((a>.98).astype(np.uint8),np.ones((5,5))); m0=np.median(el[ok>0],0)
        t=np.array([64.,19.,19.]); el=t+(el-m0)*[.55,.35,.35]; ec=cv2.inpaint(tobgr(el).astype(np.uint8),1-ok,5,cv2.INPAINT_TELEA); ec=cv2.resize(ec,(76,140),interpolation=cv2.INTER_AREA)
        out[866:1024,8:132]=tobgr(np.ones((158,124,3))*(SK+[-.5,.8,0])); out[878:1018,20:96]=ec; out[878:930,98:128]=tobgr(np.ones((52,30,3))*(SK+[-6,2.5,0]))
        out[872:1008,134:368]=(20,16,24); out[880:1000,140:360]=cv2.imread('teeth.png'); out[945:975,98:128]=(26,20,34)
        cv2.imwrite(n+'.png',np.clip(out,0,255).astype(np.uint8))
    np.save('skin.npy',tobgr(np.ones((1,1,3))*SK)[0,0]); np.save('skin_lin.npy',lin(tobgr(np.ones((1,1,3))*SK)[0,0][::-1])); print('skin linear rgb',np.load('skin_lin.npy'))
    # relief for the page: pores, creases, hair direction; roughness in blue
    pore=noise(.9)*.5+noise(1.8)*.5; La=[tolab(cv2.imread(n+'.png'))[...,0] for n in('head_tex','smile_tex')]
    def relief(L): 
        h=G(L,1.1)-G(L,7); h=np.clip(h,-14,6)*.055; h=h+pore*.085*(1-f)+(.55*down*f+.35*lean*b); gx=cv2.Sobel(h.astype(np.float32),-1,1,0)/8; gy=cv2.Sobel(h.astype(np.float32),-1,0,1)/8; return np.stack([-gx,gy],-1)*1.6
    r=(relief(La[0])+relief(La[1]))/2; r=np.clip(r,-.55,.55)
    oil=.9*g2(0,.752,.13,.022)+.8*g2(0,.825,.55,.014)+.35*g2(.55,.757,.2,.012); ro=.60-.14*oil+.20*np.maximum(f,b*.8)+.02*noise(4); img=np.stack([ro,r[...,1]*.5+.5,r[...,0]*.5+.5],-1); 
    img[866:]= (.6,.5,.5); cv2.imwrite('skin_n.png',np.clip(img*255,0,255).astype(np.uint8))
main()
