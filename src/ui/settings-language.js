export function refreshSettingsLanguage({
  value,
  setLang,
  renderMenu,
  renderLevels,
  currentChapter,
  level,
  updateGameName,
  reopenSettings,
}) {
  setLang(value);
  renderMenu();
  renderLevels(currentChapter);
  if (level) updateGameName(level);
  reopenSettings();
}
