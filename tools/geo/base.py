import json,math,numpy as np
from pyproj import Transformer
T=Transformer.from_crs(4326,25832,always_xy=True)
R=json.load(open('/tmp/geo/route.json'))
P=np.array([T.transform(lo,la) for la,lo in R['P']])
D=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]
def at(d):
    return np.array([np.interp(d,D,P[:,0]),np.interp(d,D,P[:,1])]).T
ORTHO='https://www502.regione.toscana.it/ows_ofc/com.rt.wms.RTmap/wms?map=owsofc_rt&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=rt_ofc.5k23.32bit&STYLES=&SRS=EPSG:25832&BBOX=%g,%g,%g,%g&WIDTH=%d&HEIGHT=%d&FORMAT=image/png'
CTR='https://www502.regione.toscana.it/ows_ctr/com.rt.wms.RTmap/ows?map=owsctr&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=%s&STYLES=&SRS=EPSG:25832&BBOX=%g,%g,%g,%g&WIDTH=%d&HEIGHT=%d&FORMAT=image/png&TRANSPARENT=FALSE'
