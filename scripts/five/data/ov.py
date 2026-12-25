import sys,time,os,pyarrow.dataset as ds,pyarrow.fs as pf,pyarrow.compute as pc,pyarrow.parquet as pq,pyarrow as pa
from concurrent.futures import ThreadPoolExecutor
import s3fs
theme,typ,out,x0,y0,x1,y1,cols=sys.argv[1:9]
x0,y0,x1,y1=map(float,(x0,y0,x1,y1))
s=s3fs.S3FileSystem(anon=True,client_kwargs=dict(region_name='us-west-2'),config_kwargs=dict(proxies={'https':os.environ.get('HTTPS_PROXY')}))
root=f'overturemaps-us-west-2/release/2026-12-16.0/theme={theme}/type={typ}'
fs=s.ls(root); t=time.time(); print(len(fs),'files',flush=True)
def one(f):
    p=pq.ParquetFile(s.open(f,block_size=2**20)); md=p.metadata; names=[md.schema.column(i).path for i in range(md.num_columns)]
    ix={k:names.index('bbox.'+k) for k in('xmin','xmax','ymin','ymax')}; keep=[]
    for g in range(md.num_row_groups):
        r=md.row_group(g); st=lambda k:r.column(ix[k]).statistics
        if st('xmin').min<=x1 and st('xmax').max>=x0 and st('ymin').min<=y1 and st('ymax').max>=y0: keep.append(g)
    if not keep: return None
    a=p.read_row_groups(keep,columns=cols.split(',')+['bbox']); b=a['bbox'].combine_chunks()
    m=pc.and_(pc.and_(pc.less_equal(b.field('xmin'),x1),pc.greater_equal(b.field('xmax'),x0)),pc.and_(pc.less_equal(b.field('ymin'),y1),pc.greater_equal(b.field('ymax'),y0)))
    a=a.filter(m)
    F=os.environ.get('SUB')
    return a.filter(pc.fill_null(pc.equal(a['subtype'],F),False)) if F else a
FILT=os.environ.get('SUB')
with ThreadPoolExecutor(12) as ex: r=[x for x in ex.map(one,fs) if x is not None and len(x)]
T=pa.concat_tables(r); pq.write_table(T,out); print(out,len(T),round(time.time()-t),'s')
