import os,rasterio,numpy as np
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from concurrent.futures import ThreadPoolExecutor
os.environ.update(AWS_NO_SIGN_REQUEST='YES',GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CURL_CA_BUNDLE='/root/.ccr/ca-bundle.crt',GDAL_HTTP_MULTIRANGE='YES',GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES')
W,S,E,N=32.6,-17.2,36.0,-9.3
R=1/240 # 15 arcsec ~ 460 m
w,h=round((E-W)/R),round((N-S)/R); out=np.zeros((h,w),'f4')
def one(f):
    with rasterio.open('/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/hrsl-cogs/hrsl_general/'+f) as d:
        b=d.bounds; l,r,bt,t=max(W,b.left),min(E,b.right),max(S,b.bottom),min(N,b.top)
        rs=[]
        y=t
        def strip(y0,y1):
            with rasterio.open(d.name) as q:
                win=from_bounds(l,y1,r,y0,q.transform).round_offsets().round_lengths(); a=q.read(1,window=win); T=q.window_transform(win)
            a=np.nan_to_num(a,nan=0); a[a<0]=0; i,j=np.nonzero(a)
            lon=T.c+(j+.5)*T.a; lat=T.f+(i+.5)*T.e
            return ((N-lat)/R).astype(int),((lon-W)/R).astype(int),a[i,j]
        ys=np.arange(t,bt,-0.5); 
        with ThreadPoolExecutor(8) as ex: rs=list(ex.map(lambda y:strip(y,max(bt,y-0.5)),ys))
        return rs
for f in open('hr.txt').read().split():
    for i,j,v in one(f):
        ok=(i>=0)&(i<h)&(j>=0)&(j<w); np.add.at(out,(i[ok],j[ok]),v[ok])
np.save('mw_pop.npy',out); print(out.shape,out.sum())
