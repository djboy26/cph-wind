import pickle,json,math,gzip,numpy as np,pyarrow.parquet as pq,shapely,collections,os
from shapely import wkb
from shapely.geometry import Point,Polygon,box,MultiPolygon
from shapely.prepared import prep
OUT='/home/user/cph-wind/public/five/relief'; os.makedirs(OUT,exist_ok=True)
G=pickle.load(open('graph.pkl','rb')); D=pickle.load(open('rel.pkl','rb')); E=G['E']
dv={x['names']['primary']:wkb.loads(x['geometry']) for x in pq.read_table('cph_div.parquet').to_pylist() if x['subtype']=='county' and x['class']=='land'}
city=shapely.unary_union([dv['Københavns Kommune'],dv['Frederiksberg Kommune']]).buffer(0)
W,S,X,N=12.44,55.60,12.68,55.735
ar=prep(city.buffer(.004))
keep=[e for e in E if ar.contains(Point(e[5][0])) and ar.contains(Point(e[5][-1]))]
ids=sorted({e[0] for e in keep}|{e[1] for e in keep}); ix={r:i for i,r in enumerate(ids)}
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
_,lab=connected_components(csr_matrix((np.ones(len(keep)),([ix[e[0]] for e in keep],[ix[e[1]] for e in keep])),shape=(len(ids),)*2),directed=False)
big=np.bincount(lab).argmax(); keep=[e for e in keep if lab[ix[e[0]]]==big]
ids=sorted({e[0] for e in keep}|{e[1] for e in keep}); ix={r:i for i,r in enumerate(ids)}
qx=lambda v:np.clip(np.round((np.asarray(v)-W)/(X-W)*65535),0,65535).astype('<u2'); qy=lambda v:np.clip(np.round((np.asarray(v)-S)/(N-S)*65535),0,65535).astype('<u2')
names=['']; ni={'':0}; ne=[]
for e in keep:
    n=e[4] or ''
    if n not in ni: ni[n]=len(names); names.append(n)
    ne.append(ni[n])
a=np.array([ix[e[0]] for e in keep],'<u4'); b=np.array([ix[e[1]] for e in keep],'<u4'); L=np.minimum(np.round(np.array([e[2] for e in keep])*10),65535).astype('<u2')
cnt=np.array([len(e[5]) for e in keep],'<u2'); pts=[p for e in keep for p in e[5]]
buf=b''.join(x.tobytes() for x in(np.array([len(ids),len(keep),len(pts)],'<u4'),a,b,L,np.array(ne,'<u2'),cnt,qx([p[0] for p in pts]),qy([p[1] for p in pts])))
open(f'{OUT}/streets.bin.gz','wb').write(gzip.compress(buf,9))
raw=json.load(open('toilets_raw.json')); T=[]
c1=dv['Københavns Kommune']; inC=0; inF=0
for t in raw:
    g=t['tags']; p=Point(t['lon'],t['lat'])
    if g.get('access') not in(None,'yes','permissive') or not ar.contains(p): continue
    if g.get('indoor')=='yes' and g.get('access') is None: pass
    inC+=c1.contains(p); inF+=dv['Frederiksberg Kommune'].contains(p)
    T.append([round(t['lon'],6),round(t['lat'],6),1 if g.get('wheelchair') in('yes','designated') else 0,g.get('name') or g.get('description') or '',g.get('opening_hours') or '',1 if g.get('fee') not in(None,'no') else 0])
print('toilets',len(T),'in Copenhagen',inC,'Frederiksberg',inF,'wheel',sum(t[2] for t in T))
print([t for t in T if abs(t[0]-12.5765)<.003 and abs(t[1]-55.699)<.002])
clip=box(W,S,X,N)
def polys(k,mn,tol):
    o=[]
    for r,n in D['polys'][k]:
        g=Polygon(r[0],r[1:])
        if not g.is_valid: g=g.buffer(0)
        o.append(g)
    u=shapely.unary_union(o).intersection(clip).simplify(tol)
    q=[]
    for g in getattr(u,'geoms',[u]):
        if g.geom_type=='Polygon' and g.area*7e9>mn: q.append([[[round(x,5),round(y,5)] for x,y in g.exterior.coords]]+[[[round(x,5),round(y,5)] for x,y in i.coords] for i in g.interiors if Polygon(i).area*7e9>mn])
    return q
wa=polys('water',1500,.00003); gr=polys('green',4000,.00005)
cityg=city.simplify(.00008); 
ring=[[[round(x,5),round(y,5)] for x,y in g.exterior.coords] for g in getattr(cityg,'geoms',[cityg]) if g.area*7e9>5e4]
json.dump(dict(names=names,toilets=T,water=wa,green=gr,city=ring,places=[[n,round(x,5),round(y,5),k] for k,n,x,y in D['places'] if n and ar.contains(Point(x,y))]),open(f'{OUT}/city.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(keep),len(ids),len(pts),{f:os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)},len(wa),len(gr),len(ring)); print([x[1] for x in D['places']][:80])
