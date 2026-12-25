"""Loose strands over the bust's hair. Which way they lie is read from the hairs in the bust's own picture; plus short single hairs along the hairline and the jaw."""
import bpy, numpy as np, math, cv2, scan
from mathutils import Vector, noise as mn
from wrap import S,vnormals
from scipy.spatial import cKDTree
FR=.0123; BD=.0321
G=lambda m,s:cv2.GaussianBlur(np.asarray(m,np.float32),(0,0),s)
def flow():
    """for each point of the hair: the line its strands follow, in space"""
    z=np.load('pbake.npz'); im=z['im'].astype(np.float32); m=z['m']; pos=z['pos']; L=im@np.array([.114,.587,.299],np.float32); L=np.where(m,L,0); e=cv2.erode(m.astype(np.uint8),np.ones((9,9)))>0; h=L-G(L,5); gx=cv2.Sobel(h,cv2.CV_32F,1,0)*e; gy=cv2.Sobel(h,cv2.CV_32F,0,1)*e; s=11; a,b,c=G(gx*gx,s),G(gy*gy,s),G(gx*gy,s)
    th=.5*np.arctan2(2*c,a-b)+np.pi/2; co=np.hypot(a-b,2*c)/(a+b+1e-6); px=np.stack([cv2.Sobel(pos[...,k],cv2.CV_32F,1,0) for k in range(3)],-1); py=np.stack([cv2.Sobel(pos[...,k],cv2.CV_32F,0,1) for k in range(3)],-1); t=px*np.cos(th)[...,None]+py*np.sin(th)[...,None]; t/=np.linalg.norm(t,axis=-1,keepdims=True)+1e-9
    ys,xs=np.where(e); k=np.arange(0,len(ys),37); return pos[ys[k],xs[k]],t[ys[k],xs[k]],co[ys[k],xs[k]],L[ys[k],xs[k]]
def main(nl=1500,seed=3):
    rng=np.random.default_rng(seed); q=np.load('piece.npz'); V,F=q['V'],q['F']; N=vnormals(V,F); bv=scan.tree(V,F); p0=np.load('piece0.npz'); hp,hh=p0['P'],p0['h']; notH=cKDTree(hp[~hh]); FP,FT_,FC,FL=flow(); fk=cKDTree(FP); crown=np.array([-.004,.035,.90])
    def guess(x):
        """roughly how a side-swept cut falls, only to tell a strand's root from its tip"""
        front=S(-.045,-.088,x[1]); st=S(.035,.065,abs(x[0]))*(1-S(.875,.895,x[2])); bk=S(.0,.05,x[1]); g=(np.array([.75,.60,.10])*(1-front)+np.array([.85,.35,.45])*front)*(1-st)+np.array([.02*np.sign(x[0]),.55,-.62])*st; return g*(1-bk)+np.array([.10*np.sign(x[0]),.18,-1.])*bk
    def along(x,prev=None):
        d,i=fk.query(x,k=14); w=FC[i]*np.exp(-(d/.006)**2)+1e-6; r=prev if prev is not None else guess(x); t=FT_[i]; t=t*np.where(t@r<0,-1,1)[:,None]; g=(t*w[:,None]).sum(0); g/=np.linalg.norm(g)+1e-9; conf=min(1,w.sum()/2.); r=r/np.linalg.norm(r); return g*(.35+.6*conf)+r*(.65-.6*conf)
    tri=F; c=V[tri].mean(1); deep=notH.query(c)[0]; ar=np.linalg.norm(np.cross(V[tri[:,1]]-V[tri[:,0]],V[tri[:,2]]-V[tri[:,0]]),axis=1); pr=ar*(deep>.004)*(1+1.0*S(.875,.90,c[:,2])+1.6*S(-.055,-.085,c[:,1])); pr/=pr.sum()
    P=[];FF=[];C=[];UV=[]; roots=np.zeros((0,3)); slot=0; tries=0; made=0
    e_=np.load('wrap.npz')['Q'][sorted(__import__('pickle').load(open('H0.pkl','rb'))['ears'])]; eart=cKDTree(e_)
    while made<nl and tries<nl*40:
        tries+=1; k=rng.choice(len(tri),p=pr); a,b=rng.random(2); 
        if a+b>1:a,b=1-a,1-b
        x=(1-a-b)*V[tri[k,0]]+a*V[tri[k,1]]+b*V[tri[k,2]]; dp=notH.query(x)[0]
        if x[1]<-.05 and dp<.0065: continue
        if len(roots) and np.min(np.linalg.norm(roots-x,axis=1))<.0031: continue
        full=S(.004,.022,dp); L=(.010+.017*full)*(.7+.6*rng.random()); R=(.0010+.0017*full)*(.7+.6*rng.random()); H_=(.0004+.0021*rng.random()**1.6)*full+.0004; seg=6; pts=[]; pos=x; g=None; ok=True; bend=(rng.random()-.5)*.9
        for i in range(seg+1):
            h=bv.find_nearest(Vector(pos)); hp_,nn=np.array(h[0]),np.array(h[1]); nn=nn if nn@(hp_-np.array([0,-.01,.80]))>0 else -nn; g=along(hp_,g); g=g-nn*(g@nn); g/=np.linalg.norm(g)+1e-9; u=i/seg
            if i>1 and notH.query(hp_)[0]<(.0035 if hp_[1]<-.045 else .0015): ok=False; break
            if hp_[1]<-.045 and FL[fk.query(hp_)[1]]>58: ok=False; break # on the skin of the forehead
            if i and (nn@pn<.72 or np.linalg.norm(hp_-ph)>1.5*L/seg): ok=False; break # it would leave the hair at a sharp corner
            pn,ph=nn,hp_
            sd=np.cross(nn,g); pts.append((hp_+nn*(-.0010*(1-u)**6+.0005+H_*math.sin(math.pi*min(1,.08+.86*u))),g,nn)); g2=g*math.cos(bend/seg)+sd*math.sin(bend/seg); pos=hp_+g2*L/seg; g=g2
        if not ok or len(pts)<seg+1: continue
        roots=np.vstack([roots,x]); made+=1; slot=slot%63+1; base=len(P); i_=fk.query(x)[1]; sh=np.clip(.30+(FL[i_]-38)/70+(rng.random()-.5)*.35,0,1); roll=(rng.random()-.5)*.6
        for i,(pp,g,nn) in enumerate(pts):
            u=i/seg; r=R*(.55+.45*min(1,u*3))*(1-.45*u**3); sd=np.cross(g,nn); sd/=np.linalg.norm(sd)+1e-9
            for c0,sx in enumerate((-1,0,1)): P.append(pp+sd*sx*r+nn*((-.0003-r*.14 if sx else .0002)+sx*r*roll*.3)); C.append((sh,.45,.62)); UV.append(((slot+.02+.48*c0)/64,.02+.96*u))
            if i<seg:
                a0=base+i*3
                for k_ in(0,1): FF.append([a0+k_,a0+k_+1,a0+k_+4,a0+k_+3])
    print('locks',made,'of',tries)
    # hairline: fine single hairs grow out of the skin into the hair, so its edge is hair and not a line
    hs=np.load('newhead.npz'); HV,HF=hs['V'],hs['F']; HT=np.concatenate([HF[:,[0,1,2]],HF[:,[0,2,3]]]); bh=scan.tree(HV,HT); allh=cKDTree(hp[hh]); cand=hp[(notH.query(hp)[0]<.004)&hh]; made=0
    A0=len(P)
    while made<0:
        x=cand[rng.integers(len(cand))]+rng.normal(size=3)*.0022
        if eart.query(x)[0]<.009 or x[1]>-.045 or x[2]<.785: continue
        h1=bv.find_nearest(Vector(x)); h2=bh.find_nearest(Vector(x)); h=min((h1,h2),key=lambda t:t[3]); x=np.array(h[0]); nn=np.array(h[1]); nn=nn if nn@(x-np.array([0,-.01,.80]))>0 else -nn; made+=1
        g=along(x)+rng.normal(size=3)*.22; g-=nn*(g@nn); g/=np.linalg.norm(g)+1e-9; s=np.cross(nn,g); L=.0045+.004*rng.random(); R=.00012+.00008*rng.random(); base=len(P); sh=rng.random()
        for u,rw in((0,.25),(.5,1.)):
            for m_ in(-1,1): P.append(x+g*L*u+nn*(.0001+.0007*u)+s*R*rw*m_); C.append((sh,.4,FR)); UV.append((0,0))
        P.append(x+g*L+nn*.0006); C.append((sh,.5,FR)); UV.append((0,0)); FF.append([base+1,base,base+2,base+3]); FF.append([base+3,base+2,base+4])
    # the beard's own short hairs along the jaw and chin, where the picture is dark and the face does not move much
    g_=np.load('groomed.npz'); m=g_['m']&(g_['dark']>.6); pos=g_['pos']; ax=np.abs(pos[...,0]); m&=(pos[...,2]<.775)&(pos[...,1]<-.035)&(pos[...,2]>.672)&~((ax<.034)&(pos[...,2]>.700)); ys,xs=np.where(m); smv=cKDTree(HV); mvd=np.linalg.norm(hs['smile'],axis=1); made=0; hn=vnormals(HV,HT)
    while made<3200:
        i=rng.integers(len(ys)); x=pos[ys[i],xs[i]].astype(float); h=bh.find_nearest(Vector(x)); x=np.array(h[0]); 
        if mvd[smv.query(x)[1]]>.0009 and rng.random()<.97: made+=.02; continue
        nn=np.array(h[1]); nn=nn if nn@(x-np.array([0,-.03,.74]))>0 else -nn; g=np.array([.10*np.sign(x[0]),-.25,-1.])+rng.normal(size=3)*.38; g-=nn*(g@nn); g/=np.linalg.norm(g)+1e-9; s=np.cross(nn,g); L=.0028+.0030*rng.random(); R=.00016+.00010*rng.random(); base=len(P); made+=1
        for m_ in(-1,1): P.append(x-nn*.0002+s*R*m_); C.append((.1,.4,BD)); UV.append((0,0))
        P.append(x+g*L*.86+nn*L*(.26+.30*rng.random())); C.append((.1,.5,BD)); UV.append((0,0)); FF.append([base+1,base,base+2])
    dark=np.array([.0125,.0110,.0112]); hi=np.array([.082,.070,.068]); col=np.array([dark*max(.3,.8+.4*sh)+(hi-dark)*u*(.08+1.0*max(0,sh)**1.5) for sh,_,u in C]); u_=np.array([c[2] for c in C]); col[u_==FR]=dark*[7.,5.4,2.6]; col[u_==BD]=dark*[1.5,1.5,.9]
    out=np.empty(len(FF),object); out[:]=FF; np.savez('locks.npz',V=np.array(P),F=out,C=col,UV=np.array(UV)); print('verts',len(P),'faces',len(FF))
main()
