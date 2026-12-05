# Kinara v2 — rebuild from scratch on the same data-first architecture

Goal: Mumbai-3D-grade realism for the Raigad coast (Uran, Mora, Navi Mumbai creeks, Alibaug…), **plus** a slice-of-life layer it doesn't have.

## Principles
1. **Bake heavy things offline** (Python), render light things live (JS).
2. Own code, own bake. Same *architecture*; none of their code/data.
3. Everything reproducible: `python tools/bake_area.py <area>` → `public/areas/<area>/…`.
4. Verify visually after every stage (screenshots), not just "no errors".

## Stage 0 — Tooling check ✅
`rasterio`, `shapely`, `pyproj`, `numpy`, `PIL`, `scipy`, `overturemaps` CLI available; Node 26.

## Stage 1 — Data pipeline (`tools/`)
| Step | Source | Output |
|---|---|---|
| Buildings, roads, water, land use | **Overture Maps** via `overturemaps download` (OSM + Google + Microsoft footprints → far more complete than OSM alone) | GeoParquet/GeoJSON clip |
| Terrain | **Copernicus DEM GLO-30** (AWS open data COG tiles) | `height.png` 16-bit (R,G), 20 m/px |
| Ground colour | **Sentinel-2 L2A** median composite (Planetary Computer STAC, free) — fallback: lower-res open mosaics | `sat.jpg` 10 m/px |
| Masks | derive: shore SDF, tree density (from imagery NDVI), mangrove/wetland, salt pans | `masks.png` |
| AO | bake from DEM + building heights (numpy ray-march) | `ao.png` |
| Building heights | Overture `height`/`num_floors`, else footprint-area heuristic | in tile `.bin` |
| Tile binaries | 1 km tiles: footprints, heights, roof type, road polylines | `tiles/x_y.bin` |
Local metre grid + the same trick of storing a polynomial lon/lat fit in the manifest.

## Stage 2 — Renderer core (`src/`)
- Terrain: displaced mesh from `height.png`, shader = satellite × AO × shore foam/wet sand, tile LOD.
- Water: reuse our shader, driven by baked shore SDF + depth.
- Sky/lighting: Sky + sun, 4 presets + free slider, bloom.
- Buildings: **worker pool**, earcut roofs, walls with window shader (`onBeforeCompile`), roof types (gable/hip/flat/tin), per-tile merge, LOD.
- Roads: fat-line ribbons draped on terrain with markings.

## Stage 3 — Detail beyond the reference ("much more details")
Per-building: roof pitch, plinth, doors, balconies, water tanks, solar, tarpaulin roofs (Koli houses), compound walls.
Per-street: lamp posts, wires, signboards (Marathi), parked autos/bikes, laundry lines.
Coast: jetties, fish-drying racks, nets, boats on the shore + moored, mudflats with tide, mangrove clusters, salt pans.
Nature: tree density from imagery, coconut/mango meshes, grass blades near camera.

## Stage 4 — Life layer (our differentiator)
Port the agent engine from v1: road-graph routing on real roads, schedules, POIs auto-placed from land use (temples from Overture `places`, markets, schools), Marathi dialogue + English subtitles, followable characters, tides driving fishing, festivals, Easter eggs.

## Stage 5 — Polish + VR
Quality presets, fly-to labels, loading screen, WebXR walk mode, deploy.

## Proposed first area
**Uran–Mora** (data already proven in v1): dense Koliwada, jetty, mangroves, Atal Setu/JNPT on the horizon.
Second: Alibaug beach + Kolaba Fort; third: Belapur–Vashi creek front.

## Honest risks
- Sentinel-2 access may need an STAC token flow; fallback plan = DEM-only shading + landuse colours.
- Overture heights are sparse in rural India → heuristic heights; labelled as estimates.
- Browser memory: tiles must stream; budget ~300 MB.
- VR needs real-device testing.
