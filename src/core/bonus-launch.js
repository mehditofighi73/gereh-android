/**
 * Start the bonus game only after the player has unlocked it.
 * Kept independent from the app entrypoint so this flow is testable in Node.
 */
export function launchBonusGame({ xp, closeModal, startLevel, createBonusLevel }) {
  if (xp < 500) return false;
  closeModal();
  startLevel(-1, 'bonus', createBonusLevel());
  return true;
}
