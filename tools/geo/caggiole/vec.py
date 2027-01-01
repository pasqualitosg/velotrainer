"""Häuser und Strassenflächen aus dem Kataster (Agenzia delle Entrate, CC BY 4.0) in Vielecke umwandeln"""
import cv2,numpy as np,pickle
from scipy import ndimage as nd
from shapely.geometry import Polygon,MultiPolygon
from kat import X0,Y0,X1,Y1,px
M=cv2.imread('kat.png').astype(int); B,G,R=M[...,0],M[...,1],M[...,2]
soft=np.clip((R-G-60)/45.,0,1)*np.clip((120-B)/60.,0,1)     # 1 = orange
soft=np.maximum(soft,0); m=(soft>.5); m=nd.binary_closing(m,np.ones((2,2)))
l,n=nd.label(m); obj=nd.find_objects(l); out=[]
def refine(c,eps):
    """Ecken finden, jede Wand als Gerade durch die Randpunkte, Ecken = Schnitt der Geraden"""
    c=c[:,0,:].astype(float); k=cv2.approxPolyDP(c.astype(np.float32)[:,None],eps,True)[:,0,:].astype(float)
    if len(k)<4: return k
    idx=[int(np.hypot(*(c-q).T).argmin()) for q in k]; L=[]
    for a,b in zip(idx,idx[1:]+idx[:1]):
        s=c[a:b+1] if b>a else np.vstack([c[a:],c[:b+1]]); 
        t=s[1:-1] if len(s)>6 else s; 
        if len(s)>12: t=s[3:-3]
        p=t.mean(0); u=np.linalg.svd(t-p)[2][0] if len(t)>2 else (s[-1]-s[0])/max(np.hypot(*(s[-1]-s[0])),1e-6); L.append((p,u,np.hypot(*(s[-1]-s[0]))))
    # fast rechte Winkel genau rechtwinklig: Hauptrichtung des Hauses
    an=np.array([np.arctan2(u[1],u[0]) for _,u,_ in L]); w=np.array([q[2] for q in L]); main=np.angle((w**1.5*np.exp(4j*an)).sum())/4; res=[]
    for (p,u,w_),a in zip(L,an):
        d=(a-main+np.pi/4)%(np.pi/2)-np.pi/4
        if abs(d)<np.radians(9 if w_<14 else 5): a2=a-d; u=np.array([np.cos(a2),np.sin(a2)])
        res.append((p,u))
    P=[]
    for i in range(len(res)):
        (p,u),(q,v)=res[i-1],res[i]; dt=u[0]*v[1]-u[1]*v[0]
        if abs(dt)<.17: P.append(k[i]); continue
        t=((q[0]-p[0])*v[1]-(q[1]-p[1])*v[0])/dt; x=p+u*t; P.append(x if np.hypot(*(x-k[i]))<4 else k[i])
    return np.array(P)
U=4
for i,sl in enumerate(obj):
    a=(l[sl]==i+1)
    if a.sum()*px*px<5: continue
    a=np.pad(a,3); s=np.pad(soft[sl],3)*nd.binary_dilation(a,iterations=2); s=cv2.resize(s.astype(np.float32),None,fx=U,fy=U,interpolation=cv2.INTER_CUBIC); b=(s>.5).astype(np.uint8); b=nd.binary_fill_holes(b).astype(np.uint8) if a.sum()*px*px<2000 else b
    cs,hi=cv2.findContours(b,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE); rings=[]
    for c,h in zip(cs,hi[0]):
        if cv2.contourArea(c)*(px/U)**2<(5 if h[3]<0 else 15): continue
        big=cv2.contourArea(c)*(px/U)**2; q=refine(c,(1.1 if big>60 else .95)*U); q=(q+.5)/U-3; rings.append((h[3]<0,np.c_[X0+(q[:,0]+sl[1].start)*px,Y1-(q[:,1]+sl[0].start)*px]))
    ext=[r for o,r in rings if o]; hol=[r for o,r in rings if not o]
    for e in ext:
        p=Polygon(e); p=p if p.is_valid else p.buffer(0)
        if p.is_empty: continue
        p=p if p.geom_type=='Polygon' else max(p.geoms,key=lambda g:g.area)
        for h in hol:
            q=Polygon(h); 
            if q.is_valid and p.contains(q.representative_point()): p=p.difference(q)
        p=p.buffer(.36,join_style=2)         # halbe Strichbreite des Umrisses
        p=p if p.geom_type=='Polygon' else max(p.geoms,key=lambda g:g.area)
        if p.area>6: out.append(p.simplify(.12))
gr=(abs(R-G)<14)&(abs(G-B)<14)&(R>120)&(R<185); gr=nd.binary_closing(gr,np.ones((3,3))); s=cv2.GaussianBlur(gr.astype(np.float32),(0,0),.8); cs,hi=cv2.findContours((s>.5).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); road=[]
for c in cs:
    if cv2.contourArea(c)*px*px<40: continue
    q=cv2.approxPolyDP(c,.8,True)[:,0,:].astype(float)+.5; road.append(Polygon(np.c_[X0+q[:,0]*px,Y1-q[:,1]*px]).buffer(.3))
pickle.dump((out,road),open('vec.pkl','wb')); print(len(out),'Häuser',len(road),'Strassenstücke','Ecken Ø',np.mean([len(p.exterior.coords)-1 for p in out]).round(1),'Fläche',np.percentile([p.area for p in out],[5,25,50,75,95]).round())
