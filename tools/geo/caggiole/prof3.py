import numpy as np, scipy.sparse as sp, scipy.sparse.linalg as sl
from scipy.ndimage import map_coordinates
from scipy.interpolate import CubicSpline
Z=np.load('/tmp/geo2/demc.npy'); R=np.load('/tmp/geo2/road.npz'); CO,HO,SO=R['C'],R['H'],R['s']; J=4793
q=np.load('center3.npy'); k=int(np.hypot(*(CO-q[-1]).T).argmin()); q=np.vstack([q[:-1],CO[k:J+1:2] if (J-k)%2==0 else CO[k+1:J+1:2]]); L=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; n=int(round(L[-1])); S0=J-n
if S0%2: n-=1; S0+=1
u=np.linspace(0,L[-1],n+1); C=np.c_[CubicSpline(L,q[:,0])(u),CubicSpline(L,q[:,1])(u)]; s=np.arange(S0,J+1.); print('Länge',L[-1].round(1),'S0',S0)
h=map_coordinates(Z,[(4779600-5-C[:,1])/10,(C[:,0]-724600-5)/10],order=1); w=np.full(n+1,1/1.6**2)
for i in range(n+1):
    if 45<i<n-25: continue
    d=np.hypot(*(CO-C[i]).T); j=d.argmin()
    if d[j]<2.5: h[i]=HO[j]; w[i]=40
N=n+1; lam=np.full(N-2,7e6); D2=sp.diags([np.ones(N-2),-2*np.ones(N-2),np.ones(N-2)],[0,1,2],shape=(N-2,N)); H=sl.spsolve((sp.diags(w)+D2.T@sp.diags(lam)@D2).tocsc(),w*h); g=np.gradient(H,s)*100
print('Rest',np.abs(H-h).mean().round(2),np.abs(H-h).max().round(1)); e_=HO[J]-H[n]; x_=np.clip((np.arange(n+1)-(n-90))/90,0,1); H=H+e_*x_*x_*(3-2*x_); b=SO>J; C=np.vstack([C,CO[b]]); H=np.r_[H,HO[b]]; s=np.r_[s,SO[b]]
i=n; print('Knick',np.diff(H)[i-3:i+3].round(3), np.hypot(*np.diff(C,axis=0).T)[i-3:i+3].round(2)); np.savez('road3.npz',C=C,H=H,s=s); print('Aufstieg',np.maximum(np.diff(H),0).sum().round(0),'Gesamt',(s[-1]-s[0]).round(1))
