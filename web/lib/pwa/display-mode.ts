/** How the page runs: as the installed app, or in a browser tab. */
export type DisplayMode = 'standalone' | 'browser';

/** A display mode a client sent, or undefined for anything else. */
export function parseDisplayMode(value: unknown): DisplayMode | undefined {
  return value === 'standalone' || value === 'browser' ? value : undefined;
}

export function standaloneQuery(): MediaQueryList {
  return window.matchMedia('(display-mode: standalone)');
}

type WindowLike = {
  matchMedia: (query: string) => { matches: boolean };
  navigator: object;
};

/**
 * Whether the page runs as the installed app. iOS reports
 * display-mode: standalone only when it read the manifest at install, so
 * navigator.standalone, its own flag for home-screen launches, counts too.
 * Self-contained: DISPLAY_MODE_SCRIPT inlines it with toString().
 */
export function isInstalledApp(win: WindowLike): boolean {
  return (
    win.matchMedia('(display-mode: standalone)').matches ||
    (win.navigator as { standalone?: boolean }).standalone === true
  );
}

/** Browser only. Chromium can move the tab it installed from into the app
 * window, so a page can change mode once; callers that need one value per
 * visit read it when the visit starts. */
export function displayMode(): DisplayMode {
  return isInstalledApp(window) ? 'standalone' : 'browser';
}

// The page is cached and shared, so the installed app is marked on <html>
// before first paint, as the Stimmt's? presence is; the .pwa-app-only and
// .pwa-browser-only rules in globals.css read the mark.
export const DISPLAY_MODE_SCRIPT = `try{if((${isInstalledApp.toString()})(window)){document.documentElement.dataset.displayMode='standalone'}}catch(e){}`;
