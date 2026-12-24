// The Glasswake Atlas — game state, input, quest logic and the main loop.
// You are the last cartographer of the Vale: cross one big open world on
// foot, by wind-cart and by skiff, relight its five beacons, and bring the
// finished atlas home to Port Lumen.
import { WORLD, LANDMARKS, NPC_DEFS, CREATURE_KINDS, scatterWorld, makeRng, isWater, biomeAt, BUILDINGS } from './world.js';
import { drawWorld, drawHud, drawFullMap, drawWin } from './render.js';
import { initAudio, sfx, toggleMute, setWind } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 1280, H = 720;
function resize() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  W = Math.round(window.innerWidth / scale); H = Math.round(window.innerHeight / scale);
  canvas.width = window.innerWidth; canvas.height = window.innerHeight;
  canvas.style.width = window.innerWidth + 'px'; canvas.style.height = window.innerHeight + 'px';
}
window.addEventListener('resize', resize); resize();

const rng = makeRng(987654321);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const st = {
  mode: 'title', paused: false, mapOpen: false, time: 0, elapsed: 0,
  dayT: 0.32, darkness: 0, sunset: 0, clockText: '08:00',
  weather: 'clear', weatherT: 55,
  props: scatterWorld(),
  player: null, cam: { x: 900, y: 3020, zoom: 1 },
  npcs: [], creatures: [], sprites: [], pickups: [], chests: [],
  particles: [], floaters: [], birds: [],
  vehicles: { cart: { x: 700, y: 3000, angle: 0 }, boat: { x: 3660, y: 2890, angle: 0 } },
  lit: [], visited: new Set(['port']), kills: 0,
  objective: null, questText: '', hint: '', nearNpc: null, nearBeacon: null,
  dialogue: null, channel: null, toast: null, won: false, shake: 0,
};

function resetPlayer() {
  st.player = {
    x: 900, y: 3060, vx: 0, vy: 0, face: 1, walk: 0, speed: 0,
    hp: 5, maxHp: 5, stamina: 100, shards: 0, herbs: 2,
    swingT: 0, swingAngle: 0, swingCd: 0, invuln: 0, inVehicle: null, angle: 0,
  };
}
resetPlayer();

function seedWorld() {
  st.npcs = NPC_DEFS.map((d) => ({ ...d, hx: d.x, hy: d.y, face: 1, walk: 0, tx: d.x, ty: d.y, wait: rng() * 3 }));
  st.creatures = [];
  for (let i = 0; i < 46; i++) {
    const def = CREATURE_KINDS[i % CREATURE_KINDS.length];
    let x = 0, y = 0, ok = false;
    for (let tries = 0; tries < 80 && !ok; tries++) {
      x = 150 + rng() * (WORLD.w - 300); y = 150 + rng() * (WORLD.h - 300);
      ok = def.biomes.includes(biomeAt(x, y)) && !isWater(x, y);
    }
    if (ok) st.creatures.push({ ...def, x, y, face: 1, walk: rng() * 6, tx: x, ty: y, wait: rng() * 4 });
  }
  // Star shards along roads and at landmarks; herbs in green places.
  st.pickups = [];
  const shardSpots = [
    [1300, 2720], [1650, 2450], [1950, 2280], [1650, 1900], [1380, 1620], [920, 1080],
    [2400, 1950], [2900, 1700], [3100, 1050], [3900, 1250], [4450, 1080], [2450, 2450],
    [3000, 2750], [900, 3300], [620, 800], [2750, 640], [4920, 1080], [4200, 2740],
    [3350, 1580], [1150, 1540],
  ];
  for (const [x, y] of shardSpots) st.pickups.push({ kind: 'shard', x, y, taken: false });
  for (let i = 0; i < 26; i++) {
    const x = 200 + rng() * (WORLD.w - 400), y = 200 + rng() * (WORLD.h - 400);
    if (!isWater(x, y)) st.pickups.push({ kind: rng() > 0.45 ? 'shard' : 'herb', x, y, taken: false });
  }
  st.chests = [
    { x: 1880, y: 2060, open: false, shards: 3 },   // Windmill Hill
    { x: 1080, y: 1300, open: false, shards: 3 },   // Pinewatch
    { x: 880, y: 3380, open: false, shards: 2 },    // south beach
    { x: 5080, y: 760, open: false, shards: 4 },    // far dunes
    { x: 2620, y: 360, open: false, shards: 4 },    // frostfields
    { x: 4320, y: 2680, open: false, shards: 3 },   // island
  ];
  st.sprites = [];
  for (const l of LANDMARKS) if (l.beacon) spawnSprites(l.x, l.y, l.final ? 4 : 3);
  st.birds = Array.from({ length: 7 }, (_, i) => ({ x: rng() * 1400, y: 60 + rng() * 220, vx: 26 + rng() * 30, seed: i * 1.7 }));
}
function spawnSprites(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, r = 130 + rng() * 150;
    st.sprites.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, hx: x, hy: y, hp: 2, maxHp: 2, seed: rng() * 9, vx: 0, vy: 0, hitT: 0 });
  }
}
seedWorld();

// ---------- quest ----------
function outerBeacons() { return LANDMARKS.filter((l) => l.beacon && !l.final); }
function updateQuest() {
  const outer = outerBeacons().filter((l) => st.lit.includes(l.id)).length;
  const sky = LANDMARKS.find((l) => l.final);
  if (st.won) {
    st.questText = 'The atlas shines — explore freely, cartographer';
    st.objective = null;
  } else if (outer < 4) {
    st.questText = `Relight the four outer beacons (${outer}/4) — follow the gold route`;
    // Nearest unlit outer beacon is the routed objective.
    let best = null, bd = 1e18;
    for (const l of outerBeacons()) {
      if (st.lit.includes(l.id)) continue;
      const d = dist(st.player, l);
      if (d < bd) { bd = d; best = l; }
    }
    st.objective = best;
  } else if (!st.lit.includes('sky')) {
    st.questText = 'All four burn! Climb to the Sky Beacon and light the fifth';
    st.objective = sky;
  } else {
    st.questText = 'Bring the finished atlas home to Mira in Port Lumen';
    st.objective = { id: 'port', name: 'Port Lumen', x: 900, y: 3060 };
  }
}
function toast(text) { st.toast = { text, t: 3.2 }; }
function floater(x, y, text, color = '#ffd873', size = 19) {
  st.floaters.push({ x, y, text, color, size, life: 1.5 });
}
function burst(x, y, color, n = 16, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, s = speed * (0.3 + rng());
    st.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.7 + rng() * 0.6, maxLife: 1.2, size: 3 + rng() * 4, color });
  }
}

// ---------- input ----------
const keys = new Set();
let touchVec = { x: 0, y: 0 };
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  initAudio();
  if (st.mode === 'title' && (k === 'enter' || k === ' ')) startGame();
  else if (st.mode === 'win' && k === 'enter') { st.mode = 'play'; }
  else if (st.mode === 'win' && k === 'r') restart();
  else if (k === 'm' || k === 'tab') { e.preventDefault(); if (st.mode === 'play') st.mapOpen = !st.mapOpen; }
  else if (k === 'escape') { if (st.mapOpen) st.mapOpen = false; else if (st.mode === 'play') st.paused = !st.paused; }
  else if (k === 'p' && st.mode === 'play') st.paused = !st.paused;
  else if (k === 'e') interact();
  else if (k === 'f') toggleVehicle();
  else if (k === 'q') eatHerb();
  else if (k === ' ' || k === 'j') swing();
  else if (k === 'n') { const m = toggleMute(); toast(m ? 'Sound off' : 'Sound on'); }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  if (st.mode === 'play' && !st.mapOpen && !st.paused) swingToward(e);
});
// Touch joystick + buttons (also work with mouse for testing).
const joy = document.getElementById('joy'), joyKnob = document.getElementById('joy-knob');
let joyId = null;
function joyMove(e) {
  const r = joy.getBoundingClientRect();
  let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const len = Math.hypot(dx, dy), max = r.width / 2;
  if (len > max) { dx *= max / len; dy *= max / len; }
  joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  touchVec = { x: dx / max, y: dy / max };
}
joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture(joyId); joyMove(e); });
joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
const joyEnd = () => { joyId = null; touchVec = { x: 0, y: 0 }; joyKnob.style.transform = ''; };
joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);
for (const [id, fn] of [['btn-a', () => interact()], ['btn-b', () => swing()], ['btn-f', () => toggleVehicle()], ['btn-map', () => { if (st.mode === 'play') st.mapOpen = !st.mapOpen; }]]) {
  document.getElementById(id).addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); fn(); });
}
document.getElementById('start-btn').addEventListener('click', () => { initAudio(); startGame(); });

function startGame() {
  st.mode = 'play';
  document.getElementById('title').classList.add('hidden');
  toast('✦ The Glasswake Atlas ✦');
  updateQuest();
}
function restart() {
  resetPlayer(); seedWorld();
  st.lit = []; st.visited = new Set(['port']); st.kills = 0; st.elapsed = 0; st.won = false;
  st.vehicles = { cart: { x: 700, y: 3000, angle: 0 }, boat: { x: 3660, y: 2890, angle: 0 } };
  st.cam.x = 900; st.cam.y = 3020; st.mode = 'play'; st.dialogue = null; st.channel = null;
  updateQuest(); toast('A new journey begins');
}

function inputVec() {
  let x = 0, y = 0;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('w') || keys.has('arrowup')) y -= 1;
  if (keys.has('s') || keys.has('arrowdown')) y += 1;
  x += touchVec.x; y += touchVec.y;
  const len = Math.hypot(x, y);
  if (len > 1) { x /= len; y /= len; }
  return { x, y, mag: Math.min(1, len) };
}

// Collision: solid props, buildings, landmark cores, and the water line.
const SOLID = new Set(['pine', 'tree', 'cactus', 'rock', 'crystal']);
function blocked(x, y, inVehicle) {
  if (x < 50 || y < 50 || x > WORLD.w - 50 || y > WORLD.h - 50) return true;
  const water = isWater(x, y);
  if (inVehicle === 'boat') return !water;
  if (water) return true;
  for (const b of BUILDINGS)
    if (Math.abs(x - b.x) < b.w / 2 + 12 && Math.abs(y - b.y) < b.h / 2 + 10) return true;
  for (const l of LANDMARKS)
    if (l.kind !== 'village' && l.kind !== 'dock' && Math.hypot(x - l.x, y - l.y + 10) < 46) return true;
  return false;
}
function propBlocked(x, y) {
  for (const p of st.props) {
    if (!SOLID.has(p.kind)) continue;
    const dx = p.x - x, dy = p.y - y;
    if (dx * dx + dy * dy < (p.r * 0.55 + 13) ** 2) return true;
  }
  return false;
}
function tryMove(ent, dx, dy, inVehicle) {
  const nx = ent.x + dx, ny = ent.y + dy;
  if (!blocked(nx, ent.y, inVehicle) && (inVehicle === 'boat' || !propBlocked(nx, ent.y))) ent.x = nx;
  if (!blocked(ent.x, ny, inVehicle) && (inVehicle === 'boat' || !propBlocked(ent.x, ny))) ent.y = ny;
}

// ---------- actions ----------
function swingToward(e) {
  const p = st.player;
  const wx = st.cam.x + (e.clientX - window.innerWidth / 2) / st.cam.zoom;
  const wy = st.cam.y + (e.clientY - window.innerHeight / 2) / st.cam.zoom;
  p.face = wx >= p.x ? 1 : -1;
  swing(Math.atan2(wy - p.y, wx - p.x));
}
function swing(angle) {
  const p = st.player;
  if (st.mode !== 'play' || st.paused || st.mapOpen || p.swingCd > 0 || p.inVehicle) return;
  p.swingT = 0.28; p.swingCd = 0.42;
  p.swingAngle = angle !== undefined ? angle : (p.face > 0 ? 0 : Math.PI);
  sfx.swing();
  for (const s of st.sprites) {
    const d = dist(p, s);
    if (d > 105) continue;
    const a = Math.atan2(s.y - p.y, s.x - p.x);
    let diff = Math.abs(a - p.swingAngle); if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff > 1.5) continue;
    s.hp -= 1; s.hitT = 0.25;
    s.vx = Math.cos(a) * 340; s.vy = Math.sin(a) * 340;
    burst(s.x, s.y - 18, '#ffb347', 10, 150);
    sfx.hit();
    if (s.hp <= 0) {
      s.dead = true; st.kills++;
      burst(s.x, s.y - 18, '#ffd873', 26, 210);
      p.shards += 1;
      floater(s.x, s.y - 60, '+1 ★ sprite scattered');
      sfx.pickup();
    }
  }
  st.sprites = st.sprites.filter((s) => !s.dead);
}
function eatHerb() {
  const p = st.player;
  if (st.mode !== 'play' || p.herbs <= 0) return;
  if (p.hp >= p.maxHp) { floater(p.x, p.y - 70, 'Hearts already full', '#bfe6b0'); return; }
  p.herbs--; p.hp = Math.min(p.maxHp, p.hp + 2);
  burst(p.x, p.y - 20, '#7fc95e', 14, 110);
  floater(p.x, p.y - 70, '+2 ♥ herb', '#bfe6b0');
  sfx.herb();
}
function toggleVehicle() {
  const p = st.player;
  if (st.mode !== 'play' || st.paused || st.mapOpen || st.dialogue) return;
  if (p.inVehicle) {
    const v = st.vehicles[p.inVehicle];
    // Step off onto the nearest workable ground.
    for (let r = 40; r < 220; r += 20) {
      let placed = false;
      for (let i = 0; i < 12 && !placed; i++) {
        const a = i / 12 * Math.PI * 2;
        const x = v.x + Math.cos(a) * r, y = v.y + Math.sin(a) * r;
        if (!blocked(x, y, null) && !propBlocked(x, y)) { p.x = x; p.y = y; placed = true; }
      }
      if (placed) break;
    }
    toast(p.inVehicle === 'cart' ? 'You step off the wind-cart' : 'You hop ashore');
    p.inVehicle = null; sfx.splash();
    return;
  }
  for (const kind of ['cart', 'boat']) {
    const v = st.vehicles[kind];
    if (dist(p, v) < 105) {
      p.inVehicle = kind; p.x = v.x; p.y = v.y;
      toast(kind === 'cart' ? '🛒 Wind-cart — fast on roads and meadows' : '⛵ Skiff — sail the Glasswake');
      sfx.cart();
      return;
    }
  }
}
function interact() {
  if (st.mode !== 'play' || st.paused || st.mapOpen) return;
  if (st.dialogue) {
    const d = st.dialogue;
    if (d.line < d.npc.lines.length - 1) { d.line++; sfx.talk(); }
    else st.dialogue = null;
    return;
  }
  const p = st.player;
  if (p.inVehicle) return;
  // Beacon first.
  if (st.nearBeacon && !st.lit.includes(st.nearBeacon.id) && !st.channel) {
    const l = st.nearBeacon;
    if (l.final && outerBeacons().some((b) => !st.lit.includes(b.id))) {
      toast('The Sky Beacon sleeps until the four outer beacons burn');
      return;
    }
    st.channel = { id: l.id, x: l.x, y: l.y, t: 0 };
    spawnSprites(l.x, l.y, 2);
    return;
  }
  if (st.nearNpc) {
    st.dialogue = { npc: st.nearNpc, line: 0 };
    sfx.talk();
    if (st.nearNpc.name.startsWith('Mira') && st.lit.length === 5 && !st.won) winGame();
    if (st.nearNpc.name.startsWith('Sister') && p.hp < p.maxHp) { p.hp = p.maxHp; floater(p.x, p.y - 80, '♥ Sister Wren mends you', '#bfe6b0'); }
    return;
  }
  for (const ch of st.chests) {
    if (!ch.open && dist(p, ch) < 80) {
      ch.open = true; p.shards += ch.shards;
      burst(ch.x, ch.y - 24, '#ffd873', 30, 190);
      floater(ch.x, ch.y - 70, `+${ch.shards} ★ treasure chest`);
      sfx.chest();
      return;
    }
  }
}
function lightBeacon(l) {
  st.lit.push(l.id);
  burst(l.x, l.y - 118, '#ffd873', 60, 280);
  burst(l.x, l.y - 118, '#fff3c4', 30, 170);
  st.shake = 0.35;
  sfx.beacon();
  toast(`♨ ${l.name} burns again! (${st.lit.length}/5)`);
  // Sprites around a lit beacon scatter for good.
  st.sprites = st.sprites.filter((s) => Math.hypot(s.x - l.x, s.y - l.y) > 420);
  updateQuest();
}
function winGame() {
  st.won = true; st.mode = 'win'; st.dialogue = null;
  sfx.win(); updateQuest();
  for (let i = 0; i < 5; i++)
    burst(st.player.x + (rng() - 0.5) * 300, st.player.y - 120 - rng() * 120, ['#ffd873', '#e56b8a', '#7fc95e'][i % 3], 34, 240);
}
function hurtPlayer(fromX, fromY) {
  const p = st.player;
  if (p.invuln > 0 || p.inVehicle) return;
  p.hp -= 1; p.invuln = 1.1; st.shake = 0.3;
  const a = Math.atan2(p.y - fromY, p.x - fromX);
  tryMove(p, Math.cos(a) * 46, Math.sin(a) * 46, null);
  burst(p.x, p.y - 20, '#e5484d', 14, 150);
  sfx.hurt();
  if (p.hp <= 0) {
    toast('Port Lumen fishes you out…');
    p.hp = p.maxHp; p.shards = Math.max(0, p.shards - 2);
    p.x = 900; p.y = 3060; p.inVehicle = null;
    st.channel = null;
  }
}

// ---------- update ----------
function update(dt) {
  st.time += dt;
  const p = st.player;
  // Day cycle: a full day every 5 minutes, starting mid-morning.
  st.dayT = (st.dayT + dt / 300) % 1;
  const sun = Math.sin(st.dayT * Math.PI * 2 - Math.PI / 2); // -1 night .. 1 noon
  st.darkness = clamp(-sun * 1.15 + 0.18, 0, 1);
  st.sunset = clamp(1 - Math.abs(sun) * 3.2, 0, 1) * (st.dayT > 0.5 ? 1 : 0.4);
  const hours = (st.dayT * 24 + 6) % 24;
  st.clockText = `${String(Math.floor(hours)).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}`;
  // Weather fronts roll through.
  st.weatherT -= dt;
  if (st.weatherT <= 0) {
    st.weather = st.weather === 'rain' ? 'clear' : (rng() > 0.45 ? 'rain' : 'clear');
    st.weatherT = st.weather === 'rain' ? 26 : 55 + rng() * 50;
    if (st.weather === 'rain' && st.mode === 'play') toast('🌧 Rain over the Vale');
  }
  setWind(st.weather === 'rain' ? 0.8 : Math.abs(p.speed) / 600);
  if (rng() < dt * 0.14 && st.darkness < 0.4 && st.mode === 'play') sfx.bird();

  if (st.toast) st.toast.t -= dt;
  for (const pt of st.particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 130 * dt; pt.life -= dt; }
  st.particles = st.particles.filter((pt) => pt.life > 0);
  for (const f of st.floaters) { f.y -= 42 * dt; f.life -= dt; }
  st.floaters = st.floaters.filter((f) => f.life > 0);
  for (const b of st.birds) { b.x += b.vx * dt; if (b.x > W + 60) { b.x = -60; b.y = 50 + rng() * 240; } }

  // Ambient life keeps moving behind the title too.
  updateNpcs(dt); updateCreatures(dt);
  if (st.mode !== 'play' || st.paused || st.mapOpen) { updateCamera(dt); return; }
  st.elapsed += dt;

  // --- movement ---
  const iv = inputVec();
  const sprinting = (keys.has('shift')) && p.stamina > 1 && iv.mag > 0.1 && !p.inVehicle;
  let speed = 262;
  if (p.inVehicle === 'cart') speed = 545;
  else if (p.inVehicle === 'boat') speed = 470;
  else if (sprinting) { speed = 392; p.stamina = Math.max(0, p.stamina - 26 * dt); }
  if (!sprinting) p.stamina = Math.min(100, p.stamina + (iv.mag > 0.1 ? 11 : 20) * dt);
  if (st.dialogue || st.channel) { iv.x = 0; iv.y = 0; iv.mag = 0; }
  const accel = p.inVehicle ? 3.2 : 11;
  p.vx += (iv.x * speed - p.vx) * Math.min(1, accel * dt);
  p.vy += (iv.y * speed - p.vy) * Math.min(1, accel * dt);
  p.speed = Math.hypot(p.vx, p.vy);
  if (Math.abs(p.vx) > 18) p.face = p.vx > 0 ? 1 : -1;
  if (p.speed > 24) p.walk += dt * p.speed * 0.045;
  tryMove(p, p.vx * dt, p.vy * dt, p.inVehicle);
  if (p.inVehicle) {
    const v = st.vehicles[p.inVehicle];
    v.x = p.x; v.y = p.y;
    if (p.speed > 30) v.angle = Math.atan2(p.vy, p.vx);
    if (rng() < dt * (p.speed / 9)) {
      st.particles.push({
        x: p.x - p.vx * 0.09 + (rng() - 0.5) * 26, y: p.y - p.vy * 0.09 + (rng() - 0.5) * 16 + 14,
        vx: -p.vx * 0.12, vy: -18, life: 0.65, maxLife: 0.65, size: 5 + rng() * 6,
        color: p.inVehicle === 'boat' ? 'rgba(255,255,255,0.85)' : 'rgba(216,190,140,0.8)', grow: true,
      });
    }
  }
  p.swingT = Math.max(0, p.swingT - dt);
  p.swingCd = Math.max(0, p.swingCd - dt);
  p.invuln = Math.max(0, p.invuln - dt);

  // --- discoveries, pickups, proximity ---
  for (const l of LANDMARKS) {
    if (!st.visited.has(l.id) && dist(p, l) < 300) {
      st.visited.add(l.id);
      toast(`⌂ Discovered ${l.name}`);
      p.shards += 1; floater(p.x, p.y - 84, '+1 ★ landmark');
      sfx.pickup();
    }
  }
  for (const pk of st.pickups) {
    if (pk.taken || dist(p, pk) > 46) continue;
    pk.taken = true;
    if (pk.kind === 'shard') { p.shards++; floater(pk.x, pk.y - 44, '+1 ★'); sfx.pickup(); }
    else { p.herbs++; floater(pk.x, pk.y - 44, '+1 🌿 herb', '#bfe6b0'); sfx.herb(); }
    burst(pk.x, pk.y - 14, pk.kind === 'shard' ? '#ffd873' : '#7fc95e', 12, 120);
  }
  st.nearNpc = null; let nd = 105;
  for (const n of st.npcs) { const d = dist(p, n); if (d < nd) { nd = d; st.nearNpc = n; } }
  st.nearBeacon = null;
  for (const l of LANDMARKS)
    if (l.beacon && Math.hypot(p.x - l.x, p.y - l.y) < 150) st.nearBeacon = l;

  // --- beacon channel ---
  if (st.channel) {
    const l = LANDMARKS.find((b) => b.id === st.channel.id);
    if (Math.hypot(p.x - l.x, p.y - l.y) > 175) { st.channel = null; toast('The flame guttered — stay close'); }
    else {
      st.channel.t += dt / 1.6;
      if (rng() < dt * 22)
        st.particles.push({ x: l.x + (rng() - 0.5) * 70, y: l.y - 60, vx: 0, vy: -120 - rng() * 80, life: 0.7, maxLife: 0.7, size: 4, color: '#ffd873' });
      if (st.channel.t >= 1) { st.channel = null; lightBeacon(l); }
    }
  }

  updateSprites(dt);
  updateHint();
  updateQuest();
  updateCamera(dt);
}

function updateHint() {
  const p = st.player;
  if (st.dialogue) st.hint = 'E · next line';
  else if (st.channel) st.hint = 'Hold still — the beacon is waking…';
  else if (st.nearBeacon && !st.lit.includes(st.nearBeacon.id) && !p.inVehicle)
    st.hint = `E · light the ${st.nearBeacon.name} beacon`;
  else if (st.nearNpc && !p.inVehicle) st.hint = `E · talk to ${st.nearNpc.name}`;
  else if (p.inVehicle) st.hint = p.inVehicle === 'cart' ? 'F · step off the wind-cart' : 'F · hop ashore';
  else if (dist(p, st.vehicles.cart) < 105) st.hint = 'F · ride the wind-cart (fast!)';
  else if (dist(p, st.vehicles.boat) < 105) st.hint = 'F · take the skiff across the lake';
  else if (st.chests.some((ch) => !ch.open && dist(p, ch) < 80)) st.hint = 'E · open the treasure chest';
  else st.hint = '';
}

function wander(ent, dt, speed, radius) {
  ent.wait -= dt;
  if (ent.wait <= 0) {
    ent.tx = ent.hx !== undefined ? ent.hx + (rng() - 0.5) * radius * 2 : ent.x + (rng() - 0.5) * radius * 2;
    ent.ty = ent.hy !== undefined ? ent.hy + (rng() - 0.5) * radius * 2 : ent.y + (rng() - 0.5) * radius * 2;
    ent.wait = 2.5 + rng() * 4;
  }
  const dx = ent.tx - ent.x, dy = ent.ty - ent.y, d = Math.hypot(dx, dy);
  if (d > 14 && !isWater(ent.x + dx / d * 20, ent.y + dy / d * 20)) {
    ent.x += dx / d * speed * dt; ent.y += dy / d * speed * dt;
    ent.face = dx >= 0 ? 1 : -1; ent.walk += dt * speed * 0.05;
  }
}
function updateNpcs(dt) { for (const n of st.npcs) if (st.dialogue?.npc !== n) wander(n, dt, 46, 120); }
function updateCreatures(dt) {
  const p = st.player;
  for (const cr of st.creatures) {
    const d = dist(p, cr);
    if (d < 150 && cr.kind !== 'turtle') {
      // Startled: bolt away from the cartographer.
      const a = Math.atan2(cr.y - p.y, cr.x - p.x);
      const nx = cr.x + Math.cos(a) * cr.speed * 1.9 * dt;
      const ny = cr.y + Math.sin(a) * cr.speed * 1.9 * dt;
      if (!isWater(nx, ny)) { cr.x = nx; cr.y = ny; }
      cr.face = Math.cos(a) >= 0 ? 1 : -1; cr.walk += dt * 11;
    } else wander(cr, dt, cr.speed * 0.55, 260);
    cr.x = clamp(cr.x, 60, WORLD.w - 60); cr.y = clamp(cr.y, 60, WORLD.h - 60);
  }
}
function updateSprites(dt) {
  const p = st.player;
  const nightBoost = st.darkness > 0.55 ? 1.25 : 1;
  for (const s of st.sprites) {
    s.hitT = Math.max(0, s.hitT - dt);
    const d = dist(p, s);
    let tx, ty, sp;
    if (d < 430 && !p.inVehicle) { tx = p.x; ty = p.y; sp = 168 * nightBoost; }
    else { tx = s.hx + Math.sin(st.time * 0.4 + s.seed) * 170; ty = s.hy + Math.cos(st.time * 0.33 + s.seed) * 130; sp = 62; }
    const a = Math.atan2(ty - s.y, tx - s.x);
    s.vx += (Math.cos(a) * sp - s.vx) * Math.min(1, 2.6 * dt);
    s.vy += (Math.sin(a) * sp - s.vy) * Math.min(1, 2.6 * dt);
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (rng() < dt * 6)
      st.particles.push({ x: s.x, y: s.y - 6, vx: (rng() - 0.5) * 30, vy: -46, life: 0.5, maxLife: 0.5, size: 3.4, color: '#ff9a4a' });
    if (d < 44) hurtPlayer(s.x, s.y);
  }
}
function updateCamera(dt) {
  const p = st.player;
  const lookX = p.x + p.vx * 0.34, lookY = p.y + p.vy * 0.34;
  const k = Math.min(1, 4.2 * dt);
  st.cam.x += (lookX - st.cam.x) * k;
  st.cam.y += (lookY - st.cam.y) * k;
  const targetZoom = p.inVehicle ? 0.82 : 1;
  st.cam.zoom += (targetZoom - st.cam.zoom) * Math.min(1, 2.4 * dt);
  st.shake = Math.max(0, st.shake - dt);
}

// ---------- frame ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  const scale = canvas.width / W;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (st.shake > 0) ctx.translate((rng() - 0.5) * st.shake * 22, (rng() - 0.5) * st.shake * 22);
  drawWorld(ctx, st, W, H);
  if (st.mode !== 'title') drawHud(ctx, st, W, H);
  if (st.mapOpen) drawFullMap(ctx, st, W, H);
  if (st.mode === 'win') drawWin(ctx, st, W, H);
  requestAnimationFrame(frame);
}
updateQuest();
requestAnimationFrame(frame);

// ---------- screenshot / verification hooks ----------
// ?shot=start|play|map|desert|night|win stages a real frame of the game for
// the entry screenshots; window.__atlas lets a headless driver verify play.
const shot = new URLSearchParams(location.search).get('shot');
function stage(name) {
  const p = st.player;
  const place = (x, y, zoom = 1) => { p.x = x; p.y = y; st.cam.x = x; st.cam.y = y; st.cam.zoom = zoom; };
  if (name === 'play') {
    startGame(); place(1140, 2740); p.face = 1; p.shards = 7; p.herbs = 3;
    st.lit = []; st.dayT = 0.3;
  } else if (name === 'map') {
    startGame(); place(1950, 2250); p.shards = 14; st.lit = ['forge'];
    st.visited = new Set(['port', 'windmill', 'pine', 'forge', 'dock']);
    st.mapOpen = true;
  } else if (name === 'desert') {
    startGame(); place(4620, 1010, 0.82);
    p.inVehicle = 'cart'; st.vehicles.cart = { x: 4620, y: 1010, angle: -0.12 };
    p.shards = 19; st.lit = ['forge', 'chapel']; st.dayT = 0.42;
    st.visited = new Set(['port', 'windmill', 'pine', 'forge', 'chapel', 'oasis']);
  } else if (name === 'night') {
    startGame(); place(3350, 1540, 0.92);
    p.shards = 26; st.lit = ['forge', 'chapel', 'oasis', 'observ', 'sky'];
    st.visited = new Set(LANDMARKS.map((l) => l.id));
    st.dayT = 0.92; st.sprites = [];
  } else if (name === 'win') {
    startGame(); place(900, 3060);
    p.shards = 31; st.lit = ['forge', 'chapel', 'oasis', 'observ', 'sky'];
    st.visited = new Set(LANDMARKS.map((l) => l.id));
    st.kills = 9; st.elapsed = 754; st.won = true; st.mode = 'win'; st.dayT = 0.36;
  }
  st.toast = null; st.floaters = [];
  for (const pk of st.pickups) if (Math.hypot(pk.x - p.x, pk.y - p.y) < 90) pk.taken = true;
  updateQuest();
  if (name === 'desert') st.objective = LANDMARKS.find((l) => l.id === 'oasis');
  if (name === 'night') { st.questText = 'Bring the finished atlas home to Mira in Port Lumen'; st.objective = { id: 'port', x: 900, y: 3060 }; }
}
if (shot && shot !== 'start') stage(shot);

window.__atlas = {
  state: st,
  start: startGame,
  teleport(x, y) { st.player.x = x; st.player.y = y; st.cam.x = x; st.cam.y = y; },
  press(k) { window.dispatchEvent(new KeyboardEvent('keydown', { key: k })); },
  release(k) { window.dispatchEvent(new KeyboardEvent('keyup', { key: k })); },
  summary() {
    return {
      mode: st.mode, lit: [...st.lit], shards: st.player.shards, hp: st.player.hp,
      x: Math.round(st.player.x), y: Math.round(st.player.y),
      inVehicle: st.player.inVehicle, quest: st.questText,
      objective: st.objective ? st.objective.id : null,
      visited: st.visited.size, won: st.won, kills: st.kills,
    };
  },
};
