"""Last touches by hand on the fitted head: what five photos blur, his bones make clear. Chin, lips, nose, brow, eyes and ears."""
import numpy as np
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def marks(H):
    z=np.load('fit.npz'); X,idx=z['X'],list(z['idx']); Xd=X+H['rbf'](X); return lambda i:Xd[idx.index(i)] if i in idx else None
def sculpt(H):
    Q=H['Q'].copy(); H['Q0']=H['Q'].copy(); L=marks(H); ears=np.array(sorted(H['ears'])); body=np.setdiff1d(np.where(H['P'][:,2]>.60)[0],ears); p=Q[body].copy(); d=np.zeros_like(p); front=S(-.02,-.06,p[:,1])
    def push(c,v,rx,rz,ry=.05,both=False):
        for sx in((-1,1) if both else (1,)):
            q=p-np.array([c[0]*sx if both else c[0],c[1],c[2]]); w=np.exp(-(q[:,0]/rx)**2-(q[:,2]/rz)**2-(q[:,1]/ry)**2)*front; d[:]+=w[:,None]*np.array(v)*[sx if both else 1,1,1]
    tip,sub,ul,ll,men=L(4),L(2),L(0),L(17),L(152); lipz=(ul[2]+ll[2])/2; pog=np.array([0,L(199)[1] if L(199) is not None else ll[1],men[2]+.012]); print('nose y',tip[1].round(4),'sub',sub[1].round(4),'ul',ul[1].round(4),'ll',ll[1].round(4),'pog',pog.round(4),'men',men.round(4))
    mm=.001
    push([0,ul[1],lipz+.002],[0,3.4*mm,0],.026,.013)                 # the mouth sits back
    push([0,sub[1],sub[2]-.004],[0,1.6*mm,0],.020,.007)
    push(pog,[0,-6.0*mm,-1.2*mm],.021,.013)                          # a clear chin
    push([0,ll[1],ll[2]-.006],[0,1.6*mm,0],.016,.0045)                # the dip under the lower lip
    push([.030,pog[1]+.012,pog[2]+.002],[1.6*mm,-2.0*mm,0],.016,.013,both=True)   # chin into jaw
    push(tip,[0,-.2*mm,1.3*mm],.010,.009)
    push([.0165,tip[1]+.018,sub[2]+.006],[.9*mm,-.6*mm,0],.006,.006,both=True)    # nostril wings
    push([.0245,tip[1]+.026,sub[2]+.007],[0,1.6*mm,0],.006,.008,both=True)       # and the groove beside them
    for sx in(-1,1): push([sx*.0065,ul[1],ul[2]+.0005],[0,-.7*mm,.9*mm],.0055,.0035)     # cupid's bow
    push([0,ll[1],ll[2]+.0035],[0,-1.2*mm,-.5*mm],.015,.0045); push([.050,pog[1]+.045,pog[2]+.008],[1.2*mm,0,-.3*mm],.022,.016,both=True)    # fuller lower lip and jaw
    b=L(105); push([abs(b[0]),b[1],b[2]-.001],[0,-2.2*mm,-.4*mm],.020,.007,both=True)       # brow bone
    e=(L(33)+L(133))/2; push([.0165,L(133)[1],L(133)[2]+.004],[0,2.2*mm,0],.006,.008,both=True)   # inner corners set deep
    push([.056,e[1]+.022,e[2]-.022],[1.0*mm,-1.2*mm,0],.016,.012,both=True)       # cheekbones
    push([.046,e[1]+.026,lipz+.012],[1.3*mm,-.5*mm,0],.020,.019,both=True)       # and full cheeks below
    mc=L(291) if L(291)[0]>0 else L(61); push([abs(mc[0]),mc[1],mc[2]],[0,.4*mm,1.3*mm],.010,.007,both=True)     # corners level, not down
    q=p+d
    # eyes: a little more open, as in the red collar photo
    for sx in(-1,1):
        i=(33,133,159,145) if L(33)[0]*sx>0 else (263,362,386,374); c=(L(i[0])+L(i[1]))/2; r=np.hypot((q[:,0]-c[0])/.021,(q[:,2]-c[2])/.0135); w=S(1.,.35,r)*front; q[:,2]+=(q[:,2]-c[2]+.0005)*.26*w
    Q[body]=q
    # ears: closer to the head, with a round top
    for sx in(-1,1):
        k=ears[np.sign(Q[ears,0])==sx]; v=Q[k]; x=np.abs(v[:,0]); r0=np.percentile(x,6); y0=np.percentile(v[:,1],4); w=S(0,.012,x-r0); a=np.radians(-11.); X=r0+(x-r0)*np.cos(a)+(v[:,1]-y0)*np.sin(a); Y=y0+(v[:,1]-y0)*np.cos(a)-(x-r0)*np.sin(a)
        x=x+(X-x)*w; y=v[:,1]+(Y-v[:,1])*w; zt=v[:,2].max(); zc=np.interp(.62,[0,1],[v[:,2].min(),zt]); far=S(.35,1.,(x-r0)/(x.max()-r0)); up=S(zc,zt,v[:,2]); z=v[:,2]-far*up*.0070; x=x-far*up*.0010; Q[k]=np.stack([sx*x,y,z],1)
    H['Q']=Q; return H
def calm(H):
    """his resting smile, as on the avatar: lips together, corners up, cheeks a little lifted, eyes kind"""
    import mh, base
    Q=H['Q']; L=marks(H); d=np.zeros((13380,3)); ex=mh.expression_deltas(base.SPEC,['mouth-corner-puller'])['mouth-corner-puller']; k=ex[0]<13380; d[ex[0][k]]+=base.bl(ex[1][k])*.68
    p=Q[:13380]; front=S(-.02,-.06,p[:,1])*(H['P'][:13380,2]>.60)
    def push(c,v,rx,rz,ry=.05):
        for sx in(-1,1):
            q=p-np.array([c[0]*sx,c[1],c[2]]); w=np.exp(-(q[:,0]/rx)**2-(q[:,2]/rz)**2-(q[:,1]/ry)**2)*front; d[:]+=w[:,None]*np.array(v)*[sx,1,1]
    mm=.001; c=L(291) if L(291)[0]>0 else L(61); e=(L(33)+L(133))/2
    push([abs(c[0])+.001,c[1],c[2]+.0005],[.4*mm,.9*mm,1.9*mm],.0095,.008); push([.041,c[1]+.012,e[2]-.030],[.6*mm,-1.9*mm,1.7*mm],.016,.013)
    push([abs(e[0]),e[1],e[2]-.0065],[0,-.5*mm,1.25*mm],.017,.0055); push([abs(e[0])+.021,e[1]+.010,e[2]-.001],[-.5*mm,.7*mm,0],.004,.0025); b=L(105); push([abs(b[0]),b[1],b[2]],[0,0,.9*mm],.022,.008)      # lower lids come up a touch
    push([abs(e[0]),e[1],e[2]+.0055],[0,-.1*mm,-1.0*mm],.018,.0055)     # upper lids relax
    d*=1.0; d[sorted(i for i in H['ears'] if i<13380)]=0; return d
