// Small WebAudio synth: an oud-like pluck for placing tiles, a chime for a
// closed line and a short phrase when the board is finished.

const SCALE = [0, 1, 4, 5, 7, 8, 11]; // hijaz-flavoured semitone offsets
const ROOT = 220; // A3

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

  function resume() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume();
  }

  function pluck(freq, when, dur, gain, type = 'triangle') {
    const c = ensure();
    if (!c) return;
    const osc = c.createOscillator();
    const osc2 = c.createOscillator();
    const g = c.createGain();
    const g2 = c.createGain();
    const filter = c.createBiquadFilter();

    osc.type = type;
    osc.frequency.value = freq;
    osc2.type = 'sawtooth';
    osc2.frequency.value = freq * 2.01;
    g2.gain.value = 0.22;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4200, when);
    filter.frequency.exponentialRampToValueAtTime(700, when + dur);

    osc.connect(g);
    osc2.connect(g2);
    g2.connect(g);
    g.connect(filter);
    filter.connect(master);

    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    osc.start(when);
    osc2.start(when);
    osc.stop(when + dur + 0.02);
    osc2.stop(when + dur + 0.02);
  }

  function note(index, when, dur, gain) {
    const semis = SCALE[index % SCALE.length] + 12 * Math.floor(index / SCALE.length);
    pluck(ROOT * Math.pow(2, semis / 12), when, dur, gain);
  }

  return {
    resume,
    place(colorIndex = 0) {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      note(colorIndex + 2, c.currentTime + 0.001, 0.26, 0.5);
    },
    close() {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      note(0, c.currentTime + 0.001, 0.4, 0.45);
      note(4, c.currentTime + 0.12, 0.45, 0.4);
    },
    win() {
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      [0, 2, 4, 5, 7].forEach((n, i) => note(n, c.currentTime + i * 0.11, 0.7, 0.42));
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
  };
}
