import sys;sys.path[:0]=["/tmp/geo3","/tmp/geo2"]
import cv2,numpy as np,pickle
from mos3 import crop
def show(x0,y0,x1,y1,px,out,line=True,H=None):
    a=crop(x0,y0,x1,y1,px); hs,rd=pickle.load(open('/tmp/geo3/vec.pkl','rb')); f=lambda q:[np.round(np.c_[(np.array(q)[:,0]-x0)/px,(y1-np.array(q)[:,1])/px]*16).astype(np.int32)]
    for p in rd: cv2.polylines(a,f(p.exterior.coords),True,(255,255,0),1,cv2.LINE_AA,4)
    for p in (H or hs): cv2.polylines(a,f(p.exterior.coords),True,(0,80,255),1,cv2.LINE_AA,4)
    Z=np.load('/tmp/geo3/line.npz'); cv2.polylines(a,f(Z['P']),False,(255,0,255),1,cv2.LINE_AA,4)
    for d in range(0,5200,50):
        x,y=np.interp(d,Z['D'],Z['P'][:,0]),np.interp(d,Z['D'],Z['P'][:,1])
        if x0<x<x1 and y0<y<y1: X,Y=int((x-x0)/px),int((y1-y)/px); cv2.circle(a,(X,Y),2,(0,255,255),-1); cv2.putText(a,str(d),(X+4,Y-3),0,.4,(0,255,255),1,cv2.LINE_AA)
    cv2.imwrite(out,a,[1,88]); print(a.shape)
if __name__=='__main__': show(*map(float,sys.argv[1:6]),sys.argv[6])
