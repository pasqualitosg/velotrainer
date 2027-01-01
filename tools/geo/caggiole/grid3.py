import numpy as np, json
Z=np.load('/tmp/geo3/line.npz');P,D=Z['P'],Z['D']
def at(d): return np.array([np.interp(d,D,P[:,0]),np.interp(d,D,P[:,1])]).T
def cells(px,buf,d0,d1,crop=40,ov=4,wpx=1500,hpx=800):
    W=(wpx-crop-ov)*px;Hh=(hpx-ov)*px; ds=np.arange(d0,d1+1,8); p=at(ds); q=[]
    for i,d in enumerate(ds):
        a=at([max(0,d-5)])[0];b=at([min(D[-1],d+5)])[0];t=(b-a)/np.hypot(*(b-a));n=np.array([-t[1],t[0]])
        for o in np.linspace(-buf,buf,int(2*buf/8)+1): q.append(p[i]+n*o)
    q=np.array(q); best=None
    for ax in np.linspace(0,1,24)[:-1]:
        for ay in np.linspace(0,1,24)[:-1]:
            c=set(map(tuple,np.floor(np.c_[q[:,0]/W-ax,q[:,1]/Hh-ay]).astype(int)))
            if best is None or len(c)<len(best[0]): best=(c,ax,ay)
    c,ax,ay=best; r=[]
    for i,j in sorted(c,key=lambda k:(-k[1],k[0])): x=(i+ax)*W;y=(j+ay)*Hh; r.append((round(x-crop*px),round(y),round(x-crop*px)+wpx*px,round(y)+hpx*px))
    return r
if __name__=='__main__':
    A=cells(.3,95,0,5150); print(len(A)); json.dump(A,open('tiles.json','w'))
    for i,b in enumerate(A): print(i,'%g,%g,%g,%g'%b)
    print(at(np.arange(0,5200,400)).round())
