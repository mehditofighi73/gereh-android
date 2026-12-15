import BANK from '../data/knowledge-questions.json' with { type: 'json' };

export const KNOWLEDGE_CATEGORIES = Object.freeze(BANK.categories.map((category) => Object.freeze({ ...category })));
export const KNOWLEDGE_QUESTIONS = Object.freeze(BANK.questions.map((question) => Object.freeze({ ...question, options: Object.freeze([...question.options]) })));

export function getKnowledgeCategoryProgress(categoryId, seenIds) {
  const seen = seenIds instanceof Set ? seenIds : new Set(seenIds || []);
  const total = KNOWLEDGE_QUESTIONS.filter((question) => question.categoryId === categoryId).length;
  const used = KNOWLEDGE_QUESTIONS.filter((question) => question.categoryId === categoryId && seen.has(question.id)).length;
  return { used, total, remaining: Math.max(0, total - used), complete: total > 0 && used >= total };
}

export function pickKnowledgeQuestion(categoryId, seenIds = [], random = Math.random) {
  const seen = seenIds instanceof Set ? seenIds : new Set(seenIds || []);
  const candidates = KNOWLEDGE_QUESTIONS.filter((question) => question.categoryId === categoryId && !seen.has(question.id));
  if (!candidates.length) return null;

  const selected = candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
  const order = [0, 1, 2, 3];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    ...selected,
    options: order.map((index) => selected.options[index]),
    correctIndex: order.indexOf(selected.correctIndex),
  };
}
