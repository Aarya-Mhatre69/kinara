# How Mumbai 3D is built — decoded from its public client

Method: read the public page, `manifest.json`, the (minified) client bundle and worker, and watched network requests. Nothing was downloaded to keep, and none of its source or data is reused. What follows is **technique**, which we re-implement from scratch with our own code and our own baked data.
(The REA toolkit was not installed: its setup edits agent config. The code is public JS, so direct reading was enough.)

## 1. Stack
- Three.js r170 via import map (CDN, with a local `vendor/three.bundle.js` fallback after a 7 s timeout).
- `MapControls`, `EffectComposer` + `UnrealBloomPass` + `OutputPass`, `Sky`, `LineSegments2/LineMaterial` (fat lines for roads, rail, boundaries).
- A **pool of Web Workers** builds geometry; the worker bundles **earcut** to triangulate footprints.
- Cloudflare Worker hosting; assets are content-hashed (`/a/<hash>/…`, `/d/<hash>/…`).
- 8 custom `onBeforeCompile` patches + 1 `ShaderMaterial`: it extends standard materials rather than writing everything by hand.

## 2. Data sources (from manifest `sources`)
| Layer | Source |
|---|---|
| Buildings, roads, rail, water, boundaries | **Overture Maps** (merges OSM, Google Open Buildings, Microsoft ML Buildings) |
| Terrain | **Copernicus DEM GLO-30** |
| Ground imagery | **Sentinel-2 L2A**, *median of 7 cloud-free dates* |
| Building heights | **Google Open Buildings 2.5D Temporal** (+ Wikipedia for the tallest towers; 5,442 "measured", 6,631 with floors, 431,690 by satellite estimate) |
| Place names | wards / landmarks hand-curated |

→ 600k buildings, 235 hand-published landmarks.

## 3. Coordinate system
Local metres around an origin (19.07°N, 72.88°E), x east, y north. `lonlat` in the manifest holds **degree-3 bivariate polynomial coefficients** for local→lon/lat (cheap, accurate to cm over 50 km; no proj library in the browser).

## 4. Baked assets (the key idea: precompute everything heavy)
| File | Resolution | Format / meaning |
|---|---|---|
| `height.png` | 20 m/px (1600×2400) | **16-bit height packed into R,G** (`v = R<<8 | G`; metres = v/20 − 50). Decoded with a custom PNG reader to avoid browser colour conversion |
| `masks.png` | 12.5 m/px | channels = **signed distance to shore** (`(v−128)/127·160` m), **tree density** (`/255`), other land-class masks |
| `ao.png` | ~7 MB | **baked ambient occlusion** multiplied into terrain |
| `sat_lo.jpg` + 2×3 tiles | 10 m/px | Sentinel-2 colour, low-res always loaded, tiles on demand |
| `region_*` | 40–80 m/px | a second, coarser "metro region" (100×112 km) for the wide view |
| `sky.bin` | — | far **skyline** LOD: 41,920 buildings + 4,838 roads in 75 chunks |
| `chunks` | 4 km × 4 km (8×12 grid), 77 `.bin` | per chunk 4 categories × 16 1-km tiles of counts: `n` normal buildings, `s` skyscrapers, `m` measured/landmark, `r` roads |
| manifest | 56 KB | extent, chunk table, labels (wards), landmarks (rings + kind + orientation), sealink (polyline + tower params), boundaries |

## 5. Runtime pipeline
1. Load `manifest.json`; start 3 fetches in parallel: `height.png`, `masks.png`, `sat_lo.jpg` (+ `ao.png`, `sky.bin`).
2. Decode height to `Uint16Array`; keep CPU copies of height/sdf/trees for queries (`shore(x,y)`, `treeDensity`, `colorAt`) and send the heights to workers so building bases sit on terrain.
3. Terrain: displaced mesh, shading mixes satellite colour × AO × land masks; sea level + shore SDF for water colour/foam; Sky + sun for time-of-day (Sunrise / Midday / Golden / Night presets).
4. Buildings: each visible **tile** (1 km) is requested from a worker (`type:"tile"`), which reads the chunk, **extrudes footprints**, triangulates roofs with earcut, merges into 5 typed arrays (`pos, nor, col, inf, idx`) and **transfers** them zero-copy back; `inf` is per-vertex info for the window/emissive shader. Roads and rail come back as ribbon geometry (`pos, rd, idx`).
5. **LOD**: `lod` levels + a separate `far` job; cities beyond view distance are drawn from `sky.bin` silhouettes. Quality presets (Auto/Lite/Low/Medium/High/Ultra) change tile radius and texture size.
6. Special cases: Atal Setu / Sea Link built parametrically from `sealink` (polyline + tower height/separation/angle); landmarks (Gateway of India etc.) drawn from their footprint rings.
7. UI: labels projected to screen, camera "fly-to" presets, time-of-day buttons, lat/lon readout.

## 6. What this tells us to build (and where we can beat it)
- Their approach is **data-first**: realism comes from satellite colour, AO, measured heights, not from fancy geometry.
- They have **no life**: no people, no animation besides lighting. That is our opening.
- They are metropolis-scale, so buildings are blocks. We're village-scale, so we can afford **roof shapes, doors, trees, boats, people, signage**.
