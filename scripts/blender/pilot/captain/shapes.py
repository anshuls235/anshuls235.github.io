"""The captain's face shapes, sculpted by rule on his own surface: every move is a few millimetres of slide along the skin, turned about the eyeball for the lids. Also the picture of the creases they press into it."""
from where import OUT
import sys
import numpy as np, cv2
from eyefit import balls
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
bell=lambda d:np.exp(-.5*d*d)
mm=lambda *a:np.array(a)/1000
def build():
    import smile as his; z=his.cut(np.load('skinmesh2.npz')); V,N,T,M=z['V'],z['N'],z['T'],z['M']; x,y,f=V.T; ax=np.abs(x); sx=np.sign(x); E=balls()
    front=S(.045,.065,f); smile,bL,bR=M; out={}
    def slide(d,push=0):       # keep to the surface, then the little swelling where skin gathers
        d=d*front[:,None]; return d-(d*N).sum(1,keepdims=True)*N*.85+N*np.broadcast_to(push,(len(d),))[:,None]
    def turn(k,ang):           # turn points about the ear-to-ear line through eyeball k by ang radians, up positive
        c=E[k][0]; q=V-c; ca,sa=np.cos(ang),np.sin(ang); o=q.copy(); o[:,1]=q[:,1]*ca+q[:,2]*sa; o[:,2]=q[:,2]*ca-q[:,1]*sa; return o-q
    lid={}
    for k,b in((0,bL),(1,bR)):
        dy=b[:,1]; u=np.clip(-dy/max(-dy.min(),1e-9),0,1); lo=np.clip(dy/max(dy.max(),1e-9),0,1) if dy.max()>2e-4 else np.zeros_like(dy)
        c,r=E[k]; ex=(x-c[0])*1000; below=S(-.0030,-.0052,y-c[1])*S(-.0175,-.0085,y-c[1])*S(15,9,np.abs(ex))*front; lid[k]=(u,np.maximum(lo,below),ex)
        print('eye',k,'lid goes down',dy.min()*1000,'up',dy.max()*1000)
    # at rest his lids sit as in his newest photo: a millimetre and a half over the top of the iris
    rest=np.zeros_like(V)
    for k in(0,1): u,lo,ex=lid[k]; rest+=turn(k,u*np.radians(OPEN_UP))+turn(k,-lo*np.radians(OPEN_DN))
    up_=bell((ax-.0215)/.0085)*bell((y+.0300)/.0080); li_=S(.036,.030,ax)*front; rest[:,1]+=li_*.0007*(-z['lip']*bell(z['lipd']/1.2)); rest+=np.stack([sx*up_*.0003,up_*.0011,0*x],1)*front[:,None]      # his mouth runs level at rest in his newest photo
    for n,b,k in(('blinkL',bL,0),('blinkR',bR,1)):
        near=np.linalg.norm(V-E[k][0],axis=1)<.045; out[n]=b-rest*near[:,None]*(lid[k][0]>0)[:,None]
    # his mouth is a touch narrower and thinner than the first captain's; a throat with a little apple in it
    X,Y=ax*1000,y*1000; LY=-30.9; v=Y-LY; mo=S(1.45,.9,np.hypot(X/27,v/15))*front; rest+=np.stack([-x*.065*mo,-v/1000*.07*mo,0*x],1)
    rest+=np.stack([0*x,0*x,.0024*bell(x/.0075)*bell((y+.101)/.0085)*(f>.02)],1)
    low=S(-.106,-.117,y)*(f>.0); rest+=np.stack([0*x,-.011*low,-.0015*low],1)      # the throat runs on under his shirt
    # his nose, as the front photo has it: a round tip that hangs a little below the wings, wings that swell beside a groove, and sides that slope in place of standing straight
    q=np.abs(x*1000-.8); Y=y*1000; F=f*1000; on=S(95,101,F)*S(30,20,q)*S(-9.5,-6.,Y); tip=bell(q/7.2)*bell((Y+2.5)/4.4)*S(108,116,F); c_=np.array([(6.,14.),(9.4,9.5),(11.8,4.5),(12.2,0.),(10.6,-4.)]); t_=np.linspace(0,4,60); c_=np.stack([np.interp(t_,range(5),c_[:,i]) for i in(0,1)],1); groove=bell(np.min(np.hypot(q[:,None]-c_[None,:,0],Y[:,None]-c_[None,:,1]),1)/1.5)*S(15,8,Y); wing=bell((q-15.6)/3.6)*bell((Y-.2)/4.6); side=bell((Y-13)/6.5)*bell((q-11.8)/3.2)
    rest+=np.stack([-sx*.0015*side*on,-.0026*tip,.0006*tip],1)*front[:,None]+N*((-.0011*groove+.0014*wing)*on)[:,None]
    # his own laugh, measured off a photo of it (smile.py): the mouth opens on his teeth, the cheeks rise, the lids close in and the brows come down
    sd=his.moves(V,z['lip'],z['lipd'])*front[:,None]
    for k in(0,1): sd+=turn(k,-lid[k][0]*np.radians(5.0))+turn(k,lid[k][1]*np.radians(7.5))
    out['smile']=sd
    V0=V+rest
    # brows: up, and drawn together
    g=bell((ax-.034)/.020)+.40*bell((ax-.012)/.010); g=np.minimum(g,1.); h=np.where(y>.054,bell((y-.054)/.017),bell((y-.054)/.0085)); w=g*h
    out['browUp']=slide(np.stack([0*x,w*.0052,0*x],1),.0004*w)
    a=bell((ax-.015)/.0085)*np.where(y>.051,bell((y-.051)/.014),bell((y-.051)/.009)); b=bell((ax-.036)/.014)*bell((y-.052)/.010); mid=bell(ax/.006)*bell((y-.050)/.010)
    out['frown']=slide(np.stack([-sx*(a*.0030+b*.0010),-(a*.0026+b*.0016),0*x],1),.0009*mid+.0004*a)
    # squint: the ring of muscle round the eye, lower lid up, cheek up and out
    d=np.zeros_like(V)
    for k in(0,1): u,lo,ex=lid[k]; d+=turn(k,lo*np.radians(7.0))+turn(k,-u*np.radians(3.4))
    ch=bell((ax-.036)/.014)*bell((y-.010)/.011); cr=bell((ax-.052)/.008)*bell((y-.032)/.010); out['squint']=d+slide(np.stack([-sx*cr*.0014,ch*.0028+cr*.0004,0*x],1),.0011*ch)
    # looking down, his upper lids ride down with the eyes; looking up they lift
    d=np.zeros_like(V)
    for k in(0,1): u,lo,ex=lid[k]; d+=turn(k,-u*np.radians(14.))+turn(k,-lo*np.radians(4.))
    out['lidDown']=d
    # lips pressed together: they roll in, the corners tuck back
    lipy=-.0308; m=S(.034,.020,ax)*front; up=bell((y-(lipy+.0055))/.0042)*m; lo=bell((y-(lipy-.0065))/.0050)*m; co=bell((ax-.0225)/.0055)*bell((y-lipy)/.0055)
    out['press']=np.stack([-sx*co*.0008,-up*.0011+lo*.0013,-(up+lo)*.0014-co*.0012],1)*front[:,None]+N*(.0006*bell((y+.049)/.008)*S(.03,.01,ax))[:,None]
    # one corner of the mouth, for a face that is never quite even
    c1=bell((x-.022)/.010)*bell((y-lipy)/.010); out['corner']=slide(np.stack([c1*.0012,c1*.0013,-c1*.0006],1),.0004*bell((x-.031)/.008)*bell((y+.024)/.012))
    # the jaw lets go a little behind closed lips
    j=S(-.034,-.060,y)*S(-.005,.030,f); out['jaw']=np.stack([0*x,-j*.0024,-j*.0010],1)*S(-.115,-.085,y)[:,None]
    # breath widens the nostrils
    n=bell((ax-.0178)/.0045)*bell((y+.0035)/.0055)*S(.085,.098,f); out['flare']=np.stack([sx*n*.0011,n*.0003,0*x],1)
    order=['smile','blinkL','blinkR','browUp','frown','squint','lidDown','press','corner','jaw','flare']; P=np.stack([out[k] for k in order])
    # smooth normals at the new rest: only where the lids moved
    nn=np.zeros_like(V); fn=np.cross(V0[T[:,1]]-V0[T[:,0]],V0[T[:,2]]-V0[T[:,0]]); [np.add.at(nn,T[:,i],fn) for i in range(3)]; nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-12; nn=np.nan_to_num(nn); k=S(1e-5,3e-4,np.linalg.norm(rest,axis=1))[:,None]; N2=N*(1-k)+nn*np.sign((nn*N).sum(1,keepdims=True))*k; N2/=np.linalg.norm(N2,axis=1,keepdims=True)
    z.update(V=V0,N=N2,M=P,mnames=np.array(order)); np.savez('shapes.npz',**z)
    for k,m in zip(order,P): l=np.linalg.norm(m,axis=1); print(k,(l>1.5e-5).sum(),(l.max()*1000).round(2),'mm')
def folds(out,n=512):
    """red: raised brow, green: frown, blue: smile and squint. Half is flat, darker is a crease, lighter the roll beside it."""
    z=np.load('pos.npz'); N=2048; P=np.full((N,N,3),9.,np.float32); P[z['ys'],z['xs']]=z['P']; x,y=P[...,0]*1000,P[...,1]*1000; ax=np.abs(x); img=np.zeros((N,N,3),np.float32); here=S(0,30,P[...,2]*1000)*(P[...,2]<1)
    def line(c,d,w,a): img[...,c]+=a*(bell((d+1.7*w)/w)*.35+bell((d-1.7*w)/w)*.35-bell(d/w))
    wob=lambda s:.5*np.sin(x*.11+s)+.22*np.sin(x*.27+2.1*s)
    for i,(yy,a) in enumerate([(62.5,.55),(68.5,.95),(74.5,1.),(80.,.7)]): line(0,y-yy-wob(i*1.7)+.0022*ax**2*.5,.62,a*S(46,24,ax+4*np.sin(i*2.3))*(.72+.28*np.sin(x*.31+i)))
    for s,x0,a in((1,7.2,.9),(-1,6.4,1.),(1,11.5,.35)): line(1,x-s*(x0+.10*(y-50)),.60,a*S(38,44,y)*S(64,55,y))
    line(1,y-39.5-.004*x**2,.6,.45*S(9,4,ax))
    for t,a in((.50,.6),(.16,1.),(-.16,.9),(-.46,.55)):      # crow's feet
        dx,dy=ax-47.5,y-33.5; ca,sa=np.cos(t),np.sin(t); al,ac=dx*ca+dy*sa,-dx*sa+dy*ca; line(2,ac-.012*al**2*np.sign(t),.42,a*S(0,2.5,al)*S(12.5,6,al))
    line(2,y-(24.6-.035*(ax-28)**2*.35),.5,.55*S(15,20,ax)*S(41,34,ax))      # under the eye
    from smile import fold; s_,t_=fold(np.stack([x,y,P[...,2]*1000],-1).reshape(-1,3)); line(2,s_.reshape(N,N)-.3,1.9,1.15*t_.reshape(N,N)*(y<8)); img[...,0]*=.55      # nose to mouth corner
    o=np.clip(.5+img*here[...,None]*.42,0,1); o=cv2.resize(cv2.GaussianBlur(o,(0,0),1.6),(n,n),interpolation=cv2.INTER_AREA); from PIL import Image; import os; Image.fromarray((o*255+.5).astype(np.uint8)).save(out,quality=90,method=6); print('folds',os.path.getsize(out)//1024,'KB')
OPEN_UP,OPEN_DN=9.0,0.9
if __name__=='__main__': build(); folds(OUT+'folds.webp')
