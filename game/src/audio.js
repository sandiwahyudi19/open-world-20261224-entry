// Tiny WebAudio synth: no files, no network. Wind, birds, chimes, thumps.
let ctx = null, master = null, muted = false, windGain = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    // Looping filtered noise = sea wind.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 420;
    windGain = ctx.createGain(); windGain.gain.value = 0.05;
    src.connect(filt).connect(windGain).connect(master); src.start();
  } catch { ctx = null; }
}

export function setWind(level) { if (windGain) windGain.gain.value = 0.03 + level * 0.08; }
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; }

function tone(freq, dur, type = 'sine', vol = 0.16, slide = 0, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}

export const sfx = {
  pickup() { tone(880, 0.12, 'sine', 0.14); tone(1318, 0.18, 'sine', 0.12, 0, 0.07); },
  herb() { tone(523, 0.14, 'triangle', 0.14); tone(784, 0.2, 'triangle', 0.12, 0, 0.09); },
  swing() { tone(300, 0.14, 'sawtooth', 0.05, -180); },
  hit() { tone(160, 0.18, 'square', 0.12, -80); },
  hurt() { tone(220, 0.25, 'square', 0.14, -120); },
  beacon() { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, 'triangle', 0.16, 0, i * 0.13)); },
  talk() { tone(660, 0.08, 'triangle', 0.1); },
  cart() { tone(196, 0.2, 'triangle', 0.12, 60); },
  splash() { tone(420, 0.22, 'sine', 0.1, -260); },
  bird() { const f = 1800 + Math.random() * 900; tone(f, 0.09, 'sine', 0.045, 500); tone(f * 1.2, 0.08, 'sine', 0.04, -300, 0.12); },
  win() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, 0.55, 'triangle', 0.17, 0, i * 0.16)); },
  chest() { tone(587, 0.15, 'triangle', 0.14); tone(880, 0.15, 'triangle', 0.14, 0, 0.1); tone(1174, 0.3, 'triangle', 0.14, 0, 0.2); },
};
