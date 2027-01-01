"""Häuserliste der neuen Strecke: Kataster (am Luftbild ausgerichtet) ohne die Häuser, die schon zur ersten Strecke gehören"""
import numpy as np,pickle
from shapely.geometry import Polygon,LineString,Point,box
from shapely.ops import unary_union
from shapely.strtree import STRtree
H=pickle.load(open('hreg.pkl','rb')); old=pickle.load(open('/tmp/geo2/bld4.pkl','rb')); OFF=[906]; OFFC=[old[i][0].representative_point().coords[0] for i in OFF]; pickle.dump(OFFC,open('p/off.pkl','wb')); U=unary_union([p.buffer(.2) for i,(p,_,_) in enumerate(old) if i not in OFF]); R=np.load('road3.npz'); C,s=R['C'],R['s']; line=LineString(C[::2]); S0=s[0]
def st(p): c=p.centroid; d=np.hypot(C[:,0]-c.x,C[:,1]-c.y); i=d.argmin(); return s[i]-S0,d[i]
rd=unary_union([LineString(C[(s-S0>=a)&(s-S0<=b)]).buffer(w,cap_style=2) for a,b,w in ((0,400,3.3),(390,5080,3.7),(5070,6000,3.6))]); out=[]; drop=0
for p in H:
    if p.intersection(U).area>.2*p.area or U.distance(p)<.1 and p.area<25: drop+=1; continue
    d,l=st(p)
    if d>5300: continue
    k,h=('vorstadt',None) if d<430 and l<260 else ('hof',None)
    A=p.area; c=p.centroid
    if A>5000: k,h='spital',13.5
    elif A>1000: k,h='halle',(6.5 if d<2000 else 8.0)
    elif A<48: k,h='schuppen',2.7
    if p.intersects(rd):
        q=p.difference(rd); q=max(q.geoms,key=lambda g:g.area) if hasattr(q,'geoms') and len(q.geoms) else q
        if q.is_empty or q.area<.5*A or q.area<9: print('weg',k,round(d),round(A)); continue
        p=q
    out.append((p.simplify(.15),k,h))
W=lambda x,y:(x,y)
# neuer als der Kataster oder dort anders: Tankstelle (Luftbild)
B=(729050,4778320); f=lambda x,y:(B[0]+x*.55,B[1]-y*.55)
for L,k,h in (([(888,538),(908,538),(908,556),(888,556)],'schuppen',2.8),([(930,452),(952,452),(952,472),(930,472)],'dach',3.4)): out.append((Polygon([f(*c) for c in L]),k,h))
fix={(728626,4777932):('halle',3.4),(728632,4777975):('stall',3.6),(728638,4777990):('stall',3.6)}
out=[(p,*next((v for c_,v in fix.items() if p.distance(Point(c_))<1),(k,h))) for p,k,h in out]
pickle.dump(out,open('p/bld4.pkl','wb')); from collections import Counter; print(Counter(k for _,k,_ in out),'schon vorhanden',drop)
for p,k,h in out:
    d,l=st(p)
    if k in('spital','halle') or l<9: print(k,round(d),round(l,1),round(p.area))
