import glob,json,cv2,numpy as np,shutil
S='/tmp/claude-tool-results/53ceabda-5fa8-5f90-ad29-f3764dd4e0f3/'
T=json.load(open('kat.json')); K='ujj61l 642760 yp8fq7 b02nvt so5zo4 gnvofm keztmj 8o3axu v4drkt uy4tvd ag7qvd zdmoag xea7ih vwu88a h0y7zk'.split()
X0,Y0,X1,Y1=726756,4776573,730121,4779434; px=.45; W=int(round((X1-X0)/px)); H=int(round((Y1-Y0)/px)); M=np.full((H,W,3),(191,235,253),np.uint8)
for k,t in zip(K,T):
    f=glob.glob(S+'*-'+k+'-*.jpg'); assert len(f)==1,k; a=cv2.imread(f[0])[:800,:1500]; x=int(round((t[0]-X0)/px)); y=int(round((Y1-t[3])/px)); h,w=min(800,H-y),min(1500,W-x); M[y:y+h,x:x+w]=a[:h,:w]
cv2.imwrite('kat.png',M); print(M.shape, M[400,400])
