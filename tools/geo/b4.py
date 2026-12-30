from b3 import *
import pickle
def labels14(a):
    d=(255-a.astype(np.float32))/255; L=13; K=np.zeros((L,L),np.float32)
    for k in range(L): K[L-1-k,k]=1/L
    along=cv2.filter2D(d,-1,K); al=cv2.dilate(along,np.ones((3,3)))
    s=[sh2(al,j,0) for j in (10,-10,20,-20)]
    n1=np.minimum(s[0],s[1]); hatch=(along>.42)&(n1>.38)
    one=(along>.42)&((np.minimum(s[0],s[2])>.38)|(np.minimum(s[1],s[3])>.38))   # Strich am Rand der Schraffur
    hr=cv2.morphologyEx((hatch|one).astype(np.uint8),cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(15,15)))
    hr=cv2.morphologyEx(hr,cv2.MORPH_OPEN,np.ones((9,9),np.uint8))
    # Wände: Tinte, deren Richtung nicht 45° ist. Gerichtete Antworten in 24 Richtungen
    best=np.zeros(a.shape,np.float32); 
    for t in np.arange(0,180,7.5):
        if abs(((t-45+90)%180)-90)<14: continue
        K=np.zeros((17,17),np.float32); c,s_=np.cos(np.radians(t)),np.sin(np.radians(t))
        for q in np.arange(-8,8.01,.25):
            x,y=8+q*c,8-q*s_; K[int(round(y)),int(round(x))]=1
        K/=K.sum(); best=np.maximum(best,cv2.filter2D(d,-1,K))
    wall=(best>.72)&(d>.3)
    er=cv2.erode(d,np.ones((3,3)))>.4; e45=cv2.filter2D(er.astype(np.float32),-1,np.eye(11,dtype=np.float32)[::-1]/11)>.7
    wall|=er&e45                      # dicke Linie genau in Schraffurrichtung
    inner=cv2.erode(hr,np.ones((9,9),np.uint8))>0
    wall|=(d>.4)&~inner&~hatch&~one
    w=wall.astype(np.uint8); n,l,st,_=cv2.connectedComponentsWithStats(w,connectivity=8); k=np.maximum(st[:,2],st[:,3])>=14; k[0]=False; w=k[l].astype(np.uint8)
    w=cv2.morphologyEx(w,cv2.MORPH_CLOSE,np.ones((7,7),np.uint8))
    core=cv2.morphologyEx(((hr>0)&(w==0)).astype(np.uint8),cv2.MORPH_OPEN,np.ones((9,9),np.uint8))
    n,l,st,_=cv2.connectedComponentsWithStats(core,connectivity=4); big=st[:,4]>8/PX**2; big[0]=False
    dens=np.nan_to_num(nd.mean((hatch|one).astype(float),l,np.arange(n))); ok=big&(dens>.12); l=np.where(ok[l],l,0)
    dist,(iy,ix)=nd.distance_transform_edt(l==0,return_indices=True); lim=np.where(w>0,5.5,np.where(hr>0,9,2.5))
    return np.where(dist<=lim,l[iy,ix],0)
def labels30(a):
    ink=(a<150).astype(np.uint8)
    c=cv2.morphologyEx(ink,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8)); c=cv2.morphologyEx(c,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))
    n,l,st,_=cv2.connectedComponentsWithStats(c,connectivity=4); ok=st[:,4]>22/.09; ok[0]=False
    return np.where(ok[l],l,0)
def polys_px(g,x0,y1,px,eps,amin,op):
    out=[]
    for i,s in enumerate(nd.find_objects(g),1):
        if s is None: continue
        r0,c0=s[0].start,s[1].start; m=np.pad((g[s]==i).astype(np.uint8),op+2); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((op,op),np.uint8)); m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((op,op),np.uint8))
        cs,hi=cv2.findContours(m,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE)
        if hi is None: continue
        def tr(c): return [(x0+(x+c0-op-2+.5)*px,y1-(y+r0-op-2+.5)*px) for x,y in cv2.approxPolyDP(c,eps/px,True)[:,0].astype(float)]
        for k,c in enumerate(cs):
            if hi[0][k][3]!=-1 or cv2.contourArea(c)*px*px<amin: continue
            sh=tr(c); ho=[]; j=hi[0][k][2]
            while j!=-1:
                if cv2.contourArea(cs[j])*px*px>6: 
                    q=tr(cs[j]); 
                    if len(q)>=3: ho.append(q)
                j=hi[0][j][0]
            if len(sh)<3: continue
            p=Polygon(sh,ho); p=p if p.is_valid else make_valid(p)
            out+=[q for q in (p.geoms if hasattr(p,'geoms') else [p]) if q.geom_type=='Polygon' and q.area>amin*.8]
    return out
def ov(ps,x,y,r,px=.2,h=None,num=True):
    h=h or r; a=crop(x-r,y-h,x+r,y+h,px)
    for i,p in enumerate(ps):
        q=np.array(p.exterior.coords); q=np.c_[(q[:,0]-x+r)/px,(y+h-q[:,1])/px]
        if q[:,0].max()<0 or q[:,1].max()<0 or q[:,0].min()>2*r/px or q[:,1].min()>2*h/px: continue
        cv2.polylines(a,[np.round(q*16).astype(np.int32)],True,(255,255,0),1,cv2.LINE_AA,4)
        for ho in p.interiors: q=np.array(ho.coords); q=np.c_[(q[:,0]-x+r)/px,(y+h-q[:,1])/px]; cv2.polylines(a,[np.round(q*16).astype(np.int32)],True,(0,255,255),1,cv2.LINE_AA,4)
        if num: c=p.representative_point(); cv2.putText(a,str(i),(int((c.x-x+r)/px)-8,int((y+h-c.y)/px)+4),0,.35,(255,255,255),1,cv2.LINE_AA)
    return a
if __name__=='__main__':
    P14=[];cover=[]
    w=WIN['stadt']; a=crop_ctr(*w,.14); g=labels14(a)
    cov=np.zeros(a.shape,np.uint8)
    for f,x,y,p in CI:
        if p<.2: cv2.rectangle(cov,(int((x-w[0])/.14),int((w[3]-y-112)/.14)),(int((x+210-w[0])/.14),int((w[3]-y)/.14)),1,-1); cover.append(Polygon([(x,y),(x+210,y),(x+210,y+112),(x,y+112)]))
    g=np.where(cov>0,g,0); P14=polys_px(g,w[0],w[3],.14,.42,8,7); cv=unary_union(cover)
    P30=[]
    for k in ('vor','grac'):
        w=WIN[k]; a=crop_ctr(*w,.3); P30+=polys_px(labels30(a),w[0],w[3],.3,.7,22,5)
    P30=[p for p in P30 if p.intersection(cv).area<.5*p.area]
    print(len(P14),round(sum(p.area for p in P14)),len(P30),round(sum(p.area for p in P30)))
    pickle.dump((P14,P30),open('bld1.pkl','wb'))
    cv2.imwrite('z.jpg',np.hstack([ov(P14,726600,4775260,70,num=False),ov(P14,726400,4774850,70,num=False),ov(P30,726720,4775680,70)]))
