# Fläche der Einmündung: Abstand links der neuen Strassenmitte
import numpy as np
R=np.load('/tmp/geo3/road3.npz'); C,s=R['C'],R['s']-R['s'][0]
t=np.gradient(C,axis=0); t/=np.hypot(*t.T)[:,None]; n=np.c_[-t[:,1],t[:,0]]
def rib(L): return [[round(float(C[int(a)][0]+n[int(a)][0]*l-728000),1),round(float(C[int(a)][1]+n[int(a)][1]*l-4777000),1)] for a,l in L]
for nm,w,L in (('Einmündung, breite Fläche',4.4,[(1196,5.5),(1215,7.2),(1240,7.4),(1270,7.2),(1300,6.8),(1330,6.4),(1360,5.2),(1385,2.5)]),('Einmündung, Zwickel',5,[(1212,13),(1226,15),(1245,14),(1262,12)]),('Tankstelle Einfahrt',4.5,[(1440,4.5),(1460,7.4),(1480,7.6),(1500,7.4),(1520,6)])):
    print(f"  [{w:g}, 6, [{', '.join('[%g, %g]'%tuple(q) for q in rib(L))}]],   // {nm}")
