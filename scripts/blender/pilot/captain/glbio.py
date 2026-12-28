import json,struct,numpy as np
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class G:
    def __init__(s,p):
        d=open(p,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; s.j=json.loads(d[20:20+n]); s.b=d[20+n+8:]
    def acc(s,i):
        a=s.j['accessors'][i]; v=s.j['bufferViews'][a['bufferView']]; t=CT[a['componentType']]; c=NC[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',0) or np.dtype(t).itemsize*c
        x=np.ndarray((a['count'],c),t,s.b,o,(st,np.dtype(t).itemsize)).astype(np.float64)
        if a.get('normalized'): x=np.maximum(x/{np.int8:127,np.uint8:255,np.int16:32767,np.uint16:65535}[t],-1)
        if 'sparse' in a: raise Exception('sparse')
        return x
    def local(s,n):
        from math import sqrt
        n=s.j['nodes'][n]
        if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
        T=np.eye(4); q=n.get('rotation',[0,0,0,1]); x,y,z,w=q; R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]); T[:3,:3]=R*np.array(n.get('scale',[1,1,1])); T[:3,3]=n.get('translation',[0,0,0]); return T
    def world(s,n):
        par={c:i for i,x in enumerate(s.j['nodes']) for c in x.get('children',[])}; M=s.local(n)
        while n in par: n=par[n]; M=s.local(n)@M
        return M
    def node(s,name): return [i for i,n in enumerate(s.j['nodes']) if n.get('name')==name]
