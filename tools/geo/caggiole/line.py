import json,numpy as np
from pyproj import Transformer
T=Transformer.from_crs(4326,25832,always_xy=True)
def dec(s,f=1e6):
    p=[];i=la=lo=0
    while i<len(s):
        r=[]
        for _ in (0,1):
            b=0;sh=0
            while 1:
                c=ord(s[i])-63;i+=1;b|=(c&31)<<sh;sh+=5
                if c<32: break
            r.append(~(b>>1) if b&1 else b>>1)
        la+=r[0];lo+=r[1];p.append((la/f,lo/f))
    return np.array(p)
if __name__=='__main__':
    q=dec(json.load(open('sp17.json'))); u=np.array(T.transform(q[:,1],q[:,0])).T; d=np.r_[0,np.cumsum(np.hypot(*np.diff(u,axis=0).T))]; print(len(q),d[-1],q[0],q[-1],'grösster Schritt',np.diff(d).max())
    Z=np.load('/tmp/geo2/road.npz'); C,S=Z['C'],Z['s']
    dd=np.array([np.hypot(*(C-p).T).min() for p in u]); ii=np.array([np.hypot(*(C-p).T).argmin() for p in u])
    for k in range(0,len(u),12): print(int(d[k]),np.round(u[k]-[726000,4774000]),'Abstand alte Strecke',round(dd[k],1),int(S[ii[k]]))
    np.savez('osm.npz',u=u,d=d)
