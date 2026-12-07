/** Where the head script parks an install prompt that fired before hydration. */
export const EARLY_PROMPT_KEY = '__wahlchatInstallPrompt';

// Chromium can fire beforeinstallprompt as soon as the page loads, before
// React has hydrated and the store listens. Inlined in <head>, this keeps
// that first event for the store to pick up.
export const EARLY_PROMPT_SCRIPT = `\
window.addEventListener('beforeinstallprompt', function (event) {
  event.preventDefault();
  window.${EARLY_PROMPT_KEY} = event;
});`;
