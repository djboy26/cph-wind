# Climate per NUTS 2 region: hot days, daily highs, rain by month 2016-2025 (MERRA-2), sun on a tilted panel 2001-2020 (CERES), all through NASA POWER
import numpy as np,json,datetime,requests
from numcodecs import Blosc
from concurrent.futures import ThreadPoolExecutor
S=requests.Session(); S.verify='/root/.ccr/ca-bundle.crt'; M='https://nasa-power.s3.us-west-2.amazonaws.com/'
D='merra2/temporal/power_merra2_daily_temporal_lst.zarr'; m=S.get(M+D+'/.zmetadata').json()['metadata']; print(m['time/.zattrs'],m['time/.zarray'])
t0=datetime.date(1980,12,31); lat=np.linspace(-90,90,361); lon=-180+np.arange(576)*.625
a,b=(datetime.date(2016,1,1)-t0).days,(datetime.date(2026,1,1)-t0).days; days=[t0+datetime.timedelta(i) for i in range(a,b)]; print(a,b,b-a,5844)
la0,la1=int((27+90)/.5)//15,int((72+90)/.5)//15; lo0,lo1=int((-32+180)/.625)//15,int((46+180)/.625)//15
H,W=(la1-la0+1)*15,(lo1-lo0+1)*15
def var(v):
    out=np.full((b-a,H,W),np.nan,'f4')
    def one(k):
        T,i,j=k; r=S.get(f'{M}{D}/{v}/{T}.{i}.{j}',timeout=60)
        if r.status_code!=200: return k,None
        return k,np.frombuffer(Blosc().decode(r.content),'<f4').reshape(5844,15,15)/100-0
    ks=[(T,i,j) for T in range(a//5844,(b-1)//5844+1) for i in range(la0,la1+1) for j in range(lo0,lo1+1)]
    with ThreadPoolExecutor(8) as ex:
        for (T,i,j),d in ex.map(one,ks):
            if d is None: continue
            d=d+1000; s=max(a,T*5844); e=min(b,(T+1)*5844); h=min(15,361-i*15)
            out[s-a:e-a,(i-la0)*15:(i-la0)*15+h,(j-lo0)*15:(j-lo0)*15+15]=d[s-T*5844:e-T*5844,:h]
    return out
import sys; v=sys.argv[1]; o=var(v); np.save(f'nd_{v}.npy',o); print(v,o.shape,np.nanmin(o),np.nanmax(o),np.isnan(o).mean())
json.dump(dict(lat0=float(lat[la0*15]),lon0=float(lon[lo0*15])),open('nd.json','w'))
