from roofs import *
L=float(SR[-1]); S=20; g_=np.r_[np.arange(0,L-5,S),L]; alt=np.interp(g_,SR,HR)
t=np.gradient(C,axis=0); hd=np.unwrap(np.arctan2(t[:,0],t[:,1])); hd=np.degrees(np.interp(g_,SR,nd.gaussian_filter1d(hd,4)))
step=L/24; cr=[]
for k in range(25):
    i=min(int(k*step),len(C)-2); u=t[i]/np.hypot(*t[i]); n=np.array([-u[1],u[0]]); cr.append([round(float(ground(C[i]-n*o)[0])-float(HR[i]),1) for o in (-220,-70,70,220)])
mid=np.array([726400,4775000]); town=[[int(round(mid[0]-C[min(int(s),len(C)-1)][0])),int(round(mid[1]-C[min(int(s),len(C)-1)][1]))] for s in np.arange(0,L+S*10,S*10)]
js="""'use strict';
// ---------------------------------------------------------------------------
// worldroutes.js – echte Strecken für die Weltreise.
// Strassenmitte: OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL), auf den Belag im Luftbild gerückt (Regione Toscana, Ortofoto 2023, CC BY 4.0).
// Höhen: TINITALY 10 m (INGV, CC BY 4.0), an 30 vermessenen Höhenpunkten der amtlichen Karte 1:2000 auf der Strasse festgemacht. Stand 30.12.2026.
//   step  Abstand der Punkte in Metern (letzter Punkt = len)
//   alt   Höhe in Dezimetern        head  Fahrtrichtung in Grad (0 = Nord, 90 = Ost, fortlaufend)
//   cross Höhen neben der Strasse in Metern, alle cross.step Meter, Abstände cross.off (− = links)
//   town  Lage der Altstadt, vom Fahrer aus: [Meter nach Osten, Meter nach Norden], alle townStep Meter
// Die genaue Landschaft dazu liegt in geo/montepulciano (siehe geoview.js).
// ---------------------------------------------------------------------------
const WORLD_ROUTES = {
  'gracciano-montepulciano': {
    len: %.1f, step: %d, townStep: %d, townAlt: 605,
    alt: [%s],
    head: [%s],
    cross: { step: %.2f, off: [-220, -70, 70, 220], h: [%s] },
    town: [%s],
  },
};

if (typeof module !== 'undefined' && module.exports) module.exports = { WORLD_ROUTES };
"""%(L,S,S*10,','.join(str(round(a*10)) for a in alt),','.join(str(round(h)) for h in hd),step,', '.join('['+', '.join(f'{v:g}' for v in c)+']' for c in cr),', '.join(f'[{a}, {b}]' for a,b in town))
open('/home/claude/velotrainer/beta/worldroutes.js','w').write(js); print(len(js))
# alte km -> neue km
D7=D[-1]/7.2653
for km in (0.55,1.65,2.78,3.44,4.06,4.78,5.9,6.24,6.38,7.0,0.6,2.09,2.79,3.66,4.8,5.86,6.362,7.215,1.5,3.2,4.45,5.4,6.53,6.85,5.03,.15,1.45,2.35,3.25,4.3,5.1,6.12,6.34,6.52,7.2):
    p=at(np.array([km*D7]))[0]; i=np.hypot(*(C-p).T).argmin(); print(km,round(SR[i]/1000,3),end=' | ')
g=np.gradient(nd.gaussian_filter1d(HR,12),SR)*100; print('\nSteigung: SP135',round((np.interp(4740,SR,HR)-np.interp(2790,SR,HR))/19.5,1),'max je Abschnitt',[(a,round(g[(SR>=a)&(SR<b)].max(),1),int(SR[(SR>=a)&(SR<b)][g[(SR>=a)&(SR<b)].argmax()])) for a,b in ((2790,3440),(3440,4060),(4060,4780),(5900,6250),(6250,6400),(6400,7000),(7000,7218))])
