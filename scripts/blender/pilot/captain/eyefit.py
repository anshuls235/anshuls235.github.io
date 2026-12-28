import sys
import numpy as np; from load_pilot import ridden
def balls():
    o=[]
    for e in('eye0','eye1'):
        q=ridden(e)['V']; A=np.c_[2*q,np.ones(len(q))]; s=np.linalg.lstsq(A,(q**2).sum(1),rcond=None)[0]; c=s[:3]; r=np.sqrt(s[3]+c@c); o.append((c,r))
    return o
if __name__=='__main__': print([(c.round(5),r.round(5)) for c,r in balls()])
