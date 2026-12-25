import sys; sys.path.insert(0,'.')
from prev import *
import rig, hair, p2, cv2, bmesh
from rig import *
from collections import defaultdict
def lsmooth(P,F,it,fix=()):
    nb=defaultdict(set)
    for f in F:
        for a,b in zip(f,f[1:]+f[:1]): nb[a].add(b); nb[b].add(a)
    P=P.copy(); ids=[i for i in nb if i not in fix]; N=[np.array(list(nb[i])) for i in ids]
    for _ in range(it): P[ids]=P[ids]*.4+.6*np.array([P[n].mean(0) for n in N])
    return P
def normals(P,F):
    n=np.zeros_like(P)
    for f in F:
        q=P[f]; c=np.cross(q[2]-q[0],q[-1]-q[1]); 
        for i in f: n[i]+=c
    return n/(np.linalg.norm(n,axis=1,keepdims=True)+1e-12)
def boundary(F):
    e=defaultdict(int); d={}
    for f in F:
        for a,b in zip(f,f[1:]+f[:1]): e[frozenset((a,b))]+=1; d[frozenset((a,b))]=(a,b)
    nx=defaultdict(list)
    for k,c in e.items():
        if c==1: a,b=d[k]; nx[a].append(b)
    loops=[]
    while nx:
        s=next(iter(nx)); L=[s]; c=s
        while nx.get(c):
            n=nx[c].pop(); 
            if not nx[c]: del nx[c]
            if n==s: break
            L.append(n); c=n
        loops.append(L)
    return loops
def groups(o,ids,W):
    """vertex groups for object o whose vertex k was body vertex ids[k]"""
    vg={}
    for k,i in enumerate(ids):
        for b,x in W[i].items():
            if x>1e-4:
                if b not in vg: vg[b]=o.vertex_groups.new(name=b)
                vg[b].add([k],x,'REPLACE')
def skinned(name,P,F,W,mat,rigo,uv=None,UP=None):
    o=obj(name,P,F,mat,uv,UP=UP); ids=sorted(set(i for f in F for i in f)); groups(o,ids,W)
    m=o.modifiers.new('arm','ARMATURE'); m.object=rigo; return o
def dom(W,i): return max(W[i].items(),key=lambda x:x[1])[0]
NAVY=(.0125,.022,.066); TEAL=(.16,.93,.66); TEE=(.012,.015,.030); PANTS=(.010,.013,.022)
def make(H,sim=True):
    Q=H['Q']; B,W=skel(H); 
    for i in range(13380): W.setdefault(i,{'head':1.})
    F=[f for f,x in zip(H['fs'],H['g']) if x=='body']
    ro=armature(B); out={'rig':ro}
    dm={i:dom(W,i) for i in range(13380)}
    c=lambda f:Q[f].mean(0)
    isarm=lambda b:b.startswith(('upperarm','lowerarm','shoulder','clavicle'))
    ishand=lambda b:b.startswith(('wrist','finger'))
    torso=lambda b:b.startswith(('spine','root','pelvis','neck01','clavicle','shoulder'))
    # —— skin that shows
    hd=[f for f in F if c(f)[2]>.585 and abs(c(f)[0])<.125 and ((c(f)[2]>.587 and (np.hypot(c(f)[0],c(f)[1]+.018)<.067 or c(f)[2]>.692)) or (abs(c(f)[0])<.060 and c(f)[1]<-.03)) and not any(dm[i].startswith('upperarm') for i in f)]
    out['head']=skinned('head',Q,hd,W,comic('skinhead','head_tex.png'),ro,headuv,UP=H['Q0'])
    hn=[f for f in F if all(ishand(dm[i]) or dm[i].startswith('lowerarm02') for i in f)]
    out['hands']=skinned('hands',Q,hn,W,comic('skin',col=tuple(np.load('skin_lin.npy'))),ro)
    # —— tee
    tf=[f for f in F if .06<c(f)[2]<.632 and abs(c(f)[0])<.16 and all(torso(dm[i]) for i in f)]
    n=normals(Q,F); T=lsmooth(Q,tf,3)+n*.005
    for L in boundary(tf):      # an even neckline
        if T[L][:,2].mean()>.5:
            for _ in range(14): T[L]=T[L]*.5+(T[np.roll(L,1)]+T[np.roll(L,-1)])*.25
    out['tee']=skinned('tee',T,tf,W,comic('tee',col=TEE,rough=.9),ro)
    # —— jacket: torso and sleeves, eased off the body
    def injk(f):
        q=c(f)
        if any(ishand(dm[i]) for i in f): return False
        if isarm(dm[f[0]]) and abs(q[0])>.17: return True
        rim=.612+.10*(q[1]+.01)            # neck hole, higher at the back
        return .035<q[2]<rim and (torso(dm[f[0]]) or isarm(dm[f[0]]) or dm[f[0]].startswith('upperleg'))and q[2]>.035
    jf=[f for f in F if injk(f)]
    # open front
    op=lambda z:np.interp(z,[.03,.30,.45,.56,.62],[.010,.012,.022,.042,.055])
    jf=[f for f in jf if not(c(f)[1]<-.02 and abs(c(f)[0])<op(c(f)[2]))]
    Q=Q.copy()
    for L in boundary(jf):            # clean edges: front opening, neck hole, hem
        for i in L:
            q=Q[i]
            if abs(q[0])>.26: continue
            if q[1]<0 and abs(q[0])<.085 and q[2]<.585 and q[2]>.06: Q[i,0]=np.sign(q[0])*op(q[2])
            elif q[2]<.08: Q[i,2]=.052
            elif q[2]>.55: Q[i,2]=.612+.10*(q[1]+.01)
    for sx in(-1,1):
        k=np.array([i for i in range(13380) if abs(Q[i,0]-sx*.095)<.05 and Q[i,1]<-.04 and .33<Q[i,2]<.47]); ks=set(k.tolist()); ff=[f for f in F if any(i in ks for i in f)]
        Q=lsmooth(Q,ff,60,fix=set(i for f in ff for i in f)-ks)
    J=lsmooth(Q,jf,10,fix=set(i for L in boundary(jf) for i in L)); nj=normals(J,jf); 
    z=J[:,2]; armv=np.array([1. if isarm(dm.get(i,'')) and abs(J[i,0])>.19 else 0. for i in range(len(J))]) if len(dm)>=len(J) else np.array([1. if i<13380 and isarm(dm[i]) and abs(J[i,0])>.19 else 0. for i in range(len(J))])
    ease=np.where(armv>0,.020,.021+.014*np.exp(-((z-.14)/.07)**2)-.012*np.exp(-((z-.045)/.02)**2))
    J=J+nj*ease[:,None]
    jk=obj('jacket',J,jf,comic('jacket',col=NAVY,rough=.62)); ids=sorted(set(i for f in jf for i in f)); groups(jk,ids,W)
    pin=jk.vertex_groups.new(name='pin'); m={v:k for k,v in enumerate(ids)}
    for k,i in enumerate(ids):
        q=J[i]; p=0.
        if q[2]>.575 and abs(q[0])<.12: p=1.
        elif q[2]>.545 and abs(q[0])<.19: p=.6
        if i<13380 and dm[i].startswith('lowerarm02'): p=max(p,np.clip((abs(q[0])-.44)/.03,0,1))
        if q[2]<.055 and abs(q[0])<.2: p=1.
        if q[1]<-.02 and abs(q[0])<op(q[2])+.022 and q[2]<.60: p=max(p,.75)
        if p>0: pin.add([k],float(p),'REPLACE')
    s=jk.modifiers.new('sub','SUBSURF'); s.levels=1; s.render_levels=1
    a=jk.modifiers.new('arm','ARMATURE'); a.object=ro
    out['jacket']=jk; out['jk_ids']=ids
    pf=[f for f in F if c(f)[2]<.20 and not any(ishand(dm[i]) or dm[i].startswith('lowerarm') for i in f)]
    PJ=lsmooth(Q,pf,4)+normals(Q,F)*(.010-.0095*np.clip((Q[:,2:3]-.045)/.03,0,1))
    out['pants']=skinned('pants',PJ,pf,W,comic('pants',col=PANTS,rough=.9),ro)
    # head parts ride on the head bone
    fsH=[f for f in F if Q[f][:,2].min()>.60 and np.abs(Q[f][:,0]).max()<.125]
    h=hair.build(Q,fsH,H['sil'],H['ears']); p2.eyetex(); em=comic('eye','eye_tex.png',rough=.15,emit=.4)
    parts=[p2.colobj('cap',h['cap'],h['capF'],h['capC'],.8,UV=np.zeros((len(h['cap']),2))),p2.colobj('locks',h['V'],h['F'],h['C'],UV=h['UV'])]+[p2.eyeball(f'eye{i}',cc,r,em) for i,(cc,r) in enumerate(p2.eyes(H,Q))]
    for p in parts:
        mw=p.matrix_world.copy(); p.parent=ro; p.parent_type='BONE'; p.parent_bone='head'; upd(); p.matrix_world=mw
    out['parts']=parts; return out
def poseA(o):
    rot(o,'root',Quaternion((1,0,0),math.radians(-7)))      # lean back into the seat
    twist(o,['neck01','neck02','neck03'],7,(1,0,0))
    for s,x in(('L',1),('R',-1)):
        leg_ik(o,s,(x*.17,-.50,-.36),(x*.24,-1.2,.35)); rot(o,f'foot.{s}',Quaternion((1,0,0),math.radians(20)))
    arm_ik(o,'L',(.415,-.13,.255),(.75,.45,-.1)); hand(o,'L',(.10,-1,-.45),(-.75,-.2,-.6)); curl(o,'L',.85)
    arm_ik(o,'R',(-.455,-.225,.225),(-.75,.45,-.1)); hand(o,'R',(-.12,-1,-.35),(.15,0,-1)); curl(o,'R',.8)
def key(o,fr):
    for p in o.pose.bones: p.keyframe_insert('rotation_quaternion',frame=fr); p.keyframe_insert('location',frame=fr)
if __name__=='__main__':
    H=build(); sc=setup(700,12); O=make(H); ro=O['rig']
    key(ro,1); poseA(ro)
    area((-.8,-1.2,1.3),(0,0,.5),30); area((1.2,-.6,1.0),(0,0,.5),14,c=(.7,.9,1)); area((.6,1.2,1.4),(0,0,.5),22)
    shots('b1',(0,-.1,.40),3,[0,-35,60,150],lens=75)
