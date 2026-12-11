// Small WebAudio synth: an oud-like pluck for placing tiles, a chime for a
// closed line and a short phrase when the board is finished.

const SCALE = [0, 1, 4, 5, 7, 8, 11]; // hijaz-flavoured semitone offsets
const ROOT = 220; // A3

// Web Audio throws when a parameter gets NaN or Infinity. Android WebView can
// produce such numbers (for example from a missing scale step), so every value
// is checked before it reaches an AudioParam.
function finite(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

export function createAudio(store) {
  let ctx = null;
  let master = null;

  function ensure() {
    try {
      if (ctx) return ctx;
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 0.32;
      master.connect(ctx.destination);
      return ctx;
    } catch {
      ctx = null;
      master = null;
      return null;
    }
  }

  function enabled() {
    return store.getSetting('sound', true);
  }

  function resume() {
    try {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume().catch(() => {});
    } catch {
      // Sound is optional; gameplay must never depend on it.
    }
  }

  function pluck(freq, when, dur, gain, type = 'triangle') {
    const c = ensure();
    if (!c) return;
    const f = Math.min(12000, Math.max(20, finite(freq, ROOT)));
    const start = Math.max(0, finite(when, c.currentTime + 0.001));
    const length = Math.min(4, Math.max(0.02, finite(dur, 0.25)));
    const level = Math.min(1, Math.max(0.0001, finite(gain, 0.4)));
    try {
      const osc = c.createOscillator();
      const osc2 = c.createOscillator();
      const g = c.createGain();
      const g2 = c.createGain();
      const filter = c.createBiquadFilter();

      osc.type = type;
      osc.frequency.value = f;
      osc2.type = 'sawtooth';
      osc2.frequency.value = Math.min(12000, f * 2.01);
      g2.gain.value = 0.22;

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(4200, start);
      filter.frequency.exponentialRampToValueAtTime(700, start + length);

      osc.connect(g);
      osc2.connect(g2);
      g2.connect(g);
      g.connect(filter);
      filter.connect(master);

      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(level, start + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, start + length);

      osc.start(start);
      osc2.start(start);
      osc.stop(start + length + 0.02);
      osc2.stop(start + length + 0.02);
    } catch {
      // A failed note must not break the board.
    }
  }

  function note(index, when, dur, gain) {
    // Negative or non-finite steps used to give NaN and crash the Web Audio
    // parameter setter. Wrap the step into the scale instead.
    const step = Number.isFinite(index) ? Math.round(index) : 0;
    const octave = Math.floor(step / SCALE.length);
    const semis = SCALE[((step % SCALE.length) + SCALE.length) % SCALE.length] + 12 * octave;
    const freq = ROOT * Math.pow(2, semis / 12);
    pluck(freq, when, dur, gain);
  }

  function safe(fn) {
    return (...args) => {
      try {
        if (!enabled()) return;
        const c = ensure();
        if (!c) return;
        fn(c, ...args);
      } catch {
        // Never let audio errors reach the UI.
      }
    };
  }

  return {
    resume,
    place: safe((c, colorIndex = 0) => {
      note(colorIndex + 2, c.currentTime + 0.001, 0.26, 0.5);
    }),
    close: safe((c) => {
      note(0, c.currentTime + 0.001, 0.4, 0.45);
      note(4, c.currentTime + 0.12, 0.45, 0.4);
    }),
    win: safe((c) => {
      [0, 2, 4, 5, 7].forEach((n, i) => note(n, c.currentTime + i * 0.11, 0.7, 0.42));
    }),
    undo: safe((c) => {
      note(-2, c.currentTime + 0.001, 0.22, 0.32);
    }),
    error: safe((c) => {
      pluck(ROOT * 0.5, c.currentTime + 0.001, 0.16, 0.22, 'sine');
    }),
  };
}
