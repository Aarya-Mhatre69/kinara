# Closing the realism gap with Mumbai 3D

This compares two views from 2026-12-05: Mumbai 3D at Gateway of India, and Kinara over the Uran town centre at 16:55. Both use an RTX 4050 at the same window size. For Mumbai 3D, I also read its shipped `src/main.js`: its building shader ships with comments, and so do its lighting settings. Nothing from it is copied here. This note records what techniques it uses and how we will get the same effect our own way.

## What makes theirs look real (ranked by visual impact)

| # | Area | Mumbai 3D | Kinara today | Impact |
|---|---|---|---|---|
| 1 | **Light** | The live sky is rendered into an environment map (PMREM), so shade takes the sky's colour and glass and water reflect the sky. The flat fill light is very low (0.05–0.12) and the sun is strong (5.4). The sun position comes from the real date. | A strong flat hemisphere light (0.2–0.85), no environment map, and an exposure near 0.95. Shade is grey and washed out, contrast is low, and everything looks foggy. | ★★★★★ |
| 2 | **Facades** | One large procedural shader with 13 building types. Windows are *recessed*: a parallax offset shows the room depth and the reveals. It also draws balconies, service ducts, ground-floor shops with shutters, open stilt parking, shade ledges over windows, AC units with drip stains, green-black monsoon algae streaks, mismatched repaint patches, plaster grain and washing on balconies. Roughness varies per pixel, and the detail fades out with distance. | Flat dark rectangles drawn on one plaster colour. | ★★★★★ |
| 3 | **Colour palette** | Wall and roof colours come from the data and satellite imagery: dusty creams, greys and faded paint. Up close the roof tone comes from the satellite. | Saturated "toy" colours chosen at random: bright red and blue roofs, purple walls. | ★★★★☆ |
| 4 | **Roofs** | Concrete terraces with patched waterproofing, moss and soot. Corrugated tin and blue tarpaulin on informal settlements, rust, and skylights. | A flat colour, or a simple gable or hip shape. | ★★★☆☆ |
| 5 | **Grounding** | Contact shadows: wall bases darken where neighbours stand close. Shadows are baked into a stable map that refreshes only when the light changes, and they are snapped to texels so they don't shimmer. | Ambient occlusion on the terrain only. Shadows re-render every frame and can shimmer. | ★★★☆☆ |
| 6 | **Vegetation and ground** | Dense, dark, clumped canopies. Ground detail fades in close up. | Bright single "lollipop" trees in rows, and blurry 10 m satellite ground with large grey patches. | ★★★☆☆ |

## Plan

### Phase 1: light and colour ✅ done 2026-12-05

![Phase 1: top row before, bottom row after (town 16:55, market 10:30, coast at dawn)](media/realism/phase1_before_after.jpg)

Shipped:
- The sky environment map is rebuilt only when the sun or the weather changes. Each rebuild takes about 4 ms on an RTX 4050, at most twice a second.
- The sun follows its real path for Uran's latitude: today's date, or the date for the chosen season. The Sunrise, Golden hour and Night presets, and the start time, follow the real sunrise and sunset.
- Walls use a muted palette with per-building dust.
- Roofs blend 45–55% with the Sentinel-2 colour under each building.
- Shadows are snapped to their own texel grid, so edges stay still as the camera moves.

What we tried and why it changed:
- The first pass used sky light at full strength. It bleached everything.
- Sky light is now kept at 0.18–0.48, with a stronger sun at 4.6.
- Shadow-map caching was not adopted, because moving people and vehicles need live shadows.

The original plan for this phase follows.
1. **Sky environment lighting.** Render our `Sky` into an environment map with `PMREMGenerator` whenever the hour changes by more than about 0.1 h, and set `scene.environment`. Drop the hemisphere light to about 0.06–0.12 and raise the sun to about 4.5–5.5. Retune exposure per time of day.
2. **Real solar position** for Uran's latitude and the season: proper azimuth and elevation instead of the current arc.
3. **A believable palette.** In the worker, sample the Sentinel-2 colour at each roof's centroid and blend it 60/40 with a muted palette:
   - **Walls:** lime-washed whites, creams, dusty yellows, pale greens and greys.
   - **Roofs:** concrete grey, faded terracotta Mangalore tiles, galvanised tin.
   - Drop the saturated reds, blues and purples.
4. **Stable shadows.** Snap the shadow camera to its texel grid and update the shadow map only when the sun or camera moves past a threshold. This also helps frame rate.

### Phase 2: facades ✅ done 2026-12-05

![Phase 2: street view after phase 1 (left), after phase 2 (middle), an apartment block up close (right)](media/realism/phase2_before_after.jpg)

What shipped:
- **Building types.** The worker gives each building one of five facade types, worked out from its floor area and number of floors: hut or shed, village house, shop-house, apartment block, or school, hall or works. The type and the wall height go in `aInfo`, which grows from 3 to 4 values per vertex.
- **Recessed windows.** A parallax offset shows the reveals, sill and soffit, and the room behind. Rooms are dark, curtained, or catch the sky. Village houses get window bars.
- **Apartment balconies** with railings and washing hanging out.
- **Ground floors.** Shop-houses get rolling shutters, raised or down, and dusty painted signboards. Houses get doors.
- **Wall details.** A concrete sunshade over each window, slab lines, repainted patches, plaster grain, green-black monsoon streaks and splash grime at the foot of the wall.
- **Distance handling.** Small patterns (shutter ribs, sign lettering, bars, railings) appear only up close, so they don't shimmer. Far away, the windows blend into the facade's average tone.
- **Glass and night.** Glass is smoother, so it picks up a little of the sky's reflection. Lit rooms at night come from the same window grid.
- **Light retune.** Daytime sky light was lowered to 0.16–0.34, the sky made clearer (turbidity 3.4) and exposure lowered under a high sun, because midday was bleached.
- **Speed.** Frame time stayed about the same: a median of 8.6 ms before and 9.0 ms after (RTX 4050, 1600×900, two runs each).

Still pale at street level: the satellite ground at the market is pale concrete. This is Phase 3's ground detail.

The original plan for this phase follows.
5. **Building types from the footprint:**
   - Area and floors separate chawl and row houses, small houses, three-to-six-storey apartment blocks, shops, sheds, temples and schools.
   - A per-building seed picks the variant.
   - Type and seed ride in the existing `aInfo` attribute, so the file format doesn't change.
6. **Recessed windows** using a parallax offset in a per-floor, per-bay grid. Add reveals and sills, a shade ledge over each window, curtains, occasional lit rooms at night, and balconies with railings and hanging washing.
7. **Ground floors:** shop fronts with rolling shutters and painted signboards along main roads, and stilt parking under some apartment blocks.
8. **Weathering:** algae streaks running down from parapets and slabs, rust under AC units, mismatched repaint patches and plaster grain, all scaled by a per-building "age".
9. **Detail that fades with distance** (window → column stripes → average facade tone), so far views don't flicker or moiré.

### Phase 3: roofs, ground and trees ✅ done 2026-12-05

![Phase 3: street view after phase 2 (left), after phase 3 (middle), the new trees (right)](media/realism/phase3_before_after.jpg)

What shipped:
- **Roof materials.** The worker tags every roof as Mangalore tile, tin sheet or concrete terrace; these go in the third `aInfo` value as negative codes.
  - **Tiles:** staggered courses, ribs and dark lichen.
  - **Tin:** corrugations, sheet seams, rust and some metallic sheen. About one in six tin roofs has a blue monsoon tarpaulin.
  - **Concrete terraces:** patched waterproofing, damp and moss, screed joints, and some white heat-reflective paint.
- **Trees.**
  - Canopies are now four jittered lobes, darker underneath.
  - Coconut palms have seven arching, drooping fronds with a slight V-shape.
  - Two more shades of green were added.
- **Ground close up.** Within about 240 m of the camera, soil and grass detail sits under the satellite colour, keeping its brightness, plus fine grit up close. Close ground is also slightly darker, so streets are less bleached.
- **Contact shading.** We already get this from the baked ambient occlusion, plus the splash grime from Phase 2.

**Performance.** Benchmarked back to back with Phase 2 at 1600×900: about 8.9 ms against 10.2 ms (three runs each, so no slower).

What I tried first: detailed canopies (about 400 triangles) and palms (216). These doubled frame time, because about 10,000 trees are drawn twice (once for shadows). The final trees use 80 triangles for canopies and 56 for palms.

The original plan for this phase follows.
10. **Terrace roofs:** concrete screed, waterproofing patches, black water tanks (we already place these as props) and parapets.
11. **Small structures:** tin sheeting with corrugations, rust and blue tarpaulins. Near the coast, Mangalore tile roofs with a ridge.
12. **Contact shadows:** darken wall bases near neighbours, using the baked building ambient occlusion we already make.
13. **Trees:**
    - Clumped multi-lobe canopies, placed by the tree-density mask.
    - Darker greens with variation from tree to tree.
    - Coconut palms with drooping fronds.
14. **Ground detail:** procedural detail close up (soil, grass, gravel on lanes) over the satellite colour, so the 10 m pixels disappear at street level.

### Phase 4: data (optional)
15. **Better heights.** Pull measured heights from Google Open Buildings 2.5D for Uran where they exist, so the skyline isn't evenly guessed.

## How we'll check each phase
- Capture the same three views (town centre at 16:55, street level at the market, coast at dawn) before and after each phase, and set them side by side with the reference.
- Re-run the frame-time benchmark: phase 1 should be roughly neutral thanks to cached shadows, and phases 2–3 must stay within about 10%.
