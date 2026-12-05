# KINARA (किनारा) — a slice-of-life 3D simulation of the Raigad / Uran / Alibaug coast

> Working title. *Kinara* = "shore". Side project / open-source contribution.
> **Credit:** inspired by [Mumbai 3D](https://mumbai-3d.easemyhood.workers.dev/) (Three.js, OSM-derived city). No code or data is copied from it — this project is built from scratch; we credit the original author in the app footer and README.

## 1. What makes this different from Mumbai 3D

Mumbai 3D is a *map you fly over*. Kinara is a *place you watch live*.

| Mumbai 3D | Kinara |
|---|---|
| Whole-city scale, static | One village at human scale, alive |
| Buildings from OSM | Buildings + people + boats + birds + tides |
| Time-of-day lighting | Time-of-day **drives behaviour** (fishing at dawn, aarti at dusk, gully cricket in the evening, everyone indoors at night) |
| Orbit camera | Orbit **and follow-any-person** camera, click for their story |

**Signature idea — the "Slice-of-Life engine":** every villager has a role, a home, and a daily schedule. They walk real lanes, gather at points of interest (jetty, fish market, chai stall, temple, cricket ground, beach), and talk to each other in Marathi (with English subtitles). Zoom in on any group and you overhear them.

## 2. Where to start (recommended order)

1. **Mora Koliwada, Uran** ← Phase 1 (this prototype). Compact fishing village, jetty, boats, Mora–Bhaucha Dhakka ferry, Atal Setu on the horizon, JNPT trucks as local colour. Small area = high detail + believable life.
2. **Panje wetlands / Navi Mumbai creek** — flamingos, mangroves, salt pans. Great for atmosphere, low agent count. (Prototype already has a creek + flamingos.)
3. **Alibaug beach + Kolaba Fort** — tourists, tide-walk to the fort, horse carts.
4. **Belapur–Vashi creek front / Palm Beach / Nerul** — the planned-city contrast: grid roads, towers, Sunday joggers.
5. **Karanja, Revdanda, Kashid** — stretch goals.

## 3. Architecture

```
index.html       HUD, overlays, import map (Three.js r170 from CDN — no build step)
src/
  world.js       terrain height function, noise, shoreline/creek, lane grid
  nav.js         lane graph + shortest-path routing for villagers
  data.js        POIs, Marathi dialogue, named characters, schedules, easter eggs
  audio.js       procedural sound: surf, temple bell, ferry horn (WebAudio, no assets)
  main.js        renderer, sky/lighting, water shader, props, agents, birds, UI
```

Phase 1 is **fully procedural** (zero asset downloads) so it runs anywhere and anyone can fork it.

### Rendering
- Three.js, `InstancedMesh` for houses, palms, mangroves, lamps, villagers (draw calls stay tiny)
- Custom water shader: 3 analytic waves, Fresnel, sun glint, shoreline foam, shallow-water tint, tide
- `Sky` addon + time-of-day driven fog/sun/moon/hemisphere light, bloom for lamps and glint
- Shadows follow the camera target

### Simulation
- Lane graph (Floyd–Warshall on ~23 nodes) → each trip is a list of waypoints
- Agent state machine: `walk → stay (at a POI slot) → inside (home) → …`
- POI slots give natural "standing circles" so people face each other; special layouts (jetty line, cricket batter/bowler/fielders)
- Speech bubbles only for the nearest few speakers (cheap DOM pool)

## 4. Phased roadmap

**Phase 1 — Prototype (this folder)**: procedural Mora-like village, ~70 villagers, boats, tide, day/night, follow-cam, 6 Easter eggs.

**Phase 2 — Real geography**
- OSM (Overpass) buildings/roads/coast for Uran–Karanja bbox → baked JSON
- Terrain: Copernicus GLO-30 / SRTM DEM → heightmap; land cover: ESA WorldCover (mangroves, salt pans)
- Replace the procedural lane grid with real road graph; keep the same agent engine
- Mumbai skyline + JNPT cranes + Atal Setu placed from real coordinates

**Phase 3 — Depth of life**
- Skeletal animation (glTF, Mixamo-free/CC0 rigs), mending nets, hauling, waving
- Auto-rickshaws, ST buses, trucks on the Uran road; ferry actually docks and unloads passengers
- Weather: monsoon rain, fog, low tide mudflats; festival days (Narali Purnima, Ganpati visarjan, Ekvira Aai yatra)
- Ambient positional audio, Marathi TTS or recorded lines

**Phase 4 — VR (WebXR)**
- `renderer.xr.enabled`, teleport locomotion, "stand on the jetty" mode
- Performance budget: 72–90 fps → drop shadows to 1 cascade, cull agents beyond 80 m, instance everything, fixed foveation
- Comfort: snap-turn, vignette, seated mode

**Phase 5 — Open-source polish**: README GIF, GitHub Pages / Cloudflare deploy, contribution guide ("add your own village" data pack).

## 5. Easter eggs (Phase 1)
1. Ring the **Ekvira Aai temple bell**
2. **Bombil (Bombay duck)** drying racks on the beach
3. **Bhura**, the stray dog
4. The **ferry** horn
5. A plane descending to **Navi Mumbai airport**
6. A **flamingo**

Plus a handful of named characters: Narendra Kaka (fisherman), Sulochana Tai (fish seller), Ganesh (chai-wala), Kamal Aaji, Pintya (kid cricketer), Meera (tourist), Guruji (priest).

## 6. Risks / honest notes
- Phase 1 is a stylised *impression* of a Koli village, not a survey-accurate model.
- Marathi lines are short and conversational — worth a native-speaker review before public release.
- Real-data phases need attribution (OSM © contributors, Copernicus, ESA).
- VR needs a headset to truly validate; budgets above are targets, not measurements.
