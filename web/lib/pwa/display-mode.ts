/** How the page runs: as the installed app, or in a browser tab. */
export type DisplayMode = 'standalone' | 'browser';

/** A display mode a client sent, or undefined for anything else. */
export function parseDisplayMode(value: unknown): DisplayMode | undefined {
  return value === 'standalone' || value === 'browser' ? value : undefined;
}

export function standaloneQuery(): MediaQueryList {
  return window.matchMedia('(display-mode: standalone)');
}

/** Browser only. Chromium can move the tab it installed from into the app
 * window, so a page can change mode once; callers that need one value per
 * visit read it when the visit starts. */
export function displayMode(): DisplayMode {
  // navigator.standalone is iOS's older flag for home-screen launches.
  return standaloneQuery().matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
    ? 'standalone'
    : 'browser';
}
