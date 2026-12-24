// The Glasswake Atlas — world data: one hand-laid continent, seeded scatter.
// Everything the map, the minimap and the renderer agree on lives here.

export const WORLD = { w: 5600, h: 3800 };

// Deterministic RNG so every visit (and every screenshot) sees the same world.
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const LAKE = { x: 4200, y: 2620, rx: 760, ry: 470 };
export const ISLAND = { x: 4200, y: 2620, rx: 300, ry: 200 };
export const SEA_Y = 3480;

// Landmarks pull the eye and anchor the route. `beacon` ones carry the quest.
export const LANDMARKS = [
  { id: 'port',    name: 'Port Lumen',        x: 900,  y: 3020, kind: 'village', icon: '⌂' },
  { id: 'windmill',name: 'Windmill Hill',     x: 1950, y: 2150, kind: 'windmill', icon: '✦' },
  { id: 'pine',    name: 'Pinewatch Tower',   x: 1150, y: 1380, kind: 'tower', icon: '♜' },
  { id: 'forge',   name: 'Ember Forge',       x: 620,  y: 640,  kind: 'forge', beacon: true, icon: '♨' },
  { id: 'chapel',  name: 'Frost Chapel',      x: 2750, y: 470,  kind: 'chapel', beacon: true, icon: '✚' },
  { id: 'sky',     name: 'Sky Beacon',        x: 3350, y: 1420, kind: 'sky', beacon: true, final: true, icon: '★' },
  { id: 'oasis',   name: 'Mirage Oasis',      x: 4920, y: 920,  kind: 'oasis', beacon: true, icon: '☀' },
  { id: 'observ',  name: 'Sunken Observatory',x: 4200, y: 2560, kind: 'observatory', beacon: true, icon: '☾' },
  { id: 'dock',    name: 'Glasswake Dock',    x: 3520, y: 2960, kind: 'dock', icon: '⚓' },
];

// The route: dirt roads a traveller can actually follow across the continent.
export const ROADS = [
  [[900, 3020], [1300, 2720], [1650, 2450], [1950, 2150]],
  [[1950, 2150], [1650, 1900], [1380, 1620], [1150, 1380]],
  [[1150, 1380], [920, 1080], [760, 850], [620, 640]],
  [[1950, 2150], [2400, 1950], [2900, 1700], [3350, 1420]],
  [[3350, 1420], [3100, 1050], [2920, 720], [2750, 470]],
  [[3350, 1420], [3900, 1250], [4450, 1080], [4920, 920]],
  [[1950, 2150], [2450, 2450], [3000, 2750], [3520, 2960]],
  [[900, 3020], [900, 3300]],
];

export function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

export function distToRoad(x, y) {
  let best = 1e9;
  for (const road of ROADS)
    for (let i = 0; i < road.length - 1; i++)
      best = Math.min(best, distToSegment(x, y, road[i][0], road[i][1], road[i + 1][0], road[i + 1][1]));
  return best;
}

const inEllipse = (x, y, e, pad = 0) =>
  ((x - e.x) / (e.rx + pad)) ** 2 + ((y - e.y) / (e.ry + pad)) ** 2 < 1;

export function isWater(x, y) {
  if (y > SEA_Y) return true;
  if (inEllipse(x, y, LAKE) && !inEllipse(x, y, ISLAND)) return true;
  // Oasis pool.
  if (Math.hypot(x - 4920, y - 1010) < 120) return true;
  return false;
}

export function biomeAt(x, y) {
  if (y > SEA_Y) return 'sea';
  if (inEllipse(x, y, LAKE) && !inEllipse(x, y, ISLAND)) return 'lake';
  if (y > SEA_Y - 190) return 'coast';
  // Wobbled borders so biome edges wander like real country, not graph paper.
  if (x > 4250 + Math.sin(y * 0.004) * 150 && y < 1850 + Math.sin(x * 0.003) * 90) return 'desert';
  if (y < 700 + Math.sin(x * 0.0028) * 80) return 'snow';
  if (x < 1250 + Math.sin(y * 0.005) * 110 && y < 1250 + Math.cos(x * 0.004) * 80) return 'ash';
  if (x < 1750 + Math.sin(y * 0.0035) * 130 && y < 2400) return 'forest';
  if (x > 3600 && y > 1850) return 'shore-meadow';
  return 'meadow';
}

export const BIOME_COLORS = {
  meadow: '#7fae56', forest: '#4e7d46', desert: '#e0bd7e', snow: '#e8eef2',
  ash: '#6d625c', coast: '#e6d29a', 'shore-meadow': '#8ab464',
  lake: '#3e7fa8', sea: '#2f6f9e',
};

// Scatter: trees, rocks, flowers, cacti, pines, crystals — seeded, off-road,
// out of the water, away from landmark doorsteps.
export function scatterWorld(seed = 20261224) {
  const rng = makeRng(seed);
  const props = [];
  const clear = (x, y, r) =>
    !isWater(x, y) && distToRoad(x, y) > r &&
    LANDMARKS.every((l) => Math.hypot(x - l.x, y - l.y) > 170);
  const put = (kind, n, test, rMin, rMax) => {
    let placed = 0, guard = 0;
    while (placed < n && guard++ < n * 60) {
      const x = 80 + rng() * (WORLD.w - 160);
      const y = 80 + rng() * (WORLD.h - 160);
      if (!test(biomeAt(x, y), x, y) || !clear(x, y, 55)) continue;
      props.push({ kind, x, y, r: rMin + rng() * (rMax - rMin), v: rng(), sway: rng() * 6.28 });
      placed++;
    }
  };
  put('pine', 340, (b) => b === 'forest' || b === 'snow', 16, 26);
  put('tree', 260, (b) => b === 'meadow' || b === 'shore-meadow', 18, 30);
  put('cactus', 90, (b) => b === 'desert', 12, 20);
  put('rock', 170, () => true, 12, 30);
  put('crystal', 46, (b) => b === 'ash' || b === 'snow', 10, 18);
  put('flower', 420, (b) => b === 'meadow' || b === 'forest' || b === 'shore-meadow', 5, 9);
  put('grass', 520, (b) => b !== 'desert' && b !== 'snow' && b !== 'ash', 6, 12);
  put('shell', 70, (b) => b === 'coast', 5, 9);
  put('dune', 60, (b) => b === 'desert' || b === 'coast', 40, 90);
  props.sort((a, b) => a.y - b.y);
  return props;
}

// Buildings of Port Lumen and the outlying landmark structures.
export const BUILDINGS = [
  { x: 760, y: 2920, w: 150, h: 110, roof: '#b5543c', wall: '#f2e3c2', label: 'Inn' },
  { x: 1040, y: 2920, w: 140, h: 105, roof: '#3f6d8e', wall: '#efe6cf', label: 'Bakery' },
  { x: 760, y: 3140, w: 135, h: 100, roof: '#7a5a9e', wall: '#f4ead2', label: 'Atlas Hall' },
  { x: 1050, y: 3145, w: 130, h: 98, roof: '#4e7d46', wall: '#f0e2c4', label: 'Smithy' },
  { x: 905, y: 2820, w: 120, h: 92, roof: '#c98a2d', wall: '#f6ecd4', label: 'Market' },
];

export const NPC_DEFS = [
  { name: 'Mira the Cartographer', x: 900, y: 3060, color: '#7a5a9e', home: 'port',
    lines: ['The Atlas went dark when the beacons slept.', 'Light the four outer beacons, then the Sky Beacon.', 'Take my wind-cart by the inn. Press F to ride.'] },
  { name: 'Old Tam, Ferryman', x: 3520, y: 2880, color: '#3f6d8e', home: 'dock',
    lines: ['Glasswake Lake is calm today. Mostly.', 'My skiff is yours — press F at the dock.', 'The Observatory sleeps on the island. Mind the sprites.'] },
  { name: 'Bram the Miller', x: 2020, y: 2210, color: '#b5543c', home: 'windmill',
    lines: ['Windmill Hill sees every road in the Vale.', 'Sprint with Shift, but watch your stamina.', 'Star shards hide wherever the road bends.'] },
  { name: 'Sister Wren', x: 2830, y: 540, color: '#dfe9f2', home: 'chapel',
    lines: ['The Frost Chapel bell froze mid-ring.', 'Herbs mend hearts. Eat one with Q.', 'You carry a lantern. Swing it with Space.'] },
  { name: 'Zafira of the Dunes', x: 4840, y: 860, color: '#c98a2d', home: 'oasis',
    lines: ['The oasis is real. The second oasis is not.', 'Ash sprites hate a swung lantern.', 'Cross the desert by cart, or do not cross at noon.'] },
  { name: 'Pell the Lookout', x: 1220, y: 1440, color: '#4e7d46', home: 'pine',
    lines: ['From Pinewatch you can see the Ember Forge smoke.', 'Press M for the full map. The gold line is your route.', 'Rabbits are faster than they look. So are foxes.'] },
  { name: 'Forgekeeper Hulda', x: 700, y: 720, color: '#8a4a2d', home: 'forge',
    lines: ['The Forge beacon burns only for the stubborn.', 'Sprites gather where a beacon wakes.', 'Bring me no coal. Bring me a lit sky.'] },
  { name: 'Nix, Night Fisher', x: 820, y: 3360, color: '#33506b', home: 'port',
    lines: ['Fish bite best when the beacons glow.', 'Night is pretty here. Also bitey.', 'If you fall, Port Lumen will fish you out.'] },
];

export const CREATURE_KINDS = [
  { kind: 'rabbit', color: '#e8e0d0', speed: 120, biomes: ['meadow', 'shore-meadow', 'forest'] },
  { kind: 'fox', color: '#d97b36', speed: 150, biomes: ['meadow', 'forest', 'desert'] },
  { kind: 'crab', color: '#c2503c', speed: 55, biomes: ['coast'] },
  { kind: 'goat', color: '#cfc8b8', speed: 80, biomes: ['snow', 'ash'] },
  { kind: 'turtle', color: '#5d8a5a', speed: 34, biomes: ['coast', 'shore-meadow'] },
];
