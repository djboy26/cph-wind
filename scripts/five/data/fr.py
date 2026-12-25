import numpy as np,pyarrow.parquet as pq,json,math,rasterio.features as rf
from rasterio.transform import from_origin
from shapely import wkb,from_wkb
from skimage.graph import MCP_Geometric
W,S,E,N=32.6,-17.2,36.0,-9.3; R=1/240; w,h=816,1896; T=from_origin(W,N,R,R)
cy=111320*R; lat=N-(np.arange(h)+.5)*R; cx=cy*math.cos(math.radians(13.3)) ; cell=(cx+cy)/2
dem=np.load('mw_dem.npy'); gy,gx=np.gradient(dem,cy,cx); slope=np.hypot(gx,gy)
C=pq.read_table('mw_div.parquet').to_pylist()
mw=max((wkb.loads(x['geometry']) for x in C if x['country']=='MW' and x['subtype']=='country' and x['class']=='land'),key=lambda g:g.area)
import shapely; mwall=shapely.unary_union([wkb.loads(x['geometry']) for x in C if x['country']=='MW' and x['subtype']=='country' and x['class']=='land']+[wkb.loads(x['geometry']) for x in C if x['names']['primary'] in('Likoma','Chizumulu Island','Ilha Likoma')])
land=rf.rasterize([(mwall,1)],(h,w),transform=T,all_touched=True).astype(bool)
wt=pq.read_table('mw_water.parquet'); g=from_wkb(wt['geometry'].to_numpy(zero_copy_only=False)); a=shapely.area(g); big=g[a>2e-5]; print('water',len(big))
water=rf.rasterize([(x,1) for x in big],(h,w),transform=T).astype(bool)
s=pq.read_table('mw_seg.parquet'); cl=np.array(s['class'].to_pylist(),dtype=object); st=np.array(s['subtype'].to_pylist(),dtype=object); G=from_wkb(s['geometry'].to_numpy(zero_copy_only=False))
road=np.zeros((h,w),'u1') # 1 path/track 2 minor 3 tertiary 4 secondary 5 primary/trunk
for lv,cs in((1,('path','track','footway','bridleway','steps')),(2,('unclassified','residential','service','living_street','unknown','pedestrian')),(3,('tertiary',)),(4,('secondary',)),(5,('primary','trunk'))):
    m=np.isin(cl,cs)&(st=='road'); r=rf.rasterize([(x,1) for x in G[m]],(h,w),transform=T,all_touched=False); road[r>0]=lv; print(lv,m.sum(),(road==lv).sum())
pop=np.load('mw_pop.npy'); pop[~land]=0
blocked=water&(road==0)
tob=np.exp(-3.5*np.abs(slope+.05))*6; tob=np.maximum(tob/5.036,.25) # relative to flat = 1
foot=np.where(road>0,5.0,3.6)*tob
sl=np.clip(1-slope*4,.35,1)
bike=np.where(road>=3,12,np.where(road==2,10,np.where(road==1,8,0)))*sl; bike=np.maximum(bike,foot)
car=np.choose(road,[0,0,20,30,50,80])*1.0; car=np.maximum(car,foot)
H=json.load(open('hosp.json')) if __import__('os').path.exists('hosp.json') else None
np.savez_compressed('mw_grid.npz',pop=pop,road=road,blocked=blocked,land=land,foot=foot,bike=bike,car=car)
print('people',pop.sum(),'on blocked',pop[blocked].sum())
def reach(sp,pts):
    c=np.where(blocked|~land,-1,60*(cell/1000)/sp); src=[]
    for lon,la in pts:
        i,j=int((N-la)/R),int((lon-W)/R)
        if c[i,j]<0:
            I,J=np.nonzero(c>0); k=((I-i)**2+(J-j)**2).argmin(); i,j=I[k],J[k]
        src.append((i,j))
    return MCP_Geometric(c).find_costs(src)[0]
if H:
    for sub,name in((H,'all'),([x for x in H if x[2]=='Gov'],'gov')):
        P=[(x[3],x[4]) for x in sub]
        for nm,sp in(('foot',foot),('bike',bike),('car',car)):
            t=reach(sp,P); t[~land]=np.inf; print(name,len(P),nm,'1h',round(pop[t<=60].sum()/pop.sum()*100,1),'2h',round(pop[t<=120].sum()/pop.sum()*100,1)); np.save(f't_{nm}_{name}.npy',t)
