from b5 import *
def stats(p,px=.3):
    x0,y0,x1,y1=[v for v in p.bounds]; a=crop(x0-1,y0-1,x1+1,y1+1,px).astype(np.float32); m=np.zeros(a.shape[:2],np.uint8)
    q=np.array(p.buffer(-.6).exterior.coords if p.buffer(-.6).geom_type=='Polygon' and not p.buffer(-.6).is_empty else p.exterior.coords); q=np.c_[(q[:,0]-x0+1)/px,(y1+1-q[:,1])/px]
    cv2.fillPoly(m,[np.round(q).astype(np.int32)],1); v=a[m>0]
    B,G,R=v.T; gr=(2*G-R-B)>12; dk=(R+G+B)<170; rf=(R-B)>18
    return gr.mean(),dk.mean(),rf.mean(),np.median(v,0)
if __name__=='__main__':
    P14,P30=pickle.load(open('bld2.pkl','rb')); line=LineString(P)
    keep=[];drop=[]
    for i,p in enumerate(P30):
        g,k,r,md=stats(p); comp=p.area/p.minimum_rotated_rectangle.area
        bad=(g>.38) or (r<.18 and p.area<120 and md.mean()<165) or (comp<.5 and p.area<150)
        (drop if bad else keep).append(p)
        if i in (240,244,248,261,147,365,367,139,275): print(i,round(g,2),round(k,2),round(r,2),md,round(comp,2),bad)
    print(len(keep),len(drop)); pickle.dump((P14,keep,drop),open('bld3.pkl','wb'))
    D0=[line.distance(p) for p in keep]; print('nahe',sum(d<45 for d in D0))
    # Übersichtsblätter nahe der Strecke
    def strip(d0,d1,name,h=55,px=.25):
        x,y=at(np.array([d0,(d0+d1)/2,d1]))[1]; A=at(np.linspace(d0,d1,9)); x0,x1=A[:,0].min()-h,A[:,0].max()+h; y0,y1=A[:,1].min()-h,A[:,1].max()+h
        a=ov(keep,(x0+x1)/2,(y0+y1)/2,(x1-x0)/2,px,(y1-y0)/2)
        for p in drop:
            q=np.array(p.exterior.coords); q=np.c_[(q[:,0]-x0)/px,(y1-q[:,1])/px]; cv2.polylines(a,[np.round(q).astype(np.int32)],True,(60,60,255),1)
        for g in range(int(x0//20+1)*20,int(x1),20): cv2.putText(a,str(g%1000),(int((g-x0)/px)-8,9),0,.32,(0,255,255),1); cv2.line(a,(int((g-x0)/px),10),(int((g-x0)/px),16),(0,255,255),1)
        for g in range(int(y0//20+1)*20,int(y1),20): cv2.putText(a,str(g%1000),(0,int((y1-g)/px)+4),0,.32,(0,255,255),1); cv2.line(a,(24,int((y1-g)/px)),(30,int((y1-g)/px)),(0,255,255),1)
        cv2.imwrite(name,a); print(name,a.shape)
    strip(0,330,'s1.jpg'); strip(330,700,'s2.jpg')
