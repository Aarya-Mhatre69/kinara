"""Kinara area baker (v2).  python tools/bake_area.py [uran] [--stage dem,sat,vec,masks,tiles]

Produces areas/<name>/ :
  height.png   16-bit height packed into R,G  (metres = ((R<<8|G)/20) - 50)   B = 0
  sat.jpg      Sentinel-2 true colour (median of the clearest dates)
  masks.png    R = signed distance to shore (land +), G = tree density, B = mangrove / wetland
  ao.png       baked ambient occlusion (terrain + estimated buildings)
  tiles/X_Z.bin  1 km building + road tiles (format below)
  manifest.json  grid, tiles, POIs, water rings, ferry route, attributions

Axes (metres, local): x east, z south, y up.  Grid row 0 = north.

Sources: Overture Maps (buildings/roads/water/land/places; OSM + Google Open Buildings), Copernicus GLO-30 DSM
(AWS open data), Copernicus Sentinel-2 L2A via Microsoft Planetary Computer.  Not affiliated with any of them.

Tile .bin format (little endian):
  'KTL1' u16 nBuildings u16 nRoads
  building: u8 floors u8 roofKind(0 flat,1 gable,2 hip,3 tin) u8 flags u8 nVerts, nVerts * (i16 dx, i16 dz)   (units 0.1 m from tile origin)
  road:     u8 class u8 width*2 u16 nPts, nPts * (i16 dx, i16 dz)
"""
import json, math, os, struct, sys, urllib.request
import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from rasterio.warp import Resampling
from rasterio.windows import from_bounds
from pyproj import Transformer
from scipy import ndimage as ndi
from shapely.geometry import shape, box
from shapely.ops import transform as shp_transform
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
RAW = os.path.join(ROOT, 'data', 'raw')  # re-pointed to data/raw/<area> below for non-uran areas
AREAS = {
    'uran': dict(lat=18.885, lon=72.945, half=3500, res=10, epsg=32643, title='Uran – Mora, Raigad'),
}
def _arg(k, d=None): return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
if '--lat' in sys.argv and '--lon' in sys.argv:  # register your own place:  python tools/bake_area.py --name goa --lat 15.49 --lon 73.83 --title "Panjim, Goa"
    _n, _lat, _lon = _arg('--name', 'custom'), float(_arg('--lat')), float(_arg('--lon'))
    AREAS[_n] = dict(lat=_lat, lon=_lon, half=int(_arg('--half', 3500)), res=int(_arg('--res', 10)), epsg=(32600 if _lat >= 0 else 32700) + int((_lon + 180) // 6) + 1, title=_arg('--title', _n))
    sys.argv.append(_n)
name = next((a for a in sys.argv[1:] if a in AREAS), 'uran')
A = AREAS[name]
if name != 'uran': RAW = os.path.join(RAW, name)
OUT = os.path.join(ROOT, 'areas', name); os.makedirs(os.path.join(OUT, 'tiles'), exist_ok=True)
CACHE = os.path.join(ROOT, 'data', 'cache', name); os.makedirs(CACHE, exist_ok=True)
stages = (sys.argv[sys.argv.index('--stage') + 1].split(',') if '--stage' in sys.argv else ['dem', 'sat', 'vec', 'masks', 'tiles'])

to_utm = Transformer.from_crs(4326, A['epsg'], always_xy=True)
E0, N0 = to_utm.transform(A['lon'], A['lat'])
HALF, RES = A['half'], A['res']
W = H = int(2 * HALF / RES)
T = from_origin(E0 - HALF, N0 + HALF, RES, RES)
BOUNDS = (E0 - HALF, N0 - HALF, E0 + HALF, N0 + HALF)
LL_BBOX = [72.9115, 18.8535, 72.9785, 18.9165]


def to_local_xy(lon, lat):
    e, n = to_utm.transform(np.asarray(lon), np.asarray(lat))
    return e - E0, N0 - n


def geom_local(g):
    def f(xs, ys, zs=None):
        x, z = to_local_xy(xs, ys); return x, z
    return shp_transform(f, g)


def save_u16_png(arr_m, path):
    v = np.clip(np.round((arr_m + 50) * 20), 0, 65535).astype(np.uint16)
    rgb = np.zeros((H, W, 3), np.uint8); rgb[..., 0] = v >> 8; rgb[..., 1] = v & 255
    Image.fromarray(rgb).save(path, optimize=True)


# ───────────────────────── DEM ─────────────────────────
dem_path = os.path.join(CACHE, 'dem.npy')
if 'dem' in stages or not os.path.exists(dem_path):
    n = 'Copernicus_DSM_COG_10_N18_00_E072_00_DEM'
    url = f'https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif'
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif'):
        with rasterio.open(url) as ds, WarpedVRT(ds, crs=f'EPSG:{A["epsg"]}', transform=T, width=W, height=H, resampling=Resampling.cubic) as v:
            dem = v.read(1).astype(np.float32)
    np.save(dem_path, dem); print('dem', dem.shape, dem.min(), dem.max())
dem = np.load(dem_path)

# ───────────────────────── Sentinel-2 ─────────────────────────
sat_path = os.path.join(CACHE, 'bands.npz')
if 'sat' in stages and not os.path.exists(sat_path):
    items = json.load(open(os.path.join(RAW, 's2_items.json')))
    tok = json.load(urllib.request.urlopen(urllib.request.Request(
        'https://planetarycomputer.microsoft.com/api/sas/v1/token/sentinel-2-l2a', headers={'User-Agent': 'kinara-hobby/0.1'}), timeout=30))['token']
    bydate = {}
    for it in items:
        bydate.setdefault(it['properties']['datetime'][:10], []).append(it)
    dates = sorted(bydate, key=lambda d: np.mean([i['properties']['eo:cloud_cover'] for i in bydate[d]]))[:6]
    stack = {b: [] for b in ['B02', 'B03', 'B04', 'B08']}
    for d in dates:
        mos = {b: np.zeros((H, W), np.float32) for b in stack}
        for it in bydate[d]:
            for b in stack:
                href = it['assets'][b]['href'] + '?' + tok
                try:
                    with rasterio.open(href) as ds:
                        w = from_bounds(*BOUNDS, ds.transform)
                        a = ds.read(1, window=w, out_shape=(H, W), boundless=True, fill_value=0, resampling=Resampling.bilinear).astype(np.float32)
                    m = (a > 0) & (mos[b] == 0); mos[b][m] = a[m]
                except Exception as ex:
                    print('skip', it['id'], b, ex)
        for b in stack: stack[b].append(mos[b] / 10000.0)
        print('date', d, 'ok')
    med = {b: np.nanmedian(np.where(np.array(v) > 0, np.array(v), np.nan), axis=0) for b, v in stack.items()}
    np.savez_compressed(sat_path, **{b: np.nan_to_num(m).astype(np.float32) for b, m in med.items()})
bands = np.load(sat_path) if os.path.exists(sat_path) else None

# ───────────────────────── vectors ─────────────────────────
def feats(f):
    return json.load(open(os.path.join(RAW, f), encoding='utf8'))['features']

vec_path = os.path.join(CACHE, 'vec.json')
if 'vec' in stages or not os.path.exists(vec_path):
    ROAD_W = {'motorway': 12, 'trunk': 11, 'primary': 9, 'secondary': 8, 'tertiary': 7, 'residential': 5, 'service': 3.5, 'unclassified': 5, 'track': 3, 'living_street': 4, 'pedestrian': 3, 'footway': 1.6, 'path': 1.4, 'steps': 1.5, 'unknown': 3, 'cycleway': 2}
    ROAD_C = {k: i for i, k in enumerate(['footway', 'path', 'steps', 'track', 'service', 'unknown', 'residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway', 'pedestrian', 'cycleway'])}
    roads, rail, ferry = [], [], []
    for f in feats('segment.geojson'):
        p, g = f['properties'], shape(f['geometry'])
        if g.geom_type != 'LineString': continue
        L = geom_local(g); pts = [[round(x, 1), round(z, 1)] for x, z in L.coords]
        st, cl = p.get('subtype'), p.get('class')
        if st == 'rail': rail.append(pts)
        elif st == 'water': ferry.append({'n': (p.get('names') or {}).get('primary') if isinstance(p.get('names'), dict) else None, 'p': pts})
        elif cl in ROAD_W: roads.append({'c': ROAD_C[cl], 't': cl, 'w': ROAD_W[cl], 'p': pts})
    water = []
    for f in feats('water.geojson'):
        p = f['properties']; g = shape(f['geometry'])
        for part in (g.geoms if hasattr(g, 'geoms') else [g]):
            if part.geom_type == 'Polygon':
                water.append({'k': p.get('class') or p.get('subtype'), 'p': [[round(x, 1), round(z, 1)] for x, z in geom_local(part.simplify(0.00002)).exterior.coords]})
    wet, landuse = [], []
    for f in feats('land.geojson'):
        p = f['properties']; g = shape(f['geometry'])
        for part in (g.geoms if hasattr(g, 'geoms') else [g]):
            if part.geom_type == 'Polygon' and p.get('class') in ('wetland', 'wood', 'scrub'):
                wet.append({'k': p.get('class'), 'p': [[round(x, 1), round(z, 1)] for x, z in geom_local(part.simplify(0.00003)).exterior.coords]})
    for f in feats('land_use.geojson'):
        p = f['properties']; g = shape(f['geometry'])
        for part in (g.geoms if hasattr(g, 'geoms') else [g]):
            if part.geom_type == 'Polygon':
                landuse.append({'k': p.get('class'), 'p': [[round(x, 1), round(z, 1)] for x, z in geom_local(part.simplify(0.00003)).exterior.coords]})
    pois = []
    for f in feats('place.geojson'):
        p = f['properties']; x, z = to_local_xy(*f['geometry']['coordinates'][:2])
        nm = p.get('names'); nm = nm.get('primary') if isinstance(nm, dict) else None
        if abs(x) < HALF and abs(z) < HALF: pois.append({'n': nm, 'k': p.get('basic_category'), 'p': [round(float(x), 1), round(float(z), 1)]})
    for f in feats('infrastructure.geojson'):
        p = f['properties']; g = shape(f['geometry'])
        cl = p.get('class')
        if cl in ('power_tower', 'bus_stop', 'storage_tank') and g.geom_type == 'Point':
            x, z = to_local_xy(g.x, g.y)
            if abs(x) < HALF and abs(z) < HALF: pois.append({'n': None, 'k': cl, 'p': [round(float(x), 1), round(float(z), 1)]})
        elif cl == 'storage_tank' and g.geom_type in ('Polygon', 'MultiPolygon'):
            for part in (g.geoms if hasattr(g, 'geoms') else [g]):
                if part.geom_type != 'Polygon': continue
                P = geom_local(part)
                if P.is_empty or P.area <= 0: continue
                c = P.centroid
                x, z = float(c.x), float(c.y)
                if abs(x) < HALF and abs(z) < HALF:
                    r = math.sqrt(P.area / math.pi)
                    pois.append({'n': None, 'k': 'storage_tank', 'p': [round(x, 1), round(z, 1)], 'r': round(r, 1)})
    bld = []
    for f in feats('buildings.geojson'):
        g = shape(f['geometry'])
        for part in (g.geoms if hasattr(g, 'geoms') else [g]):
            if part.geom_type != 'Polygon': continue
            P = geom_local(part)
            if P.area < 8: continue
            P = P.simplify(0.35)
            if P.is_empty or P.geom_type != 'Polygon': continue
            props = f['properties']
            bld.append({'p': [[round(x, 1), round(z, 1)] for x, z in P.exterior.coords[:-1]], 'a': round(P.area, 1), 'fl': props.get('num_floors'), 'h': props.get('height')})
    json.dump({'roads': roads, 'rail': rail, 'ferry': ferry, 'water': water, 'wet': wet, 'landuse': landuse, 'pois': pois, 'bld': bld}, open(vec_path, 'w'), separators=(',', ':'))
    print('vec', {k: len(v) for k, v in json.load(open(vec_path)).items()})
V = json.load(open(vec_path))

# ───────────────────────── building attributes (estimated) ─────────────────────────
def est(b):
    if b['h']: return max(1, round(float(b['h']) / 3.1)), 0
    if b['fl']: return max(1, int(b['fl'])), 0
    a = b['a']; s = abs(math.sin(b['p'][0][0] * 12.9898 + b['p'][0][1] * 78.233) * 43758.5453) % 1
    if a < 30: f = 1
    elif a < 90: f = 1 + (s > 0.6)
    elif a < 220: f = 1 + int(s * 3)
    elif a < 600: f = 2 + int(s * 4)
    else: f = 1 + int(s * 3)
    return f, 1  # flag 1 = estimated
def roof(b, floors):
    a = b['a']; s = abs(math.sin(b['p'][0][1] * 39.346 + b['p'][0][0] * 11.135) * 43758.5453) % 1
    if a > 400 or floors >= 4: return 0
    if a < 70: return 3 if s < 0.45 else (1 if s < 0.8 else 0)
    return 0 if s < 0.45 else (2 if s < 0.75 else 1)
for b in V['bld']:
    b['f'], b['e'] = est(b); b['r'] = roof(b, b['f'])

# ───────────────────────── masks / AO / height / sat ─────────────────────────
if 'masks' in stages:
    save_u16_png(dem, os.path.join(OUT, 'height.png'))
    B = {k: bands[k] for k in bands.files}
    rgb = np.stack([B['B04'], B['B03'], B['B02']], -1)
    lo, hi = np.percentile(rgb[rgb > 0], [1, 99.0])
    img = np.clip((rgb - lo * 0.7) / (hi - lo * 0.7), 0, 1) ** (1 / 1.25)
    Image.fromarray((img * 255).astype(np.uint8)).save(os.path.join(OUT, 'sat.jpg'), quality=92)
    ndvi = (B['B08'] - B['B04']) / np.maximum(B['B08'] + B['B04'], 1e-4)
    ndwi = (B['B03'] - B['B08']) / np.maximum(B['B03'] + B['B08'], 1e-4)
    # sea = large water-like region touching the image border (NDWI or ~0 m DSM); everything else wet = inland water (ponds, salt pans, creeks)
    wcand = ndi.binary_opening((ndwi > -0.02) | (dem < 0.6), iterations=1)
    lab, n = ndi.label(wcand); sizes = ndi.sum(wcand, lab, range(1, n + 1))
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    sea = np.isin(lab, [i + 1 for i, s_ in enumerate(sizes) if s_ > 8000 and (i + 1) in border])
    sea = ndi.binary_closing(sea, iterations=2)
    inland = ndi.binary_opening(ndwi > 0.05, iterations=1) & ~sea
    lab2, n2 = ndi.label(inland); sz2 = ndi.sum(inland, lab2, range(1, n2 + 1))
    inland = np.isin(lab2, [i + 1 for i, s_ in enumerate(sz2) if s_ > 12])
    water = sea | inland
    # buildings raster (for built-up suppression + AO)
    shapes_h, shapes_1 = [], []
    from shapely.geometry import Polygon
    for b in V['bld']:
        poly = Polygon(b['p']);
        if not poly.is_valid: poly = poly.buffer(0)
        # local (x east, z south) -> pixel (col, row): col=(x+HALF)/RES, row=(z+HALF)/RES
        pix = Polygon([((x + HALF) / RES, (z + HALF) / RES) for x, z in b['p']])
        if not pix.is_valid: pix = pix.buffer(0)
        if pix.is_empty: continue
        shapes_h.append((pix, b['f'] * 3.1 + 0.6)); shapes_1.append((pix, 1))
    ident = rasterio.Affine.identity()
    bh = rasterize(shapes_h, out_shape=(H, W), transform=ident, fill=0, dtype='float32') if shapes_h else np.zeros((H, W), np.float32)
    built = rasterize(shapes_1, out_shape=(H, W), transform=ident, fill=0, dtype='uint8') > 0
    built = ndi.binary_dilation(built, iterations=1)
    # shore SDF (land +)
    land = ~sea
    sdf = (ndi.distance_transform_edt(land) - ndi.distance_transform_edt(~land)) * RES
    sdf = ndi.gaussian_filter(sdf, 0.8)
    # trees / mangroves
    tree = np.clip((ndvi - 0.18) / 0.32, 0, 1); tree = ndi.gaussian_filter(tree, 0.8) * (~built) * land
    near_water = ndi.distance_transform_edt(~water) * RES < 350
    mang = (ndvi > 0.28) & (dem < 4.0) & near_water & land
    for w in V['wet']:
        if w['k'] == 'wetland':
            try:
                m = rasterize([(Polygon((np.array(w['p']) + HALF) / RES), 1)], out_shape=(H, W), transform=ident, fill=0, dtype='uint8') > 0; mang |= m
            except Exception: pass
    mang = ndi.gaussian_filter(mang.astype(np.float32), 1.0) * land
    masks = np.zeros((H, W, 4), np.uint8)
    masks[..., 0] = np.clip(sdf / 200 * 127 + 128, 0, 255); masks[..., 1] = np.clip(tree * 255, 0, 255); masks[..., 2] = np.clip(mang * 255, 0, 255); masks[..., 3] = np.clip(ndi.gaussian_filter(inland.astype(np.float32), 0.7) * 255, 0, 255)
    Image.fromarray(masks).save(os.path.join(OUT, 'masks.png'), optimize=True)
    # AO
    surf = ndi.gaussian_filter(np.maximum(dem, 0), 1.0) + bh
    occ = np.zeros((H, W), np.float32)
    for r, k in ((2, 6.0), (6, 14.0), (14, 30.0)):
        occ += np.clip((ndi.gaussian_filter(surf, r) - surf) / k, 0, 1)
    ao = np.clip(1 - 0.55 * occ / 3 * 2.2, 0.35, 1)
    ao[built] = np.minimum(ao[built], 0.85)
    Image.fromarray((ao * 255).astype(np.uint8)).save(os.path.join(OUT, 'ao.png'), optimize=True)
    print('masks done: sea %.1f%%, inland water %.1f%%, built %.1f%%, tree mean %.2f' % (100 * sea.mean(), 100 * inland.mean(), 100 * built.mean(), tree.mean()))

# ───────────────────────── tiles ─────────────────────────
if 'tiles' in stages:
    TS = 1000; nt = int(2 * HALF / TS)
    tiles = {}
    def tkey(x, z): return (int((x + HALF) // TS), int((z + HALF) // TS))
    for b in V['bld']:
        cx = sum(p[0] for p in b['p']) / len(b['p']); cz = sum(p[1] for p in b['p']) / len(b['p'])
        k = tkey(cx, cz)
        if 0 <= k[0] < nt and 0 <= k[1] < nt: tiles.setdefault(k, {'b': [], 'r': []})['b'].append(b)
    for r in V['roads']:
        k = tkey(*r['p'][0])
        if 0 <= k[0] < nt and 0 <= k[1] < nt: tiles.setdefault(k, {'b': [], 'r': []})['r'].append(r)
    index = []
    for (tx, tz), t in sorted(tiles.items()):
        ox, oz = -HALF + tx * TS, -HALF + tz * TS
        out = bytearray(b'KTL1' + struct.pack('<HH', len(t['b']), len(t['r'])))
        def pts(P):
            a = np.round((np.array(P) - [ox, oz]) * 10).astype(np.int32)
            return np.clip(a, -32768, 32767).astype('<i2')
        for b in t['b']:
            p = pts(b['p'][:255]); out += struct.pack('<BBBB', min(255, b['f']), b['r'], b['e'], len(p)) + p.tobytes()
        for r in t['r']:
            p = pts(r['p'][:65535]); out += struct.pack('<BBH', r['c'], int(r['w'] * 2), len(p)) + p.tobytes()
        fn = f'{tx}_{tz}.bin'; open(os.path.join(OUT, 'tiles', fn), 'wb').write(out)
        index.append({'tx': tx, 'tz': tz, 'ox': ox, 'oz': oz, 'f': fn, 'nb': len(t['b']), 'nr': len(t['r']), 'bytes': len(out)})
    man = {
        'name': name, 'title': A['title'], 'version': 2, 'half': HALF, 'res': RES, 'grid': [W, H], 'tile': TS,
        'origin': {'lat': A['lat'], 'lon': A['lon'], 'epsg': A['epsg'], 'e0': E0, 'n0': N0},
        'height': {'file': 'height.png', 'offset': 50, 'scale': 20}, 'sat': 'sat.jpg', 'masks': 'masks.png', 'ao': 'ao.png',
        'masksInfo': {'R': 'shore sdf: (v-128)/127*200 m (land +)', 'G': 'tree density /255', 'B': 'mangrove-wetland /255', 'A': 'inland water (ponds, salt pans, creeks) /255'},
        'tiles': index, 'pois': V['pois'], 'water': V['water'], 'landuse': V['landuse'], 'wet': V['wet'], 'rail': V['rail'], 'ferry': V['ferry'],
        'stats': {'buildings': len(V['bld']), 'estimatedHeights': sum(b['e'] for b in V['bld']), 'roads': len(V['roads'])},
        'sources': ['Buildings, roads, water, land, places: Overture Maps Foundation (includes OpenStreetMap contributors, ODbL; Google Open Buildings; Foursquare)',
                    'Terrain: Copernicus DEM GLO-30 (DSM) © ESA / Airbus',
                    'Ground imagery: Copernicus Sentinel-2 L2A median composite, via Microsoft Planetary Computer',
                    'Building heights: estimated from footprint area (no measured heights available for this area)'],
    }
    json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), separators=(',', ':'))
    print('tiles', len(index), 'bytes', sum(t['bytes'] for t in index), 'stats', man['stats'])
