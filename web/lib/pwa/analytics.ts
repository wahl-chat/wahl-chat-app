import { claimOnce } from '@/lib/stimmts/claim-once';
import { track } from '@vercel/analytics/react';
import { detectPlatform } from './detect';
import type { Selection } from './guides';
import type { InstallOutcome } from './install-store';

// Categories only: the platform a reader picked and what came of the install.

export function trackGuideOpened(detected: Selection, canOneTap: boolean) {
  track('pwa_install_opened', {
    device: detected.device,
    browser: detected.browser,
    ios_version: detected.device === 'apple' ? detected.iosVersion : null,
    desktop_os: detected.desktopOs ?? null,
    can_one_tap: canOneTap,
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
export function trackLaunch(standalone: boolean) {
  try {
    if (sessionStorage.getItem('pwa:launch-tracked')) return;
    sessionStorage.setItem('pwa:launch-tracked', '1');
  } catch {
    // Without storage the event may repeat on reloads; still worth sending.
  }
  track('pwa_launch', { display_mode: standalone ? 'standalone' : 'browser' });
}

/**
 * Once per installed app: its first launch. Counts installs on every
 * platform, where `pwa_installed` only fires in Chromium. On iOS and Safari
 * on macOS the app has storage of its own, so this is exactly its install;
 * elsewhere it shares the browser's, and a reinstall is not counted again.
 */
export function trackFirstLaunch() {
  let storage: Storage | null = null;
  try {
    storage = localStorage;
  } catch {
    // Storage blocked: claimOnce counts it rather than lose it.
  }
  if (!claimOnce(storage, 'pwa:first-launch')) return;
  const platform = detectPlatform({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
  });
  track('pwa_first_launch', {
    device: platform.device,
    browser: platform.browser,
  });
}
