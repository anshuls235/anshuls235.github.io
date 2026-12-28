"""The last few millimetres of likeness. Measured against his groomed selfie and his smile photo, the scan sets the eyes too far apart, the jaw too wide low down and the lower face too short. This bends the space round the head so that skin, eyes, hair, beard and mouth all move together, just before they are packed. Lengths in mm, in the head bone's frame."""
import numpy as np
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
EYES,WINGS,CHIN,CORNER,TEMPLE,DROP,POINT=1.75,1.0,.105,.055,2.5,(2.4,2.8),.28; MID=1.
def bend(p,drop=1.):
    """p in metres. `drop` is how much of the longer lower face to take: all of it at rest; laughing, his jaw is already as low as in the photo"""
    q=np.asarray(p,float)*1000; x,y,z=q[...,0]-MID,q[...,1],q[...,2]; a=np.abs(x); s=np.sign(x); front=S(-15,30,z)
    dx=-s*EYES*S(6,17,a)*S(66,49,a)*S(4,20,y)*S(74,56,y)*S(20,50,z)
    dx-=s*WINGS*S(4,14,a)*S(32,18,a)*S(-26,-12,y)*S(24,8,y)*S(80,95,z)
    neck=S(-118,-84,y); dx-=x*(CORNER*S(-2,-42,y)+CHIN*S(-42,-72,y)+POINT*(1-drop)*S(-58,-82,y))*front*S(-124,-98,y)      # the jaw, drawn in more the lower it gets
    dx+=s*TEMPLE*S(44,62,a)*S(26,52,y)*S(118,92,y)*S(74,48,z)      # the sides of his hair stand wider than the scan's
    dy=-(DROP[0]*S(2,-26,y)+DROP[1]*S(-34,-62,y))*drop*neck*S(-40,10,z)
    return np.asarray(p)+np.stack([dx,dy,0*dx],-1)/1000
def turned(p,n,drop=1.,e=2e-4):
    """the normals after the bend"""
    J=np.stack([(bend(p+e*k,drop)-bend(p-e*k,drop))/(2*e) for k in np.eye(3)],-1); m=np.einsum('...ji,...j->...i',np.linalg.inv(J),n); return m/(np.linalg.norm(m,axis=-1,keepdims=True)+1e-12)
LAUGH=.35
