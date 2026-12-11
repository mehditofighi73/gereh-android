/**
 * Resolve the `[data-action]` element a click belongs to.
 *
 * Some WebViews deliver clicks whose target is not an Element (for example a
 * text node); calling `.closest()` on it would throw and silently disable every
 * delegated button. Walk up to the nearest Element first.
 */
export function actionTrigger(event) {
  const target = event?.target;
  if (!target) return null;
  const origin = target.nodeType === 1 ? target : target.parentElement || null;
  return origin?.closest?.('[data-action]') || null;
}
