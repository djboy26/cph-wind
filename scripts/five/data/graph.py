import pickle,json,collections,math,numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
D=pickle.load(open('rel.pkl','rb')); B=(12.44,55.60,12.68,55.735)
LAT=math.radians(55.67); KX=111320*math.cos(LAT); KY=111320
use=collections.Counter(); pos={}
for h,n,s,l,p in D['ways']:
    for r,x,y in p: pos[r]=(x,y)
    for r,_,_ in p: use[r]+=1
    use[p[0][0]]+=1; use[p[-1][0]]+=1
E=[]
for h,n,s,l,p in D['ways']:
    cur=[p[0]]
    for q in p[1:]:
        cur.append(q)
        if use[q[0]]>1:
            L=sum(math.hypot((a[1]-b[1])*KX,(a[2]-b[2])*KY) for a,b in zip(cur,cur[1:]))
            if L>0: E.append((cur[0][0],q[0],L,h,n,[(c[1],c[2]) for c in cur]))
            cur=[q]
ids=sorted({e[0] for e in E}|{e[1] for e in E}); ix={r:i for i,r in enumerate(ids)}
a=np.array([ix[e[0]] for e in E]); b=np.array([ix[e[1]] for e in E])
nc,lab=connected_components(csr_matrix((np.ones(len(a)),(a,b)),shape=(len(ids),)*2),directed=False)
big=np.bincount(lab).argmax(); keep=[i for i in range(len(E)) if lab[a[i]]==big]
print('nodes',len(ids),'edges',len(E),'main part',len(keep),'pts',sum(len(E[i][5]) for i in keep))
pickle.dump(dict(E=[E[i] for i in keep],pos=pos),open('graph.pkl','wb'))
