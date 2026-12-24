/**
 * Resolve effective reduced-motion preference:
 * - An explicit in-game choice always takes precedence over the OS setting.
 * - Otherwise, respect the system `prefers-reduced-motion: reduce` setting.
 * - Never mutates persisted player settings.
 */
export function resolveEffectiveReducedMotion({ hasExplicit = false, savedValue = false, matchMediaFn = null } = {}) {
  if (hasExplicit) return Boolean(savedValue);
  const mm = matchMediaFn ?? (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? (q) => window.matchMedia(q)
    : null);
  if (typeof mm === 'function') {
    try {
      return Boolean(mm('(prefers-reduced-motion: reduce)')?.matches);
    } catch {
      return false;
    }
  }
  return false;
}
