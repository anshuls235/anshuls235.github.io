"""Procedural materials for the flight deck: leather with creases, sheepskin, moulded
plastic with worn edges, stitched vinyl, carpet. All in Cycles nodes, baked for the web."""
import bpy, math
class N:
    def __init__(s,m): s.nt=m.node_tree; s.n=s.nt.nodes; s.co=s.add('ShaderNodeNewGeometry').outputs['Position']; s.nrm=s.n[-1].outputs['Normal']
    def add(s,t,**k):
        n=s.n.new(t)
        for a,b in k.items(): setattr(n,a,b)
        return n
    def link(s,a,b): s.nt.links.new(a,b)
    def put(s,sock,v):
        if hasattr(v,'is_output') or isinstance(v,bpy.types.NodeSocket): s.link(v,sock)
        else: sock.default_value=v
    def math(s,op,a,b=0.,c=0.,clamp=False):
        n=s.add('ShaderNodeMath',operation=op); n.use_clamp=clamp
        for i,v in enumerate((a,b,c)): s.put(n.inputs[i],v)
        return n.outputs[0]
    def ramp(s,x,a,b,lo=0.,hi=1.):
        n=s.add('ShaderNodeMapRange',interpolation_type='SMOOTHSTEP'); s.put(n.inputs[0],x); n.inputs[1].default_value=a; n.inputs[2].default_value=b; n.inputs[3].default_value=lo; n.inputs[4].default_value=hi; return n.outputs[0]
    def scale(s,x,y,z,rot=(0,0,0)):
        n=s.add('ShaderNodeMapping'); s.link(s.co,n.inputs[0]); n.inputs['Scale'].default_value=(x,y,z); n.inputs['Rotation'].default_value=rot; return n.outputs[0]
    def noise(s,sc,det=4,rough=.55,dist=0.,vec=None):
        n=s.add('ShaderNodeTexNoise'); s.link(vec or s.co,n.inputs['Vector']); n.inputs['Scale'].default_value=sc; n.inputs['Detail'].default_value=det; n.inputs['Roughness'].default_value=rough; n.inputs['Distortion'].default_value=dist; return n.outputs[0]
    def cracks(s,sc,vec=None,warp=.03):
        w=s.add('ShaderNodeTexNoise'); s.link(vec or s.co,w.inputs['Vector']); w.inputs['Scale'].default_value=sc*.7
        a=s.add('ShaderNodeVectorMath',operation='MULTIPLY_ADD'); s.link(w.outputs['Color'],a.inputs[0]); a.inputs[1].default_value=(warp,)*3; s.link(vec or s.co,a.inputs[2])
        v=s.add('ShaderNodeTexVoronoi',feature='DISTANCE_TO_EDGE'); s.link(a.outputs[0],v.inputs['Vector']); v.inputs['Scale'].default_value=sc; return v.outputs[0]
    def sep(s,v=None):
        n=s.add('ShaderNodeSeparateXYZ'); s.link(v or s.co,n.inputs[0]); return n.outputs
    def mix(s,f,a,b,mode='MIX'):
        n=s.add('ShaderNodeMix',data_type='RGBA',blend_type=mode); s.put(n.inputs[0],f); s.put(n.inputs[6],a if not isinstance(a,tuple) else (*a[:3],1)); s.put(n.inputs[7],b if not isinstance(b,tuple) else (*b[:3],1)); return n.outputs[2]
    def line(s,x,at,w):
        """1 on a groove of width w at value `at`"""
        d=s.math('ABSOLUTE',s.math('SUBTRACT',x,at)); return s.ramp(d,w,w*.35)
    def bump(s,h,dist,strength=1.,base=None):
        n=s.add('ShaderNodeBump'); s.put(n.inputs['Height'],h); n.inputs['Distance'].default_value=dist; n.inputs['Strength'].default_value=strength
        if base: s.link(base,n.inputs['Normal'])
        return n.outputs[0]
    def edge(s,r):
        """bright where a rounded edge turns: rubbed corners"""
        b=s.add('ShaderNodeBevel'); b.samples=6; b.inputs['Radius'].default_value=r
        d=s.add('ShaderNodeVectorMath',operation='DOT_PRODUCT'); s.link(b.outputs[0],d.inputs[0]); s.link(s.nrm,d.inputs[1]); return s.ramp(d.outputs['Value'],.995,.86)
    def dirt(s,r):
        a=s.add('ShaderNodeAmbientOcclusion'); a.samples=8; a.inputs['Distance'].default_value=r; return s.ramp(a.outputs['AO'],.75,.15)
def tone(c,k): return tuple(min(1,x*k) for x in c)
def make(name,kind,col,rough=.6,spec=.25):
    m=bpy.data.materials.new(name); m.use_nodes=True; g=N(m); b=m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=rough; b.inputs['Specular IOR Level'].default_value=spec
    if kind=='leather':
        # soft hide: broad colour, fine creases where it folds, pressed hollows; no cracks
        mot=g.noise(4,4,.6); c=g.mix(g.ramp(mot,.3,.72),tone(col,.78),tone(col,1.16))
        w1=g.noise(30,3,.55,1.6,g.scale(.55,.55,1.7)); w2=g.noise(75,2,.5,1.0,g.scale(.8,.8,1.5)); mask=g.ramp(g.noise(5,2),.42,.66)
        cr=g.math('MULTIPLY',g.ramp(g.math('ABSOLUTE',g.math('SUBTRACT',w1,.5)),.035,.0),mask); cf=g.ramp(g.math('ABSOLUTE',g.math('SUBTRACT',w2,.5)),.05,.0)
        c=g.mix(g.math('MULTIPLY',cr,.30),c,tone(col,.38)); c=g.mix(g.math('MULTIPLY',cf,.12),c,tone(col,.5))
        c=g.mix(g.math('MULTIPLY',g.edge(.014),.40),c,tone(col,1.7)); c=g.mix(g.math('MULTIPLY',g.dirt(.05),.8),c,tone(col,.18))
        h=g.math('SUBTRACT',g.math('MULTIPLY',g.noise(7,2),1.6),g.math('ADD',g.math('MULTIPLY',cr,.22),g.math('MULTIPLY',cf,.06)))
        nr=g.bump(h,.012,.8)
    elif kind=='fleece':
        t=g.noise(60,3,.6,.8); u=g.noise(20,2,.5,.5); c=g.mix(g.ramp(t,.28,.72),tone(col,.80),tone(col,1.10)); c=g.mix(g.math('MULTIPLY',g.dirt(.04),.6),c,tone(col,.3)); nr=g.bump(g.math('ADD',t,g.math('MULTIPLY',u,1.8)),.010,.75)
    elif kind=='carpet':
        t=g.noise(160,3,.7); c=g.mix(g.ramp(t,.35,.65),tone(col,.55),tone(col,1.6)); c=g.mix(g.math('MULTIPLY',g.ramp(g.noise(3,4),.52,.7),.4),c,(.09,.075,.06)); nr=g.bump(t,.006,1.)
    elif kind=='metal':
        t=g.noise(60,4,.6,0,g.scale(1,1,.06)); c=g.mix(g.ramp(t,.3,.7),tone(col,.75),tone(col,1.2)); c=g.mix(g.math('MULTIPLY',g.dirt(.02),.8),c,tone(col,.2)); nr=g.bump(t,.001,.4)
    else:
        # moulded plastic and painted panel: specks, scuffs, rubbed corners, grime in the joins, dust on top
        sp=g.noise(150,2,.6); mot=g.noise(3.2,5,.6); c=g.mix(g.ramp(mot,.3,.72),tone(col,.78),tone(col,1.18)); c=g.mix(g.math('MULTIPLY',g.ramp(sp,.56,.72),.30),c,tone(col,1.8))
        sc=g.noise(26,3,.7,.4,g.scale(.10,1,2.4,(.3,.2,.5))); c=g.mix(g.math('MULTIPLY',g.math('MULTIPLY',g.ramp(sc,.66,.72),g.ramp(g.noise(4,2),.48,.6)),.35),c,tone(col,2.6))
        h=g.math('MULTIPLY',sp,.12); x,y,z=g.sep()
        if kind in('lining','vinyl'):
            gr=[]
            if kind=='lining':
                for q in(-.86,-.24,.42): gr.append(g.line(y,q,.006))
                ax=g.math('ABSOLUTE',x)
                for q in(.50,.93): gr.append(g.line(ax,q,.005))
            else:
                # quilted: seams every 11 cm along the wall, a stitch line either side
                f=g.math('ABSOLUTE',g.math('SUBTRACT',g.math('FRACT',g.math('DIVIDE',g.math('ADD',y,5.),.14)),.5)); gr.append(g.ramp(f,.45,.5)); pad=g.math('POWER',g.math('MULTIPLY',f,2.),4.); h=g.math('SUBTRACT',h,g.math('MULTIPLY',pad,.9))
                for q in(.50,.72): gr.append(g.line(z,q,.006))
            s_=gr[0]
            for q in gr[1:]: s_=g.math('MAXIMUM',s_,q)
            c=g.mix(g.math('MULTIPLY',s_,.85),c,tone(col,.12)); h=g.math('SUBTRACT',h,g.math('MULTIPLY',s_,.6))
            h=g.math('ADD',h,g.math('MULTIPLY',g.noise(4,2),.5))
        c=g.mix(g.math('MULTIPLY',g.edge(.007),.55),c,tone([max(q,.05) for q in col],2.4)); c=g.mix(g.math('MULTIPLY',g.dirt(.035),.8),c,tone(col,.16))
        up=g.sep(g.nrm)[2]; c=g.mix(g.math('MULTIPLY',g.math('MULTIPLY',g.ramp(up,.55,.95),g.ramp(g.noise(8,5,.7),.35,.75)),.30),c,(.20,.165,.13))
        nr=g.bump(h,.008,.8)
    g.link(c,b.inputs['Base Color']); g.link(nr,b.inputs['Normal']); return m
KIND=dict(leather='leather',fleece='fleece',floor='carpet',metal='metal',shell='lining',pad='vinyl',belt='carpet')
ROUGH=dict(leather=.5,fleece=.95,metal=.35,floor=1.,belt=.9)
