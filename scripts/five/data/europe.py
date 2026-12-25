import json,numpy as np,shapely,collections
from shapely.geometry import shape
from es import load
from pw import get
G=json.load(open('nuts/2.json'))['features']; box=shapely.box(-32,27,45,71.5)
R={}
for f in G:
    p=f['properties']; R[p['NUTS_ID']]=(p['NAME_LATN'],shape(f['geometry']))
_,ni=load('nights.json'); _,po=load('pop.json'); _,cr=load('coldreg.json'); _,co=load('cold.json'); _,ec=load('elcomp.json'); _,hh=load('hhsize.json')
OUT=('GF','GP','MQ','RE','YT')
DAYS=[31,28.5,31,30,31,30,31,31,30,31,30,31]
# climate
nd=json.load(open('nd.json')); T=np.load('nd_T2M_MAX.npy'); P=np.load('nd_PRECTOTCORR.npy'); la=nd['lat0']+np.arange(T.shape[1])*.5; lo=nd['lon0']+np.arange(T.shape[2])*.625
d=np.arange('2016-01-01','2026-01-01',dtype='datetime64[D]'); mo=(d.astype('datetime64[M]').astype(int)%12); bad=(T<-80)|(T>60); print('odd values',bad.sum())
high=np.stack([T[mo==m].mean(0) for m in range(12)]); hot=np.stack([(T[mo==m]>=30).sum(0)/10 for m in range(12)]); wet=np.stack([(P[mo==m]>=3).sum(0)/10 for m in range(12)])
sla,slo,sun=get('syn1deg/temporal/power_syn1deg_climatology_temporal_lst.zarr','SI_TILTED_AVG_OPTIMAL'); sun=sun[12]
LO,LA=np.meshgrid(lo,la); pts=shapely.points(LO,LA)
def last(tab,geo,pre):
    for y in ('2026','2025','2024','2023','2022'):
        v=tab.get(pre+(geo,y)); 
        if v is not None: return v,y
    return None,None
reg=[]; feats=[]; miss=collections.defaultdict(list)
for k,(name,g) in sorted(R.items()):
    c=k[:2]
    if name in('Guyane','Guadeloupe','Martinique','La Réunion','Mayotte'): continue
    m=shapely.contains(g,pts); 
    if m.sum()==0:
        q=g.representative_point(); dd=(LO-q.x)**2*np.cos(np.radians(q.y))**2+(LA-q.y)**2; m=dd==dd.min()
    hi=high[:,m].mean(1); ho=hot[:,m].mean(1); we=wet[:,m].mean(1)
    q=g.representative_point(); y=float(sun[np.abs(sla-q.y).argmin(),np.abs(slo-q.x).argmin()])
    n=[]
    for i in range(12):
        v=[ni.get(('A','TOTAL','I551-I553',f'M{i+1:02d}','NR',k,yr)) for yr in('2024','2025')]; v=[x for x in v if x is not None]; n.append(sum(v)/len(v)/DAYS[i] if v else None)
    pop=last(po,k,('A','NR','T','TOTAL'))[0]
    if all(x is None for x in n): miss['nights'].append(k)
    if pop is None: miss['pop'].append(k)
    cv,cy=last(cr,k,('A','PC')); src='region'
    if cv is None: cv,cy=last(cr,k[:3],('A','PC')); src='wider region'
    if cv is None: cv,cy=last(co,c,('A','TOTAL','TOTAL','PC')); src='country'
    if cv is None: miss['cold'].append(k)
    ep=None
    for y0 in('2025','2024'):
        ep=ec.get(('A','KWH2500-4999','NRG_SUP','EUR',c,y0)); 
        if ep: break
    if ep is None: miss['price'].append(k)
    s=last(hh,c,('A','AVG'))[0]
    reg.append(dict(id=k,name=name.split('/')[0].strip(),c=c,at=[round(q.x,2),round(q.y,2)],pop=pop and int(pop),high=[round(float(x),1) for x in hi],hot=[round(float(x),1) for x in ho],wet=[round(float(x)) for x in we],nights=[x and round(x) for x in n],cold=cv,coldYear=cy,coldFrom=src,sun=round(y,2),price=ep,size=s))
    # shapes, about a kilometre fine
    s2=g.intersection(box).simplify(.008); polys=[p for p in (s2.geoms if hasattr(s2,'geoms') else [s2]) if p.geom_type=='Polygon']; big=max(p.area for p in polys); polys=[p for p in polys if p.area>max(.0025,big*.002) or p.area==big]
    feats.append([[[[round(a,2),round(b,2)] for a,b in ring.coords] for ring in [p.exterior,*p.interiors]] for p in polys])
for k,v in miss.items(): print(k,len(v),v)
C=[]
for f in json.load(open('nuts/c.json'))['features']:
    p=f['properties']; c=p.get('CNTR_ID')
    if c in {r['c'] for r in reg}: continue
    s=shape(f['geometry']).buffer(0).intersection(box).simplify(.03)
    if s.is_empty: continue
    C+=[[[[round(a,2),round(b,2)] for a,b in ring.coords] for ring in [q.exterior]] for q in (s.geoms if hasattr(s,'geoms') else [s]) if q.geom_type=='Polygon' and q.area>.02]
B=[]
for f in json.load(open('nuts/0.json'))['features']:
    s=shape(f['geometry']).intersection(box).simplify(.012); 
    if s.is_empty: continue
    B+=[[[round(a,2),round(b,2)] for a,b in q.exterior.coords] for q in (s.geoms if hasattr(s,'geoms') else [s]) if q.geom_type=='Polygon' and q.area>.01]
import os; O='/home/user/cph-wind/public/five/europe'; os.makedirs(O,exist_ok=True)
json.dump(dict(shapes=feats,around=C,borders=B),open(O+'/shapes.json','w'),separators=(',',':')); json.dump(reg,open(O+'/regions.json','w'),separators=(',',':'),ensure_ascii=False); print(len(reg),os.path.getsize(O+'/shapes.json'),os.path.getsize(O+'/regions.json'))
for r in reg:
    if r['name'] in('Andalucía','Attiki','Hovedstaden','Jihozápad','Dytiki Elláda','Illes Balears','Jadranska Hrvatska','Sør-Østlandet','Nordjylland'): print(r)
