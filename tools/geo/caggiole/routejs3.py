import numpy as np, re
from scipy import ndimage as nd
from scipy.ndimage import map_coordinates
q=np.load('/tmp/geo3/road3.npz'); C,H,s=q['C'],q['H'],q['s']-q['s'][0]; Z=np.load('/tmp/geo2/demc.npy'); gz=lambda p: float(map_coordinates(Z,[[(4779600-5-p[1])/10],[(p[0]-724600-5)/10]],order=1)[0])
L=float(s[-1]); S=20; g_=np.r_[np.arange(0,L-5,S),L]; alt=np.interp(g_,s,H); t=np.gradient(C,axis=0); hd=np.unwrap(np.arctan2(t[:,0],t[:,1])); hd=np.degrees(np.interp(g_,s,nd.gaussian_filter1d(hd,4)))
step=L/25; cr=[]
for k in range(26): i=min(int(k*step),len(C)-2); u=t[i]/np.hypot(*t[i]); n=np.array([-u[1],u[0]]); cr.append([round(gz(C[i]-n*o)-float(H[i]),1) for o in (-220,-70,70,220)])
mid=np.array([726400,4775000]); town=[[int(round(mid[0]-C[min(int(x),len(C)-1)][0])),int(round(mid[1]-C[min(int(x),len(C)-1)][1]))] for x in np.arange(0,L+S*10,S*10)]
block="""  'caggiole-montepulciano': { // über die SP326, das Spital, Nottola und Caggiole (SP17); ab km %.2f gleich wie oben
    len: %.1f, step: %d, townStep: %d, townAlt: 605,
    alt: [%s],
    head: [%s],
    cross: { step: %.2f, off: [-220, -70, 70, 220], h: [%s] },
    town: [%s],
  },
"""%((4793-float(q["s"][0]))/1000,L,S,S*10,','.join(str(round(a*10)) for a in alt),','.join(str(round(h)) for h in hd),step,', '.join('['+', '.join(f'{v:g}' for v in c)+']' for c in cr),', '.join(f'[{a}, {b}]' for a,b in town))
f='/home/claude/velotrainer/beta/worldroutes.js'; t=open(f).read(); t=re.sub(r"  'caggiole-montepulciano': \{.*?\n  \},\n",'',t,flags=re.S); i=t.index('\n};\n'); t=t[:i+1]+block+t[i+1:]; open(f,'w').write(t)
g=np.gradient(nd.gaussian_filter1d(H,12),s)*100
for a in range(0,7500,250): m=(s>=a)&(s<a+250); print(a,H[m][0].round(0),'Ø',((H[m][-1]-H[m][0])/2.5).round(1),'max',g[m].max().round(1),end=' | ')
