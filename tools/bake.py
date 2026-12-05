"""Bake raw OSM (Overpass) + DEM (open-meteo, Copernicus 90m) into a compact local-metres dataset.

  python tools/bake.py            -> data/uran.json
Data: OpenStreetMap contributors (ODbL), Copernicus DEM via open-meteo.
Axes: x = east (m), z = south (m)  (so -z is north, three.js convention); y is up.
"""
import json, math, os, time, urllib.request

LAT0, LON0, R = 18.8775, 72.9345, 1650.0
M_LAT = 110574.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))
HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, '..', 'data', 'osm_mora.json')
OUT = os.path.join(HERE, '..', 'data', 'uran.json')
DEM_CACHE = os.path.join(HERE, '..', 'data', 'dem_cache.json')


def proj(p):
    return ((p['lon'] - LON0) * M_LON, -(p['lat'] - LAT0) * M_LAT)


def inside(x, z, r=R):
    return abs(x) <= r and abs(z) <= r


def r1(v):
    return round(v, 1)


raw = json.load(open(RAW))
buildings, roads, water, wet, landuse, pois = [], [], [], [], [], []
coast = None
ROAD_W = {'primary': 9, 'secondary': 8, 'tertiary': 7, 'tertiary_link': 5, 'secondary_link': 6, 'residential': 5,
          'unclassified': 5, 'living_street': 4, 'service': 3.5, 'track': 3, 'footway': 1.6, 'path': 1.4, 'steps': 1.5}
for e in raw['elements']:
    t = e.get('tags', {})
    g = e.get('geometry')
    if e['type'] == 'node' and 'amenity' in t:
        x, z = proj(e)
        if inside(x, z, R * 1.3):
            pois.append({'k': t['amenity'], 'n': t.get('name', ''), 'p': [r1(x), r1(z)]})
        continue
    if not g:
        continue
    pts = [proj(p) for p in g]
    if t.get('natural') == 'coastline':
        coast = [[r1(x), r1(z)] for x, z in pts]
    elif 'building' in t:
        cx = sum(p[0] for p in pts) / len(pts); cz = sum(p[1] for p in pts) / len(pts)
        if not inside(cx, cz):
            continue
        poly = [[r1(x), r1(z)] for x, z in pts[:-1]] if pts[0] == pts[-1] else [[r1(x), r1(z)] for x, z in pts]
        if len(poly) < 3:
            continue
        lv = t.get('building:levels')
        try:
            lv = float(lv) if lv else None
        except ValueError:
            lv = None
        b = {'p': poly}
        if lv:
            b['l'] = lv
        if t.get('amenity') or t.get('shop') or t.get('name'):
            b['n'] = t.get('name', t.get('amenity', ''))
        buildings.append(b)
    elif 'highway' in t and t['highway'] in ROAD_W:
        if any(inside(x, z) for x, z in pts):
            roads.append({'t': t['highway'], 'w': ROAD_W[t['highway']], 'p': [[r1(x), r1(z)] for x, z in pts]})
    elif t.get('natural') == 'water':
        if any(inside(x, z, R * 1.2) for x, z in pts):
            water.append({'k': t.get('water', 'water'), 'p': [[r1(x), r1(z)] for x, z in pts]})
    elif t.get('natural') == 'wetland':
        if any(inside(x, z, R * 1.2) for x, z in pts):
            wet.append({'p': [[r1(x), r1(z)] for x, z in pts]})
    elif 'landuse' in t:
        if any(inside(x, z, R * 1.2) for x, z in pts):
            landuse.append({'k': t['landuse'], 'p': [[r1(x), r1(z)] for x, z in pts]})

# ---- coastline -> closed land polygon (close the open ends around the east side, which is marsh/land)
assert coast, 'no coastline found'
x0, z0 = coast[0]; x1, z1 = coast[-1]
far = max(max(abs(p[0]) for p in coast), max(abs(p[1]) for p in coast)) + 800
land = coast + [[far, z1], [far, z0 if z0 < z1 else z0]]  # SE end -> east -> north end
land = coast + [[far, z1], [far, z0]]

# ---- DEM grid (Copernicus 90 m via open-meteo), cached
STEP, HALF = 100.0, 1800.0
n = int(2 * HALF / STEP) + 1
grid = [(i, j) for j in range(n) for i in range(n)]
if os.path.exists(DEM_CACHE):
    elev = json.load(open(DEM_CACHE))
else:
    elev = []
    for k in range(0, len(grid), 100):
        chunk = grid[k:k + 100]
        lats = [LAT0 - (-HALF + j * STEP) / M_LAT for _, j in chunk]
        lons = [LON0 + (-HALF + i * STEP) / M_LON for i, _ in chunk]
        url = 'https://api.open-meteo.com/v1/elevation?latitude=%s&longitude=%s' % (
            ','.join('%.5f' % v for v in lats), ','.join('%.5f' % v for v in lons))
        for attempt in range(4):
            try:
                req = urllib.request.Request(url, headers={'User-Agent': 'kinara-3d-hobby-project/0.1'})
                elev += json.load(urllib.request.urlopen(req, timeout=30))['elevation']
                break
            except Exception as ex:
                print('retry', ex); time.sleep(15 + attempt * 20)
        else:
            raise SystemExit('DEM fetch failed')
        time.sleep(6)
    json.dump(elev, open(DEM_CACHE, 'w'))

out = {
    'origin': {'lat': LAT0, 'lon': LON0}, 'radius': R,
    'land': land, 'buildings': buildings, 'roads': roads, 'water': water, 'wetland': wet, 'landuse': landuse, 'pois': pois,
    'dem': {'n': n, 'step': STEP, 'half': HALF, 'z': elev},
}
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print('buildings', len(buildings), 'roads', len(roads), 'water', len(water), 'wetland', len(wet), 'landuse', len(landuse), 'pois', len(pois))
print('coast pts', len(coast), 'dem', n, 'x', n, 'min/max elev', min(elev), max(elev))
print('bytes', os.path.getsize(OUT))
