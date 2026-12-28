"""Everything of the new captain that is not a picture, in one small file: a line of JSON, then plain number arrays."""
import sys, json, gzip, numpy as np, os; 
class Pack:
    def __init__(s): s.h={}; s.b=b''; s.meta={}
    def add(s,name,a,kind,scale=None,delta=False):
        """kind: i8 i16 u8 u16 u32; floats are stored as whole numbers over `scale`"""
        a=np.asarray(a); t={'i8':np.int8,'i16':np.int16,'u8':np.uint8,'u16':np.uint16,'u32':np.uint32}[kind]; e={'n':int(a.shape[0]),'c':int(a.shape[1]) if a.ndim>1 else 1,'t':kind}
        if scale is not None:
            if scale=='fit': o=(a.min(0)+a.max(0))/2; k=float(np.abs(a-o).max()/np.iinfo(t).max) or 1.; a=(a-o)/k; e['k']=k; e['o']=[float(x) for x in np.atleast_1d(o)]
            else: a=a*scale; e['k']=1/scale
            a=np.clip(np.round(a),np.iinfo(t).min,np.iinfo(t).max)
        a=a.astype(t).reshape(e['n'],e['c'])
        if delta: a=np.diff(a,axis=0,prepend=np.zeros((1,e['c']),t)).astype(t); e['d']=1      # wraps round, and unwraps the same way
        s.b+=b'\0'*(-len(s.b)%4); e['at']=len(s.b); s.h[name]=e; s.b+=a.T.tobytes()      # one column after another: smaller once zipped
    def write(s,p):
        h=json.dumps({'arrays':s.h,**s.meta},separators=(',',':')).encode(); h+=b' '*(-(len(h)+4)%4); d=np.uint32(len(h)).tobytes()+h+s.b; open(p,'wb').write(d); g=gzip.compress(d,9,mtime=0); open(p+'.gz','wb').write(g); print(os.path.basename(p),len(d)//1024,'KB, zipped',len(g)//1024,'KB'); return {k:v['n'] for k,v in s.h.items()}
def order(T,n):
    """number the points as the faces first use them, which zips and draws better"""
    seen=np.full(n,-1); k=0; out=[]
    for i in T.ravel():
        if seen[i]<0: seen[i]=k; k+=1; out.append(i)
    return np.array(out),seen
def main(out):
    from load_pilot import skinned,ridden
    z=np.load('shapes.npz') if os.path.exists('shapes.npz') else np.load('skinmesh2.npz'); body=skinned('body'); I0=body['ibm'][body['names'].index('head')]; P=Pack()
    V,N,UV,T,J,W=[z[k] for k in('V','N','UV','T','J','W')]; from strands import line,bearing; ov=V[:,1]-line(bearing(V)[0]); o,s=order(T,len(V)); T=s[T]; V,N,UV,J,W=V[o],N[o],UV[o],J[o],W[o]
    names=[str(x) for x in z['names']]; to=np.array([body['names'].index(n) if n in body['names'] else 0 for n in names]); use=np.unique(J[W>0]); assert all(names[i] in body['names'] for i in use); print('joints',[names[i] for i in use])
    from tune import bend,turned,LAUGH; V0=V; N=turned(V0,N); V=bend(V0)
    P.add('pos',V,'i16','fit',True); P.add('nor',N,'i8',127); P.add('uv',UV,'i16',30000,True); P.add('tri',T,'u16',None,True); P.add('jnt',to[J],'u8'); w=np.round(W*255); w[np.arange(len(w)),w.argmax(1)]+=255-w.sum(1); P.add('wgt',w,'u8')
    M=z['M'][:,o]; mn=[str(x) for x in z['mnames']] if 'mnames' in z else ['smile','blinkL','blinkR']
    for n,m in zip(mn,M):
        m=np.where(np.linalg.norm(m,axis=1,keepdims=True)>1e-9,bend(V0+m,LAUGH if n=='smile' else 1.)-V,0) if n!='smile' else bend(V0+m,LAUGH)-V
        i=np.where(np.linalg.norm(m,axis=1)>1.5e-5)[0]; P.add('m_'+n+'_i',i,'u16',None,True); P.add('m_'+n,m[i],'i16',1e6*1.0 if np.abs(m).max()<.032 else 5e5,True)
    P.meta['shapes']=mn; P.meta['toHead']=I0.T.ravel().tolist()      # from the body's own numbers to metres round the head bone, column by column
    from eyefit import balls; P.meta['eyes']=[[*bend(c).round(6).tolist(),round(float(r),6)] for c,r in balls()]
    
    for f in('strands.npz','lids.npz'):
        if os.path.exists(f):
            import importlib; importlib.import_module(f.split('.')[0]).pack(P)
    import mouth; mouth.pack(P)
    P.write(out)
if __name__=='__main__': main(sys.argv[1])
