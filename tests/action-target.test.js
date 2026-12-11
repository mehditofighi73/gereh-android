import test from 'node:test';
import assert from 'node:assert/strict';
import { actionTrigger } from '../src/ui/action-target.js';

const button = { nodeType: 1, id: 'btn' };
const withClosest = (match) => ({ nodeType: 1, closest: (sel) => (sel === '[data-action]' ? match : null) });

test('a click on an element finds its action button', () => {
  assert.equal(actionTrigger({ target: withClosest(button) }), button);
});

test('a click whose target is a text node still finds the button through its parent', () => {
  const textNode = { nodeType: 3, parentElement: withClosest(button) };
  assert.equal(actionTrigger({ target: textNode }), button);
});

test('targets that are not inside an action button are ignored without throwing', () => {
  assert.equal(actionTrigger({ target: withClosest(null) }), null);
  assert.equal(actionTrigger({ target: { nodeType: 3, parentElement: null } }), null);
  assert.equal(actionTrigger({ target: { nodeType: 9 } }), null);
  assert.equal(actionTrigger({ target: null }), null);
  assert.equal(actionTrigger(undefined), null);
});
