# NASA POWER climatology 2001-2020 over Europe: monthly means of what the two pages need
import zarr,requests,numpy as np,json
from concurrent.futures import ThreadPoolExecutor
from numcodecs import Blosc
S=requests.Session(); S.verify='/root/.ccr/ca-bundle.crt'
def get(root,var):
    B=f'https://nasa-power.s3.us-west-2.amazonaws.com/{root}'; m=S.get(B+'/.zmetadata').json()['metadata']; a=m[var+'/.zarray']; at=m[var+'/.zattrs']; H,W=a['shape'][-2:]; ch,cw=a['chunks'][-2:]
    lat=np.linspace(-90,90,H) if H==361 else -89.5+np.arange(H); lon=-180+np.arange(W)*(360/W)+(0 if H==361 else .5)
    I=[i for i in range((H+ch-1)//ch) if lat[min(H-1,(i+1)*ch-1)]>=27 and lat[i*ch]<=72]; J=[j for j in range((W+cw-1)//cw) if lon[min(W-1,(j+1)*cw-1)]>=-32 and lon[j*cw]<=36]
    out=np.full((13,H,W),np.nan,'f4'); f=[x for x in (a['filters'] or []) if x['id']=='fixedscaleoffset']; sep=a.get('dimension_separator','.')
    def one(ij):
        r=S.get(f'{B}/{var}/'+sep.join(map(str,(0,)+ij))); 
        if r.status_code!=200: return ij,None
        d=np.frombuffer(Blosc().decode(r.content),a['dtype']).reshape(a['chunks']).astype('f4')
        if f: d=d/f[0]['scale']+f[0]['offset']
        return ij,d
    with ThreadPoolExecutor(8) as ex:
        for (i,j),d in ex.map(one,[(i,j) for i in I for j in J]):
            if d is not None: h=min(ch,H-i*ch); w=min(cw,W-j*cw); out[:,i*ch:i*ch+h,j*cw:j*cw+w]=d[:,:h,:w]
    print(var,a['shape'],a['chunks'],at.get('units'),at.get('definition','')[:120],'Athens',out[:,(np.abs(lat-38)).argmin(),(np.abs(lon-23.7)).argmin()].round(1).tolist()); return lat,lon,out
if __name__=='__main__':
    M='merra2/temporal/power_merra2_climatology_temporal_lst.zarr'; r={}
    for v in ('T2M_MAX','T2M','CD_DB_MAX_AVG','PRECTOTCORR','T2M_RANGE'):
        try: r[v]=get(M,v)
        except Exception as e: print(v,repr(e)[:200])
    x=S.get('https://nasa-power.s3.us-west-2.amazonaws.com/?list-type=2&delimiter=/&prefix=syn1deg/temporal/').text; import re; print(re.findall('<Prefix>([^<]*)',x))
    k=S.get(f'https://nasa-power.s3.us-west-2.amazonaws.com/{M}/.zmetadata').json()['metadata']; print([a[:-8] for a in k if a.startswith(('T2M','T10','TS')) and a.endswith('.zarray') and not a[:-8][-2:].isdigit()])
