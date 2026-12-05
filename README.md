<div align="center">

# K I N A R A · किनारा

**A calm, living 3D day on the Uran coast — rebuilt from open map data, running entirely in your browser.**

[**Watch the 22-second film**](docs/media/kinara.mp4) · built by [Aarya Mhatre](https://github.com/Aarya-Mhatre69)

[![Kinara — 22-second film](docs/media/poster.jpg)](docs/media/kinara.mp4)

<img src="docs/media/preview.gif" width="100%" alt="Kinara preview: aerial dusk over Uran, a villager followed through the market, a local train, monsoon rain, Diwali lights">

</div>

---

## What it is

Uran is a real fishing town on the Konkan coast near Navi Mumbai. Kinara rebuilds it — every building, road, railway line and stretch of shoreline comes from open data — and then lets it live: people go about their day, boats go out at dawn, trains run, the monsoon rolls in, and at night the windows light up.

It is meant to be *watched*, not played. Open it, let the camera drift, turn the music on, and follow someone through their day.

| | |
|---|---|
| **16,504** real buildings | Overture Maps (OpenStreetMap + Google Open Buildings) |
| **322** people, **14** with names | each named person has a full daily plan, friends, and a secret |
| **70** vehicles · **54** animals | autos, bikes, cars, taxis, buses, trucks; dogs, cows, goat herds, hens, cats, crows |
| Trains on the **real railway** | laid on the map's own rail lines, with stations and crossing bells |
| **7** weather states · **3** seasons | a plausible monsoon state machine: drizzle → rain → thunderstorm → mist |
| **0** audio files | ambience, chatter, temple bells and a raga-based score are all synthesised live |

## Things to do in it

- **Follow anyone.** Click a person: the camera settles behind their shoulder and their card shows what they're doing now, what's next, and their whole day on a timeline. They chat with each other in Marathi (with English subtitles), and friends greet each other by name.
- **Let it wander.** *Wander* drifts between people and cuts to cinematic shots of passing trains, the fishing fleet and the ferry. *Lo-fi mode* (`L`) adds the music and hides everything else.
- **Stay a while.** People you follow long enough share something quiet. Nothing in the UI tells you this.
- **Change the day.** Hold the light at sunrise or sunset, pick a season, or switch on Diwali or Ganesh Chaturthi.
- **Keep a moment.** Photo mode (`P`) saves a still; *Copy share link* reopens the exact time, weather and person.
- **Move freely.** Drag to orbit 360°, hold-and-drag (or Shift-drag) to slide the map, scroll to zoom toward the cursor, WASD/QE/RF on the keyboard. WebXR (VR) mode is built in, though not yet tested on a real headset.

## How it's built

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

## Credits

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL), via [Overture Maps](https://overturemaps.org); Copernicus GLO-30 DEM and Sentinel-2 imagery (© ESA / Copernicus). Full details in [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md).
- Inspired by [Mumbai 3D](https://mumbai-3d.easemyhood.workers.dev/).
- Built with [three.js](https://threejs.org). The film's score and every sound in the app are synthesised; no third-party audio.
- The people are fictional and written with affection.

<div align="center">

**Aarya Mhatre** · [GitHub](https://github.com/Aarya-Mhatre69) · [LinkedIn](https://www.linkedin.com/in/aarya-mhatre-3b98a7289)

</div>
