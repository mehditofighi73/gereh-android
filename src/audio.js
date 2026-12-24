// Small WebAudio synth with three traditional Persian voices:
// Oud (warm pluck), Santur (bright hammered dulcimer), and Chime (airy bell).

const SCALE = [0, 1, 4, 5, 7, 8, 11]; // hijaz-flavoured semitone offsets
const ROOT = 220; // A3

const VOICES = {
  oud: { type: 'triangle', harmonic: 'sawtooth', ratio: 2.01, mix: 0.22, cutoff: 4200, endCutoff: 700, attack: 0.006, decay: 1 },
  santur: { type: 'triangle', harmonic: 'sine', ratio: 3.0, mix: 0.32, cutoff: 5800, endCutoff: 1400, attack: 0.002, decay: 1.35 },
  chime: { type: 'sine', harmonic: 'sine', ratio: 2.5, mix: 0.28, cutoff: 5000, endCutoff: 2400, attack: 0.004, decay: 1.6 },
};

export function createAudio(store) {
  let ctx = null;
  let master = null;

  function ensure() {
    if (ctx) return ctx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
    return ctx;
  }

  function enabled() {
    return store.getSetting('sound', true);
  }

  function voice() {
    const style = store.getSetting('soundStyle', 'oud');
    return VOICES[style] || VOICES.oud;
  }

  function resume() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume();
  }

  function pluck(freq, when, dur, gain, typeOverride = null) {
    const c = ensure();
    if (!c) return;
    const v = voice();
    const osc = c.createOscillator();
    const osc2 = c.createOscillator();
    const g = c.createGain();
    const g2 = c.createGain();
    const filter = c.createBiquadFilter();

    osc.type = typeOverride || v.type;
    osc.frequency.value = freq;
    osc2.type = typeOverride ? 'sine' : v.harmonic;
    osc2.frequency.value = freq * v.ratio;
    g2.gain.value = typeOverride ? 0.06 : v.mix;

    const length = dur * (typeOverride ? 1 : v.decay);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(v.cutoff, when);
    filter.frequency.exponentialRampToValueAtTime(v.endCutoff, when + length);

    osc.connect(g);
    osc2.connect(g2);
    g2.connect(g);
    g.connect(filter);
    filter.connect(master);

    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + v.attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + length);

    osc.start(when);
    osc2.start(when);
    osc.stop(when + length + 0.02);
    osc2.stop(when + length + 0.02);
  }

  function note(index, when, dur, gain) {
    const len = SCALE.length;
    const mod = ((index % len) + len) % len;
    const semis = SCALE[mod] + 12 * Math.floor(index / len);
    pluck(ROOT * Math.pow(2, semis / 12), when, dur, gain);
  }

  return {
    resume,
    tap() {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      pluck(ROOT * 1.5, c.currentTime + 0.001, 0.08, 0.14, 'sine');
    },
    place(colorIndex = 0) {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      note(colorIndex + 2, c.currentTime + 0.001, 0.24, 0.45);
    },
    close(combo = 0) {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      const base = Math.max(0, Math.min(7, Math.floor(combo)));
      note(base, c.currentTime + 0.001, 0.42, 0.46);
      note(base + 4, c.currentTime + 0.09, 0.5, 0.4);
    },
    win() {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      [0, 2, 4, 5, 7, 9, 11].forEach((n, i) => note(n, c.currentTime + i * 0.095, 0.72, 0.4));
    },
    undo() {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      note(-2, c.currentTime + 0.001, 0.22, 0.32);
    },
    error() {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      pluck(ROOT * 0.5, c.currentTime + 0.001, 0.16, 0.22, 'sine');
    },
    weave(rNorm = 0.5) {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      const clamped = Math.max(0, Math.min(1, rNorm));
      const idx = Math.round(clamped * 10);
      note(idx, c.currentTime + 0.001, 0.34, 0.16);
    },
    select() {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      pluck(ROOT * 1.12, c.currentTime + 0.001, 0.09, 0.16, 'sine');
    },
    achievement() {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      [0, 4, 7, 9].forEach((n, i) => note(n, c.currentTime + i * 0.08, 0.65, 0.34));
    },
    hardWin() {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      [0, 2, 4, 7, 9, 11, 14].forEach((n, i) => note(n, c.currentTime + i * 0.09, 0.88, 0.42));
      note(-7, c.currentTime + 0.01, 1.1, 0.28);
    },
    pieceUnlock() {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      [4, 7, 11].forEach((n, i) => note(n, c.currentTime + i * 0.07, 0.58, 0.28));
    },
  };
}
