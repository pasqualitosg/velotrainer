import sys;sys.path.insert(0,'/tmp/geo2')
from spots import *
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): import dem
from scipy.interpolate import CubicSpline
import scipy.sparse as sp, scipy.sparse.linalg as sl
Q=np.load('center.npy'); L=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]
s1=np.arange(0,L[-1],1.0); s1=np.r_[s1,L[-1]] if L[-1]-s1[-1]>.3 else s1
C=np.c_[CubicSpline(L,Q[:,0])(s1),CubicSpline(L,Q[:,1])(s1)]          # Mitte je Meter
def near(p):
    d=np.hypot(C[:,0]-p[0],C[:,1]-p[1]); i=d.argmin(); return i,d[i]
bad=[(726562+(380.5)*.3,4775522+(800-188)*.3)]
sel=[]
Zc=None
def corr():
    """Geländeraster mit den gemessenen Höhen der amtlichen Karte verbessern"""
    Z=dem.Zf.copy(); ny,nx=Z.shape
    ex=[k for k,s in enumerate(SPOT) if abs(s[2]-dem.z(s[None,:2])[0])>12]       # Brücke
    K=[k for k in range(len(SPOT)) if k not in ex]; S=SPOT[K]
    for sig in (45,22,11):
        g=np.zeros_like(Z); w=np.zeros_like(Z)+ (.35 if sig>20 else .25)
        from scipy.ndimage import map_coordinates
        r=S[:,2]-map_coordinates(Z,[(dem.y1-5-S[:,1])/10,(S[:,0]-dem.x0-5)/10],order=1)
        for (x,y,h),e in zip(S,r):
            c=(x-dem.x0-5)/10; q=(dem.y1-5-y)/10; R=int(3*sig/10)+1
            r0,r1=max(0,int(q)-R),min(ny,int(q)+R+2); c0,c1=max(0,int(c)-R),min(nx,int(c)+R+2)
            yy,xx=np.mgrid[r0:r1,c0:c1]; k=np.exp(-((xx-c)**2+(yy-q)**2)*50/sig**2); g[r0:r1,c0:c1]+=k*e; w[r0:r1,c0:c1]+=k
        Z+=g/w
    r=S[:,2]-map_coordinates(Z,[(dem.y1-5-S[:,1])/10,(S[:,0]-dem.x0-5)/10],order=1); print('Rest nach Korrektur: Median',np.median(np.abs(r)).round(2),'90 %',np.percentile(np.abs(r),90).round(2))
    return Z
if __name__=='__main__':
    Z=corr(); np.save('demc.npy',Z); from scipy.ndimage import map_coordinates
    zz=lambda p: map_coordinates(Z,[(dem.y1-5-p[:,1])/10,(p[:,0]-dem.x0-5)/10],order=1)
    n=len(C); h=zz(C); w=np.full(n,1/1.6**2)
    br=near(bad[0])[0]; print('Brücke bei',s1[br]); w[(s1>s1[br]-80)&(s1<s1[br]+75)]*=.001
    w[s1>6390]=1/6.0**2
    A=[]
    for x,y,v in SPOT:
        i,d=near((x,y)); lim=5.5 if s1[i]>6300 else 6.5
        if d<lim: A.append((i,v,d)); w[max(0,i-1):i+2]+=60*np.exp(-(d/4)**2); h[max(0,i-1):i+2]=v
    print('Stützpunkte auf der Strasse',len(A)); print([(int(s1[i]),v) for i,v,d in sorted(A)])
    for i,v in ((n-1,602.0),(n-10,601.8)): h[max(0,i-2):i+1]=v; w[max(0,i-2):i+1]=60
    lam=np.where(s1<6300,9e6,5e6).astype(float); lam=np.where(s1>7170,6e4,lam)[1:-1]; D2=sp.diags([1,-2,1],[0,1,2],shape=(n-2,n)); M=sp.diags(w)+D2.T@sp.diags(lam)@D2
    H=sl.spsolve(M.tocsc(),w*h); H2=H.copy(); g=np.gradient(H,s1)*100
    print('Länge',L[-1].round(1),'Start',H[0].round(1),'Ziel',H[-1].round(1),'Aufstieg',np.maximum(np.diff(H),0).sum().round(0),'Steigung max',g.max().round(1),'bei',s1[g.argmax()],'min',g.min().round(1),s1[g.argmin()])
    for d in range(0,7218,300): print(d,H[d].round(1),g[d].round(1),end=' | ')
    np.savez('road.npz',C=C,H=H,s=s1)
