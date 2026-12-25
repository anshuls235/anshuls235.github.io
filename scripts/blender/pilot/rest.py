"""find the wrist height and finger bends that lay the hands on the armrest and the thigh"""
import sys; sys.path.insert(0,'../flight-deck')
from finish import *
from mathutils.bvhtree import BVHTree
H,O=build_all(); ro=O['rig']
import importlib.util
sp=importlib.util.spec_from_file_location('deckmod','../flight-deck/deck.py'); dk=importlib.util.module_from_spec(sp); import os; cw=os.getcwd(); os.chdir('../flight-deck'); sp.loader.exec_module(dk); acc=[]; dk.seat('cap',acc,-1); os.chdir(cw); V=[];SF=[]
for ob in acc:
    if not ob.name.startswith('caparm') or ob.name.startswith('caparmb'): continue
    k=len(V); V+=[tuple(ob.matrix_world@v.co) for v in ob.data.vertices]; SF+=[tuple(k+i for i in p.vertices) for p in ob.data.polygons]
V=np.array(V); V=np.stack([-V[:,0],-V[:,1]-.007,V[:,2]+.089],1); seat=BVHTree.FromPolygons([tuple(v) for v in V],SF); print('seat',V.min(0),V.max(0))
def ev(n):
    o=O[n].evaluated_get(bpy.context.evaluated_depsgraph_get()); me=o.to_mesh(); a=np.array([v.co for v in me.vertices]); f=[tuple(p.vertices) for p in me.polygons]; o.to_mesh_clear(); return a,f
pose(ro,1); upd(); pv,pf=ev('pants'); thigh=BVHTree.FromPolygons([tuple(v) for v in pv],pf); jv,jf=ev('jacket'); coat=BVHTree.FromPolygons([tuple(v) for v in jv],jf)
hm=O['hands'].data; names=[g.name for g in O['hands'].vertex_groups]; dmn=[names[max(v.groups,key=lambda g:g.weight).group] if v.groups else '' for v in hm.vertices]
def sd(b,p):
    h=b.find_nearest(Vector(p)); v=Vector(p)-h[0]; return h[3]*(1 if v.dot(h[1])>0 else -1)
def gap(hv,idx,bs): return min(min(sd(b,hv[i]) for b in bs) for i in idx)
print('sign above pad',sd(seat,(.285,-.06,.25)),'above thigh',sd(thigh,(-.17,-.25,.35)))
if __name__=='__main__':
    a=json.loads(sys.argv[1]) if len(sys.argv)>1 else {}
    for s,bs,P in(('L',[seat],dict(w=(.283,-.040,.233),f=(.0,-1,-.04),p=(0,.0,-1),rest=((-.14,-.12),(-.12,-.10),(-.10,-.08),(-.04,-.04)),cap=(.45,.45,.5,.55),th=.10,pole=(.42,.75,-.30))),('R',[thigh],dict(w=(-.165,-.185,.21),f=(.02,-1,-.16),p=(.30,-.16,-1),rest=((.06,.02),(.09,.04),(.13,.07),(.18,.10)),cap=(.65,.45,.5,.55),th=.08,pole=(-.55,.60,-.25)))):
        P.update(dict(L=dict(fz=(-.06,-.11,-.16,-.21),px=(-.25,-.10,.05),cap=(.45,.45,.5,.25),w=(.283,-.040,.233)),R=dict(fz=(-.18,-.25,-.32),px=(.2,.35,.5)))[s]); P.update(a.get(s,{})); palm=[i for i,n in enumerate(dmn) if n.endswith('.'+s) and (n.startswith('wrist') or n.startswith('metacarpal') or n.startswith('finger') and n[7:9]=='1.' and False)]; w=list(P['w'])
        def go(c,th=.1):
            pose(ro,1); arm_ik(ro,s,tuple(w),P['pole']); hand(ro,s,P['f'],P['p']); curl3(ro,s,c,th); upd()
        def curl3(o,s,c,th):
            together(o,s,.75)
            side=(head(o,f'finger2-1.{s}')-head(o,f'finger5-1.{s}')).normalized(); sg=1 if s=='R' else -1
            for k in range(2,6):
                for j in range(3): rot(o,f'finger{k}-{j+1}.{s}',Quaternion(side,sg*c[k-2][j]))
            f=(head(o,f'finger3-1.{s}')-head(o,f'wrist.{s}')).normalized()
            for j in(2,3): rot(o,f'finger1-{j}.{s}',Quaternion(f,-sg*th*.6))
        c=[[.1,.12,.08] for _ in range(4)]
        kn=[[i for i,n in enumerate(dmn) if n==f'finger{k}-1.{s}'] for k in range(2,6)]; best=None; w0=list(w); hl=[i for i,n in enumerate(dmn) if n=='wrist.'+s]; print('heel verts',len(hl))
        c=[[-.15,*x] for x in P['rest']]
        for fz in P['fz']:
            for px in P['px']:
                w[:]=w0; P['f']=(P['f'][0],-1,fz); P['p']=(px,P['p'][1],-1)
                for it in range(3):
                    go(c); hv,_=ev('hands'); g=gap(hv,palm,bs); w[2]-=np.clip(g+.0030,-.05,.05)
                kg=[gap(hv,x,bs) for x in kn]; heel=gap(hv,hl,bs); m=max(0,kg[1])+max(0,kg[2])+.4*max(0,kg[3])+.3*max(0,kg[0])+1.2*max(0,heel)+3*sum(max(0,-x-.003) for x in kg)
                if best is None or m<best[0]: best=(m,list(w),P['f'],P['p'],round(heel*1000,1),np.round(np.array(kg)*1000,1))
        w[:]=best[1]; P['f']=best[2]; P['p']=best[3]; print(s,'best',best)
        c=[[0,*x] for x in P['rest']]; idx=[[i for i,n in enumerate(dmn) if n.startswith((f'finger{k}-2',f'finger{k}-3')) and n.endswith('.'+s)] for k in range(2,6)]; lo=[-.45]*4; hi=list(P['cap'])
        for it in range(9):
            for k in range(4): c[k][0]=(lo[k]+hi[k])/2
            go(c,P['th']); hv,_=ev('hands')
            for k in range(4):
                if gap(hv,idx[k],bs)>-.0006 and gap(hv,kn[k],bs)>-.0035: lo[k]=c[k][0]
                else: hi[k]=c[k][0]
        ti=[i for i,n in enumerate(dmn) if n.startswith(('finger1-2','finger1-3')) and n.endswith('.'+s)]
        for th in np.arange(.5,-1.3,-.1):
            go(c,th); hv,_=ev('hands'); g=gap(hv,ti,bs)
            if g>-.0012: break
        P['th']=th; print(s,'thumb',round(th,2),'gap',round(g*1000,1))
        go(c,P['th']); hv,_=ev('hands'); print(s,'final wrist',np.round(w,4),'curl',np.round(c,2).tolist())
        for k in range(1,6): print('  finger',k,'gaps mm',[round(gap(hv,[i for i,n in enumerate(dmn) if n==f'finger{k}-{j}.{s}'],bs)*1000,1) for j in(1,2,3) if any(n==f'finger{k}-{j}.{s}' for n in dmn)])
        tip=[hv[[i for i,n in enumerate(dmn) if n==f'finger{k}-3.{s}']].mean(0).round(3).tolist() for k in range(2,6)]; print('  tips',tip)

