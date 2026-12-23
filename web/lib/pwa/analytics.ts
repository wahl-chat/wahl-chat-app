import { browserSession } from '@/lib/browser-storage';
import { track } from '@vercel/analytics/react';
import type { DisplayMode } from './display-mode';
import type { Selection } from './guides';
import type { InstallOutcome } from './install-store';

// Categories only: the platform a reader picked and what came of the install.

/** Where the guide was opened from; `qr` is a phone sent here by the code on
 * a computer. */
export type GuideSource = 'header' | 'menu' | 'qr';

export function trackGuideOpened(
  detected: Selection,
  canOneTap: boolean,
  source: GuideSource,
) {
  track('pwa_install_opened', {
    device: detected.device,
    browser: detected.browser,
    ios_version: detected.device === 'apple' ? detected.iosVersion : null,
    desktop_os: detected.desktopOs ?? null,
    can_one_tap: canOneTap,
    source,
  });
}

/** The reader corrected the detected platform. */
export function trackSelectionChanged(
  field: 'device' | 'browser' | 'iosVersion',
) {
  track('pwa_selection_changed', { field });
}

export function trackInstallPrompted() {
  track('pwa_install_prompted');
}

export function trackInstallResult(outcome: InstallOutcome) {
  track('pwa_install_result', { outcome });
}

/** Any install, also one started from the browser's own menu. */
export function trackInstalled() {
  track('pwa_installed');
}

/** Once per tab session: how many readers use the installed app. */
export function trackLaunch(mode: DisplayMode) {
  const session = browserSession();
  try {
    if (session?.getItem('pwa:launch-tracked')) return;
    session?.setItem('pwa:launch-tracked', '1');
  } catch {
    // Without storage the event may repeat on reloads; still worth sending.
  }
  track('pwa_launch', { display_mode: mode });
}
