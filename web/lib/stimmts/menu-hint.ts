/**
 * Stage of the one-time menu teaching after a player's first finished game.
 * Stored under MENU_HINT_KEY: unset, then 'entry' once the menu button has
 * been taught, then 'done' once the Stimmt’s? entry has glowed.
 */
export const MENU_HINT_KEY = 'stimmts:menu-hint';

type HintStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * True once per device, on landing after a finished game. The button hint
 * must come before the entry glow, so the first claim moves the stage to
 * 'entry'. Storage errors count as no teaching: the menu still works.
 */
export function claimButtonHint(storage: HintStorage | null): boolean {
  if (!storage) {
    return false;
  }
  try {
    if (storage.getItem(MENU_HINT_KEY) !== null) {
      return false;
    }
    storage.setItem(MENU_HINT_KEY, 'entry');
    return true;
  } catch {
    return false;
  }
}

/**
 * True once per device, on a menu open that follows the button hint. Without
 * the button hint first, the stage is unset and nothing glows.
 */
export function claimEntryGlow(storage: HintStorage | null): boolean {
  if (!storage) {
    return false;
  }
  try {
    if (storage.getItem(MENU_HINT_KEY) !== 'entry') {
      return false;
    }
    storage.setItem(MENU_HINT_KEY, 'done');
    return true;
  } catch {
    return false;
  }
}
