# Attribution & data licences

Kinara's baked area data (`areas/<name>/`) is a **derived work of the sources below**. Keep this notice with any copy you publish.

| Layer | Source | Notes |
|---|---|---|
| Buildings, roads, water, land cover, land use, infrastructure | **Overture Maps Foundation** (overturemaps.org) | Overture merges several sources. For this area the buildings come from **OpenStreetMap** (© OpenStreetMap contributors, ODbL) and **Google Open Buildings**; roads/water/land from OpenStreetMap. |
| Places (temples, eateries, shops, schools…) | Overture Maps places (Foursquare Open Source Places) | Used only for real names and positions of points of interest. |
| Terrain | **Copernicus DEM GLO-30** (DSM) — *Contains modified Copernicus data*, © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA | Resampled to 10 m, smoothed. |
| Ground imagery | **Copernicus Sentinel-2 L2A** — *Contains modified Copernicus Sentinel data (Dec 2025 – Mar 2026)* | Median composite of six cloud-free dates, accessed through Microsoft Planetary Computer; also used to derive shore, tree and wetland masks. |
| Building heights | **Estimated** from footprint area | No measured heights exist for this area; they are not real. |

## Obligations to be aware of
- **OpenStreetMap / ODbL** requires attribution ("© OpenStreetMap contributors") and *share-alike* for publicly used **derived databases**. The baked tiles and manifest contain OSM-derived geometry, so redistributing them means offering them under ODbL. Check the current licence terms of every Overture theme before any commercial use.
- Copernicus data is free to use with the attribution above.
- Fonts are loaded from Google Fonts (SIL OFL). three.js is MIT.

## Not affiliated
This project is independent and unaffiliated with Overture, OpenStreetMap, Google, ESA/Copernicus, Foursquare, or the creator of *Mumbai 3D*, which inspired it. No code or data from that project is used.

Marathi dialogue lines are short conversational phrases and should be reviewed by a native speaker before public release.
