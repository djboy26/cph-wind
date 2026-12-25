# walking graph + toilets + base layers for Copenhagen from the OSM extract
import osmium,json,collections,time
B=(12.44,55.60,12.68,55.735)
inb=lambda x,y:B[0]<=x<=B[2] and B[1]<=y<=B[3]
NO={'motorway','motorway_link','trunk','trunk_link','construction','proposed','raceway','platform','razed','abandoned','corridor','bus_guideway'}
ways=[];polys=collections.defaultdict(list);lines=collections.defaultdict(list);places=[];seats=[]
class H(osmium.SimpleHandler):
    def node(s,n):
        t=n.tags
        if t.get('place') in('suburb','quarter','neighbourhood') and inb(n.location.lon,n.location.lat): places.append((t.get('place'),t.get('name'),n.location.lon,n.location.lat))
    def way(s,w):
        t=w.tags; h=t.get('highway')
        if h and h not in NO and t.get('access') not in('private','no') and t.get('foot') not in('no','private') and t.get('area')!='yes':
            try: pts=[(n.ref,n.location.lon,n.location.lat) for n in w.nodes]
            except osmium.InvalidLocationError: return
            if any(inb(x,y) for _,x,y in pts): ways.append((h,t.get('name'),t.get('surface'),t.get('lit'),pts))
        if t.get('railway') in('rail','light_rail','subway') and t.get('tunnel')!='yes':
            try: p=[(n.location.lon,n.location.lat) for n in w.nodes]
            except: return
            if any(inb(*q) for q in p): lines['rail'].append(p)
    def area(s,a):
        t=a.tags; k=None
        if t.get('natural')=='water' or t.get('waterway')=='riverbank' or t.get('landuse') in('basin','reservoir') or t.get('harbour'): k='water'
        elif t.get('leisure') in('park','garden','nature_reserve','playground','pitch','golf_course') or t.get('landuse') in('grass','forest','cemetery','meadow','recreation_ground','allotments','village_green') or t.get('natural') in('wood','scrub','beach','heath','wetland'): k='green'
        elif 'building' in t: k='building'
        if not k: return
        try:
            for o in a.outer_rings():
                r=[(n.lon,n.lat) for n in o]
                if any(inb(*q) for q in r): polys[k].append(([r]+[[(n.lon,n.lat) for n in i] for i in a.inner_rings(o)],t.get('name') if k!='building' else (t.get('building:levels'))))
        except osmium.InvalidLocationError: pass
t0=time.time(); H().apply_file('/mnt/project-files/medvind-data/Copenhagen.osm.pbf',locations=True)
import pickle; pickle.dump(dict(ways=ways,polys=dict(polys),lines=dict(lines),places=places),open('rel.pkl','wb'))
print(time.time()-t0,len(ways),{k:len(v) for k,v in polys.items()},len(places))
