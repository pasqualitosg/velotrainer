from b4 import *
from shapely.affinity import rotate
def regular(p,tol=22):
    """Ecken geraderücken: Kanten auf die Hauptrichtung des Hauses einrasten"""
    q=np.array(p.exterior.coords)[:-1]; n=len(q)
    e=np.roll(q,-1,0)-q; L=np.hypot(*e.T); an=np.degrees(np.arctan2(e[:,1],e[:,0]))%90
    A=np.arange(0,90,1.0); sc=[(L*np.exp(-(((an-t+45)%90-45)/5)**2)).sum() for t in A]; t0=A[int(np.argmax(sc))]
    dv=((an-t0+45)%90)-45; m=np.abs(dv)<8; t0+= (dv[m]*L[m]).sum()/max(L[m].sum(),1e-6)
    lines=[]
    for i in range(n):
        a=np.degrees(np.arctan2(e[i,1],e[i,0])); k=round((a-t0)/90); snap=t0+90*k; c=(q[i]+q[(i+1)%n])/2
        if L[i]<.6: continue
        if abs(a-snap)<=tol: a=snap; s=True
        else: s=False
        if lines and s and lines[-1][3] and abs(((a-lines[-1][1]+90)%180)-90)<1:   # parallel: verschmelzen, wenn Versatz klein
            nrm=np.array([-np.sin(np.radians(a)),np.cos(np.radians(a))]); off=abs((c-lines[-1][0])@nrm)
            if off<.9:
                w0,w1=lines[-1][2],L[i]; lines[-1]=((lines[-1][0]*w0+c*w1)/(w0+w1),lines[-1][1],w0+w1,True); continue
        lines.append((c,a,L[i],s))
    if len(lines)<4: return p
    # Schnittpunkte; parallele Nachbarn mit Versatz: Querkante einfügen
    seq=[]
    for i,l in enumerate(lines):
        seq.append(l); m=lines[(i+1)%len(lines)]
        if abs(((l[1]-m[1]+90)%180)-90)<8: seq.append(((l[0]+m[0])/2 if False else None,l[1]+90,0,True,l,m))
    pts=[]
    L2=[]
    for i,l in enumerate(seq):
        if l[0] is None:
            a,b=l[4],l[5]; d=np.array([np.cos(np.radians(a[1])),np.sin(np.radians(a[1]))]); s=b[0]-a[0]; mid=a[0]+d*(a[2]/(a[2]+b[2]))*(s@d); L2.append((mid,l[1]))
        else: L2.append((l[0],l[1]))
    for i in range(len(L2)):
        (c,a),(c2,b)=L2[i-1],L2[i]; u=np.array([np.cos(np.radians(a)),np.sin(np.radians(a))]); v=np.array([np.cos(np.radians(b)),np.sin(np.radians(b))]); D=u[0]*v[1]-u[1]*v[0]
        if abs(D)<.12: return p
        w=c2-c; pts.append(c+u*((w[0]*v[1]-w[1]*v[0])/D))
    r=Polygon(pts)
    if not r.is_valid or r.area<.75*p.area or r.area>1.3*p.area or r.intersection(p).area<.8*p.area: return p
    return r
def labels30(a):
    d=(255-a.astype(np.float32))/255
    b=cv2.GaussianBlur(np.minimum(d,.75),(0,0),2.2)
    h=(b>.125).astype(np.uint8)
    h=cv2.morphologyEx(h,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(13,13)))
    h=cv2.erode(h,np.ones((3,3),np.uint8))
    # Striche prüfen: Regelmässigkeit im 45°-Raster (Abstand 5 px waagrecht)
    n,l,st,_=cv2.connectedComponentsWithStats(h,connectivity=4); ok=st[:,4]>24/.09; ok[0]=False
    L=9; K=np.zeros((L,L),np.float32)
    for k in range(L): K[L-1-k,k]=1/L
    al=cv2.filter2D(d,-1,K); hp=al-cv2.blur(al,(7,7)); en=cv2.blur(hp*hp,(9,9)); e=np.nan_to_num(nd.mean(en,l,np.arange(n))); ok&=e>.0035
    return np.where(ok[l],l,0)
if __name__=='__main__':
    P14,_=pickle.load(open('bld1.pkl','rb')); cv=unary_union([Polygon([(x,y),(x+210,y),(x+210,y+112),(x,y+112)]) for f,x,y,p in CI if p<.2])
    P30=[]
    for k in ('vor','grac'):
        w=WIN[k]; a=crop_ctr(*w,.3); P30+=polys_px(labels30(a),w[0],w[3],.3,.8,24,5)
    P30=[regular(p) for p in P30 if p.intersection(cv).area<.5*p.area]
    print(len(P30),round(sum(p.area for p in P30)),'Ecken',sum(len(p.exterior.coords)-1 for p in P30)/len(P30))
    pickle.dump((P14,P30),open('bld2.pkl','wb'))
    cv2.imwrite('z.jpg',np.hstack([ov(P30,726720,4775680,80),ov(P30,726700,4776100,80),ov(P30,729750,4779180,80)]))
