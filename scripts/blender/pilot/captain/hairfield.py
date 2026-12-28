"""Which way the hair on his face lies, on the skin map: across and down. The beard runs down to the chin, the moustache out from the middle, the brows out to their tails."""
import numpy as np
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def lie(x,y):
    sx=np.sign(x-.5); ax=np.abs(x-.5); dx=np.zeros_like(x); dy=np.ones_like(x)
    # beard: straight down by the ears, turning in toward the chin along the jaw, down again under the lip
    k=S(.60,.86,y)*S(.05,.16,ax); dx=-sx*.75*k*S(.40,.25,ax); dy=1-.35*k
    # moustache
    m=S(.835,.80,y)*S(.150,.125,ax)*S(.63,.66,y)*np.where(y>.79,S(.085,.10,ax),1); mx=sx*(.10+.75*S(.0,.09,ax)); dx=dx*(1-m)+mx*m; dy=dy*(1-m)+.9*m
    # brows
    b=(y<.50)&(ax>.02)&(ax<.27)&(y>.38); t=(ax-.045)/.17; mid=.447-.030*np.sin(np.clip(t,0,1)*2.2); up=(mid-y)/.022      # above the middle line hairs come down a little, below it they go up
    bx=sx*(.24+.9*S(.0,.35,t)); by=-.50*S(.34,.0,t)+S(.15,.5,t)*(.42*np.clip(up,-1,1)+.25*S(.5,1.,t)); dx=np.where(b,bx,dx); dy=np.where(b,by,dy)
    n=np.hypot(dx,dy)+1e-9; return dx/n,dy/n
