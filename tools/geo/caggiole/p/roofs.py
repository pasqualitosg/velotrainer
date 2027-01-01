import sys;sys.path.insert(0,'/tmp/geo3/p')
from base import *
import pickle, shapely
from shapely.geometry import *
from shapely.ops import unary_union
from shapely.strtree import STRtree
from scipy.spatial import Delaunay
from scipy import ndimage as nd
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): import dem
Zc=np.load('demc.npy'); R=np.load('road.npz'); C,HR,SR=R['C'],R['H'],R['s']; line=LineString(C); rt=shapely.STRtree(shapely.points(C))
def ground(p):
    p=np.atleast_2d(p); return nd.map_coordinates(Zc,[(dem.y1-5-p[:,1])/10,(p[:,0]-dem.x0-5)/10],order=1,mode='nearest')
def hroad(p):  # (Höhe, Abstand, Index)
    d=np.hypot(C[:,0]-p[0],C[:,1]-p[1]); i=int(d.argmin()); return HR[i],d[i],i
TAN={'halle':.16,'spital':.02,'dach':.03,'duomo':.42,'agostino':.42,'gesu':.55,'bernardo':.5}
def dens(ring,step=2.6):
    q=np.array(ring.coords)[:-1]; out=[];seg=[]
    for i in range(len(q)):
        a,b=q[i],q[(i+1)%len(q)]; n=max(1,int(np.ceil(np.hypot(*(b-a))/step)))
        for k in range(n): out.append(a+(b-a)*k/n); seg.append(i)
    return np.array(out),np.array(seg),q
def make(B):
    polys=[orient(b[0].simplify(.2),1) for b in B] if False else [shapely.geometry.polygon.orient(b[0].simplify(.2),1) for b in B]
    tr=STRtree(polys); res=[]
    for bi,(p,(_,k,h)) in enumerate(zip(polys,B)):
        near=[j for j in tr.query(p.buffer(.8)) if j!=bi and polys[j].distance(p)<.7]; N=unary_union([polys[j].buffer(.75) for j in near]) if near else None
        rings=[p.exterior]+list(p.interiors); free=[];R_=[]
        for r in rings:
            q=np.array(r.coords)[:-1]; fl=[]
            for i in range(len(q)):
                l=LineString([q[i],q[(i+1)%len(q)]]); sh=(N is not None and l.length>.5 and l.intersection(N).length>.6*l.length); fl.append(0 if sh else 1)
                if not sh: free.append(l)
            R_.append((r,fl))
        if not free: free=[LineString(p.exterior.coords)]
        F=unary_union(free); t=TAN.get(k,.31); cap=6.5 if k=='stadt' else 14
        dz=lambda X: np.minimum(shapely.distance(shapely.points(X),F),cap)*t
        pts=[];meta=[]
        for ri,(r,fl) in enumerate(R_):
            d,seg,q=dens(r,2.6 if p.area<900 else 4)
            for i in range(len(d)): pts.append(d[i]); meta.append((ri,fl[seg[i]],seg[i]))
        pts=np.array(pts); nb=len(pts)
        # Firstlinie: Knickstellen des Abstandsfelds
        x0,y0,x1,y1=p.bounds; g=.35 if p.area<900 else .6; X,Y=np.meshgrid(np.arange(x0,x1+g,g),np.arange(y0,y1+g,g)); XY=np.c_[X.ravel(),Y.ravel()]; ins=shapely.contains_xy(p.buffer(-.7),XY[:,0],XY[:,1])
        ad=[]
        if ins.any():
            D_=np.zeros(len(XY)); D_[:]=np.minimum(shapely.distance(shapely.points(XY),F),cap); D2=D_.reshape(X.shape); lap=nd.gaussian_laplace(D2,1.0)/g; cand=np.flatnonzero(ins&(lap.ravel()<-.25)); cand=cand[np.argsort(-D_[cand])]
            step=1.9 if p.area<900 else 3
            for c in cand:
                if all((XY[c,0]-a[0])**2+(XY[c,1]-a[1])**2>step**2 for a in ad): ad.append(XY[c])
                if len(ad)>140: break
        V=np.vstack([pts,np.array(ad)]) if ad else pts
        try: T=Delaunay(V).simplices
        except Exception: continue
        cen=V[T].mean(1); T=T[shapely.contains_xy(p,cen[:,0],cen[:,1])]
        a=V[T]; ar=(a[:,1,0]-a[:,0,0])*(a[:,2,1]-a[:,0,1])-(a[:,2,0]-a[:,0,0])*(a[:,1,1]-a[:,0,1]); T=T[np.abs(ar)>.02]; ar=ar[np.abs(ar)>.02]; T=np.where((ar<0)[:,None],T[:,::-1],T)
        res.append(dict(i=bi,k=k,h=h,p=p,V=V,nb=nb,z=dz(V),T=T,meta=meta))
    return res
if __name__=='__main__':
    B=pickle.load(open('bld4.pkl','rb')); r=make(B); pickle.dump(r,open('roofs.pkl','wb')); print(len(r),'Dächer','Dreiecke',sum(len(x['T']) for x in r),'Wandpunkte',sum(x['nb'] for x in r),'Firsthöhe',np.percentile([x['z'].max() for x in r],[5,50,95]).round(1))
