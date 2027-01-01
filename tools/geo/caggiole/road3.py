"""Strassenmitte auf den Belag im Luftbild rücken, mit dem gemeinsamen Stück verbinden"""
import sys; sys.path[:0]=['/tmp/geo3','/tmp/geo2']
import numpy as np,cv2
from scipy.ndimage import map_coordinates,gaussian_filter1d,median_filter
from mos3 import crop
from grid3 import at
S=np.arange(0,5072,2.0); q=at(S); q=np.c_[gaussian_filter1d(q[:,0],2.5,mode='nearest'),gaussian_filter1d(q[:,1],2.5,mode='nearest')]
def nrm(q): t=np.gradient(q,axis=0); t/=np.hypot(*t.T)[:,None]; return np.c_[-t[:,1],t[:,0]]
_t={}
def sample(pts,px=.25):
    out=np.zeros((len(pts),3),np.float32); B=200; k=np.floor(pts/B).astype(int)
    for bx,by in np.unique(k,axis=0):
        m=(k[:,0]==bx)&(k[:,1]==by)
        if (bx,by) not in _t: _t[(bx,by)]=crop(bx*B-2,by*B-2,bx*B+B+2,by*B+B+2,px)
        a=_t[(bx,by)]; c=(pts[m,0]-bx*B+2)/px-.5; r=(by*B+B+2-pts[m,1])/px-.5
        for j in range(3): out[m,j]=map_coordinates(a[...,j].astype(np.float32),[r,c],order=1,mode='nearest')
    return out
def strip(q,W=11,dl=.25): n=nrm(q); L=np.arange(W,-W-.01,-dl); pts=(q[:,None,:]+n[:,None,:]*L[None,:,None]).reshape(-1,2); return sample(pts).reshape(len(q),len(L),3).transpose(1,0,2),L
def sheet(a,f):
    rows=[];N=460
    for i in range(0,a.shape[1],N):
        b=a[:,i:i+N]; b=np.pad(b,((0,0),(0,N-b.shape[1]),(0,0))); b=np.repeat(b,4,1).astype(np.uint8).copy()
        for s in range(0,N,50): cv2.putText(b,str((i+s)*2),(s*4+2,9),0,.34,(0,255,255),1); cv2.line(b,(s*4,0),(s*4,88),(0,200,255),1)
        cv2.line(b,(0,44),(1840,44),(255,0,255),1); rows+=[b,np.zeros((3,1840,3),np.uint8)]
    cv2.imwrite(f,np.vstack(rows),[1,82])
if __name__=='__main__':
    a,L=strip(q); dl=.25; NL=a.shape[0]; lab=cv2.cvtColor(np.clip(a,0,255).astype(np.uint8),cv2.COLOR_BGR2LAB).astype(np.float32); l_,A,B=lab[...,0],lab[...,1]-128,lab[...,2]-128
    bb=np.where(B>5,B-5,np.where(B<-10,B+10,0)); aa=np.where(A>5,A-5,np.where(A<-2,A+2,0)); ch=np.hypot(aa,bb); r=np.exp(-(ch/3.5)**2); r[l_<78]=.35; r[(A<-5)&(l_>60)]=0; r=cv2.GaussianBlur(r,(7,1),0); hw=np.interp(S,[0,380,420,1400,5072],[3.2,3.2,3.4,3.3,3.4])
    C=np.arange(-16,17); cs=np.vstack([np.zeros(len(S)),np.cumsum(r,0)]); j_=np.arange(len(S)); mean=lambda i0,i1:(cs[np.clip(i1,0,NL),j_]-cs[np.clip(i0,0,NL),j_])/np.maximum(np.clip(i1,0,NL)-np.clip(i0,0,NL),1); h=np.round(hw/dl).astype(int); g=np.zeros((len(C),len(S)))
    for k,c in enumerate(C): m=NL//2+c; g[k]=-(mean(m-h,m+h+1)-.4*(mean(m-h-7,m-h-1)+mean(m+h+2,m+h+8)))+.004*abs(c)
    w=np.clip(np.minimum((S-1180)/40,(1440-S)/40),0,1)+np.clip(np.minimum((S-3840)/30,(3910-S)/30),0,1)*.8; g=g*(1-np.clip(w,0,1))+.06*np.abs(C)[:,None]*w          # Kreuzungen: OSM-Linie gilt
    g=gaussian_filter1d(g,3,axis=1); acc=g.copy(); bt=np.zeros(g.shape,int)
    for j in range(1,g.shape[1]): pr=np.stack([np.roll(acc[:,j-1],s)+p for s,p in ((0,0),(1,.06),(-1,.06))]); pr[1,0]=9e9; pr[2,-1]=9e9; b=pr.argmin(0); acc[:,j]+=pr[b,np.arange(len(C))]; bt[:,j]=np.arange(len(C))-np.array([0,1,-1])[b]
    k=int(acc[:,-1].argmin()); path=[k]
    for j in range(g.shape[1]-1,0,-1): k=bt[k,j]; path.append(k)
    off=-C[np.array(path[::-1])]*dl; off=gaussian_filter1d(median_filter(off,9),6); print('Versatz',np.percentile(off,[2,25,50,75,98]).round(2))
    # Anfang wie die erste Strecke, Ende läuft in die alte Mitte ein
    R=np.load('/tmp/geo2/road.npz'); CO=R['C']; n=nrm(q); q2=q+n*off[:,None]
    for i in range(len(S)):
        for lo,hi,sg in ((0,16,1),(5010,5072,-1)):
            if lo<=S[i]<=hi:
                d=np.hypot(*(CO-q2[i]).T); k=d.argmin(); k_=1-np.clip((S[i]-0)/16,0,1) if sg>0 else np.clip((S[i]-5010)/56,0,1); k_=k_*k_*(3-2*k_); q2[i]=q2[i]*(1-k_)+CO[k]*k_
    q2=np.c_[gaussian_filter1d(q2[:,0],1.6,mode='nearest'),gaussian_filter1d(q2[:,1],1.6,mode='nearest')]; d=np.hypot(*(CO-q2[-1]).T); print('Ende liegt bei altem Meter',R['s'][d.argmin()],d.min().round(2)); np.save('center3.npy',q2); b,_=strip(q2); sheet(b,'z.jpg'); print('Länge',np.hypot(*np.diff(q2,axis=0).T).sum())
