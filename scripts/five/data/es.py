import json,itertools
def load(f):
    j=json.load(open(f)); ids=j['id']; size=j['size']; cats=[[None]*n for n in size]
    for k,d in enumerate(ids):
        for c,i in j['dimension'][d]['category']['index'].items(): cats[k][i]=c
    out={}
    for p,v in j['value'].items():
        p=int(p); key=[]
        for n in reversed(size): key.append(p%n); p//=n
        out[tuple(cats[k][i] for k,i in enumerate(reversed(key)))]=v
    return ids,out
if __name__=='__main__':
    for f in ('cold','coldreg','nights','elprice','pop','area'):
        i,o=load(f+'.json'); ks=list(o); print(f,i,len(o),ks[0],o[ks[0]],[sorted({k[n] for k in ks})[-6:] for n in range(len(i))])
