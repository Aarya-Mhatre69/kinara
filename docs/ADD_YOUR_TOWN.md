# Add your own town

Kinara bakes one square of the world (default 7 × 7 km at 10 m) into `areas/<name>/`. The baker is `tools/bake_area.py`.

1. **Pick a place** and register it:
   ```
   python tools/bake_area.py --name goa --lat 15.4909 --lon 73.8278 --title "Panjim, Goa" --stage dem
   ```
   (UTM zone is chosen from the longitude; use `--half` / `--res` to change size and detail.)
2. **Get the vector data** into `data/raw/<name>/` as GeoJSON files named `buildings`, `segment`, `water`, `land`, `land_use`, `place`, `infrastructure`
   (`.geojson`). Overture Maps' `overturemaps download` tool produces these themes for any bounding box.
3. **Bake the rest:** `python tools/bake_area.py goa --stage sat,vec,masks,tiles` (needs `numpy rasterio shapely pyproj Pillow scipy`).
4. **Open it:** `http://localhost:5173/?area=goa`.
5. **Make it yours:** add `areas/goa/content.json` with `{ "brand": {...}, "secrets": {...}, "friends": {...} }`.
   Named people and their plans live in `src/data.js` for now — a per-area people file is on the roadmap.

Status: the Uran area is baked and tested end to end. The multi-area flags above were added later and have not yet been
exercised on a second town — please open an issue with whatever breaks.
