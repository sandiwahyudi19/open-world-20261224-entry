// Rendering: painter-sorted top-down world, HUD, minimap and the full atlas.
import { WORLD, LANDMARKS, ROADS, BUILDINGS, LAKE, ISLAND, SEA_Y, biomeAt, BIOME_COLORS } from './world.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function hash(x, y) { let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function panel(c, x, y, w, h, fill = 'rgba(24,28,38,0.78)') {
  c.save(); c.shadowColor = 'rgba(0,0,0,0.35)'; c.shadowBlur = 12; c.shadowOffsetY = 3;
  rr(c, x, y, w, h, 12); c.fillStyle = fill; c.fill();
  c.shadowBlur = 0; c.strokeStyle = 'rgba(255,225,160,0.35)'; c.lineWidth = 1.5; c.stroke(); c.restore();
}
function text(c, s, x, y, size = 16, color = '#fff', align = 'left', weight = 600) {
  c.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  c.textAlign = align; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillText(s, x + 1, y + 1.5);
  c.fillStyle = color; c.fillText(s, x, y);
}

export function drawWorld(c, st, W, H) {
  const cam = st.cam, z = cam.zoom;
  const vx = cam.x - W / 2 / z, vy = cam.y - H / 2 / z;
  const vw = W / z, vh = H / z;
  c.save();
  c.translate(W / 2, H / 2); c.scale(z, z); c.translate(-cam.x, -cam.y);
  drawTerrain(c, st, vx, vy, vw, vh);
  drawRoads(c);
  drawWaterDetails(c, st, vx, vy, vw, vh);

  // Painter's algorithm: props, buildings, landmarks, creatures, people.
  const drawables = [];
  for (const p of st.props) {
    if (p.x < vx - 120 || p.x > vx + vw + 120 || p.y < vy - 140 || p.y > vy + vh + 140) continue;
    if (p.kind === 'flower' || p.kind === 'grass' || p.kind === 'shell' || p.kind === 'dune') drawProp(c, p, st);
    else drawables.push({ y: p.y, fn: () => drawProp(c, p, st) });
  }
  for (const b of BUILDINGS) drawables.push({ y: b.y + b.h / 2, fn: () => drawBuilding(c, b, st) });
  for (const l of LANDMARKS) if (l.kind !== 'village') drawables.push({ y: l.y + 30, fn: () => drawLandmark(c, l, st) });
  for (const pk of st.pickups) if (!pk.taken) drawables.push({ y: pk.y, fn: () => drawPickup(c, pk, st) });
  for (const ch of st.chests) drawables.push({ y: ch.y, fn: () => drawChest(c, ch, st) });
  for (const cr of st.creatures) drawables.push({ y: cr.y, fn: () => drawCreature(c, cr, st) });
  for (const n of st.npcs) drawables.push({ y: n.y, fn: () => drawPerson(c, n.x, n.y, n.color, n.face, n.walk, st, n.name, st.nearNpc === n) });
  drawables.push({ y: st.vehicles.cart.y, fn: () => drawCart(c, st) });
  drawables.push({ y: st.vehicles.boat.y, fn: () => drawBoat(c, st) });
  for (const s of st.sprites) drawables.push({ y: s.y, fn: () => drawSprite(c, s, st) });
  if (!st.player.inVehicle)
    drawables.push({ y: st.player.y, fn: () => drawPlayer(c, st) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.fn();

  drawParticles(c, st);
  drawObjectiveMarker(c, st);
  c.restore();

  drawDayNight(c, st, W, H);
  if (st.weather === 'rain') drawRain(c, st, W, H);
  drawBirds(c, st, W, H);
  // Vignette.
  const vg = c.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,12,24,0.34)');
  c.fillStyle = vg; c.fillRect(0, 0, W, H);
}

function drawTerrain(c, st, vx, vy, vw, vh) {
  const cell = 200;
  const x0 = Math.max(0, Math.floor(vx / cell) * cell), y0 = Math.max(0, Math.floor(vy / cell) * cell);
  const x1 = Math.min(WORLD.w, vx + vw + cell), y1 = Math.min(WORLD.h, vy + vh + cell);
  c.fillStyle = '#2f6f9e'; c.fillRect(vx - 60, vy - 60, vw + 120, vh + 120);
  for (let y = y0; y < y1; y += cell) for (let x = x0; x < x1; x += cell) {
    const b = biomeAt(x + cell / 2, y + cell / 2);
    c.fillStyle = BIOME_COLORS[b];
    c.fillRect(x, y, cell + 1, cell + 1);
    // Deterministic speckle so ground never looks flat.
    for (let i = 0; i < 7; i++) {
      const hx = x + hash(x + i * 13, y) * cell, hy = y + hash(x, y + i * 17) * cell;
      c.fillStyle = hash(hx, hy) > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
      c.beginPath(); c.ellipse(hx, hy, 14 + hash(hy, hx) * 30, 7 + hash(hx, hy) * 13, hash(hx, hy) * 3, 0, TAU); c.fill();
    }
  }
  // Snow sparkle / ash embers drift with time.
  c.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 40; i++) {
    const x = vx + hash(i, 7) * vw, y = vy + hash(i, 9) * vh;
    if (biomeAt(x, y) === 'snow') c.fillRect(x, y, 2.5, 2.5);
  }
}

function drawRoads(c) {
  for (const road of ROADS) {
    for (const [width, color] of [[46, 'rgba(120,90,55,0.55)'], [34, '#c8a468'], [26, '#d9ba7f']]) {
      c.beginPath(); c.moveTo(road[0][0], road[0][1]);
      for (let i = 1; i < road.length; i++) {
        const [x, y] = road[i], [px, py] = road[i - 1];
        c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
      }
      const last = road[road.length - 1]; c.lineTo(last[0], last[1]);
      c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
    }
    // Stepping stones along the route.
    c.fillStyle = 'rgba(255,246,220,0.5)';
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, ay] = road[i], [bx, by] = road[i + 1];
      const n = Math.floor(Math.hypot(bx - ax, by - ay) / 90);
      for (let k = 1; k < n; k++) {
        const t = k / n;
        c.beginPath(); c.ellipse(ax + (bx - ax) * t, ay + (by - ay) * t, 7, 4.5, hash(ax + k, ay) * 3, 0, TAU); c.fill();
      }
    }
  }
  // Village plaza + dock planks.
  c.fillStyle = '#d9ba7f'; c.beginPath(); c.ellipse(900, 3030, 300, 240, 0, 0, TAU); c.fill();
  c.fillStyle = '#a87c4f';
  for (let i = 0; i < 9; i++) c.fillRect(862, 3260 + i * 26, 76, 18);
  for (let i = 0; i < 7; i++) c.fillRect(3520 + i * 28, 2918, 20, 84);
}

function drawWaterDetails(c, st, vx, vy, vw, vh) {
  c.save();
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2.5; c.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const x = vx + hash(i, 31) * vw, y = vy + hash(i, 47) * vh;
    const b = biomeAt(x, y);
    if (b !== 'lake' && b !== 'sea') continue;
    const wob = Math.sin(st.time * 1.6 + i) * 6;
    c.beginPath(); c.arc(x + wob, y, 12 + hash(i, 3) * 16, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
  }
  // Sandy rims.
  c.strokeStyle = 'rgba(240,220,165,0.9)'; c.lineWidth = 16;
  c.beginPath(); c.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, TAU); c.stroke();
  c.beginPath(); c.ellipse(ISLAND.x, ISLAND.y, ISLAND.rx, ISLAND.ry, 0, 0, TAU); c.stroke();
  c.beginPath(); c.moveTo(0, SEA_Y); c.lineTo(WORLD.w, SEA_Y); c.stroke();
  c.restore();
}

function shadow(c, x, y, rx, ry) {
  c.fillStyle = 'rgba(20,30,20,0.28)';
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill();
}

function drawProp(c, p, st) {
  const sway = Math.sin(st.time * 1.4 + p.sway) * 2;
  if (p.kind === 'pine') {
    shadow(c, p.x + 8, p.y + 6, p.r * 1.1, p.r * 0.45);
    c.fillStyle = '#6b4a2f'; c.fillRect(p.x - 3, p.y - 6, 6, 14);
    for (let i = 0; i < 3; i++) {
      const w = p.r * (1.25 - i * 0.3), yy = p.y - 8 - i * p.r * 0.85;
      c.fillStyle = ['#2f5d3a', '#386b42', '#42804e'][i];
      c.beginPath(); c.moveTo(p.x - w + sway * i * 0.4, yy); c.lineTo(p.x + w + sway * i * 0.4, yy);
      c.lineTo(p.x + sway * i * 0.4, yy - p.r * 1.25); c.closePath(); c.fill();
    }
    if (biomeAt(p.x, p.y) === 'snow') { c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.arc(p.x, p.y - p.r * 2.6, p.r * 0.32, 0, TAU); c.fill(); }
  } else if (p.kind === 'tree') {
    shadow(c, p.x + 10, p.y + 7, p.r * 1.25, p.r * 0.5);
    c.fillStyle = '#7a5636'; c.fillRect(p.x - 4, p.y - 10, 8, 18);
    const cols = p.v > 0.82 ? ['#c97b3d', '#d98e45', '#e5a558'] : ['#4d8142', '#5c944d', '#6fae5c'];
    [[0, -p.r, p.r], [-p.r * 0.7, -p.r * 0.55, p.r * 0.72], [p.r * 0.7, -p.r * 0.55, p.r * 0.72]].forEach(([ox, oy, r], i) => {
      c.fillStyle = cols[i]; c.beginPath(); c.arc(p.x + ox + sway, p.y + oy, r, 0, TAU); c.fill();
    });
    c.fillStyle = 'rgba(255,255,255,0.16)';
    c.beginPath(); c.arc(p.x - p.r * 0.35 + sway, p.y - p.r * 1.35, p.r * 0.42, 0, TAU); c.fill();
    if (p.v > 0.6) { c.fillStyle = '#d94f3d'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(p.x + (hash(p.x, i) - 0.5) * p.r * 1.7, p.y - p.r + (hash(p.y, i) - 0.5) * p.r * 1.2, 3.4, 0, TAU); c.fill(); } }
  } else if (p.kind === 'cactus') {
    shadow(c, p.x + 6, p.y + 5, p.r, p.r * 0.4);
    c.fillStyle = '#4e8a52'; rr(c, p.x - 7, p.y - p.r * 2.1, 14, p.r * 2.1, 7); c.fill();
    rr(c, p.x - p.r, p.y - p.r * 1.5, 10, p.r * 0.8, 5); c.fill();
    rr(c, p.x + p.r - 10, p.y - p.r * 1.8, 10, p.r * 0.9, 5); c.fill();
    c.fillStyle = '#e56b8a'; c.beginPath(); c.arc(p.x, p.y - p.r * 2.15, 5, 0, TAU); c.fill();
  } else if (p.kind === 'rock') {
    shadow(c, p.x + 6, p.y + 5, p.r * 1.1, p.r * 0.45);
    c.fillStyle = '#8d9299';
    c.beginPath(); c.moveTo(p.x - p.r, p.y + p.r * 0.4); c.lineTo(p.x - p.r * 0.45, p.y - p.r * 0.8);
    c.lineTo(p.x + p.r * 0.35, p.y - p.r); c.lineTo(p.x + p.r, p.y + p.r * 0.35); c.closePath(); c.fill();
    c.fillStyle = '#aab0b6';
    c.beginPath(); c.moveTo(p.x - p.r * 0.45, p.y - p.r * 0.8); c.lineTo(p.x + p.r * 0.35, p.y - p.r);
    c.lineTo(p.x + p.r * 0.2, p.y - p.r * 0.1); c.lineTo(p.x - p.r * 0.3, p.y); c.closePath(); c.fill();
  } else if (p.kind === 'crystal') {
    const glow = 0.6 + Math.sin(st.time * 2.4 + p.sway) * 0.3;
    c.fillStyle = `rgba(150,220,255,${0.25 * glow})`;
    c.beginPath(); c.arc(p.x, p.y - p.r, p.r * 1.9, 0, TAU); c.fill();
    c.fillStyle = '#9fd8ef';
    c.beginPath(); c.moveTo(p.x - p.r * 0.6, p.y); c.lineTo(p.x, p.y - p.r * 2.3); c.lineTo(p.x + p.r * 0.6, p.y); c.closePath(); c.fill();
    c.fillStyle = '#d8f3ff';
    c.beginPath(); c.moveTo(p.x, p.y - p.r * 2.3); c.lineTo(p.x + p.r * 0.6, p.y); c.lineTo(p.x, p.y); c.closePath(); c.fill();
  } else if (p.kind === 'flower') {
    const cols = ['#e56b8a', '#f2c14e', '#ffffff', '#9a7fd4'];
    c.fillStyle = cols[Math.floor(p.v * 4) % 4];
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; c.beginPath(); c.arc(p.x + Math.cos(a) * 4, p.y + Math.sin(a) * 4, 3.6, 0, TAU); c.fill(); }
    c.fillStyle = '#f7d154'; c.beginPath(); c.arc(p.x, p.y, 2.6, 0, TAU); c.fill();
  } else if (p.kind === 'grass') {
    c.strokeStyle = 'rgba(46,94,44,0.75)'; c.lineWidth = 2.4; c.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      c.beginPath(); c.moveTo(p.x + i * 4, p.y);
      c.quadraticCurveTo(p.x + i * 5 + sway, p.y - p.r * 0.7, p.x + i * 6 + sway * 1.6, p.y - p.r * 1.3); c.stroke();
    }
  } else if (p.kind === 'shell') {
    c.fillStyle = p.v > 0.5 ? '#f2d7c9' : '#e8b7a5';
    c.beginPath(); c.arc(p.x, p.y, p.r, Math.PI, 0); c.fill();
    c.strokeStyle = 'rgba(160,100,80,0.6)'; c.lineWidth = 1.4;
    for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + i * p.r * 0.7, p.y - p.r * 0.85); c.stroke(); }
  } else if (p.kind === 'dune') {
    c.strokeStyle = 'rgba(190,150,85,0.55)'; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.arc(p.x, p.y, p.r, Math.PI * 1.08, Math.PI * 1.72); c.stroke();
    c.strokeStyle = 'rgba(255,240,200,0.5)';
    c.beginPath(); c.arc(p.x, p.y - 5, p.r * 0.94, Math.PI * 1.12, Math.PI * 1.66); c.stroke();
  }
}

function drawBuilding(c, b, st) {
  shadow(c, b.x + 14, b.y + b.h / 2 + 8, b.w * 0.58, 20);
  c.fillStyle = b.wall; rr(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 8); c.fill();
  c.strokeStyle = 'rgba(110,80,50,0.5)'; c.lineWidth = 2; c.stroke();
  // Roof with ridge and shingles.
  c.fillStyle = b.roof;
  c.beginPath(); c.moveTo(b.x - b.w / 2 - 14, b.y - b.h / 2 + 8); c.lineTo(b.x, b.y - b.h / 2 - 52);
  c.lineTo(b.x + b.w / 2 + 14, b.y - b.h / 2 + 8); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    const t = i / 4, y = b.y - b.h / 2 - 52 + t * 60, half = (b.w / 2 + 14) * t;
    c.beginPath(); c.moveTo(b.x - half, y); c.lineTo(b.x + half, y); c.stroke();
  }
  // Door, glowing windows, sign.
  c.fillStyle = '#6b4a2f'; rr(c, b.x - 14, b.y + b.h / 2 - 46, 28, 46, 10); c.fill();
  c.fillStyle = '#f7c948'; c.beginPath(); c.arc(b.x + 8, b.y + b.h / 2 - 22, 3, 0, TAU); c.fill();
  const lit = st.darkness > 0.25;
  for (const ox of [-b.w / 3, b.w / 3]) {
    c.fillStyle = lit ? '#ffd873' : '#bfe0ee';
    rr(c, b.x + ox - 13, b.y - 8, 26, 30, 4); c.fill();
    c.strokeStyle = '#6b4a2f'; c.lineWidth = 2.5; c.stroke();
    c.beginPath(); c.moveTo(b.x + ox, b.y - 8); c.lineTo(b.x + ox, b.y + 22); c.stroke();
  }
  c.fillStyle = '#5d4028'; rr(c, b.x - 42, b.y - b.h / 2 - 2, 84, 22, 6); c.fill();
  text(c, b.label, b.x, b.y - b.h / 2 + 10, 14, '#ffe9b8', 'center', 700);
}

function drawLandmark(c, l, st) {
  const lit = st.lit.includes(l.id);
  shadow(c, l.x + 16, l.y + 34, 74, 22);
  if (l.kind === 'windmill') {
    c.fillStyle = '#e8dcc0';
    c.beginPath(); c.moveTo(l.x - 42, l.y + 60); c.lineTo(l.x - 26, l.y - 90); c.lineTo(l.x + 26, l.y - 90); c.lineTo(l.x + 42, l.y + 60); c.closePath(); c.fill();
    c.fillStyle = '#b5543c';
    c.beginPath(); c.moveTo(l.x - 38, l.y - 88); c.lineTo(l.x, l.y - 132); c.lineTo(l.x + 38, l.y - 88); c.closePath(); c.fill();
    c.fillStyle = '#6b4a2f'; rr(c, l.x - 13, l.y + 18, 26, 42, 9); c.fill();
    const a = st.time * 0.55;
    c.save(); c.translate(l.x, l.y - 72); c.rotate(a);
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      c.fillStyle = '#f4ead2'; c.beginPath(); c.moveTo(0, 0); c.lineTo(13, -16); c.lineTo(13, -96); c.lineTo(-4, -96); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(110,80,50,0.6)'; c.lineWidth = 2; c.stroke();
    }
    c.restore();
    c.fillStyle = '#6b4a2f'; c.beginPath(); c.arc(l.x, l.y - 72, 9, 0, TAU); c.fill();
  } else if (l.kind === 'tower') {
    c.fillStyle = '#9a8a74'; rr(c, l.x - 34, l.y - 120, 68, 180, 8); c.fill();
    c.fillStyle = '#7d6f5a';
    for (let i = 0; i < 5; i++) c.fillRect(l.x - 34 + i * 15, l.y - 140, 11, 24);
    c.fillStyle = '#4e7d46';
    c.beginPath(); c.moveTo(l.x - 46, l.y - 138); c.lineTo(l.x, l.y - 196); c.lineTo(l.x + 46, l.y - 138); c.closePath(); c.fill();
    c.fillStyle = st.darkness > 0.25 ? '#ffd873' : '#bfe0ee'; rr(c, l.x - 11, l.y - 96, 22, 30, 8); c.fill();
    c.fillStyle = '#5d4028'; rr(c, l.x - 13, l.y + 16, 26, 44, 9); c.fill();
    // Banner.
    c.fillStyle = '#3f6d8e'; const fl = Math.sin(st.time * 3) * 5;
    c.beginPath(); c.moveTo(l.x, l.y - 196); c.lineTo(l.x + 44, l.y - 186 + fl); c.lineTo(l.x, l.y - 174); c.closePath(); c.fill();
  } else if (l.kind === 'dock') {
    c.fillStyle = '#7a5636';
    for (const [ox, oy] of [[-40, -30], [40, -30], [-40, 46], [40, 46]]) c.fillRect(l.x + ox - 5, l.y + oy, 10, 34);
    c.fillStyle = '#a87c4f'; rr(c, l.x - 58, l.y - 44, 116, 30, 6); c.fill();
    text(c, '⚓ Glasswake Dock', l.x, l.y - 72, 17, '#ffffff', 'center', 700);
    // Lantern posts.
    for (const ox of [-52, 52]) {
      c.fillStyle = '#5d4028'; c.fillRect(l.x + ox - 3, l.y - 86, 6, 44);
      c.fillStyle = '#ffd873'; c.beginPath(); c.arc(l.x + ox, l.y - 92, 8, 0, TAU); c.fill();
    }
  } else if (l.kind === 'oasis') {
    // Palms around the pool.
    for (const [ox, oy] of [[-150, 30], [150, 10], [-90, -70], [110, -80], [0, 150]]) {
      c.strokeStyle = '#8a6a42'; c.lineWidth = 9; c.lineCap = 'round';
      c.beginPath(); c.moveTo(l.x + ox, l.y + oy + 40); c.quadraticCurveTo(l.x + ox + 14, l.y + oy - 20, l.x + ox + 26, l.y + oy - 62); c.stroke();
      c.strokeStyle = '#4e8a52'; c.lineWidth = 6;
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + Math.sin(st.time + i) * 0.05;
        c.beginPath(); c.moveTo(l.x + ox + 26, l.y + oy - 62);
        c.quadraticCurveTo(l.x + ox + 26 + Math.cos(a) * 34, l.y + oy - 62 + Math.sin(a) * 22 - 14,
          l.x + ox + 26 + Math.cos(a) * 58, l.y + oy - 62 + Math.sin(a) * 34 + 8); c.stroke();
      }
    }
    c.fillStyle = '#4a90b8'; c.beginPath(); c.ellipse(l.x, l.y + 90, 120, 62, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(l.x, l.y + 90, 82, 38, 0, Math.PI * 1.1, Math.PI * 1.7); c.stroke();
    drawBeacon(c, l, st, lit);
  } else {
    // Beacon landmarks share a stone shrine; each dresses it differently.
    if (l.kind === 'forge') {
      c.fillStyle = '#5a4a42'; rr(c, l.x - 86, l.y - 30, 172, 96, 10); c.fill();
      c.fillStyle = '#3d322c'; rr(c, l.x - 30, l.y - 6, 60, 72, 22); c.fill();
      c.fillStyle = `rgba(255,${120 + Math.sin(st.time * 7) * 40},40,0.95)`;
      c.beginPath(); c.ellipse(l.x, l.y + 42, 20, 26 + Math.sin(st.time * 9) * 5, 0, 0, TAU); c.fill();
      c.fillStyle = '#6d5a4e'; c.fillRect(l.x + 52, l.y - 118, 26, 92);
      for (let i = 0; i < 4; i++) {
        const t = (st.time * 0.24 + i * 0.25) % 1;
        c.fillStyle = `rgba(210,210,215,${0.5 * (1 - t)})`;
        c.beginPath(); c.arc(l.x + 65 + t * 46, l.y - 126 - t * 90, 13 + t * 26, 0, TAU); c.fill();
      }
    } else if (l.kind === 'chapel') {
      c.fillStyle = '#eef2f5'; rr(c, l.x - 80, l.y - 36, 160, 102, 8); c.fill();
      c.fillStyle = '#7d94a8';
      c.beginPath(); c.moveTo(l.x - 92, l.y - 34); c.lineTo(l.x, l.y - 104); c.lineTo(l.x + 92, l.y - 34); c.closePath(); c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath(); c.moveTo(l.x - 92, l.y - 34); c.lineTo(l.x, l.y - 104); c.lineTo(l.x + 30, l.y - 60); c.lineTo(l.x - 40, l.y - 34); c.closePath(); c.fill();
      c.fillStyle = '#ffd873'; rr(c, l.x - 16, l.y - 6, 32, 52, 14); c.fill();
      c.strokeStyle = '#7d94a8'; c.lineWidth = 3; c.stroke();
      text(c, '✚', l.x, l.y - 122, 30, '#ffffff', 'center', 700);
    } else if (l.kind === 'observatory') {
      c.fillStyle = '#8d99a8'; rr(c, l.x - 78, l.y - 20, 156, 86, 10); c.fill();
      c.fillStyle = '#5d7d99';
      c.beginPath(); c.arc(l.x, l.y - 20, 66, Math.PI, 0); c.closePath(); c.fill();
      c.fillStyle = '#33506b'; rr(c, l.x + 6, l.y - 96, 20, 76, 8); c.fill();
      c.save(); c.translate(l.x + 16, l.y - 92); c.rotate(-0.7);
      c.fillStyle = '#c98a2d'; rr(c, -10, -78, 20, 82, 8); c.fill();
      c.fillStyle = '#9fd8ef'; c.beginPath(); c.arc(0, -78, 11, 0, TAU); c.fill(); c.restore();
      c.fillStyle = '#ffd873';
      for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(l.x - 52 + i * 21, l.y + 26, 5, 0, TAU); c.fill(); }
    } else if (l.kind === 'sky') {
      // Ring of standing stones on the hill.
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU, x = l.x + Math.cos(a) * 150, y = l.y + Math.sin(a) * 104;
        c.fillStyle = '#8d9299';
        c.beginPath(); c.moveTo(x - 17, y + 26); c.lineTo(x - 11, y - 44); c.lineTo(x + 13, y - 52); c.lineTo(x + 18, y + 26); c.closePath(); c.fill();
        c.fillStyle = lit ? '#ffd873' : 'rgba(255,255,255,0.35)';
        c.beginPath(); c.arc(x, y - 18, 4.5, 0, TAU); c.fill();
      }
    }
    drawBeacon(c, l, st, lit);
  }
  // Name plate when the player is anywhere near, so screenshots read clearly.
  const d = Math.hypot(st.player.x - l.x, st.player.y - l.y);
  if (d < 950) {
    c.font = '700 19px "Segoe UI", system-ui, sans-serif';
    const w = c.measureText(l.name).width + 30;
    panel(c, l.x - w / 2, l.y - 218, w, 34, 'rgba(24,28,38,0.66)');
    text(c, `${l.icon} ${l.name}${l.beacon ? (lit ? ' · lit' : ' · dark') : ''}`, l.x, l.y - 200, 19, lit ? '#ffd873' : '#ffffff', 'center', 700);
  }
}

function drawBeacon(c, l, st, lit) {
  const bx = l.x, by = l.y - 118;
  // Stone pillar.
  c.fillStyle = '#7d7468';
  c.beginPath(); c.moveTo(bx - 20, by + 118); c.lineTo(bx - 13, by + 22); c.lineTo(bx + 13, by + 22); c.lineTo(bx + 20, by + 118); c.closePath(); c.fill();
  c.fillStyle = '#968b7a'; c.fillRect(bx - 24, by + 104, 48, 16);
  if (lit) {
    const pulse = 0.75 + Math.sin(st.time * 2.6) * 0.25;
    const grad = c.createLinearGradient(bx, by, bx, by - 620);
    grad.addColorStop(0, `rgba(255,214,110,${0.55 * pulse})`);
    grad.addColorStop(1, 'rgba(255,214,110,0)');
    c.fillStyle = grad;
    c.beginPath(); c.moveTo(bx - 15, by); c.lineTo(bx - 52, by - 620); c.lineTo(bx + 52, by - 620); c.lineTo(bx + 15, by); c.closePath(); c.fill();
    const glow = c.createRadialGradient(bx, by, 4, bx, by, 130);
    glow.addColorStop(0, 'rgba(255,226,150,0.85)'); glow.addColorStop(1, 'rgba(255,226,150,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(bx, by, 130, 0, TAU); c.fill();
  }
  // Crystal.
  const bob = Math.sin(st.time * 2 + l.x) * 4;
  c.fillStyle = lit ? '#ffd873' : '#5d6b7a';
  c.beginPath(); c.moveTo(bx, by - 34 + bob); c.lineTo(bx + 17, by + bob); c.lineTo(bx, by + 34 + bob); c.lineTo(bx - 17, by + bob); c.closePath(); c.fill();
  c.fillStyle = lit ? '#fff3c4' : '#8494a5';
  c.beginPath(); c.moveTo(bx, by - 34 + bob); c.lineTo(bx + 17, by + bob); c.lineTo(bx, by + bob); c.closePath(); c.fill();
  if (!lit && st.objective && st.objective.id === l.id) {
    c.strokeStyle = `rgba(255,216,115,${0.65 + Math.sin(st.time * 4) * 0.3})`; c.lineWidth = 3.5;
    c.beginPath(); c.arc(bx, by + bob, 44 + Math.sin(st.time * 4) * 6, 0, TAU); c.stroke();
  }
}

function drawPickup(c, pk, st) {
  const bob = Math.sin(st.time * 3 + pk.x * 0.01) * 4;
  if (pk.kind === 'shard') {
    c.fillStyle = 'rgba(255,216,115,0.35)';
    c.beginPath(); c.arc(pk.x, pk.y - 14 + bob, 20, 0, TAU); c.fill();
    c.fillStyle = '#ffd873';
    c.save(); c.translate(pk.x, pk.y - 14 + bob); c.rotate(st.time * 1.8 + pk.x);
    c.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? 5 : 13, a = i / 8 * TAU; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    c.closePath(); c.fill(); c.restore();
  } else {
    c.fillStyle = '#57a85a';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.5;
      c.beginPath(); c.ellipse(pk.x + Math.cos(a) * 9, pk.y - 8 + bob + Math.sin(a) * 9, 5, 10, a + Math.PI / 2, 0, TAU); c.fill();
    }
    c.fillStyle = '#e56b8a'; c.beginPath(); c.arc(pk.x, pk.y - 16 + bob, 5, 0, TAU); c.fill();
  }
}

function drawChest(c, ch, st) {
  shadow(c, ch.x + 5, ch.y + 12, 30, 10);
  c.fillStyle = ch.open ? '#7a5636' : '#8a6238'; rr(c, ch.x - 26, ch.y - 16, 52, 32, 6); c.fill();
  c.fillStyle = ch.open ? '#5d4028' : '#a87c4f';
  if (ch.open) { c.save(); c.translate(ch.x, ch.y - 16); c.rotate(-0.9); rr(c, -26, -16, 52, 18, 8); c.fill(); c.restore(); }
  else { rr(c, ch.x - 26, ch.y - 30, 52, 20, 9); c.fill(); }
  c.fillStyle = '#f7c948'; rr(c, ch.x - 6, ch.y - 14, 12, 16, 3); c.fill();
  if (!ch.open) {
    c.fillStyle = `rgba(255,216,115,${0.5 + Math.sin(st.time * 3.4) * 0.3})`;
    text(c, '✦', ch.x, ch.y - 52 + Math.sin(st.time * 3) * 4, 22, '#ffd873', 'center', 700);
  }
}

function drawPerson(c, x, y, color, face, walk, st, name, near) {
  const bob = Math.abs(Math.sin(walk)) * 3;
  shadow(c, x + 4, y + 16, 17, 7);
  // Boots.
  c.fillStyle = '#4a3826';
  const step = Math.sin(walk) * 7;
  c.beginPath(); c.ellipse(x - 7 + face * step * 0.4, y + 15, 6, 4, 0, 0, TAU); c.fill();
  c.beginPath(); c.ellipse(x + 7 - face * step * 0.4, y + 15, 6, 4, 0, 0, TAU); c.fill();
  // Cloak body.
  c.fillStyle = color;
  c.beginPath(); c.moveTo(x - 15, y + 14 - bob); c.quadraticCurveTo(x - 17, y - 16 - bob, x, y - 20 - bob);
  c.quadraticCurveTo(x + 17, y - 16 - bob, x + 15, y + 14 - bob); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.18)';
  c.beginPath(); c.moveTo(x - 15, y + 14 - bob); c.quadraticCurveTo(x - 17, y - 16 - bob, x - 4, y - 19 - bob);
  c.lineTo(x - 3, y + 14 - bob); c.closePath(); c.fill();
  // Belt + satchel.
  c.fillStyle = '#5d4028'; c.fillRect(x - 13, y + 2 - bob, 26, 5);
  c.fillStyle = '#a87c4f'; rr(c, x + 8, y + 4 - bob, 11, 12, 3); c.fill();
  // Head + hood.
  c.fillStyle = '#f2c79b'; c.beginPath(); c.arc(x, y - 27 - bob, 11, 0, TAU); c.fill();
  c.fillStyle = color;
  c.beginPath(); c.arc(x, y - 28 - bob, 13, Math.PI * 1.02, Math.PI * 1.98); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(x - 13, y - 28 - bob); c.lineTo(x - 16, y - 12 - bob); c.lineTo(x - 8, y - 16 - bob); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(x + 13, y - 28 - bob); c.lineTo(x + 16, y - 12 - bob); c.lineTo(x + 8, y - 16 - bob); c.closePath(); c.fill();
  c.fillStyle = '#3a2c20';
  c.beginPath(); c.arc(x - 4 + face * 2, y - 26 - bob, 1.7, 0, TAU); c.fill();
  c.beginPath(); c.arc(x + 4 + face * 2, y - 26 - bob, 1.7, 0, TAU); c.fill();
  if (name && near) {
    c.font = '700 15px "Segoe UI", system-ui, sans-serif';
    const w = c.measureText(name).width + 22;
    panel(c, x - w / 2, y - 86, w, 27, 'rgba(24,28,38,0.72)');
    text(c, name, x, y - 72, 15, '#ffe9b8', 'center', 700);
    text(c, 'E', x, y - 104 + Math.sin(st.time * 4) * 3, 17, '#ffd873', 'center', 800);
  }
}

function drawPlayer(c, st) {
  const p = st.player;
  if (p.invuln > 0 && Math.floor(st.time * 14) % 2 === 0) c.globalAlpha = 0.45;
  drawPerson(c, p.x, p.y, '#2e7d8c', p.face, p.walk, st, null, false);
  // Red scarf streaming behind.
  c.strokeStyle = '#d94f3d'; c.lineWidth = 6; c.lineCap = 'round';
  const fl = Math.sin(st.time * 6) * 4;
  c.beginPath(); c.moveTo(p.x - p.face * 8, p.y - 18);
  c.quadraticCurveTo(p.x - p.face * 26, p.y - 12 + fl, p.x - p.face * 38, p.y - 2 + fl * 1.6); c.stroke();
  // Lantern in hand + swing arc.
  const lx = p.x + p.face * 20, ly = p.y - 4 + Math.sin(p.walk) * 3;
  const glow = c.createRadialGradient(lx, ly, 2, lx, ly, 66);
  glow.addColorStop(0, 'rgba(255,220,140,0.75)'); glow.addColorStop(1, 'rgba(255,220,140,0)');
  c.fillStyle = glow; c.beginPath(); c.arc(lx, ly, 66, 0, TAU); c.fill();
  c.fillStyle = '#5d4028'; rr(c, lx - 6, ly - 9, 12, 17, 3); c.fill();
  c.fillStyle = '#ffd873'; rr(c, lx - 3.5, ly - 5, 7, 10, 2); c.fill();
  if (p.swingT > 0) {
    const t = 1 - p.swingT / 0.28;
    c.strokeStyle = `rgba(255,230,160,${0.85 * (1 - t)})`; c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.arc(p.x, p.y - 8, 58, p.swingAngle - 1.1 + t * 2.2, p.swingAngle - 0.4 + t * 2.2); c.stroke();
  }
  c.globalAlpha = 1;
}

function drawCart(c, st) {
  const v = st.vehicles.cart, riding = st.player.inVehicle === 'cart';
  c.save(); c.translate(v.x, v.y); c.rotate(v.angle);
  shadow(c, 6, 20, 52, 16);
  c.fillStyle = '#3a2c20';
  for (const [ox, oy] of [[-30, -30], [30, -30], [-30, 30], [30, 30]]) {
    c.beginPath(); c.arc(ox, oy, 13, 0, TAU); c.fill();
    c.fillStyle = '#a87c4f'; c.beginPath(); c.arc(ox, oy, 5, 0, TAU); c.fill(); c.fillStyle = '#3a2c20';
  }
  c.fillStyle = '#8a6238'; rr(c, -46, -30, 92, 60, 10); c.fill();
  c.strokeStyle = '#5d4028'; c.lineWidth = 3; c.stroke();
  c.fillStyle = '#a87c4f'; rr(c, -38, -22, 76, 44, 8); c.fill();
  // Sail mast — the wind does the pulling.
  c.fillStyle = '#5d4028'; c.fillRect(-3, -6, 6, 20);
  const billow = 18 + Math.sin(st.time * 2.6) * 5 + (riding ? Math.abs(st.player.speed) * 0.03 : 0);
  c.fillStyle = '#f4ead2';
  c.beginPath(); c.moveTo(0, -72); c.quadraticCurveTo(-billow - 34, -32, 0, 8); c.lineTo(0, -72); c.fill();
  c.fillStyle = '#d94f3d';
  c.beginPath(); c.moveTo(0, -72); c.quadraticCurveTo(-billow - 26, -46, 0, -24); c.lineTo(0, -72); c.fill();
  c.restore();
  if (riding) drawPerson(c, v.x, v.y - 6, '#2e7d8c', Math.cos(v.angle) >= 0 ? 1 : -1, 0, st, null, false);
  else if (Math.hypot(st.player.x - v.x, st.player.y - v.y) < 120)
    text(c, 'F · ride the wind-cart', v.x, v.y - 84, 17, '#ffe9b8', 'center', 700);
}

function drawBoat(c, st) {
  const v = st.vehicles.boat, riding = st.player.inVehicle === 'boat';
  c.save(); c.translate(v.x, v.y); c.rotate(v.angle);
  c.fillStyle = 'rgba(255,255,255,0.35)';
  c.beginPath(); c.ellipse(-38, 0, 34, 13, 0, 0, TAU); c.fill();
  c.fillStyle = '#7a5636';
  c.beginPath(); c.moveTo(-46, -17); c.quadraticCurveTo(28, -24, 56, 0); c.quadraticCurveTo(28, 24, -46, 17);
  c.quadraticCurveTo(-56, 0, -46, -17); c.fill();
  c.fillStyle = '#a87c4f';
  c.beginPath(); c.moveTo(-38, -12); c.quadraticCurveTo(24, -17, 46, 0); c.quadraticCurveTo(24, 17, -38, 12);
  c.quadraticCurveTo(-46, 0, -38, -12); c.fill();
  c.fillStyle = '#5d4028'; c.fillRect(-22, -13, 9, 26); c.fillRect(8, -13, 9, 26);
  c.fillStyle = '#f7c948'; c.beginPath(); c.arc(48, 0, 6, 0, TAU); c.fill();
  c.restore();
  if (riding) drawPerson(c, v.x, v.y - 8, '#2e7d8c', Math.cos(v.angle) >= 0 ? 1 : -1, 0, st, null, false);
  else if (Math.hypot(st.player.x - v.x, st.player.y - v.y) < 130)
    text(c, 'F · take the skiff', v.x, v.y - 58, 17, '#ffe9b8', 'center', 700);
}

function drawCreature(c, cr, st) {
  const hop = cr.kind === 'rabbit' ? Math.abs(Math.sin(cr.walk * 2)) * 7 : 0;
  shadow(c, cr.x + 3, cr.y + 9, 14, 5.5);
  c.save(); c.translate(cr.x, cr.y - hop); c.scale(cr.face, 1);
  if (cr.kind === 'rabbit') {
    c.fillStyle = cr.color; c.beginPath(); c.ellipse(0, 0, 13, 10, 0, 0, TAU); c.fill();
    c.beginPath(); c.arc(11, -7, 7.5, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(8, -20, 3.4, 10, -0.25, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(14, -20, 3.4, 10, 0.2, 0, TAU); c.fill();
    c.fillStyle = '#e8a7b8'; c.beginPath(); c.ellipse(8, -20, 1.6, 7, -0.25, 0, TAU); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(-13, -3, 5, 0, TAU); c.fill();
  } else if (cr.kind === 'fox') {
    c.fillStyle = cr.color; c.beginPath(); c.ellipse(0, 0, 16, 10, 0, 0, TAU); c.fill();
    c.beginPath(); c.arc(15, -6, 8, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(9, -12); c.lineTo(12, -21); c.lineTo(16, -12); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(16, -12); c.lineTo(20, -20); c.lineTo(23, -11); c.closePath(); c.fill();
    c.fillStyle = '#f4ead2'; c.beginPath(); c.ellipse(20, -3, 6, 4.5, 0, 0, TAU); c.fill();
    c.fillStyle = cr.color; c.beginPath(); c.ellipse(-19, -4, 11, 6, -0.5, 0, TAU); c.fill();
    c.fillStyle = '#f4ead2'; c.beginPath(); c.ellipse(-27, -8, 6, 4, -0.5, 0, TAU); c.fill();
  } else if (cr.kind === 'crab') {
    c.fillStyle = cr.color; c.beginPath(); c.ellipse(0, 0, 14, 10, 0, 0, TAU); c.fill();
    for (const s of [-1, 1]) {
      c.beginPath(); c.arc(15, s * 11, 7, 0, TAU); c.fill();
      c.strokeStyle = cr.color; c.lineWidth = 3.4;
      for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-4 + i * 6, s * 8); c.lineTo(-10 + i * 8, s * 17); c.stroke(); }
    }
    c.fillStyle = '#fff'; c.beginPath(); c.arc(7, -5, 3.4, 0, TAU); c.arc(7, 5, 3.4, 0, TAU); c.fill();
  } else if (cr.kind === 'goat') {
    c.fillStyle = cr.color; c.beginPath(); c.ellipse(0, 0, 16, 11, 0, 0, TAU); c.fill();
    c.beginPath(); c.arc(16, -8, 7.5, 0, TAU); c.fill();
    c.strokeStyle = '#8a7a5f'; c.lineWidth = 3.4; c.lineCap = 'round';
    c.beginPath(); c.arc(13, -15, 6, Math.PI * 0.8, Math.PI * 1.9); c.stroke();
    c.fillStyle = '#5d5040';
    for (const ox of [-10, 10]) c.fillRect(ox - 2.4, 6, 4.8, 10);
  } else { // turtle
    c.fillStyle = '#7fae56';
    c.beginPath(); c.arc(15, 0, 6, 0, TAU); c.fill();
    for (const [ox, oy] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) { c.beginPath(); c.ellipse(ox, oy, 6, 4.4, 0, 0, TAU); c.fill(); }
    c.fillStyle = cr.color; c.beginPath(); c.ellipse(0, 0, 16, 13, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(30,60,30,0.55)'; c.lineWidth = 2.2;
    c.beginPath(); c.ellipse(0, 0, 10, 7.5, 0, 0, TAU); c.stroke();
    c.beginPath(); c.moveTo(-16, 0); c.lineTo(16, 0); c.stroke();
  }
  c.fillStyle = '#26221e'; c.beginPath(); c.arc(13, -8, 1.8, 0, TAU); c.fill();
  c.restore();
}

function drawSprite(c, s, st) {
  const flick = Math.sin(st.time * 11 + s.seed) * 4;
  const glow = c.createRadialGradient(s.x, s.y - 16, 2, s.x, s.y - 16, 52);
  glow.addColorStop(0, 'rgba(255,120,60,0.5)'); glow.addColorStop(1, 'rgba(255,120,60,0)');
  c.fillStyle = glow; c.beginPath(); c.arc(s.x, s.y - 16, 52, 0, TAU); c.fill();
  c.fillStyle = '#33222e';
  c.beginPath();
  c.moveTo(s.x - 16, s.y + 8);
  c.quadraticCurveTo(s.x - 20, s.y - 26, s.x + flick, s.y - 44 - Math.abs(flick));
  c.quadraticCurveTo(s.x + 20, s.y - 26, s.x + 16, s.y + 8);
  c.quadraticCurveTo(s.x + 7, s.y - 2, s.x, s.y + 10);
  c.quadraticCurveTo(s.x - 7, s.y - 2, s.x - 16, s.y + 8);
  c.fill();
  c.fillStyle = '#ffb347';
  c.beginPath(); c.arc(s.x - 6, s.y - 20, 3.2, 0, TAU); c.arc(s.x + 6, s.y - 20, 3.2, 0, TAU); c.fill();
  if (s.hp < s.maxHp) {
    c.fillStyle = 'rgba(0,0,0,0.5)'; rr(c, s.x - 18, s.y - 58, 36, 6, 3); c.fill();
    c.fillStyle = '#ff8a4a'; rr(c, s.x - 17, s.y - 57, 34 * (s.hp / s.maxHp), 4, 2); c.fill();
  }
}

function drawParticles(c, st) {
  for (const pt of st.particles) {
    const a = clamp(pt.life / pt.maxLife, 0, 1);
    c.globalAlpha = a;
    c.fillStyle = pt.color;
    c.beginPath(); c.arc(pt.x, pt.y, pt.size * (pt.grow ? 2 - a : 1), 0, TAU); c.fill();
  }
  c.globalAlpha = 1;
  for (const f of st.floaters) {
    text(c, f.text, f.x, f.y, f.size || 19, f.color || '#ffd873', 'center', 800);
  }
  // Beacon channel ring.
  if (st.channel) {
    const { x, y, t } = st.channel;
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 7;
    c.beginPath(); c.arc(x, y - 60, 40, 0, TAU); c.stroke();
    c.strokeStyle = '#ffd873';
    c.beginPath(); c.arc(x, y - 60, 40, -Math.PI / 2, -Math.PI / 2 + t * TAU); c.stroke();
    text(c, 'Lighting…', x, y - 118, 18, '#ffe9b8', 'center', 700);
  }
}

function drawObjectiveMarker(c, st) {
  const o = st.objective;
  if (!o) return;
  const p = st.player, d = Math.hypot(o.x - p.x, o.y - p.y);
  if (d < 420) return;
  // Edge-of-world direction chevron floating over the player.
  const a = Math.atan2(o.y - p.y, o.x - p.x);
  const x = p.x + Math.cos(a) * 92, y = p.y - 70 + Math.sin(a) * 46 + Math.sin(st.time * 3.4) * 5;
  c.save(); c.translate(x, y); c.rotate(a);
  c.fillStyle = '#ffd873';
  c.beginPath(); c.moveTo(16, 0); c.lineTo(-9, -10); c.lineTo(-4, 0); c.lineTo(-9, 10); c.closePath(); c.fill();
  c.restore();
  text(c, `${Math.round(d / 10)}m`, x, y - 24, 15, '#ffe9b8', 'center', 700);
}

function drawDayNight(c, st, W, H) {
  const d = st.darkness;
  if (d > 0.02) {
    c.fillStyle = `rgba(14,18,48,${d * 0.62})`; c.fillRect(0, 0, W, H);
    // Stars.
    c.fillStyle = `rgba(255,255,255,${d * 0.85})`;
    for (let i = 0; i < 110; i++) {
      const x = hash(i, 101) * W, y = hash(i, 202) * H * 0.8;
      const tw = 0.6 + Math.sin(st.time * 2 + i) * 0.4;
      c.globalAlpha = d * tw; c.fillRect(x, y, 2.2, 2.2);
    }
    c.globalAlpha = 1;
    // Moon.
    const mx = W - 120, my = 86;
    c.fillStyle = `rgba(245,240,215,${0.35 + d * 0.65})`;
    c.beginPath(); c.arc(mx, my, 24, 0, TAU); c.fill();
    c.fillStyle = `rgba(16,20,52,${d * 0.9})`;
    c.beginPath(); c.arc(mx + 11, my - 6, 20, 0, TAU); c.fill();
  }
  if (d > 0.05) {
    for (const l of LANDMARKS) {
      if (!l.beacon || !st.lit.includes(l.id)) continue;
      const bx = (l.x - st.cam.x) * st.cam.zoom + W / 2;
      const by = (l.y - 118 - st.cam.y) * st.cam.zoom + H / 2;
      if (bx < -160 || bx > W + 160 || by < -500 || by > H + 160) continue;
      const beam = c.createLinearGradient(bx, by, bx, by - 460);
      beam.addColorStop(0, `rgba(255,214,110,${0.5 * d})`);
      beam.addColorStop(1, 'rgba(255,214,110,0)');
      c.fillStyle = beam;
      c.beginPath(); c.moveTo(bx - 13, by); c.lineTo(bx - 46, by - 460); c.lineTo(bx + 46, by - 460); c.lineTo(bx + 13, by); c.closePath(); c.fill();
      const glow = c.createRadialGradient(bx, by, 3, bx, by, 120);
      glow.addColorStop(0, `rgba(255,230,160,${0.8 * d})`); glow.addColorStop(1, 'rgba(255,230,160,0)');
      c.fillStyle = glow; c.beginPath(); c.arc(bx, by, 120, 0, TAU); c.fill();
    }
    // Lantern pool around the player.
    const px = (st.player.x - st.cam.x) * st.cam.zoom + W / 2;
    const py = (st.player.y - 10 - st.cam.y) * st.cam.zoom + H / 2;
    const pool = c.createRadialGradient(px, py, 8, px, py, 190);
    pool.addColorStop(0, `rgba(255,220,150,${0.34 * d})`); pool.addColorStop(1, 'rgba(255,220,150,0)');
    c.fillStyle = pool; c.beginPath(); c.arc(px, py, 190, 0, TAU); c.fill();
  }
  if (st.sunset > 0.02) {
    c.fillStyle = `rgba(255,130,60,${st.sunset * 0.16})`; c.fillRect(0, 0, W, H);
  }
}

function drawRain(c, st, W, H) {
  c.fillStyle = 'rgba(70,90,120,0.18)'; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(190,220,255,0.55)'; c.lineWidth = 1.8; c.lineCap = 'round';
  c.beginPath();
  for (let i = 0; i < 170; i++) {
    const x = (hash(i, 55) * (W + 200) + st.time * 260) % (W + 200) - 100;
    const y = (hash(i, 77) * H + st.time * 780) % H;
    c.moveTo(x, y); c.lineTo(x - 7, y + 19);
  }
  c.stroke();
}

function drawBirds(c, st, W, H) {
  c.strokeStyle = 'rgba(40,45,60,0.8)'; c.lineWidth = 2.6; c.lineCap = 'round';
  for (const b of st.birds) {
    const flap = Math.sin(st.time * 9 + b.seed) * 6;
    c.beginPath();
    c.moveTo(b.x - 13, b.y + flap); c.quadraticCurveTo(b.x - 4, b.y - 5, b.x, b.y);
    c.quadraticCurveTo(b.x + 4, b.y - 5, b.x + 13, b.y + flap);
    c.stroke();
  }
}

// ---------- HUD ----------
export function drawHud(c, st, W, H) {
  const p = st.player;
  panel(c, 16, 16, 252, 104);
  // Hearts.
  for (let i = 0; i < p.maxHp; i++) {
    const x = 42 + i * 34, y = 44;
    c.fillStyle = i < p.hp ? '#e5484d' : 'rgba(255,255,255,0.22)';
    c.beginPath();
    c.moveTo(x, y + 11);
    c.bezierCurveTo(x - 15, y - 2, x - 8, y - 14, x, y - 6);
    c.bezierCurveTo(x + 8, y - 14, x + 15, y - 2, x, y + 11);
    c.fill();
  }
  // Stamina.
  c.fillStyle = 'rgba(255,255,255,0.18)'; rr(c, 28, 66, 168, 11, 5); c.fill();
  c.fillStyle = p.stamina > 25 ? '#7fc95e' : '#e5a13d';
  rr(c, 28, 66, 168 * clamp(p.stamina / 100, 0, 1), 11, 5); c.fill();
  text(c, '⚡', 212, 72, 15, '#ffe9b8', 'left', 700);
  text(c, `★ ${p.shards}`, 30, 100, 19, '#ffd873', 'left', 800);
  text(c, `🌿 ${p.herbs}  (Q)`, 104, 100, 17, '#bfe6b0', 'left', 700);
  text(c, `♨ ${st.lit.length}/5`, 196, 100, 18, '#ffb37a', 'left', 800);

  // Quest tracker, top centre.
  const q = st.questText;
  c.font = '700 19px "Segoe UI", system-ui, sans-serif';
  const qw = Math.min(W - 620, c.measureText(q).width + 130);
  panel(c, W / 2 - qw / 2, 16, qw, 62, 'rgba(38,32,20,0.82)');
  text(c, '✦ QUEST', W / 2, 34, 13, '#ffd873', 'center', 800);
  text(c, q, W / 2, 58, 19, '#fff6e0', 'center', 700);

  drawMinimap(c, st, W);
  drawCompass(c, st, W);

  // Context hint, bottom centre.
  const hint = st.hint;
  if (hint) {
    c.font = '600 17px "Segoe UI", system-ui, sans-serif';
    const hw = c.measureText(hint).width + 44;
    panel(c, W / 2 - hw / 2, H - 106, hw, 40, 'rgba(24,28,38,0.72)');
    text(c, hint, W / 2, H - 85, 17, '#ffe9b8', 'center', 600);
  }
  // Controls reminder, bottom left.
  panel(c, 14, H - 42, 560, 32, 'rgba(24,28,38,0.62)');
  text(c, 'WASD move · Shift sprint · Space lantern · E talk/light · F ride · M map · P pause', 28, H - 25, 14.5, 'rgba(255,255,255,0.92)', 'left', 600);

  if (st.toast && st.toast.t > 0) {
    const a = clamp(st.toast.t, 0, 1);
    c.globalAlpha = a;
    c.font = '800 30px "Segoe UI", system-ui, sans-serif';
    const tw = c.measureText(st.toast.text).width + 64;
    panel(c, W / 2 - tw / 2, 104, tw, 56, 'rgba(38,32,20,0.88)');
    text(c, st.toast.text, W / 2, 133, 30, '#ffd873', 'center', 800);
    c.globalAlpha = 1;
  }
  if (st.dialogue) drawDialogue(c, st, W, H);
  if (st.paused) {
    c.fillStyle = 'rgba(10,12,22,0.55)'; c.fillRect(0, 0, W, H);
    text(c, 'Paused', W / 2, H / 2 - 26, 52, '#fff6e0', 'center', 800);
    text(c, 'P or Esc to keep exploring', W / 2, H / 2 + 24, 20, '#ffe9b8', 'center', 600);
  }
}

function drawCompass(c, st, W) {
  const p = st.player;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  let a = Math.atan2(p.vy, p.vx) + Math.PI / 2;
  if (Math.hypot(p.vx, p.vy) < 4) a = p.face > 0 ? Math.PI / 2 : -Math.PI / 2;
  const idx = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  const clock = st.clockText;
  panel(c, W - 252, 196, 236, 40);
  text(c, `${dirs[idx]} · ${clock} ${st.weather === 'rain' ? '🌧' : st.darkness > 0.5 ? '☾' : '☀'}`, W - 134, 217, 18, '#ffe9b8', 'center', 700);
}

function mapBase(c, x, y, w, h) {
  const sx = (wx) => x + (wx / WORLD.w) * w, sy = (wy) => y + (wy / WORLD.h) * h;
  c.save(); rr(c, x, y, w, h, 10); c.clip();
  const cols = 70, rows = 48;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const wx = (i + 0.5) / cols * WORLD.w, wy = (j + 0.5) / rows * WORLD.h;
    c.fillStyle = BIOME_COLORS[biomeAt(wx, wy)];
    c.fillRect(x + i / cols * w, y + j / rows * h, w / cols + 1, h / rows + 1);
  }
  c.strokeStyle = 'rgba(255,246,220,0.95)'; c.lineWidth = Math.max(2, w / 210); c.lineCap = 'round';
  for (const road of ROADS) {
    c.beginPath(); c.moveTo(sx(road[0][0]), sy(road[0][1]));
    for (let i = 1; i < road.length; i++) c.lineTo(sx(road[i][0]), sy(road[i][1]));
    c.stroke();
  }
  c.restore();
  return { sx, sy };
}

function drawMinimap(c, st, W) {
  const w = 236, h = 160, x = W - w - 16, y = 16;
  panel(c, x - 6, y - 6, w + 12, h + 12, 'rgba(24,28,38,0.82)');
  const { sx, sy } = mapBase(c, x, y, w, h);
  // Gold route to the objective.
  if (st.objective) {
    c.strokeStyle = '#ffd873'; c.lineWidth = 2.6; c.setLineDash([6, 5]);
    c.beginPath(); c.moveTo(sx(st.player.x), sy(st.player.y)); c.lineTo(sx(st.objective.x), sy(st.objective.y)); c.stroke();
    c.setLineDash([]);
    const pulse = 6 + Math.sin(st.time * 4.4) * 2.4;
    c.strokeStyle = '#ffd873'; c.lineWidth = 2.6;
    c.beginPath(); c.arc(sx(st.objective.x), sy(st.objective.y), pulse + 4, 0, TAU); c.stroke();
    text(c, '★', sx(st.objective.x), sy(st.objective.y), 17, '#ffd873', 'center', 800);
  }
  for (const l of LANDMARKS) {
    const lit = st.lit.includes(l.id);
    c.fillStyle = l.beacon ? (lit ? '#ffd873' : '#5d6b7a') : '#ffffff';
    c.beginPath(); c.arc(sx(l.x), sy(l.y), l.beacon ? 4.6 : 3.6, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 1.2; c.stroke();
  }
  // Player arrow.
  const px = sx(st.player.x), py = sy(st.player.y);
  const a = Math.atan2(st.player.vy, st.player.vx);
  c.save(); c.translate(px, py); c.rotate(Math.hypot(st.player.vx, st.player.vy) > 4 ? a : (st.player.face > 0 ? 0 : Math.PI));
  c.fillStyle = '#ffffff'; c.strokeStyle = '#2e7d8c'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(9, 0); c.lineTo(-6, -6); c.lineTo(-3, 0); c.lineTo(-6, 6); c.closePath(); c.fill(); c.stroke();
  c.restore();
  text(c, 'M · ATLAS', x + w - 4, y + h - 10, 12.5, 'rgba(255,255,255,0.92)', 'right', 800);
}

export function drawFullMap(c, st, W, H) {
  c.fillStyle = 'rgba(12,14,24,0.72)'; c.fillRect(0, 0, W, H);
  const w = Math.min(980, W - 120, (H - 196) * (WORLD.w / WORLD.h)), h = w * (WORLD.h / WORLD.w);
  const x = (W - w) / 2, y = (H - h) / 2 - 16;
  // Parchment.
  c.save(); c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 30;
  rr(c, x - 26, y - 58, w + 52, h + 128, 18); c.fillStyle = '#efe0bd'; c.fill(); c.restore();
  c.strokeStyle = '#a87c4f'; c.lineWidth = 3; rr(c, x - 26, y - 58, w + 52, h + 128, 18); c.stroke();
  text(c, '✦  THE GLASSWAKE ATLAS  ✦', W / 2, y - 30, 30, '#5d4028', 'center', 800);
  const { sx, sy } = mapBase(c, x, y, w, h);
  c.strokeStyle = '#a87c4f'; c.lineWidth = 2.5; rr(c, x, y, w, h, 10); c.stroke();
  // Region names.
  const regions = [
    ['Frostfields', 3750, 330], ['Ashen Hollow', 560, 950], ['Pinewood', 800, 1850],
    ['Sunspill Dunes', 4950, 1450], ['Ember Meadow', 2450, 2500], ['Glasswake Lake', 4200, 3220],
    ['The Salty Deep', 2700, 3660],
  ];
  for (const [name, wx, wy] of regions)
    text(c, name, sx(wx), sy(wy), 19, 'rgba(70,50,30,0.75)', 'center', 700);
  if (st.objective) {
    c.strokeStyle = '#c98a2d'; c.lineWidth = 4; c.setLineDash([11, 8]);
    c.beginPath(); c.moveTo(sx(st.player.x), sy(st.player.y)); c.lineTo(sx(st.objective.x), sy(st.objective.y)); c.stroke();
    c.setLineDash([]);
  }
  for (const l of LANDMARKS) {
    const lit = st.lit.includes(l.id);
    const lx = sx(l.x), ly = sy(l.y);
    c.fillStyle = l.beacon ? (lit ? '#f7c948' : '#7d7468') : '#fff6e0';
    c.beginPath(); c.arc(lx, ly, 13, 0, TAU); c.fill();
    c.strokeStyle = '#5d4028'; c.lineWidth = 2.4; c.stroke();
    text(c, l.icon, lx, ly + 1, 16, '#5d4028', 'center', 800);
    const label = l.name + (l.beacon ? (lit ? ' ✓' : '') : '');
    c.font = '700 17px "Segoe UI", system-ui, sans-serif';
    const tw = c.measureText(label).width;
    c.fillStyle = 'rgba(239,224,189,0.88)'; rr(c, lx - tw / 2 - 7, ly - 42, tw + 14, 25, 7); c.fill();
    text(c, label, lx, ly - 29, 17, '#4a3826', 'center', 700);
  }
  // You are here.
  const px = sx(st.player.x), py = sy(st.player.y);
  c.fillStyle = '#2e7d8c'; c.beginPath(); c.arc(px, py, 9, 0, TAU); c.fill();
  c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.stroke();
  text(c, 'YOU', px, py - 24, 15, '#2e7d8c', 'center', 800);
  // Legend / quest ledger.
  const ly = y + h + 34;
  text(c, `♨ Beacons ${st.lit.length}/5    ★ Shards ${st.player.shards}    ⌂ Found ${st.visited.size}/${LANDMARKS.length}    — — gold route to your task`, W / 2, ly, 16.5, '#5d4028', 'center', 700);
  text(c, 'M or Esc to close the atlas', W / 2, ly + 30, 15.5, 'rgba(93,64,40,0.8)', 'center', 600);
}

function drawDialogue(c, st, W, H) {
  const d = st.dialogue;
  const w = Math.min(760, W - 140), x = (W - w) / 2, y = H - 168;
  panel(c, x, y, w, 104, 'rgba(28,26,34,0.92)');
  // Portrait disc.
  c.fillStyle = d.npc.color; c.beginPath(); c.arc(x + 52, y + 52, 34, 0, TAU); c.fill();
  c.fillStyle = '#f2c79b'; c.beginPath(); c.arc(x + 52, y + 46, 17, 0, TAU); c.fill();
  c.fillStyle = d.npc.color; c.beginPath(); c.arc(x + 52, y + 40, 20, Math.PI * 0.95, Math.PI * 2.05); c.fill();
  c.fillStyle = '#3a2c20';
  c.beginPath(); c.arc(x + 46, y + 47, 2.4, 0, TAU); c.arc(x + 58, y + 47, 2.4, 0, TAU); c.fill();
  text(c, d.npc.name, x + 104, y + 28, 19, '#ffd873', 'left', 800);
  text(c, d.npc.lines[d.line], x + 104, y + 60, 20, '#fff6e0', 'left', 600);
  text(c, d.line < d.npc.lines.length - 1 ? 'E ▸' : 'E · close', x + w - 24, y + 84, 15, 'rgba(255,233,184,0.85)', 'right', 700);
}

export function drawWin(c, st, W, H) {
  c.fillStyle = 'rgba(14,16,30,0.62)'; c.fillRect(0, 0, W, H);
  // Confetti stars.
  for (let i = 0; i < 90; i++) {
    const x = hash(i, 301) * W;
    const y = ((hash(i, 401) * H + st.time * (36 + hash(i, 501) * 60)) % (H + 30)) - 15;
    c.fillStyle = ['#ffd873', '#e56b8a', '#7fc95e', '#9fd8ef'][i % 4];
    c.save(); c.translate(x, y); c.rotate(st.time * 2 + i);
    c.fillRect(-4, -4, 8, 8); c.restore();
  }
  const w = 680, h = 430, x = (W - w) / 2, y = (H - h) / 2;
  panel(c, x, y, w, h, 'rgba(30,28,40,0.94)');
  text(c, '★', W / 2, y + 62, 54, '#ffd873', 'center', 800);
  text(c, 'THE ATLAS SHINES AGAIN', W / 2, y + 122, 40, '#fff6e0', 'center', 800);
  text(c, 'Every beacon burns. Every road is written. Port Lumen feasts tonight.', W / 2, y + 164, 19, '#ffe9b8', 'center', 600);
  const mins = Math.floor(st.elapsed / 60), secs = Math.floor(st.elapsed % 60);
  const rows = [
    ['♨ Beacons lit', `${st.lit.length} / 5`],
    ['★ Star shards gathered', `${st.player.shards}`],
    ['⌂ Landmarks discovered', `${st.visited.size} / ${LANDMARKS.length}`],
    ['♟ Ash sprites scattered', `${st.kills}`],
    ['◷ Journey time', `${mins}m ${String(secs).padStart(2, '0')}s`],
  ];
  rows.forEach(([k, v], i) => {
    text(c, k, x + 120, y + 214 + i * 36, 20, '#d8e2ee', 'left', 600);
    text(c, v, x + w - 120, y + 214 + i * 36, 20, '#ffd873', 'right', 800);
  });
  text(c, 'Enter · keep exploring the open world        R · new journey', W / 2, y + h - 32, 17, 'rgba(255,233,184,0.9)', 'center', 700);
}
