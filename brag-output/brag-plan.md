# Kinara: brag plan

**What it is:** a calm, living 3D day on the Uran coast, rebuilt from open map data, running in the browser.
**For:** anyone who wants a quiet place to watch; also anyone judging what Aarya can build.
**What sets it apart:** every building, road, rail line and shoreline is real, and the town *lives*: people with daily plans, trains, boats, the monsoon.
**Most impressive true claim:** 16,504 real buildings, one coastal town, alive in your browser.
**Visual hook:** a golden-hour aerial over the real town.
**Real UI shown:** the app itself, recorded frame by frame (chase camera, Marathi speech bubbles, name tags, Diwali lights, rain).
**Tone:** `polished`, calm, unhurried and confident. Long holds, soft fades, every cut on the beat.
**Share caption:** see `share-copy.txt`.

## Identity
- Fonts are the app's own: Josefin Sans for titles, letter-spaced like the in-app wordmark, and Mukta for body text and Devanagari.
- Colours are the app's own: ink `#eef2f6`, accent `#f2b14e`, glass `rgba(14,20,32,.56)`.
- The app's chrome is hidden. Speech bubbles and name tags are kept, because they are the product in use.

## Score
- An original piece at 80 BPM (beat = 0.75 s), synthesised by `work/gen_audio.py` to echo the app's own music: a tanpura-like drone on D, slow pads, plucked notes from raga Bhoopali, a soft sea bed, and an in-key chime on every cut.
- A soft kick enters at beat 8, when the town wakes up.
- No third-party audio is used.

## Storyboard (22.5 s = 30 beats, 1920×1080, 30 fps)
| Beats | Time | Shot (the real app) | Text |
|---|---|---|---|
| 0–4 | 0–3 s | Golden-hour aerial dolly over Uran | **16,504 real buildings.** / One coastal town, alive in your browser. |
| 4–8 | 3–6 s | Dusk orbit, town lights coming on | **KINARA** / किनारा / a calm, living day on the Uran coast |
| 8–14 | 6–10.5 s | Third-person follow of a villager, speech bubble in Marathi | **322 people. Each with their own day.** / Follow anyone. They chat in Marathi. |
| 14–17 | 10.5–12.75 s | Local train leaving the station yard | **Trains, traffic, fishing boats.** / On the real railway, roads and coastline. |
| 17–20 | 12.75–15 s | Fishing fleet heading out at dawn, foam wakes | (same line continues) |
| 20–23 | 15–17.25 s | Monsoon thunderstorm over the market | **Monsoons. Festivals. Its own music.** / Generated live, never looped. |
| 23–26 | 17.25–19.5 s | Diwali night at the temple: light strings and diyas | (same line continues) |
| 26–30 | 19.5–22.5 s | Wide aerial at nightfall | **KINARA** / Built by Aarya Mhatre / three.js · OpenStreetMap · Overture Maps · Copernicus Sentinel-2 |

## Personal data check
- Shown: only fictional villagers and public place names from OpenStreetMap.
- The only person named is the author, by their own request.
- No secrets, internal URLs or contact details.

## How it was made
- `work/director.js` makes each frame a pure function of time and steps the real simulation by exactly 1/30 s.
- `work/capture.mjs` drives headless Chrome on the GPU and saves PNG frames.
- `work/assemble.sh` encodes the video, bakes the poster in as frame 0 and makes the GIF.
