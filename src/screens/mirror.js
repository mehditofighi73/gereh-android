/**
 * Mirror Symmetry screen helpers and renderer.
 * Reads localized variant labels directly from i18n keys (`mirror.variant.<id>`
 * and `mirror.variant.<id>.sub`) instead of nonexistent metadata properties.
 */
export function mirrorVariantTitleKey(variantId) {
  return `mirror.variant.${variantId}`;
}

export function mirrorVariantBlurbKey(variantId) {
  return `mirror.variant.${variantId}.sub`;
}

export function renderMirrorLevelsScreen({
  variantId,
  variants,
  levels,
  el,
  t,
  num,
  escapeHtml,
  isMirrorDone,
  mirrorResult,
  onSelectVariant,
  onStartLevel,
}) {
  const activeVariantId = variants.some((v) => v.id === variantId) ? variantId : variants[0]?.id;
  const tabs = el('mirror-tabs');
  if (!tabs) return activeVariantId;

  tabs.innerHTML = '';
  variants.forEach((variant) => {
    const list = levels.filter((def) => def.symmetry?.variant === variant.id);
    const doneCount = list.filter((def) => isMirrorDone(def.id)).length;
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.role = 'tab';
    chip.className = 'chip' + (variant.id === activeVariantId ? ' is-active' : '');
    chip.setAttribute('aria-selected', String(variant.id === activeVariantId));
    chip.innerHTML = `<span>${escapeHtml(t(mirrorVariantTitleKey(variant.id)))}</span><span class="chip__count">${num(doneCount)}/${num(list.length)}</span>`;
    chip.addEventListener('click', () => onSelectVariant(variant.id));
    tabs.appendChild(chip);
  });

  const activeVariant = variants.find((v) => v.id === activeVariantId) || variants[0];
  const noteEl = el('mirror-note');
  if (noteEl && activeVariant) {
    noteEl.textContent = t(mirrorVariantBlurbKey(activeVariant.id));
  }

  const activeList = levels.filter((def) => def.symmetry?.variant === activeVariantId);
  const activeDone = activeList.filter((def) => isMirrorDone(def.id)).length;
  const activeStars = activeList.reduce((sum, def) => sum + (mirrorResult(def.id)?.stars || 0), 0);
  const statsEl = el('mirror-stats');
  if (statsEl) {
    statsEl.innerHTML = `<span>${t('mirror.progress', { done: num(activeDone), total: num(activeList.length) })}</span><span class="stat-sep" aria-hidden="true">·</span><span>${num(activeStars)} / ${num(activeList.length * 3)} ★</span>`;
  }
  const fillEl = el('mirror-progress-fill');
  if (fillEl) {
    const ratio = activeList.length ? activeDone / activeList.length : 0;
    fillEl.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
  }

  const grid = el('mirror-grid');
  if (!grid) return activeVariantId;
  grid.innerHTML = '';
  levels.forEach((def, idx) => {
    if (def.symmetry?.variant !== activeVariantId) return;
    const cell = document.createElement('button');
    cell.type = 'button';
    const done = isMirrorDone(def.id);
    const axisLabel = def.symmetry.axis === 'vertical' ? t('mirror.axis.vertical') : t('mirror.axis.horizontal');
    const axisGlyph = def.symmetry.axis === 'vertical' ? '┃' : '━';
    const pips = Array.from({ length: 5 }, (_, k) => `<i class="${k < def.difficulty ? 'on' : ''}"></i>`).join('');
    const localNum = activeList.findIndex((item) => item.id === def.id) + 1;
    cell.className = 'level-cell' + (done ? ' is-done' : '');
    cell.title = `${t(`level.${def.id}.name`, def.name)} · ${axisLabel}`;
    cell.innerHTML = `<span class="level-cell__pips">${pips}</span><span class="mirror-cell__axis" aria-hidden="true">${axisGlyph}</span><span class="level-cell__size">${num(def.w)}×${num(def.h)}</span><span class="level-cell__num">${num(localNum)}</span>${
      done ? `<span class="level-cell__stars">${'★'.repeat(mirrorResult(def.id)?.stars || 1)}</span>` : ''
    }`;
    cell.addEventListener('click', () => onStartLevel(idx));
    grid.appendChild(cell);
  });

  return activeVariantId;
}
