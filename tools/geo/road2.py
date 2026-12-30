from road import *
import pickle
from shapely.geometry import Polygon,LineString,Point
from shapely.ops import unary_union
a=np.load('strip.npy'); dl=.25; NL=a.shape[0]
lab=cv2.cvtColor(np.clip(a,0,255).astype(np.uint8),cv2.COLOR_BGR2LAB).astype(np.float32); L,A,B=lab[...,0],lab[...,1]-128,lab[...,2]-128
# Asphalt: grau, wenig Farbe (b etwa 0..6), nicht grün; Schatten = unbekannt
ch=np.hypot(A,B-2.5); r=np.exp(-(ch/5)**2)*(L>85); r[(L<85)]=.45; r[(A<-5)&(L>60)]=0
r=cv2.GaussianBlur(r,(7,1),0)
hw=np.interp(S,[0,900,1000,2700,2800,4750,4850,5600,5900,6250],[2.6,2.6,2.9,2.9,3.4,3.4,4.2,3.6,3.6,3.6])
C=np.arange(-18,19); cost=np.zeros((len(C),len(S)),np.float32); cs=np.vstack([np.zeros(len(S)),np.cumsum(r,0)])
def mean(i0,i1):
    i0=np.clip(i0,0,NL);i1=np.clip(i1,0,NL); j=np.arange(len(S)); return (cs[i1,j]-cs[i0,j])/np.maximum(i1-i0,1)
h=np.round(hw/dl).astype(int)
for k,c in enumerate(C):
    m=NL//2+c; ins=mean(m-h,m+h+1); o1=mean(m-h-7,m-h-1); o2=mean(m+h+2,m+h+8); cost[k]=ins-.4*(o1+o2)
g=-cost; g=gaussian_filter1d(g,2,axis=1)
acc=g.copy(); bt=np.zeros(g.shape,int)
for j in range(1,g.shape[1]):
    pr=np.stack([np.roll(acc[:,j-1],s)+[0,.06,.06][q]+0 for q,s in enumerate((0,1,-1))]); pr[1,0]=9e9;pr[2,-1]=9e9; b=pr.argmin(0); acc[:,j]+=pr[b,np.arange(len(C))]; bt[:,j]=np.arange(len(C))-np.array([0,1,-1])[b]
k=int(acc[:,-1].argmin()); path=[k]
for j in range(g.shape[1]-1,0,-1): k=bt[k,j]; path.append(k)
off=-C[np.array(path[::-1])]*dl   # Zeile nach unten = nach rechts -> links positiv
q=base(); n=nrm(q)
# Altstadt: Mitte zwischen den Häusern
P14,_,_=pickle.load(open('bld3.pkl','rb')); U=unary_union([p.buffer(0) for p in P14]).buffer(.3).buffer(-.3); town=np.zeros(len(S)); wl=np.full(len(S),np.nan); wr=wl.copy()
for i,s in enumerate(S):
    if s<6380: continue
    for sg,w in ((1,wl),(-1,wr)):
        l=LineString([q[i],q[i]+sg*n[i]*14]); t=l.intersection(U)
        w[i]=14 if t.is_empty else Point(q[i]).distance(t)
i0=int(6380/2); cl=np.clip(wl[i0:],0,5); cr=np.clip(wr[i0:],0,5); town[i0:]=median_filter((cl-cr)/2,9)
print('Gassenbreite',np.percentile((wl+wr)[i0:],[5,25,50,75,95]).round(1))
w=np.clip((S-6290)/60,0,1); offs=np.where(S<6290,off,town*w)
fix=np.interp(S,[0,20,60,240,300,500,520,900],[0,0,.2,.2,1,1,1.2,1.2]); w0=np.clip((S-560)/60,0,1); offs=fix*(1-w0)+offs*w0
print(np.percentile(off[:3140],[2,25,50,75,98]))
offs=gaussian_filter1d(median_filter(offs,7),5)
q2=q+n*offs[:,None]; q2=np.c_[gaussian_filter1d(q2[:,0],2.2,mode='nearest'),gaussian_filter1d(q2[:,1],2.2,mode='nearest')]
np.save('center.npy',q2); L2=np.r_[0,np.cumsum(np.hypot(*np.diff(q2,axis=0).T))]; print('Länge neu',L2[-1])
b,_=strip(q2); rows=[];N=460
for i in range(0,b.shape[1],N):
    c=b[:,i:i+N]; c=np.pad(c,((0,0),(0,N-c.shape[1]),(0,0))); c=np.repeat(c,4,1).astype(np.uint8).copy()
    for s in range(0,N,50): cv2.putText(c,str((i+s)*2),(s*4+2,9),0,.34,(0,255,255),1)
    cv2.line(c,(0,44),(1840,44),(255,0,255),1); rows+=[c,np.zeros((3,1840,3),np.uint8)]
cv2.imwrite('z.jpg',np.vstack(rows),[1,82])
