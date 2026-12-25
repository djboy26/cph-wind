import numpy as np,json,math,pyarrow.parquet as pq,shapely,rasterio.features as rf
from rasterio.transform import from_origin
from scipy.ndimage import gaussian_filter,zoom
from shapely import wkb,from_wkb
from shapely.ops import transform
from PIL import Image
M=np.load('mw_relief.npy'); b=json.load(open('mw_relief.json')); H,W=M.shape
my=lambda la:np.log(np.tan(np.pi/4+np.radians(la)/2)); y0,y1=my(b[3]),my(b[1])
def proj(g): return shapely.transform(g,lambda c:np.c_[(c[:,0]-b[0])/(b[2]-b[0])*W,(my(c[:,1])-y0)/(y1-y0)*H])
C=pq.read_table('mw_div.parquet').to_pylist()
mw=shapely.unary_union([wkb.loads(x['geometry']) for x in C if x['country']=='MW' and x['subtype']=='country' and x['class']=='land']+[wkb.loads(x['geometry']) for x in C if x['names']['primary'] in('Likoma','Chizumulu Island')])
wt=pq.read_table('mw_water.parquet'); g=from_wkb(wt['geometry'].to_numpy(zero_copy_only=False)); g=g[shapely.area(g)>3e-5]
wm=rf.rasterize([(proj(x),1) for x in g],(H,W)).astype(bool); mm=rf.rasterize([(proj(mw),1)],(H,W),all_touched=True).astype('f4')
M=np.clip(M,0,3000); M=np.where(wm,474,M); m=gaussian_filter(M,.7); px=156543*math.cos(math.radians(13.3))/2**9
gy,gx=np.gradient(m,px)
def light(az,alt,ex):
    a,e=math.radians(az),math.radians(alt); nx,ny,nz=-gx*ex,-gy*ex,1; L=np.sqrt(nx*nx+ny*ny+1); return np.clip((nx*math.sin(a)*math.cos(e)-ny*math.cos(a)*math.cos(e)+math.sin(e))/L,0,1)
s=.62*light(315,42,7)+.22*light(270,50,7)+.16*light(0,55,7); s=s/np.median(s)
stops=[0,500,900,1300,1800,2600]; col=np.array([[196,205,190],[203,210,196],[211,215,203],[219,221,212],[226,227,221],[238,239,236]],'f4')
c=np.stack([np.interp(m,stops,col[:,k]) for k in range(3)],-1)*np.clip(s,.45,1.22)[...,None]
wc=np.array([92,128,146],'f4'); edge=gaussian_filter(wm.astype('f4'),10)
c=np.where(wm[...,None],wc*(1.12-.2*edge[...,None]),c)
out=np.array([232,234,232],'f4'); k=gaussian_filter(mm,1)[...,None]; o=out*.62+c*.38
c=np.where(wm[...,None],c*.94+out*.06,c*k+o*(1-k)); Image.fromarray(np.clip(c,0,255).astype('u1')).save('/home/user/cph-wind/public/five/hours/relief.webp',quality=82); 
json.dump(dict(bounds=b,outline=[[[round(x,4),round(y,4)] for x,y in p.exterior.coords] for p in mw.simplify(.003).geoms]),open('/home/user/cph-wind/public/five/hours/map.json','w'),separators=(',',':'))
Image.open('/home/user/cph-wind/public/five/hours/relief.webp').resize((576,896)).save('p.png'); import os; print(os.path.getsize('/home/user/cph-wind/public/five/hours/relief.webp'))
