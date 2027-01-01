"""Kataster auf das Luftbild legen: örtliche Verschiebung (Häuser auf rote Dächer) bestimmen"""
import sys;sys.path[:0]=["/tmp/geo3","/tmp/geo2"]
import numpy as np,cv2,pickle,shapely
from mos3 import crop
from scipy import ndimage as nd
from shapely.affinity import translate
hs,rd=pickle.load(open('vec.pkl','rb')); px=.5; R=6.5; out=[]
def score(p):
    """Roter Anteil innen minus Umgebung, für alle Verschiebungen bis ±R m"""
    x0,y0,x1,y1=p.bounds; m=R+6; X0=x0-m;Y1=y1+m; a=crop(X0,y0-m,x1+m,Y1,px).astype(np.float32); B,G,Rr=a[...,0],a[...,1],a[...,2]; lum=a.mean(2)
    red=np.clip((Rr-G-4)/22,-.3,1)+np.clip((Rr-B-10)/40,-.3,1)+np.clip((lum-95)/60,-.8,.6)*.6; red=cv2.GaussianBlur(red,(0,0),.8)
    f=lambda q:[np.round(np.c_[(np.array(q)[:,0]-X0)/px-.5,(Y1-np.array(q)[:,1])/px-.5]).astype(np.int32)]
    i=np.zeros(red.shape,np.float32); cv2.fillPoly(i,f(p.exterior.coords),1); o=np.zeros_like(i); cv2.fillPoly(o,f(p.buffer(2.2).exterior.coords),1); g=np.zeros_like(i); cv2.fillPoly(g,f(p.buffer(.5).exterior.coords),1); o=o-g
    k=i/i.sum()-o/max(o.sum(),1); n=int(R/px); s=np.zeros((2*n+1,2*n+1))
    for dy in range(-n,n+1):
        for dx in range(-n,n+1): s[dy+n,dx+n]=(np.roll(np.roll(k,-dy,0),dx,1)*red).sum()     # dy nach Norden
    return s
S=[];C=[];A=[]
for p in hs:
    if p.area<55 or p.area>3000: continue
    S.append(score(p)); c=p.centroid; C.append((c.x,c.y)); A.append(min(p.area,300)**.5)
S=np.array(S);C=np.array(C);A=np.array(A); n=int(R/px)
def best(c,rad):
    w=A*np.exp(-((C-c)**2).sum(1)/(2*rad*rad)); s=(S*w[:,None,None]).sum(0)/w.sum(); s=nd.gaussian_filter(s,1.2); i=np.unravel_index(s.argmax(),s.shape); return (i[1]-n)*px,(i[0]-n)*px,s.max(),w.sum()
if __name__=='__main__':
    F=[]
    for p in hs:
        c=np.array(p.centroid.coords[0]); q=best(c,55); q2=best(c,120); F.append((q if q[3]>45 else q2)[:2])
    F=np.array(F); 
    # glätten
    cc=np.array([p.centroid.coords[0] for p in hs]); D=np.exp(-((cc[:,None]-cc[None])**2).sum(2)/(2*60**2)); F2=(D[...,None]*F[None]).sum(1)/D.sum(1)[:,None]
    print('Verschiebung x',np.percentile(F2[:,0],[5,25,50,75,95]).round(1),'y',np.percentile(F2[:,1],[5,25,50,75,95]).round(1))
    pickle.dump([translate(p,*f) for p,f in zip(hs,F2)],open('hreg.pkl','wb')); np.savez('reg.npz',c=cc,f=F2)
