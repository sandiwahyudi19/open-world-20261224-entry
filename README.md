# The Glasswake Atlas

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/sandiwahyudi19/open-world-20261224-entry/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/sandiwahyudi19/open-world-20261224-entry/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

One open world. Five dark beacons. One cartographer.

The Vale's beacons slept and its roads were forgotten. You are its last
cartographer: cross a single hand-laid continent — pinewood, ash hollow,
frostfields, sunspill dunes, ember meadow and the Glasswake lake — on foot,
by wind-cart and by skiff, relight all five beacons, and bring the finished
atlas home to Port Lumen.

## The world

- **A continent you can cross**: 5,600 × 3,800 world units, six biomes, a
  lake with an island, a southern sea, and dirt roads that genuinely connect
  every landmark — follow them, or cut across country and see what you find.
- **Landmarks that pull you forward**: Port Lumen village, Windmill Hill,
  Pinewatch Tower, the Ember Forge, Frost Chapel, Mirage Oasis, the Sunken
  Observatory and the Sky Beacon, each with its own silhouette and name plate.
- **A task with a route**: the quest tracker names your current job, the
  minimap draws a gold route to it, and the full atlas map (M) shows every
  road, region and beacon state.
- **Two vehicles**: the wind-cart (fast on land, sail and all) and the skiff
  (the only way to the Observatory island). Press F to ride, F to step off.
- **People and creatures**: eight named villagers with things to say, plus
  rabbits, foxes, crabs, goats and turtles that scatter when you charge in.
- **Danger after dark**: ash sprites guard every beacon and hunt harder at
  night. Swing your lantern (Space or click) to scatter them.
- **Living sky**: a five-minute day cycle with sunset, stars and a moon,
  rolling rain fronts, birds, and a synthesised WebAudio soundscape — wind,
  birdsong, chimes and beacon fanfares, no audio files.
- **Things to gather**: star shards along the roads, treasure chests at the
  far corners, healing herbs (Q), hearts and sprint stamina.

## How to play

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step, no
network: `game/` is plain static files (HTML, CSS and ES modules).

- **WASD / arrow keys** — move · **Shift** — sprint
- **Space / J / click** — swing the lantern
- **E** — talk, light a beacon, open a chest
- **F** — ride the wind-cart or skiff, and step off again
- **M** — atlas map · **Q** — eat a herb · **P** — pause · **N** — mute
- Touch controls (joystick and buttons) appear on touch screens.

Light the four outer beacons in any order, then the Sky Beacon, then return
to Mira the Cartographer in Port Lumen to finish the atlas — and keep
exploring afterwards if you like.

## Layout

- `main.ts` — the make.fun hand-in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the kit's vendored library.
- `game/index.html`, `game/style.css` — page shell and title screen.
- `game/src/world.js` — the continent: biomes, roads, landmarks, scatter.
- `game/src/main.js` — state, input, quest logic, vehicles, combat, loop.
- `game/src/render.js` — painter-sorted world, HUD, minimap, atlas, ending.
- `game/src/audio.js` — WebAudio synth: wind, birds, chimes, fanfares.
- `vendor/makefun-game.ts` — the competition kit's library, unchanged.
- `screenshots/` — real renders of the game (`?shot=play|map|desert|night`).

License: MIT.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
