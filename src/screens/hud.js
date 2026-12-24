/**
 * Pure HUD calculation and formatting helpers shared by the game screen and tests.
 */
export function computeBoardProgress(state) {
  if (!state || !state.occupancy || !state.walls) {
    return { playable: 0, filled: 0, ratio: 0, percent: 0 };
  }
  let playable = 0;
  let filled = 0;
  const len = state.occupancy.length;
  for (let i = 0; i < len; i++) {
    if (state.walls[i]) continue;
    playable++;
    if (state.occupancy[i] >= 0) filled++;
  }
  const ratio = playable > 0 ? Math.max(0, Math.min(1, filled / playable)) : 0;
  return { playable, filled, ratio, percent: Math.round(ratio * 100) };
}

export function formatElapsedTime(ms) {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
