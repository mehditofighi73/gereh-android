/**
 * Shared navigation target resolution for exiting an active game screen.
 * Keeps hardware Back, in-game back arrow, and victory-modal navigation in sync.
 */
export function resolveBackDestination(mode) {
  if (mode === 'bonus') return 'profile';
  if (mode === 'mirror') return 'mirror';
  if (mode === 'bridge') return 'bridge';
  if (mode === 'daily') return 'daily-hub';
  if (mode === 'live' || mode === 'sandbox') return 'menu';
  return 'levels';
}

export function navigateBackFromGame(mode, {
  openProfile,
  openMirror,
  openBridge,
  openDailyHub,
  openMenu,
  openLevels,
}) {
  const dest = resolveBackDestination(mode);
  if (dest === 'profile') openProfile();
  else if (dest === 'mirror') openMirror();
  else if (dest === 'bridge') (openBridge || openMenu)();
  else if (dest === 'daily-hub') openDailyHub();
  else if (dest === 'menu') openMenu();
  else openLevels();
  return dest;
}
