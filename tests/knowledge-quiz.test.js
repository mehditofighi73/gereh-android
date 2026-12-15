import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_QUESTIONS,
  getKnowledgeCategoryProgress,
  pickKnowledgeQuestion,
} from '../src/core/knowledge-quiz.js';

test('the offline bank contains ten categories with thirty valid questions each', () => {
  assert.equal(KNOWLEDGE_CATEGORIES.length, 10);
  assert.equal(KNOWLEDGE_QUESTIONS.length, 300);
  for (const category of KNOWLEDGE_CATEGORIES) {
    const questions = KNOWLEDGE_QUESTIONS.filter((question) => question.categoryId === category.id);
    assert.equal(questions.length, 30);
    for (const question of questions) {
      assert.equal(question.options.length, 4);
      assert.ok(question.correctIndex >= 0 && question.correctIndex < 4);
      assert.ok(question.question.length > 0);
    }
  }
  assert.equal(new Set(KNOWLEDGE_QUESTIONS.map((question) => question.id)).size, 300);
});

test('question selection excludes every previously displayed question', () => {
  const seen = KNOWLEDGE_QUESTIONS.filter((question) => question.categoryId === 'geography').map((question) => question.id);
  assert.equal(getKnowledgeCategoryProgress('geography', seen).remaining, 0);
  assert.equal(pickKnowledgeQuestion('geography', seen), null);
  const picked = pickKnowledgeQuestion('history', seen, () => 0);
  assert.equal(picked.categoryId, 'history');
  assert.equal(seen.includes(picked.id), false);
  assert.equal(picked.options.length, 4);
  assert.equal(picked.options[picked.correctIndex], KNOWLEDGE_QUESTIONS.find((question) => question.id === picked.id).options[KNOWLEDGE_QUESTIONS.find((question) => question.id === picked.id).correctIndex]);
});

test('category progress counts only seen IDs belonging to that category', () => {
  const progress = getKnowledgeCategoryProgress('sports', ['sports-001', 'sports-002', 'geography-001']);
  assert.deepEqual(progress, { used: 2, total: 30, remaining: 28, complete: false });
});
