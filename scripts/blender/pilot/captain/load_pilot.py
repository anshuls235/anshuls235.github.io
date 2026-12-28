from where import FIRST
import sys
from glbio import G; import numpy as np
g=G(FIRST+'pilot.glb'); J=g.j
def skinned(name):
    n=[x for x in J['nodes'] if x.get('name')==name and 'skin' in x][0]; p=J['meshes'][n['mesh']]['primitives'][0]; a=p['attributes']; s=J['skins'][n['skin']]
    d=dict(V=g.acc(a['POSITION']),N=g.acc(a['NORMAL']),UV=g.acc(a['TEXCOORD_0']) if 'TEXCOORD_0' in a else None,J=g.acc(a['JOINTS_0']).astype(int),W=g.acc(a['WEIGHTS_0']),T=g.acc(p['indices']).astype(int).reshape(-1,3),names=[J['nodes'][i]['name'] for i in s['joints']],ibm=g.acc(s['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1),M=[g.acc(t['POSITION']) for t in p.get('targets',[])])
    if 'COLOR_0' in a: d['C']=g.acc(a['COLOR_0'])
    return d
H=skinned('head'); hi=[i for i,n in enumerate(J['skins'][1]['joints']) if J['nodes'][n]['name']=='head'][0]
IB=H['ibm'][hi]; print('ibm det',np.linalg.det(IB[:3,:3]),IB.round(4))
def ridden(name):
    i=[i for i,x in enumerate(J['nodes']) if x.get('name')==name and 'mesh' in x][0]; m=J['nodes'][i]['mesh']; p=J['meshes'][m]['primitives'][0]; a=p['attributes']; L=g.local(i); V=g.acc(a['POSITION']); N=g.acc(a['NORMAL']); R=L[:3,:3]
    n=N@np.linalg.inv(R); n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-12; return dict(V=V@R.T+L[:3,3],N=n,UV=g.acc(a['TEXCOORD_0']) if 'TEXCOORD_0' in a else None,T=g.acc(p['indices']).astype(int).reshape(-1,3),L=L)

# everything below is in the head bone's own frame, in metres: x to his left, y up, z ahead
HB=H['V']@IB[:3,:3].T+IB[:3,3]; HN=H['N']@np.linalg.inv(IB[:3,:3]); HN/=np.linalg.norm(HN,axis=1,keepdims=True); HM=[m@IB[:3,:3].T for m in H['M']]
