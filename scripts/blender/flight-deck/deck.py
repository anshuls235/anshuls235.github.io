"""The flight deck behind section 02: a generic airliner cockpit, not a copy of any
real aircraft's panel. Metres; +Y ahead, +X to the right, Z up, floor at 0.
Three meshes come out: shell (big surfaces, baked light map), panels (flat faces
with printed art, same light map) and props (switches, knobs; light in vertex colour)."""
import bpy, bmesh, math, os, sys, random
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image, ImageDraw, ImageFont
V=Vector
ATL=2048
FONT='JetBrainsMono.ttf'
def font(px):
    f=ImageFont.truetype(FONT,int(px))
    try: f.set_variation_by_axes([600])
    except Exception: pass
    return f
BONE=(226,220,204); TEAL=(112,255,223); AMB=(255,186,84); DIM=(150,158,156)
C=dict(shell=(.27,.28,.275),trim=(.13,.145,.15),pad=(.10,.13,.14),black=(.012,.014,.016),dark=(.028,.034,.038),panel=(.085,.10,.108),metal=(.38,.38,.37),knob=(.05,.055,.058),bone=(.55,.52,.46),
 leather=(.27,.155,.085),fleece=(.50,.43,.35),belt=(.03,.035,.04),floor=(.055,.058,.062),teal=(.10,.72,.55),amber=(1.,.46,.09),red=(.55,.03,.02),white=(.9,.86,.78),off=(.03,.035,.035),green=(.1,.6,.25))
class Acc:
    def __init__(s): s.v=[];s.f=[];s.c=[];s.e=[]
    def add(s,M,vs,fs,col,em=0.):
        b=len(s.v); s.v+=[tuple(M@V(v)) for v in vs]; s.f+=[[b+i for i in f] for f in fs]; s.c+=[col]*len(fs); s.e+=[em]*len(fs)
P=Acc()
def T(x,y,z): return Matrix.Translation((x,y,z))
def basis(o,r,u):
    r=V(r).normalized(); u=V(u); u=(u-r*u.dot(r)).normalized(); n=r.cross(u); M=Matrix((r,u,n)).transposed().to_4x4(); M.translation=V(o); return M
def cyl(M,r0,r1,h,col,n=12,em=0,cap=True,capcol=None):
    vs=[(r0*math.cos(2*math.pi*k/n),r0*math.sin(2*math.pi*k/n),0) for k in range(n)]+[(r1*math.cos(2*math.pi*k/n),r1*math.sin(2*math.pi*k/n),h) for k in range(n)]
    P.add(M,vs,[[k,(k+1)%n,n+(k+1)%n,n+k] for k in range(n)],col,em)
    if cap: P.add(M,vs[n:],[list(range(n))],capcol or col,em)
def box(M,sx,sy,sz,col,em=0,ch=0.,topcol=None,topem=None):
    a,b=sx/2,sy/2; c=min(ch,a*.6,b*.6)
    lo=[(-a,-b,0),(a,-b,0),(a,b,0),(-a,b,0)]
    if c: mid=[(-a,-b,sz-c),(a,-b,sz-c),(a,b,sz-c),(-a,b,sz-c)]; hi=[(-a+c,-b+c,sz),(a-c,-b+c,sz),(a-c,b-c,sz),(-a+c,b-c,sz)]; vs=lo+mid+hi; fs=[[i,(i+1)%4,4+(i+1)%4,4+i] for i in range(4)]+[[4+i,4+(i+1)%4,8+(i+1)%4,8+i] for i in range(4)]; top=[8,9,10,11]
    else: hi=[(-a,-b,sz),(a,-b,sz),(a,b,sz),(-a,b,sz)]; vs=lo+hi; fs=[[i,(i+1)%4,4+(i+1)%4,4+i] for i in range(4)]; top=[4,5,6,7]
    P.add(M,vs,fs,col,em); P.add(M,vs,[top],topcol or col,em if topem is None else topem)
RX=lambda a:Matrix.Rotation(a,4,'X'); RY=lambda a:Matrix.Rotation(a,4,'Y'); RZ=lambda a:Matrix.Rotation(a,4,'Z')
rnd=random.Random(11)
class Atlas:
    def __init__(s): s.im=Image.new('RGB',(ATL,ATL),(20,25,28)); s.d=ImageDraw.Draw(s.im); s.x=s.y=s.h=0
    def alloc(s,w,h):
        if s.x+w>ATL: s.x=0; s.y+=s.h+4; s.h=0
        r=(s.x,s.y); s.x+=w+4; s.h=max(s.h,h); assert s.y+h<=ATL,('atlas full',s.y,h); return r
A=Atlas(); PANELS=[]
class Panel:
    """a printed face: local x right, y up (metres from its lower left corner), z out"""
    def __init__(s,name,o,r,u,w,h,ppm=1000,col=(52,62,68)):
        s.M=basis(o,r,u); s.w,s.h,s.ppm=w,h,ppm; s.pw,s.ph=int(w*ppm),int(h*ppm); s.a=A.alloc(s.pw,s.ph); s.col=col
        A.d.rectangle([s.a[0]-2,s.a[1]-2,s.a[0]+s.pw+2,s.a[1]+s.ph+2],fill=col); PANELS.append(s)
        n=np.random.default_rng(len(PANELS)).normal(0,2.2,(s.ph,s.pw,1)); a=np.array(A.im.crop((s.a[0],s.a[1],s.a[0]+s.pw,s.a[1]+s.ph))).astype(float)+n; A.im.paste(Image.fromarray(a.clip(0,255).astype(np.uint8)),s.a); A.d=ImageDraw.Draw(A.im)
    def px(s,x,y): return (s.a[0]+x*s.ppm,s.a[1]+(s.h-y)*s.ppm)
    def at(s,x,y,z=0): return s.M@T(x,y,z)
    def rect(s,x,y,w,h,fill=None,out=None,lw=2,r=.004):
        a=s.px(x,y+h); b=s.px(x+w,y); A.d.rounded_rectangle([*a,*b],r*s.ppm,fill=fill,outline=out,width=lw)
    def text(s,x,y,t,mm=5,col=BONE,anchor='mm'): A.d.text(s.px(x,y),t,font=font(mm*s.ppm/1000*1.75),fill=col,anchor=anchor)
    def line(s,pts,col=DIM,lw=2): A.d.line([s.px(*p) for p in pts],fill=col,width=lw,joint='curve')
    def screws(s,x,y,w,h):
        for a,b in((x+.007,y+.007),(x+w-.007,y+.007),(x+.007,y+h-.007),(x+w-.007,y+h-.007)):
            p=s.px(a,b); q=.0032*s.ppm; A.d.ellipse([p[0]-q,p[1]-q,p[0]+q,p[1]+q],fill=(30,36,40),outline=(98,106,108),width=1); A.d.line([p[0]-q*.6,p[1]-q*.4,p[0]+q*.6,p[1]+q*.4],fill=(110,116,116),width=1)
    def plate(s,x,y,w,h,title=None,fill=(34,42,47),mm=4.6):
        s.rect(x,y,w,h,fill,(84,96,100),2); s.screws(x,y,w,h)
        if title: s.text(x+w/2,y+h-.0095,title,mm,BONE)
    # hardware sitting on the face
    def toggle(s,x,y,lab=None,up=None,k=1.,mm=3.6):
        up=rnd.random()<.75 if up is None else up; M=s.at(x,y)
        cyl(M,.0075*k,.0068*k,.004,C['metal'],8); cyl(M@T(0,0,.003)@RX(-.38 if up else .38),.0024*k,.0040*k,.020*k,C['bone'],6)
        if lab: s.text(x,y+.0185*k,lab,mm)
    def button(s,x,y,lab=None,lit=None,w=.018,h=.015,mm=3.4):
        c=C['dark']; t=C[lit] if lit else C['off']
        box(s.at(x,y),w,h,.007,c,0,.0012); box(s.at(x,y+h*.16,.0065),w*.70,h*.26,.0011,c,0,0,t,1.6 if lit else 0)
        if lab: s.text(x,y+h/2+.0052,lab,mm)
    def knob(s,x,y,lab=None,r=.011,ang=None,mm=3.6,col='knob',ticks=True):
        ang=rnd.uniform(-2,2) if ang is None else ang; M=s.at(x,y)@RZ(ang)
        cyl(M,r*1.15,r*1.05,.003,C['black'],14); cyl(M@T(0,0,.003),r*.92,r*.78,r*1.25,C[col],14); box(M@T(0,r*.4,.003+r*1.25),r*.2,r*.75,.0008,C['white'])
        if ticks:
            for k in range(-4,5):
                a=math.pi/2+k*.5; s.line([(x+math.cos(a)*r*1.35,y+math.sin(a)*r*1.35),(x+math.cos(a)*r*1.62,y+math.sin(a)*r*1.62)],DIM,2)
        if lab: s.text(x,y+r*1.62+.006,lab,mm)
    def guard(s,x,y,lab=None,col='red',mm=3.4):
        box(s.at(x,y),.017,.026,.012,C[col],0,.003)
        if lab: s.text(x,y+.0195,lab,mm)
    def lamp(s,x,y,col='teal',w=.012,h=.006,em=1.8): box(s.at(x,y),w,h,.0016,C['black'],0,0,C[col] if col else C['off'],em if col else 0)
    def readout(s,x,y,w,h,t,col=AMB,mm=7.5):
        s.rect(x-w/2,y-h/2,w,h,(6,9,10),(20,24,26),2,.003); s.text(x,y,t,mm,col)
SHELL=[]
def mat(name): 
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name); return m
def mobj(name,me,col,coll=SHELL,smooth=True,ang=40):
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); o['col']=C[col] if isinstance(col,str) else col; o['mat']=col if isinstance(col,str) else 'pad'; coll.append(o)
    if smooth:
        for p in me.polygons: p.use_smooth=True
    return o
def rbox(name,M,sx,sy,sz,col,r=.02,seg=3,coll=None,cz=False):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=(sx,sy,sz),verts=bm.verts)
    if not cz: bmesh.ops.translate(bm,vec=(0,0,sz/2),verts=bm.verts)
    if r: bmesh.ops.bevel(bm,geom=list(bm.edges),offset=min(r,sx*.45,sy*.45,sz*.45),segments=seg,profile=.5,affect='EDGES')
    bm.transform(M); me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return mobj(name,me,col,SHELL if coll is None else coll)
def curve_plate(name,M,outer,holes,col,ext=.03,bev=.012,rr=.05,coll=None):
    def rounded(pts,r,k=5):
        out=[]; n=len(pts)
        for i in range(n):
            p=V((*pts[i],0)); a=V((*pts[i-1],0)); b=V((*pts[(i+1)%n],0)); q=min(r,(a-p).length*.45,(b-p).length*.45); s=p+(a-p).normalized()*q; e=p+(b-p).normalized()*q
            for t in range(k+1): u=t/k; out.append((s*(1-u)**2+p*2*u*(1-u)+e*u*u))
        return out
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='2D'; cu.fill_mode='BOTH'; cu.extrude=ext; cu.bevel_depth=bev; cu.bevel_resolution=1
    for pts,r in [(outer,.02)]+[(h,rr) for h in holes]:
        R=rounded(pts,r); sp=cu.splines.new('POLY'); sp.points.add(len(R)-1); sp.use_cyclic_u=True
        for i,p in enumerate(R): sp.points[i].co=(p.x,p.y,0,1)
    o=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(o); bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); me.transform(M); me.materials.clear()
    return mobj(name,me,col,SHELL if coll is None else coll)
def tube(name,pts,r,col,res=2,coll=None,cyclic=False,n=None):
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=res; cu.resolution_u=6; cu.use_fill_caps=True
    sp=cu.splines.new('BEZIER' if n is None else 'POLY'); (sp.bezier_points if n is None else sp.points).add(len(pts)-1); sp.use_cyclic_u=cyclic
    for i,p in enumerate(pts):
        if n is None: b=sp.bezier_points[i]; b.co=p; b.handle_left_type=b.handle_right_type='AUTO'
        else: sp.points[i].co=(*p,1)
    o=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(o); bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); return mobj(name,me,col,SHELL if coll is None else coll)
def loft(name,sections,col,cyclic=False,coll=None,thick=0):
    n=len(sections[0]); vs=[p for s in sections for p in s]; fs=[]
    for i in range(len(sections)-1):
        for k in range(n if cyclic else n-1): a=i*n+k; b=i*n+(k+1)%n; fs.append([a,b,b+n,a+n])
    me=bpy.data.meshes.new(name); me.from_pydata(vs,[],fs); me.update(); return mobj(name,me,col,SHELL if coll is None else coll)
# ————————————————————————————————————————————————— the room
CX=.54      # each pilot's seat, off the centre line
def room():
    rbox('floor',T(0,-.35,-.06),2.7,3.4,.06,'floor',0); rbox('bulk',T(0,1.24,0),2.4,.05,1.02,'dark',0)
    loft('brow',[[(x,1.0-.02,1.60) for x in(-1.12,-.5,0,.5,1.12)],[(x,.84,1.60+.24*(1-(abs(x)/1.12)**2)-.02) for x in(-1.12,-.5,0,.5,1.12)]],'shell')
    for q in(-1,1): loft(f'jamb{q}',[[(q*1.0,1.02,.95),(q*1.0,1.02,1.75)],[(q*1.16,1.0,.95),(q*1.16,1.0,1.75)]],'trim')
    # windscreen: two panes, sloped back
    s=math.radians(34); M=basis((0,1.30,.98),(1,0,0),(0,-math.sin(s),math.cos(s)))
    curve_plate('front',M,[(-1.12,-.10),(1.12,-.10),(1.02,.86),(-1.02,.86)],[[(-.98,.055),(-.045,.035),(-.045,.56),(-.86,.60)],[(.045,.035),(.98,.055),(.86,.60),(.045,.56)]],'trim',.022,.014,.075)
    for sx in(-1,1):
        # side wall with two windows, running aft and slightly outboard
        a=V((sx*1.02,1.16,0)); b=V((sx*1.24,-.55,0)); d=(b-a).normalized(); L=(b-a).length
        M=basis((a.x,a.y,.98),d*(1 if sx>0 else 1),V((-sx*.20,0,1)))
        curve_plate(f'side{sx}',M,[(-.10,-.06),(L+.9,-.06),(L+.9,.80),(-.10,.80)],[[(.02,.06),(.74,.055),(.74,.47),(.22,.50)],[(.84,.055),(1.30,.075),(1.22,.42),(.84,.47)]],'trim',.022,.014,.07)
        # padded lower wall and side console
        q=[a+d*t for t in(-.15,.4,.95,1.5,2.05,2.6)]
        loft(f'low{sx}',[[(p.x*k,p.y,z) for k,z in((.93,0),(.985,.18),(1.0,.45),(1.0,.75),(.985,.93),(.965,.965))] for p in q],'pad')
        rbox(f'cons{sx}',T(sx*1.0,.22,0),.30,1.42,.585,'panel',.03)
        tube(f'rail{sx}',[(p.x*.955,p.y,.975) for p in q],.022,'dark')
        rbox(f'vent{sx}',T(sx*1.055,.98,1.0)@RZ(sx*.3),.10,.05,.03,'dark',.01)
        for k in range(5): box(T(sx*(1.02+.018*k),.955+.006*k,1.012)@RZ(sx*.3),.006,.004,.014,C['black'])
        # grab handle on the post
        tube(f'grab{sx}',[(sx*1.0,1.03,1.20),(sx*.955,.985,1.24),(sx*.935,.955,1.36),(sx*.95,.945,1.44)],.011,'black')
    # ceiling: a shallow vault with ribs
    secs=[]
    for y in(.86,.5,.1,-.4,-1.,-1.9):
        w=1.0+.2*min(1,(.9-y)/1.6); secs.append([(w*math.cos(t),y,1.60+.30*math.sin(t)-(.10 if y>.8 else 0)) for t in np.linspace(math.pi,0,17)])
    loft('roof',secs,'shell')
    for y in(.05,-.55,-1.1): 
        w=1.0+.2*min(1,(.9-y)/1.6); tube(f'rib{y}',[((w-.012)*math.cos(t),y,1.60+.288*math.sin(t)) for t in np.linspace(math.pi,0,13)],.016,'trim',1)
    # glareshield: matte, with a soft lip and brow over each side
    prof=[(1.22,.985),(1.0,1.0),(.80,1.012),(.66,1.012),(.615,1.0),(.60,.978),(.612,.955),(.65,.945),(.70,.94)]
    secs=[]
    for x in np.linspace(-1.02,1.02,25):
        dip=.018*math.cos(x*math.pi/.52)*(1 if abs(x)<.9 else .4); pull=.035*(1-(abs(x)/1.02)**2.2); secs.append([(x,y-pull*(1 if y<.9 else 0),z+dip*(1 if y<.95 else .3)) for y,z in prof])
    loft('glare',secs,'black')
def main_panel():
    t=math.radians(14); H=.40
    p=Panel('main',(-1.0,.795+math.sin(t)*0,.545),(1,0,0),(0,math.sin(t)*.55,math.cos(t)),2.0,H,1000)
    rbox('mp',basis((0,.80,.545),(1,0,0),(0,math.sin(t)*.55,math.cos(t)))@T(0,H/2,-.045),2.04,H+.03,.04,'panel',.012)
    p.plate(.03,.03,.60,.34); p.plate(1.37,.03,.60,.34); p.plate(.66,.03,.68,.34)
    SC=[]
    for cx,cy,sz in((.21,.185,.215),(.455,.185,.215),(.835,.185,.215),(1.165,.185,.215),(1.545,.185,.215),(1.79,.185,.215)):
        # bezel and glass; the live display sits just inside
        M=p.at(cx,cy); bz=sz/2+.014
        o=[(-bz,-bz),(bz,-bz),(bz,bz),(-bz,bz)]; h=sz/2; i=[(-h,-h),(h,-h),(h,h),(-h,h)]
        vs=[(*q,.0) for q in o]+[(*q,.014) for q in [(a*.985,b*.985) for a,b in o]]+[(*q,.014) for q in [(a*1.02,b*1.02) for a,b in i]]+[(*q,.004) for q in i]
        fs=[]; 
        for r in range(3): fs+=[[r*4+k,r*4+(k+1)%4,(r+1)*4+(k+1)%4,(r+1)*4+k] for k in range(4)]
        P.add(M,vs,fs,C['black']); SC.append((M@T(0,0,.0045),sz))
        for s in(-1,1): cyl(M@T(s*(bz-.012),-bz+.0065,.014),.0042,.0036,.006,C['knob'],8)
    # gear lever, standby horizon, small lights and selectors
    x=1.0; p.text(x,.345,'LDG GEAR',4.2); 
    cyl(p.at(x,.30),.016,.015,.003,C['black'],12); 
    box(p.at(x,.150),.022,.20,.004,C['black']); cyl(p.at(x,.115,.004)@RX(-.5),.0055,.0055,.055,C['metal'],8); cyl(p.at(x-.014,.115+.026,.052)@RY(math.pi/2),.017,.017,.028,C['white'],14)
    for k,c in((-1,'green'),(0,'green'),(1,'green')): p.lamp(x+k*.0,.30+k*.011,c,.018,.0075)
    for s,x0 in((1,.06),(-1,1.94)):
        p.knob(x0,.325,'DISPLAY',.010); p.knob(x0,.265,'FLOOR',.010); p.button(x0,.215,'TERR','teal'); p.button(x0,.175,'RANGE',None); p.button(x0,.135,'XFER','amber' if s<0 else None); p.knob(x0,.075,'LOUD',.009)
    for i,l in enumerate(('AUTOLAND','G/S','CAUTION','WARNING')): p.button(.335+0*i,.345-0*i,None,None,.0001,.0001) if False else None
    for x0 in(.335,1.665):
        p.lamp(x0,.352,'amber',.030,.010,1.1); 
    for x0,l in((.665+.012,''),):
        pass
    # lower lip with foot-warmer grilles and boarding pass clip
    return SC
def fcu():
    """autopilot panel on the glareshield face"""
    p=Panel('fcu',(-.60,.597,.862),(1,0,0),(0,.10,1),1.20,.085,1500,(44,52,57))
    rbox('fcubox',basis((0,.60,.862),(1,0,0),(0,.10,1))@T(0,.0425,-.075),1.23,.098,.074,'panel',.008)
    for x,l,v in((.36,'SPD','280'),(.52,'HDG','282'),(.68,'ALT','36000'),(.84,'V/S','+0000')):
        p.text(x,.074,l,5); p.readout(x,.056,.090,.024,v,AMB,10.5); p.knob(x,.020,None,.0125,ticks=False)
    for k,(x,l,c) in enumerate(((.44,'LOC',None),(.60,'AP 1','teal'),(.76,'AP 2',None),(.60,'A/THR','teal'))): p.button(x,.018 if k!=3 else .052,None,c,.022,.014); p.text(x,.033 if k!=3 else .068,l,3.6)
    for s,b in((1,.02),(-1,.94)):
        x=b; p.rect(x,.006,.24,.073,(38,46,50),(80,92,96),2)
        p.text(x+.055,.070,'BARO',4); p.readout(x+.055,.053,.062,.020,'1013',AMB,8.5); p.knob(x+.055,.020,None,.011,ticks=False)
        for i,l in enumerate(('CSTR','WPT','VOR','ARPT')): p.button(x+.118+i*.030,.057,l,'teal' if i==(1 if s>0 else 3) else None,.022,.012,3.2)
        p.knob(x+.140,.020,'',.012); p.knob(x+.195,.020,'',.012); p.text(x+.168,.020,'NAV',3.6)
    tube('strip',[(-.60,.590,.852),(0,.588,.852),(.60,.590,.852)],.0028,'teal',1)
def overhead():
    # his own stack, laid out like aircraft systems
    a=math.radians(17); M0=V((-.40,.40,1.565)); up=V((0,-math.cos(a),math.sin(a)))
    p=Panel('ovh',M0,(1,0,0),up,.80,.98,1250,(38,46,51)); 
    # faces down: flip so that z points to the crew
    rbox('ovhbox',p.M@T(.40,.49,-.055),.85,1.03,.05,'panel',.02)
    def sysplate(x,y,w,h,t,items,kind='button',cols=4):
        p.plate(x,y,w,h,t); 
        for i,l in enumerate(items):
            cxx=x+w*(i%cols+.5)/cols; cyy=y+h-.040-.043*(i//cols)
            if kind=='button': p.button(cxx,cyy,l,rnd.choice(['teal','teal',None,'white']),.026,.020,4.2)
            elif kind=='toggle': p.toggle(cxx,cyy-.004,l,None,1.15,4.2)
            else: p.knob(cxx,cyy-.004,l,.011,None,4.2)
    c=.27; g=.0
    sysplate(.012,.84,.25,.125,'MODELS',['LLM 1','LLM 2','EMBED','RERANK','XGB','LGBM','TORCH','H2O'])
    sysplate(.275,.84,.25,.125,'AGENTS',['PLAN','TOOLS','MEMORY','GUARD'],'toggle')
    sysplate(.538,.84,.25,.125,'RETRIEVAL',['INDEX','SEARCH','RAG','CACHE','GA4','SQL','PYSPARK','DBX'])
    sysplate(.012,.70,.25,.125,'DATA BUS',['BUS 1','BUS 2','TIE','EXT'],'toggle')
    sysplate(.275,.70,.25,.125,'EVALS',['TRUTH','SAFETY','SPEED','COST'],'button')
    sysplate(.538,.70,.25,.125,'CLOUD',['AZURE','AWS','AKS','EDGE'],'toggle')
    sysplate(.012,.56,.25,.125,'CABIN AIR',['PACK 1','FLOW','TEMP','PACK 2'],'knob')
    sysplate(.275,.56,.25,.125,'ENGINES',['MLFLOW','DOCKER','CI','INFRA'],'button')
    sysplate(.538,.56,.25,.125,'FUEL',['TOKENS','GPU','CPU','COFFEE'],'toggle')
    for x in(.055,.105,.155,.205): p.guard(x,.505,{.055:'FIRE 1',.105:'APU',.155:'RAIN',.205:'FIRE 2'}[x],'red' if x in(.055,.205) else 'black')
    p.plate(.275,.44,.25,.105,'LIGHTS'); [p.knob(.31+i*.06,.478,l,.011,None,4) for i,l in enumerate(('DOME','PANEL','STBY','STORM'))]
    p.plate(.538,.44,.25,.105,'ANTI ICE'); [p.toggle(.57+i*.062,.475,l,None,1.15,4) for i,l in enumerate(('WING','ENG 1','ENG 2','PROBE'))]
    p.plate(.012,.30,.25,.125,'OXYGEN'); p.button(.05,.36,'CREW','teal',.026,.02,4); p.guard(.11,.355,'MASK','black'); p.button(.17,.36,'PAX',None,.026,.02,4); p.lamp(.225,.36,'teal')
    p.plate(.275,.30,.25,.125,'CALLS'); [p.button(.31+i*.06,.36,l,None,.026,.02,4) for i,l in enumerate(('FWD','AFT','MECH','ALL'))]
    p.plate(.538,.30,.25,.125,'SIGNS'); p.toggle(.58,.355,'BELTS',True,1.2,4.2); p.toggle(.66,.355,'NO SMOKE',True,1.2,4.2); p.toggle(.74,.355,'EXIT',True,1.2,4.2)
    p.plate(.012,.02,.776,.265,'CIRCUIT BREAKERS')
    for j in range(4):
        for i in range(17):
            x=.045+i*.0437; y=.225-j*.050; cyl(p.at(x,y),.0062,.0056,.009 if rnd.random()>.03 else .015,C['black'],7,0,True,C['bone'] if (i+j)%5 else C['amber']); 
        p.line([(.03,.225-j*.05+.016),(.77,.225-j*.05+.016)],(92,104,108),1)
    # dome lamp aft of it
    cyl(T(0,-.70,1.872)@RX(math.pi),.055,.045,.018,C['white'],18,.9)
def pedestal():
    y1,z1=.70,.60; y0,z0=-.10,.50
    u=V((0,y1-y0,z1-z0)); L=u.length
    p=Panel('ped',(-.21,y0,z0),(1,0,0),u,.42,L,1350,(48,57,62))
    rbox('pedbox',T(0,.30,0),.44,.84,.47,'panel',.02); rbox('pedtop',p.M@T(.21,L/2,-.075),.44,L+.02,.07,'panel',.012)
    # two keypads with small screens
    for s in(0,1):
        x=.012+s*.203; p.plate(x,.52,.193,.27,None); p.rect(x+.022,.680,.149,.095,(5,9,10),(24,28,30),3,.004)
        for i,l in enumerate(('BLR 1130' if s==0 else 'MODEL OK','DEL 1405' if s==0 else 'EVALS RUN','DXB 1620' if s==0 else 'TOOLS 12','ETA NOW' if s==0 else 'LATENCY LOW')): p.text(x+.030,.760-i*.021,l,5.6,TEAL if i!=2 else (255,150,225),'lm')
        for i in range(4):
            for sd in(.011,.182): box(p.at(x+sd,.760-i*.021),.010,.008,.004,C['bone'])
        for r in range(6):
            for c in range(7): box(p.at(x+.026+c*.0235,.662-r*.0215),.0165,.0145,.005,C['knob'],0,.0012,C['bone'] if (r*7+c)%11==3 else None)
    # thrust levers in their quadrant
    p.plate(.10,.265,.22,.235,None,(36,43,47)); 
    for k in range(9): p.line([(.118,.30+k*.021),(.128 if k%4 else .134,.30+k*.021)],DIM,2); p.line([(.302,.30+k*.021),(.292 if k%4 else .286,.30+k*.021)],DIM,2)
    p.text(.21,.484,'THRUST',5); 
    lev=[]
    for s in(-1,1):
        x=.21+s*.030; box(p.at(x,.385),.012,.17,.002,C['black'])
        M=p.at(x,.36)@RX(-.32); box(M,.018,.034,.095,C['metal'],0,.004); box(M@T(0,-.004,.088),.046,.044,.034,C['black'],0,.009); box(M@T(0,.004,.121),.030,.014,.002,C['teal'],0,0,C['teal'],.6); lev.append(M)
    for s in(-1,1):   # trim wheels at the sides
        cyl(p.at(.21+s*.099,.385,-.055)@RY(math.pi/2)@T(0,0,-.008),.095,.095,.016,C['black'],28); 
    p.text(.055,.480,'SPEED BRK',4); box(p.at(.055,.39),.010,.13,.002,C['black']); box(p.at(.055,.435)@RX(.2),.012,.02,.05,C['metal'],0,.003); box(p.at(.055,.428,.046)@RX(.2),.036,.026,.018,C['bone'],0,.006)
    p.text(.365,.480,'FLAPS',4); box(p.at(.365,.39),.010,.13,.002,C['black']); box(p.at(.365,.42)@RX(.1),.012,.02,.05,C['metal'],0,.003); box(p.at(.365,.416,.046)@RX(.1),.044,.020,.018,C['white'],0,.007)
    for i,l in enumerate(('0','1','2','3','F')): p.text(.392,.45-i*.028,l,4.6)
    # radios, transponder and park brake
    for s in(0,1):
        x=.012+s*.268; p.plate(x,.145,.13,.11,'RADIO %d'%(s+1)); p.readout(x+.065,.218,.10,.020,('118.750','121.900')[s],AMB,7.5); p.knob(x+.032,.172,None,.011,ticks=False); p.knob(x+.098,.172,None,.011,ticks=False); p.button(x+.065,.172,None,'teal',.018,.012)
    p.plate(.150,.145,.122,.11,'ATC'); p.readout(.211,.218,.075,.020,'2350',AMB,7.5)
    for i in range(8): box(p.at(.175+(i%4)*.024,.185-(i//4)*.018),.016,.012,.004,C['knob'],0,.001)
    p.plate(.012,.02,.398,.115,None); p.knob(.06,.07,'FLOOD',.012); p.knob(.115,.07,'PANEL',.012); p.knob(.20,.068,'PARK BRK',.018,1.57); 
    [p.button(.27+i*.04,.07,l,c,.028,.022,4) for i,(l,c) in enumerate((('DOOR','amber'),('VIDEO','teal'),('PRINT',None)))]
    return p,lev
def side(sx):
    p=Panel('side%d'%sx,(sx*1.0-.14 ,-.42,.588),(1,0,0),(0,1,0),.28,1.24,500,(50,60,65)); g=lambda x:x if sx<0 else .28-x
    p.plate(.012,.86,.256,.36,'OXYGEN' if sx<0 else 'PRINTER'); p.knob(g(.20),1.10,'FLOW',.014); 
    for k in range(9): box(p.at(.14,.90+k*.016),.13,.006,.003,C['black'])
    p.plate(.012,.60,.256,.24,'STEERING'); cyl(p.at(g(.17),.71),.040,.040,.026,C['knob'],20); box(p.at(g(.17),.745,.026),.012,.03,.012,C['bone'],0,.003)
    # side stick with a moulded grip
    M=p.at(g(.165),.50); cyl(M,.045,.030,.030,C['black'],16); cyl(M@T(0,0,.028)@RX(-.10),.014,.013,.05,C['black'],10); 
    G=M@T(0,.004,.072)@RX(-.16)
    for r0,r1,h,z in((.019,.021,.03,0),(.021,.019,.03,.03),(.019,.022,.03,.06),(.022,.012,.018,.09)): cyl(G@T(0,0,z),r0,r1,h,C['black'],12)
    box(G@T(0,-.010,.104)@RX(.5),.012,.012,.006,C['red'],0,.002)
    # cup holder, coffee and a pen
    if sx<0:
        M=p.at(g(.16),.22); cyl(M,.050,.050,.012,C['black'],22); cyl(M@T(0,0,.002),.034,.042,.092,C['white'],22,0,False); cyl(M@T(0,0,.080),.0405,.0405,.0005,(.05,.022,.010),22); cyl(M@T(0,0,.034),.0385,.0400,.026,C['teal'],22,0,False)
    else:
        box(p.at(.14,.24),.17,.23,.022,(.05,.07,.10),0,.003); box(p.at(.14,.24,.022),.16,.215,.004,C['bone'],0,0)
    p.plate(.012,.02,.256,.08,None)
def pedals():
    for c in(-CX,CX):
        for s in(-1,1): rbox('pedal',T(c+s*.11,1.02,.10)@RX(-.95),.11,.17,.025,'metal',.008); 
        rbox('foot',T(c,.92,0),.42,.30,.03,'dark',.01)
def extras():
    # tablet on its mount by the captain's side window, with the route on it
    p=Panel('tab',(-.990,.60,1.035),(.30,.95,0),(-.20,.06,1),.235,.17,1500,(8,12,15)); rbox('tabbox',p.M@T(.1175,.085,-.012),.25,.185,.011,'black',.005)
    p.rect(0,0,.235,.17,(9,14,18),None,0,.002); p.text(.012,.155,'FROM HERE TO WHAT’S NEXT',5.0,TEAL,'lm')
    pts=[(.035,.045),(.085,.108),(.190,.082)]; q=[]
    for (a,b),(c,d) in zip(pts,pts[1:]): q+=[(a+(c-a)*t,b+(d-b)*t+.022*math.sin(math.pi*t)) for t in np.linspace(0,1,14)]
    for i in range(0,len(q)-1): p.line([q[i],q[i+1]],(255,150,225),4)
    for (x,y),l in zip(pts,('BLR','DEL','DXB')): 
        a=p.px(x,y); A.d.ellipse([a[0]-8,a[1]-8,a[0]+8,a[1]+8],fill=TEAL if l!='DXB' else AMB); p.text(x+.004,y-.014,l,7,BONE)
    p.text(.012,.016,'2015  ·  2016  ·  2025',5,DIM,'lm')
    tube('arm',[(-1.03,.76,1.0),(-.985,.71,1.04),(-.975,.70,1.10)],.008,'black',1)
    # a paper plane parked on the glareshield: the game at the end of the page
    M=T(.23,.84,1.024)@RZ(2.55)@Matrix.Scale(.075,4); w=(.80,.78,.72)
    pl=[(0,1.2,.10),(-.62,-.8,.30),(-.10,-.8,.22),(0,-.8,-.05),(.10,-.8,.22),(.62,-.8,.30)]
    for f in([0,1,2],[0,2,3],[0,3,4],[0,4,5]): P.add(M,[pl[i] for i in f],[[0,1,2]],w); P.add(M,[pl[i] for i in f],[[2,1,0]],w)
    # headset on its hook behind the captain
    c=V((-1.075,-.30,1.20)); tube('band',[tuple(c+V((.02,math.cos(t)*.085,math.sin(t)*.10))) for t in np.linspace(0,math.pi,9)],.010,'black',1)
    for s in(-1,1): cyl(T(*(c+V((.055,s*.088,-.03))))@RY(-math.pi/2),.036,.030,.03,C['dark'],16); cyl(T(*(c+V((.025,s*.088,-.03))))@RY(-math.pi/2),.032,.022,.022,C['black'],16); 
    tube('mic',[tuple(c+V((.05,-.088,-.03))),tuple(c+V((.075,-.06,-.10))),tuple(c+V((.07,.0,-.125)))],.0035,'black',1); 
    cyl(T(-1.08,-.30,1.30)@RY(math.pi/2),.010,.010,.04,C['metal'],8)
    # standby compass on the centre post
    rbox('cmp',T(0,.955,1.375)@RX(-.2),.075,.07,.065,'black',.014); cyl(T(0,.918,1.405)@RX(math.pi/2-.2),.024,.024,.004,C['bone'],18)
    # wiper arms outside the glass, sun visors folded up
    for s in(-1,1): rbox('visor',T(s*.50,.80,1.50)@RX(-.95),.62,.012,.17,(.02,.05,.055),.005)
def fittings():
    """the small things a real cockpit is full of, where the camera comes to rest"""
    import random as R; r=R.Random(4)
    for sx in(-1,1):
        a=V((sx*1.02,1.16,0)); b=V((sx*1.24,-.55,0)); d=(b-a).normalized()
        M=basis((a.x,a.y,.98),d,V((-sx*.20,0,1))); s=1 if sx<0 else -1   # local z points into the cabin on the left, out on the right
        # fasteners round the side windows
        for x,y in((-.02,.03),(.38,.025),(.79,.03),(.79,.27),(.79,.50),(1.34,.05),(1.36,.25),(1.27,.46),(1.0,.505),(.5,.525),(.18,.535)):
            cyl(M@T(x,y,s*.034)@(Matrix() if s>0 else RX(math.pi)),.0075,.0065,.0030,C['metal'],10); box(M@T(x,y,s*.0372)@RZ(r.uniform(0,3)),.0085,.0014,.0004,C['black'])
        # a roller blind cassette over each window and its pull
        rbox('blind',M@T(.42,.565,s*.045),.62,.034,.03,'dark',.012,coll=SHELL,cz=True); rbox('blind',M@T(1.06,.535,s*.045),.42,.034,.03,'dark',.012,coll=SHELL,cz=True)
        box(M@T(.42,.542,s*.052),.05,.012,.004,C['bone']); box(M@T(1.06,.512,s*.052),.05,.012,.004,C['bone'])
        # reading lamp on a gooseneck, map pocket and a mask box below the sill
        q=M@V((.79,.60,s*.03)); tube('neck',[tuple(q),tuple(q+V((-sx*.05,-.03,-.01))),tuple(q+V((-sx*.10,-.05,-.05)))],.0045,'black',1)
        cyl(T(*(q+V((-sx*.10,-.05,-.055))))@RX(math.pi)@RY(sx*.35),.013,.020,.030,C['black'],14,0,True,C['white'])
        rbox('mask',T(sx*1.175,-.10,.70)@RZ(-sx*.13),.035,.26,.17,'dark',.012); rbox('maskl',T(sx*1.155,-.10,.715)@RZ(-sx*.13),.012,.22,.14,'panel',.006)
        box(T(sx*1.148,-.10,.79)@RZ(-sx*.13)@RY(-sx*math.pi/2),.03,.09,.001,C['red'])
        # louvres high on the wall
        for k in range(6): rbox('louv',T(sx*(1.075+.004*k),-.62-.0*k,1.10+.022*k)@RY(sx*.3),.02,.30,.008,'black',.003)
    # air outlets and speaker grilles in the ceiling
    for sx in(-1,1):
        for y in(.42,-.30):
            c=V((sx*.64,y,1.60+.30*math.sin(math.acos(min(1,.64/1.12)))-.012)); n=RY(sx*.52)@RX(math.pi); cyl(T(*c)@n,.040,.036,.012,C['dark'],22); cyl(T(*c)@n@T(0,0,.012),.020,.014,.014,C['black'],16)
        for k in range(-4,5):
            for j in range(-4,5):
                if k*k+j*j<=17: 
                    x=sx*(.80+j*.011); z=1.60+.30*math.sin(math.acos(min(1,abs(x)/1.14)))-.006; cyl(T(x,.06+k*.013,z)@RY(sx*.75)@RX(math.pi),.0036,.0036,.002,C['black'],6)
    # handset on its cradle and a coiled cord down the back of the pedestal
    rbox('hs',T(.0,-.135,.36)@RX(.10),.055,.030,.17,'black',.012); 
    tube('coil',[(.03+.011*math.cos(t),-.150+.011*math.sin(t),.35-.0032*t) for t in np.linspace(0,60,240)],.0022,'black',0,n=1)
    # the headset lead, plugged in below
    tube('lead',[(-1.07,-.30,1.10),(-1.085,-.27,.98),(-1.10,-.18,.93),(-1.09,-.08,.86)],.0032,'black',1)
    # wipers parked across the glass, outside
    s=math.radians(34); M=basis((0,1.30,.98),(1,0,0),(0,-math.sin(s),math.cos(s)))
    for q in(-1,1):
        tube('wip',[tuple(M@V((q*.13,.0,-.05))),tuple(M@V((q*.40,.075,-.05))),tuple(M@V((q*.66,.10,-.045)))],.006,'black',1); tube('blade',[tuple(M@V((q*.30,.085,-.040))),tuple(M@V((q*.84,.11,-.040)))],.0055,'black',1)
    # screws across the front frame
    for x in np.linspace(-.98,.98,9):
        for y in(-.045,.80): cyl(M@T(x*(1 if y<0 else .95),y,.037),.008,.007,.003,C['metal'],10)
    for y in(.12,.28,.44): cyl(M@T(0,y,.037),.007,.006,.003,C['metal'],10)
def seat(name,coll,sx):
    """pilot's seat in its own frame: hip centre at the origin, facing +Y, floor at -z"""
    S=lambda n,M,a,b,c,col,r=.03,g=4: rbox(name+n,M,a,b,c,col,r,g,coll)
    S('cush',T(0,.06,-.19),.48,.50,.11,'leather',.045); S('cushf',T(0,.16,-.095),.40,.30,.03,'fleece',.014)
    R=RX(math.radians(-10))
    # back: tapered shell, padded wings and a sheepskin centre
    secs=[]
    for z,w,d in((-.14,.40,.07),(-.05,.45,.085),(.12,.465,.090),(.28,.42,.085),(.39,.33,.072),(.43,.26,.052)):
        ring=[]
        for t in np.linspace(0,2*math.pi,25)[:-1]:
            cx,sy=math.cos(t),math.sin(t); e=.45; x=w/2*np.sign(cx)*abs(cx)**e; y=d*np.sign(sy)*abs(sy)**.75; y+=.035*(abs(x)/(w/2))**3*(1 if sy>-.2 else 0)
            ring.append(tuple(R@V((x,-.215+y,z))))
        secs.append(ring)
    o=loft(name+'back',secs,'leather',True,coll)
    S('btop',R@T(0,-.215,.405),.25,.095,.04,'leather',.018); S('fl',R@T(0,-.142,-.08),.29,.045,.45,'fleece',.02)
    hy,hz=(-.045,-.03) if name=='cap' else (0,0)      # his collar needs the room
    S('head',R@T(0,-.225+hy,.485+hz),.23,.075,.105,'leather',.034); S('headf',R@T(0,-.183+hy,.495+hz),.18,.022,.085,'fleece',.010)
    for s in(-1,1): tube(name+'post',[tuple(R@V((s*.06,-.22,.42))),tuple(R@V((s*.06,-.22,.52)))],.008,'metal',1,coll)
    # rear shell with a pocket and stitched lines
    S('shell',R@T(0,-.284,-.08),.36,.03,.42,'dark',.013); S('pocket',R@T(0,-.310,-.04),.30,.022,.19,'black',.01)
    for z in(.17,.27): tube(name+'st',[tuple(R@V((x,-.3045,z))) for x in(-.17,0,.17)],.0022,'teal',1,coll)
    # piping down both edges of the back, round the headrest, and rows of stitches
    def edge(z,s,w,d): x=s*w/2*.93; return tuple(R@V((x,-.215+d*.62+.035*.93**3,z)))
    prof=((-.10,.43,.08),(-.02,.452,.086),(.12,.465,.090),(.28,.42,.085),(.37,.35,.075))
    for s in(-1,1): tube(name+'pipe',[edge(z,s,w,d) for z,w,d in prof],.0045,'dark',1,coll)
    q=[(-.115,.50)]+[(-.082-.033*math.cos(t),.556+.034*math.sin(t)) for t in np.linspace(0,math.pi/2,6)]; q=q+[(-x,z) for x,z in q[::-1]]; tube(name+'pipe',[tuple(R@V((x,-.225+hy,z+hz))) for x,z in q],.0030,'dark',1,coll,n=1)
    # armrests on their pivots
    for s in(-1,1):
        S('arm',T(s*.285,.055,.075),.065,.36,.04,'leather',.018); S('armb',T(s*.285,-.15,-.03),.035,.05,.13,'dark',.012); S('piv',T(s*.262,-.15,.05),.03,.07,.07,'dark',.014)
    # harness: two shoulder straps over the back
    for s in(-1,1): tube(name+'strap',[tuple(R@V((s*.075,-.130,.10))),tuple(R@V((s*.080,-.128,.30))),tuple(R@V((s*.07,-.185,.455))),tuple(R@V((s*.055,-.272,.41))),tuple(R@V((s*.045,-.312,.30)))],.0095,'belt',1,coll)
    # pedestal and rails
    S('base',T(0,.03,-.42),.30,.34,.24,'dark',.03); S('foot',T(0,.03,-.485),.40,.52,.06,'metal',.015)
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    room(); SC=main_panel(); fcu(); overhead(); ped=pedestal(); side(-1); side(1); pedals(); extras(); fittings()
    return SC,ped
def panel_mesh():
    vs=[];fs=[];uv=[]
    for p in PANELS:
        b=len(vs); vs+=[tuple(p.M@V(q)) for q in((0,0,0),(p.w,0,0),(p.w,p.h,0),(0,p.h,0))]; fs.append([b,b+1,b+2,b+3])
        x,y=p.a; uv+=[(x/ATL,1-(y+p.ph)/ATL),((x+p.pw)/ATL,1-(y+p.ph)/ATL),((x+p.pw)/ATL,1-y/ATL),(x/ATL,1-y/ATL)]
    me=bpy.data.meshes.new('panels'); me.from_pydata(vs,[],fs); me.update(); l=me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',[c for u in uv for c in u])
    o=bpy.data.objects.new('panels',me); bpy.context.collection.objects.link(o); return o
def props_mesh(acc,name='props'):
    me=bpy.data.meshes.new(name); me.from_pydata(acc.v,[],acc.f); me.update()
    a=me.color_attributes.new('Alb','FLOAT_COLOR','CORNER'); e=me.color_attributes.new('Emi','FLOAT_COLOR','CORNER'); i=0
    for p,c,em in zip(me.polygons,acc.c,acc.e):
        for li in p.loop_indices: a.data[li].color=(*c,1); e.data[li].color=(c[0]*em,c[1]*em,c[2]*em,1)
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); return o
