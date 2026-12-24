import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKSHOP_PRESETS,
  WORKSHOP_STAGES,
  stateToWorkshopBlueprint,
  starterWorkshopBlueprint,
  renderWorkshopCanvas,
  normalizeWorkshopState,
} from '../src/core/workshop.js';

function createMockCanvas() {
  const ops = [];
  const gradient = { addColorStop() {} };
  const ctx = {
    save() { ops.push('save'); },
    restore() { ops.push('restore'); },
    setTransform() {},
    createRadialGradient: () => gradient,
    fillRect() { ops.push('fillRect'); },
    strokeRect() { ops.push('strokeRect'); },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() { ops.push('stroke'); },
    fill() { ops.push('fill'); },
    translate() {},
    rotate() {},
    scale() {},
    setLineDash() {},
  };
  return {
    width: 400,
    height: 400,
    getContext: () => ctx,
    ops,
  };
}

test('workshop presets and stages cover all 4 architectural progression stages', () => {
  assert.equal(WORKSHOP_PRESETS.length, 4);
  assert.equal(WORKSHOP_STAGES.length, 4);
  const starter = starterWorkshopBlueprint();
  assert.ok(starter.strands.length >= 2);
});

test('stateToWorkshopBlueprint converts board cell indices into normalized coordinates', () => {
  const bp = stateToWorkshopBlueprint({
    w: 4,
    h: 4,
    strands: [[0, 1, 5], [15, 14]],
  }, { title: 'Test Pattern', preset: 'girih', folds: 6 });
  assert.equal(bp.preset, 'girih');
  assert.equal(bp.folds, 6);
  assert.equal(bp.strands.length, 2);
  assert.deepEqual(bp.strands[0][0], [0.125, 0.125]);
  assert.equal(stateToWorkshopBlueprint({ w: 4, h: 4, strands: [[0]] }), null);
});

test('renderWorkshopCanvas renders all 4 stages cleanly without DOM errors', () => {
  const bp = starterWorkshopBlueprint();
  for (const stage of [0, 1, 2, 3]) {
    const mock = createMockCanvas();
    renderWorkshopCanvas(mock, bp, { size: 320, stage, preset: 'shamsa', folds: 8, showGuides: true });
    assert.ok(mock.ops.includes('fillRect'));
    assert.ok(mock.ops.includes('stroke'));
  }
});

test('normalizeWorkshopState enforces strict backup validation', () => {
  const ok = normalizeWorkshopState({
    items: [{ id: 'ws-one', title: 'My Art', w: 4, h: 4, preset: 'shamsa', palette: 'gold', folds: 8, createdAt: '2026-12-01', strands: [[[0.1, 0.1], [0.9, 0.9]]] }],
  }, true);
  assert.equal(ok.items.length, 1);
  assert.equal(normalizeWorkshopState({ items: [{ id: 'bad!' }] }, true), null);
  assert.equal(normalizeWorkshopState('invalid', true), null);
  assert.deepEqual(normalizeWorkshopState('invalid', false), { items: [] });
});
