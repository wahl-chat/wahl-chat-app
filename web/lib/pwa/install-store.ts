import { trackInstalled, trackLaunch } from './analytics';
import { EARLY_PROMPT_KEY } from './early-prompt';

/** Chromium's install prompt; not in TypeScript's DOM types. */
type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

/** Chromium 156+ (desktop first): installs from a click, no event needed. */
type NavigatorWithInstall = Navigator & { install?: () => Promise<unknown> };

export type InstallState = {
  /** Running as the installed app rather than in a browser tab. */
  isStandalone: boolean;
  /** The browser can install from our own button. */
  canOneTap: boolean;
  /** Bumped by every successful install, so open UI can close. */
  installs: number;
};

export type InstallOutcome = 'accepted' | 'dismissed' | 'failed';

const SERVER_STATE: InstallState = {
  isStandalone: false,
  canOneTap: false,
  installs: 0,
};

let state = SERVER_STATE;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function update(next: Partial<InstallState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getSnapshot = () => state;
export const getServerSnapshot = () => SERVER_STATE;

function hasInstallApi(): boolean {
  return typeof (navigator as NavigatorWithInstall).install === 'function';
}

/** The prompt the head script kept, if any; clears it so it is used once. */
function takeEarlyPrompt(): BeforeInstallPromptEvent | null {
  const slots = window as unknown as Record<
    string,
    BeforeInstallPromptEvent | undefined
  >;
  const prompt = slots[EARLY_PROMPT_KEY] ?? null;
  slots[EARLY_PROMPT_KEY] = undefined;
  return prompt;
}

function standaloneQuery() {
  return window.matchMedia('(display-mode: standalone)');
}

function isStandalone(): boolean {
  // navigator.standalone is iOS's older flag for home-screen launches.
  return (
    standaloneQuery().matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Listens for the browser's install signals. Chromium fires
 * beforeinstallprompt once it deems the site installable; the event is kept,
 * and its default mini-infobar suppressed, so our button can open the dialog.
 */
export function startInstallTracking(): () => void {
  deferredPrompt ??= takeEarlyPrompt();
  const query = standaloneQuery();
  update({
    isStandalone: isStandalone(),
    canOneTap: hasInstallApi() || deferredPrompt !== null,
  });
  trackLaunch(state.isStandalone);

  const onPrompt = (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    takeEarlyPrompt();
    update({ canOneTap: true });
  };
  const onInstalled = () => {
    deferredPrompt = null;
    update({ canOneTap: hasInstallApi(), installs: state.installs + 1 });
    trackInstalled();
  };
  const onDisplayMode = () => update({ isStandalone: isStandalone() });

  window.addEventListener('beforeinstallprompt', onPrompt);
  window.addEventListener('appinstalled', onInstalled);
  query.addEventListener('change', onDisplayMode);
  return () => {
    window.removeEventListener('beforeinstallprompt', onPrompt);
    window.removeEventListener('appinstalled', onInstalled);
    query.removeEventListener('change', onDisplayMode);
  };
}

/**
 * Opens the browser's install dialog. Call it straight from the click
 * handler: the dialog needs the click's user activation, which an await
 * before this call would lose.
 */
export async function install(): Promise<InstallOutcome> {
  const nav = navigator as NavigatorWithInstall;
  if (nav.install) {
    try {
      await nav.install();
      return 'accepted';
    } catch (error) {
      // AbortError: the reader cancelled. DataError and the rest: the
      // browser found the manifest unfit, or refused for its own reasons.
      return error instanceof DOMException && error.name === 'AbortError'
        ? 'dismissed'
        : 'failed';
    }
  }

  const prompt = deferredPrompt;
  if (!prompt) return 'failed';
  // The event can be used once; Chromium fires a new one if the reader
  // declines and the site stays installable.
  deferredPrompt = null;
  update({ canOneTap: false });
  try {
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'accepted') update({ installs: state.installs + 1 });
    return outcome;
  } catch {
    return 'failed';
  }
}
