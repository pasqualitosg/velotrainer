import numpy as np, json
Z=np.load('osm.npz'); u=Z['u']; d=Z['d']
R=np.load('/tmp/geo2/road.npz'); C=R['C']; s=R['s']
print({k:R[k].shape for k in R.files}, s[:3], s[-3:])
# neue Linie bis zum Treffpunkt, dann alte Strassenmitte
j=None
dd=np.arange(0,5300,2.); p=np.c_[np.interp(dd,d,u[:,0]),np.interp(dd,d,u[:,1])]
for i,q in enumerate(p):
    if dd[i]<4800: continue
    r=np.hypot(*(C-q).T); k=r.argmin()
    if r[k]<2.2: j=(i,k); break
print('join d',dd[j[0]],'old s',s[j[1]])
k0=j[1]; 
# Anfang: alte Linie so lange wie beide gleich sind
r0=[np.hypot(*(C[:800]-q).T).min() for q in p[:300]]
for i in range(0,300,10): print(int(dd[i]),round(r0[i],1),end=' | ')
L=np.r_[p[:j[0]],C[k0:]]; keep=np.r_[True,np.hypot(*np.diff(L,axis=0).T)>.05]; L=L[keep]
D=np.r_[0,np.cumsum(np.hypot(*np.diff(L,axis=0).T))]
np.savez('line.npz',P=L,D=D,join=np.array([dd[j[0]],s[k0]])); print('\nLänge',D[-1])
