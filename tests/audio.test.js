import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudio } from '../src/audio.js';

test('audio.undo emits a finite positive frequency instead of NaN', () => {
  const prevWindow = globalThis.window;
  const startedFrequencies = [];

  class FakeAudioContext {
    constructor() {
      this.currentTime = 0;
      this.state = 'running';
      this.destination = {};
    }
    resume() {}
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    }
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    }
    createOscillator() {
      const osc = {
        type: 'triangle',
        frequency: { value: 0 },
        connect() {},
        start() {
          startedFrequencies.push(this.frequency.value);
        },
        stop() {},
      };
      return osc;
    }
  }

  globalThis.window = { AudioContext: FakeAudioContext };
  try {
    const audio = createAudio({ getSetting: () => true });
    audio.undo();
    assert.ok(startedFrequencies.length > 0);
    for (const freq of startedFrequencies) {
      assert.ok(Number.isFinite(freq) && freq > 0, `expected finite positive frequency, got ${freq}`);
    }
  } finally {
    globalThis.window = prevWindow;
  }
});
