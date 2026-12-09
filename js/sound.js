// Short, gentle theme sounds synthesized with Web Audio (no audio files, no network).
// Only ever played for positive moments; wrong answers are silent.

let ctx = null;
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const VOLUME = 0.12;

function tone(ac, { freq, start = 0, dur = 0.2, type = 'sine', vol = VOLUME, slideTo }) {
  const t0 = ac.currentTime + start;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(ac, { start = 0, dur = 0.3, vol = VOLUME, filterFrom = 800, filterTo = 3000, type = 'bandpass' }) {
  const t0 = ac.currentTime + start;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(filterFrom, t0);
  filter.frequency.exponentialRampToValueAtTime(filterTo, t0 + dur);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.3);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.05);
}

const SOUNDS = {
  chime(ac) {
    tone(ac, { freq: 784, dur: 0.25 });
    tone(ac, { freq: 1175, start: 0.09, dur: 0.35 });
  },
  sparkle(ac) {
    [1568, 1976, 2349, 3136].forEach((f, i) => tone(ac, { freq: f, start: i * 0.06, dur: 0.18, type: 'triangle', vol: VOLUME * 0.7 }));
  },
  swish(ac) {
    noise(ac, { dur: 0.35, filterFrom: 600, filterTo: 4000, vol: VOLUME * 1.2 });
  },
  arpeggio(ac) {
    [523, 659, 784, 1047].forEach((f, i) => tone(ac, { freq: f, start: i * 0.07, dur: 0.2, type: 'triangle' }));
  },
  bubbles(ac) {
    [0, 0.08, 0.17].forEach((s, i) => tone(ac, { freq: 300 + i * 120, slideTo: 900 + i * 200, start: s, dur: 0.1 }));
  },
  propeller(ac) {
    // A short engine "brrrm": low sawtooth with a fast tremolo, swelling then fading.
    const t0 = ac.currentTime;
    const dur = 0.7;
    const osc = ac.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(70, t0);
    osc.frequency.linearRampToValueAtTime(110, t0 + dur);
    const lfo = ac.createOscillator();
    lfo.frequency.setValueAtTime(18, t0);
    lfo.frequency.linearRampToValueAtTime(32, t0 + dur);
    const lfoGain = ac.createGain();
    lfoGain.gain.value = 0.5;
    const tremolo = ac.createGain();
    tremolo.gain.value = 0.5;
    lfo.connect(lfoGain).connect(tremolo.gain);
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(VOLUME * 1.3, t0 + 0.2);
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(tremolo).connect(filter).connect(out).connect(ac.destination);
    osc.start(t0); lfo.start(t0);
    osc.stop(t0 + dur + 0.05); lfo.stop(t0 + dur + 0.05);
  },
};

/** A bigger fanfare for passing a set. */
function fanfare(ac) {
  [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(ac, { freq: f, start: i * 0.11, dur: 0.22, type: 'triangle' }));
}

const fileCache = new Map();
function playFile(url) {
  let el = fileCache.get(url);
  if (!el) {
    el = new Audio(url);
    el.volume = 0.6;
    fileCache.set(url, el);
  }
  el.currentTime = 0;
  el.play().catch(() => {});
}

/**
 * Play the theme's correct-answer sound. theme.soundFile (a teacher-supplied
 * file) wins over the built-in synth sound.
 */
export function playCheer(theme, { big = false } = {}) {
  try {
    if (theme?.soundUrl && !big) return playFile(theme.soundUrl);
    const ac = audio();
    if (!ac) return;
    if (big) return fanfare(ac);
    (SOUNDS[theme?.sound] ?? SOUNDS.chime)(ac);
  } catch {
    // Sound is a nice-to-have; never let it break the round.
  }
}
