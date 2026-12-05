# How Kinara works

The technical side, for the curious. The [README](../README.md) is the friendly version.

## Architecture

```mermaid
flowchart LR
  subgraph Bake["Offline bake · Python"]
    A[Overture Maps<br/>buildings · roads · rail · water · places] --> B[bake_area.py]
    C[Copernicus DEM<br/>terrain] --> B
    D[Sentinel-2<br/>6-date median imagery] --> B
    B --> E[(heightfield · satellite · masks · AO<br/>1 km binary tiles)]
  end
  subgraph Browser["In the browser · three.js, no build step needed"]
    E --> F[Worker pool<br/>extrudes buildings + roads]
    F --> G[Renderer<br/>terrain · water shader · sky · bloom]
    H[Life sim<br/>A* on the real road graph] --> G
    I[Traffic · animals · rail · boats] --> G
    J[Weather + seasons] --> G & H & I
    K[WebAudio<br/>generative score + chatter] -.-> J
  end
```

- **Data-first.** A Python baker turns open datasets into compact assets: a 16-bit heightfield, satellite colour, a mask texture (shore distance, trees, wetland, inland water), baked ambient occlusion, and 1 km binary tiles of building footprints and roads.
- **Streaming geometry.** A pool of Web Workers decodes tiles and extrudes ~16.5k buildings off the main thread.
- **A town that thinks.** People and vehicles path-find with A* over the real road graph (83k nodes). Named villagers follow hour-by-hour plans; everyone else has role-based schedules.
- **Shaders.** Terrain and buildings are standard materials patched with `onBeforeCompile` (satellite colour, wetness, procedural windows); the sea is a custom shader reading the shore-distance mask for shallows, foam and tide.
- **Fast on a laptop.** The renderer is draw-call bound, so rigid props, vehicles and animals are merged into a few meshes and hidden scenery is chunked and culled — about 15% faster frames and up to 46% fewer draw calls after the last pass.
- **Deterministic capture.** The film above was rendered from the real app, frame by frame, by stepping the simulation at exactly 30 fps in headless Chrome; the score was synthesised to the same 80 BPM beat grid as the cuts.

## Running it

```bash
python tools/serve.py          # http://localhost:5173  (no-cache dev server)
npm test                       # content + data checks
npm run check                  # syntax-check every module
python tools/build_dist.py     # dist/: minified bundle + baked area + film, ready to deploy
```

**Deploying (Vercel):** either `python tools/build_dist.py` then `vercel deploy dist --prod`, or import this repo in the Vercel dashboard with
*Build command* `python3 tools/build_dist.py` and *Output directory* `dist` (framework preset: Other).

The deployed site serves a minified bundle; this repository (the readable source, the baker and the raw-data pipeline) is private.


## Running it

```bash
python tools/serve.py          # http://localhost:5173  (no-cache dev server)
npm test                       # content + data checks
npm run check                  # syntax-check every module
python tools/build_dist.py     # dist/: minified bundle + baked area + film, ready to deploy
```

**Deploying (Vercel):** either `python tools/build_dist.py` then `vercel deploy dist --prod`, or import this repo in the Vercel dashboard with
*Build command* `python3 tools/build_dist.py` and *Output directory* `dist` (framework preset: Other).

The deployed site serves a minified bundle; this repository (the readable source, the baker and the raw-data pipeline) is private.

