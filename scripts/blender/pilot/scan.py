"""His 3D bust: loading it, seeing it without light, and finding his features on it."""
import bpy, numpy as np, math, cv2, os
from mathutils import Vector
from mathutils.bvhtree import BVHTree
BUST=os.environ.get('BUST','bust')  # the folder with his scan, which stays private: bust.glb and its colour picture bust_color.png
GLB=os.path.join(BUST,'bust.glb')
def load():
    """verts (Blender axes, metres), triangles, per-corner uv, per-face part (0 skin 1 cloth 2 base)"""
    if os.path.exists('scan.npz'): z=np.load('scan.npz'); return z['V'],z['F'],z['UV'],z['M']
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB); o=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]; me=o.data; me.calc_loop_triangles(); T=me.loop_triangles
    V=np.array([o.matrix_world@v.co for v in me.vertices]); F=np.array([t.vertices for t in T]); L=np.array([t.loops for t in T]); M=np.array([t.material_index for t in T]); uv=np.array([x.uv for x in me.uv_layers[0].data]); np.savez('scan.npz',V=V,F=F,UV=uv[L],M=M); return V,F,uv[L],M
def tree(V,F): return BVHTree.FromPolygons([tuple(p) for p in V],[tuple(int(i) for i in f) for f in F])
TEX=None
def color(uv):
    """texture colour (BGR 0..255) at uv, bilinear"""
    global TEX
    if TEX is None: TEX=cv2.imread(os.path.join(BUST,'bust_color.png'))
    h,w=TEX.shape[:2]; x=(uv[...,0]*w-.5).astype(np.float32); y=((1-uv[...,1])*h-.5).astype(np.float32); s=x.shape; x=x.reshape(-1); y=y.reshape(-1); o=np.zeros((len(x),3),np.float32)
    for a in range(0,len(x),30000): o[a:a+30000]=cv2.remap(TEX,x[a:a+30000][None],y[a:a+30000][None],cv2.INTER_LINEAR)[0]
    return o.reshape(*s,3)
def bary(p,a,b,c):
    v0,v1,v2=b-a,c-a,p-a; d00=(v0*v0).sum(-1); d01=(v0*v1).sum(-1); d11=(v1*v1).sum(-1); d20=(v2*v0).sum(-1); d21=(v2*v1).sum(-1); k=d00*d11-d01*d01+1e-20; v=(d11*d20-d01*d21)/k; w=(d00*d21-d01*d20)/k; return np.stack([1-v-w,v,w],-1)
def view(V,F,UV,bv,c,right,up,half,n=900):
    """an unlit parallel view: image, and where each pixel is on the surface"""
    right,up=np.array(right,float),np.array(up,float); fw=np.cross(up,right); yy,xx=np.mgrid[0:n,0:n]; s=2*half/n; P=c+((xx+.5)*s-half)[...,None]*right-((yy+.5)*s-half)[...,None]*up; hit=np.full((n,n,3),np.nan); fi=np.full((n,n),-1)
    for i in range(n):
        for j in range(n):
            h=bv.ray_cast(Vector(P[i,j]-fw*.5),Vector(fw),1.)
            if h[0] is not None: hit[i,j]=h[0]; fi[i,j]=h[2]
    im=np.zeros((n,n,3),np.float32); k=fi>=0; f=F[fi[k]]; w=bary(hit[k],V[f[:,0]],V[f[:,1]],V[f[:,2]]); im[k]=color((UV[fi[k]]*w[...,None]).sum(1)); return im,hit
if __name__=='__main__':
    V,F,UV,M=load(); print(V.min(0),V.max(0),np.bincount(M)); bv=tree(V,F)
    import sys; a=sys.argv[1]
    if a=='f': im,h=view(V,F,UV,bv,np.array([-.003,0,.29]),(1,0,0),(0,0,1),.13)
    if a=='l': im,h=view(V,F,UV,bv,np.array([0,-.02,.29]),(0,1,0),(0,0,1),.15)      # from +x (his left)
    if a=='r': im,h=view(V,F,UV,bv,np.array([0,-.02,.29]),(0,-1,0),(0,0,1),.15)
    cv2.imwrite(f'v_{a}.png',im); np.save(f'v_{a}.npy',h)
