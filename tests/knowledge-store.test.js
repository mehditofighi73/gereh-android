import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

test('displayed knowledge questions stay consumed after relaunch', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  assert.equal(store.markKnowledgeQuestionSeen('geography-001'), true);
  assert.equal(store.markKnowledgeQuestionSeen('geography-001'), false);
  const reopened = createStore(storage);
  assert.deepEqual(reopened.knowledgeQuizSeenIds(), ['geography-001']);
  assert.equal(reopened.markKnowledgeQuestionSeen('geography-001'), false);
});

test('consumed questions survive export and schema-1 backup import', () => {
  const store = createStore(memoryStorage());
  store.markKnowledgeQuestionSeen('history-001');
  store.markKnowledgeQuestionSeen('history-002');
  const backup = store.exportData();
  const restored = createStore(memoryStorage());
  assert.equal(restored.importData(backup), true);
  assert.deepEqual(restored.knowledgeQuizSeenIds(), ['history-001', 'history-002']);
});

test('legacy backups remain valid and malformed knowledge progress is rejected', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.importData({ schema: 1, settings: {}, progress: { levels: {}, daily: {} } }), true);
  const invalid = {
    schema: 1,
    settings: {},
    progress: { levels: {}, daily: {}, knowledgeQuiz: { seen: ['bad id'] } },
  };
  assert.equal(store.importData(invalid), false);
});
