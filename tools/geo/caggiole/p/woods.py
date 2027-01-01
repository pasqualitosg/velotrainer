# Wälder, Hecken und Einzelbäume ausserhalb des nahen Streifens (aus dem Luftbild 1.2 m)
from roofs import *
from mos import crop
import cv2,struct
OX,OY=728100,4777000; px=1.2; lo=LineString(np.load('/tmp/geo2/road.npz')['C'][::3]); cor=line.buffer(122).union(lo.buffer(122)); reg=line.buffer(1250); out=[]
rng=np.random.default_rng(3); B=480
x0,y0,x1,y1=reg.bounds
for ix in range(int(x0//B),int(x1//B)+1):
    for iy in range(int(y0//B),int(y1//B)+1):
        b=box(ix*B,iy*B,ix*B+B,iy*B+B)
        if not reg.intersects(b): continue
        a=crop(ix*B-24,iy*B-24,ix*B+B+24,iy*B+B+24,px).astype(np.float32); Bc,Gc,Rc=a[...,0],a[...,1],a[...,2]; lum=a.mean(2)
        if (np.abs(a-200).max(2)<1).mean()>.5: continue
        g=((Gc-Bc)>3)&((Gc-Rc)>-9)&(lum<88)&(lum>14); loc=nd.uniform_filter(lum,9); tex=np.sqrt(np.maximum(nd.uniform_filter(lum**2,9)-loc**2,0)); g&=(tex>5)
        f=nd.gaussian_filter(g.astype(np.float32),1.5); mk=f>.55; dt=nd.distance_transform_edt(mk)*px; c=np.argwhere(mk&(dt>1.1)); c=c[rng.permutation(len(c))]; occ=np.zeros(mk.shape,bool); n=0
        order=np.argsort(-np.minimum(dt[c[:,0],c[:,1]],4.4),kind='stable')
        for r_,cc in c[order]:
            if occ[r_,cc]: continue
            rad=float(np.clip(dt[r_,cc]*1.05+.6,2,4.8)); R_=int(round(rad*1.45/px)); r0,c0=max(0,r_-R_),max(0,cc-R_); yy,xx=np.ogrid[r0:r_+R_+1,c0:cc+R_+1]; m=(yy-r_)**2+(xx-cc)**2<=R_*R_; s_=occ[r0:r_+R_+1,c0:cc+R_+1]; s_|=m[:s_.shape[0],:s_.shape[1]]
            X=ix*B-24+(cc+.5)*px; Y=iy*B+B+24-(r_+.5)*px
            if not(ix*B<=X<ix*B+B and iy*B<=Y<iy*B+B): continue
            p=Point(X,Y)
            if cor.contains(p) or not reg.contains(p): continue
            w=a[max(0,r_-2):r_+3,max(0,cc-2):cc+3].reshape(-1,3); q=np.percentile(w,65,axis=0); out.append((X,Y,rad,q[2],q[1],q[0]))
o=np.array(out); print(len(o)); 
if len(o)>52000: d=shapely.distance(shapely.points(o[:,:2]),line); k=np.argsort(d+rng.uniform(0,500,len(o)))[:52000]; o=o[k]
buf=struct.pack('<I',len(o))+np.round((o[:,0]-OX)*8).clip(-32767,32767).astype('<i2').tobytes()+np.round((o[:,1]-OY)*8).clip(-32767,32767).astype('<i2').tobytes()+np.stack([o[:,2]*20,*o[:,3:].T],1).clip(0,255).astype(np.uint8).tobytes()
open('/home/claude/velotrainer/beta/geo/caggiole/woods.bin','wb').write(buf); print(len(buf))
