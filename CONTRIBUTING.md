# Contributing to Kinara

Thanks for helping a small coast feel alive. Kinara is a calm, data-first 3D place — please keep changes in that spirit
(no flashing UI, no popups, nothing that shouts).

## Run it
```
python tools/serve.py           # then open http://localhost:5173/
npm test                        # content + data checks (no browser needed)
npm run check                   # syntax-check every module
```

## Easy first contributions (no 3D skills needed)
- **Content** — `src/data.js`: named people, their day plans, friends, secrets, dialogue lines. Marathi/Konkani native review is especially welcome.
- **A new place** — see [docs/ADD_YOUR_TOWN.md](docs/ADD_YOUR_TOWN.md).
- **Per-area content** — `areas/<name>/content.json` can override `brand`, `secrets`, `friends` without touching code.

## Code map
| file | what it does |
|---|---|
| `src/v2/main.js` | renderer, terrain, water, tile streaming, camera, UI wiring |
| `src/v2/life.js` | people: plans, paths, chat, follow camera, wander + cinematic shots |
| `src/v2/fauna.js` | animals and road traffic |
| `src/v2/rail.js` | railway: track, platforms, trains, crossing bells |
| `src/v2/weather.js` | weather state machine, seasons, rain, lightning |
| `src/v2/festival.js` | Diwali / Ganesh decorations |
| `src/audio.js` | procedural ambience, music, chatter (no audio files) |
New features should be a module like these — see [docs/MODULES.md](docs/MODULES.md).

## Pull requests
0. **Fork, branch, PR.** `main` is protected: every change lands through a pull request reviewed by the maintainer.
1. Keep one idea per PR; say what you saw in the browser.
2. `npm test` and `npm run check` must pass (CI runs them).
3. Credit data sources; never add assets whose licence we can't redistribute (see `docs/ATTRIBUTION.md`).
4. **Sign off your commits** with `git commit -s`. This certifies the [Developer Certificate of Origin](https://developercertificate.org/): you wrote the change, or have the right to contribute it.

## Licence
By contributing, you agree that your work is released under the same licences as the files you change:
- **Code:** AGPL-3.0, with the attribution and name terms in [NOTICE.md](NOTICE.md).
- **Characters, writing and media:** CC BY-NC-SA 4.0.
- **Map data:** ODbL.

Forks are welcome. Please keep the "Made by Aarya Mhatre" credit and give your fork its own name (see [NOTICE.md](NOTICE.md)).
