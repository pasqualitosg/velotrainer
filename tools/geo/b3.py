from b2 import *
from shapely.geometry import Polygon,MultiPolygon,LineString,Point
from shapely.ops import unary_union
from shapely.validation import make_valid
PX=.14
WIN={'stadt':(726100,4774551,726726,4775442),'vor':(726562,4775284,727150,4777195),'grac':(729058,4778913,729954,4779392)}
def labels(a):
    d,h,o=cells(a,PX)
    # kleine Reste der Striche weg, echte Umrisse behalten
    o=o.astype(np.uint8); n,l,st,_=cv2.connectedComponentsWithStats(o,connectivity=8)
    keep=(np.maximum(st[:,2],st[:,3])>=9)|(st[:,4]>=30); keep[0]=False
    # Reste, die exakt entlang 45° liegen, sind Striche
    o2=keep[l].astype(np.uint8)
    o2=cv2.morphologyEx(o2,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
    hr=cv2.morphologyEx(h.astype(np.uint8),cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(15,15)))
    hr=cv2.morphologyEx(hr,cv2.MORPH_OPEN,np.ones((7,7),np.uint8))
    core=(hr>0)&(o2==0); core=cv2.morphologyEx(core.astype(np.uint8),cv2.MORPH_OPEN,np.ones((9,9),np.uint8))
    n,l,st,_=cv2.connectedComponentsWithStats(core,connectivity=4)
    big=st[:,4]>7/PX**2; big[0]=False; l=np.where(big[l],l,0)
    # Dichte der Striche prüfen (Text, Treppen aussortieren)
    dens=nd.mean(h,l,np.arange(n)); l=np.where(np.nan_to_num(dens)[l]>.12,l,0)
    # wachsen bis auf die Mitte der Umrisslinien
    dist,(iy,ix)=nd.distance_transform_edt(l==0,return_indices=True); lim=np.where(o2>0,5.5,3.2)
    g=np.where(dist<=lim,l[iy,ix],0)
    return g,o2
def polys(g,x0,y1):
    out=[]
    for i,s in enumerate(nd.find_objects(g),1):
        if s is None: continue
        r0,r1,c0,c1=s[0].start,s[0].stop,s[1].start,s[1].stop
        m=np.pad((g[s]==i).astype(np.uint8),4); m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((7,7),np.uint8)); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((7,7),np.uint8))
        cs,hi=cv2.findContours(m,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE)
        if hi is None: continue
        for k,c in enumerate(cs):
            if hi[0][k][3]!=-1 or cv2.contourArea(c)*PX*PX<8: continue
            def tr(c,eps): 
                q=cv2.approxPolyDP(c,eps,True)[:,0].astype(float); return [(x0+(x+c0-4+.5)*PX,y1-(y+r0-4+.5)*PX) for x,y in q]
            sh=tr(c,3.6)
            if len(sh)<3: continue
            ho=[]
            j=hi[0][k][2]
            while j!=-1:
                if cv2.contourArea(cs[j])*PX*PX>5: 
                    q=tr(cs[j],3.6)
                    if len(q)>=3: ho.append(q)
                j=hi[0][j][0]
            p=Polygon(sh,ho)
            if not p.is_valid: p=make_valid(p)
            for q in (p.geoms if hasattr(p,'geoms') else [p]):
                if q.geom_type=='Polygon' and q.area>7: out.append(q)
    return out
if __name__=='__main__':
    import pickle; res={}
    for k,w in WIN.items():
        a=crop_ctr(*w,PX); g,o=labels(a); ps=polys(g,w[0],w[3]); res[k]=ps
        print(k,a.shape,len(ps),'Fläche',round(sum(p.area for p in ps)),'Ecken',sum(len(p.exterior.coords) for p in ps))
    pickle.dump(res,open('bld0.pkl','wb'))
    def ov(x,y,r,px=.2):
        a=crop(x-r,y-r,x+r,y+r,px)
        for ps in res.values():
            for p in ps:
                q=np.array(p.exterior.coords); q=np.c_[(q[:,0]-x+r)/px,(y+r-q[:,1])/px]
                if q.min()>-300 and q.max()<2*r/px+300: cv2.polylines(a,[np.round(q*16).astype(np.int32)],True,(255,255,0),1,cv2.LINE_AA,4)
        return a
    cv2.imwrite('z.jpg',np.hstack([ov(726600,4775260,75),ov(726400,4774850,75),ov(726720,4775680,75)]))
