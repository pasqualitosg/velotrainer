from mos import *
from scipy.ndimage import map_coordinates,gaussian_filter1d,median_filter
# Grundlinie: OSM geglättet
S=np.arange(0,D[-1]+.01,2.0)
def base(sig=3):
    q=at(S); q=np.c_[gaussian_filter1d(q[:,0],sig,mode='nearest'),gaussian_filter1d(q[:,1],sig,mode='nearest')]; q[0]=P[0]; q[-1]=P[-1]; return q
def nrm(q):
    t=np.gradient(q,axis=0); t/=np.hypot(*t.T)[:,None]; return np.c_[-t[:,1],t[:,0]]   # links
_tile={}
def sample(pts,px=.25):
    """Farbe des Luftbilds an Punkten (blockweise zugeschnitten)"""
    out=np.zeros((len(pts),3),np.float32); B=200
    k=np.floor(pts/B).astype(int)
    for bx,by in np.unique(k,axis=0):
        m=(k[:,0]==bx)&(k[:,1]==by)
        if (bx,by) not in _tile: _tile[(bx,by)]=crop(bx*B-2,by*B-2,bx*B+B+2,by*B+B+2,px)
        a=_tile[(bx,by)]; c=(pts[m,0]-bx*B+2)/px-.5; r=(by*B+B+2-pts[m,1])/px-.5
        for j in range(3): out[m,j]=map_coordinates(a[...,j].astype(np.float32),[r,c],order=1,mode='nearest')
    return out
def strip(q,W=11,dl=.25):
    n=nrm(q); L=np.arange(W,-W-.01,-dl); pts=(q[:,None,:]+n[:,None,:]*L[None,:,None]).reshape(-1,2)
    return sample(pts).reshape(len(q),len(L),3).transpose(1,0,2),L
if __name__=='__main__':
    q=base(); a,L=strip(q); np.save('strip.npy',a); print(a.shape)
    rows=[];N=460
    for i in range(0,a.shape[1],N):
        b=a[:,i:i+N]; b=np.pad(b,((0,0),(0,N-b.shape[1]),(0,0))); b=np.repeat(b,4,1).astype(np.uint8).copy()
        cv2.line(b,(0,44),(6,44),(0,0,255),1)
        for s in range(0,N,50): cv2.putText(b,str((i+s)*2),(s*4+2,9),0,.34,(0,255,255),1); cv2.line(b,(s*4,0),(s*4,88),(0,200,255),1); cv2.line(b,(s*4-5,44),(s*4+5,44),(255,0,255),1)
        rows.append(b); rows.append(np.zeros((3,b.shape[1],3),np.uint8))
    cv2.imwrite('z.jpg',np.vstack(rows),[1,82])
