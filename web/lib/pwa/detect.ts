import {
  type Browser,
  type DesktopOs,
  type IosVersion,
  type Selection,
  normalizeSelection,
} from './guides';

// In-app browsers of social and messaging apps. None of them can add a page to
// the home screen, so readers are sent to Safari or Chrome first. The tokens
// are long-standing conventions, not a documented API.
const IN_APP =
  /Instagram|FBAN|FBAV|FB_IAB|LinkedInApp|musical_ly|TikTok|Snapchat|\bGSA\/|Line\//;

type Signals = {
  userAgent: string;
  /** iPadOS Safari reports a Mac user agent; touch support gives it away. */
  maxTouchPoints?: number;
};

/** `detectPlatform` for the browser this runs in. Browser only. */
export function detectCurrentPlatform(): Selection {
  return detectPlatform({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
  });
}

/** A best guess the reader can correct in the install card. */
export function detectPlatform({
  userAgent: ua,
  maxTouchPoints = 0,
}: Signals): Selection {
  const inApp = IN_APP.test(ua);
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);

  if (ipad || /iPhone|iPod/.test(ua)) {
    return normalizeSelection({
      device: 'apple',
      browser: inApp ? 'inApp' : appleMobileBrowser(ua),
      iosVersion: iosVersion(ua),
      ...(ipad ? { ipad: true } : {}),
    });
  }
  if (/Android/.test(ua)) {
    return normalizeSelection({
      device: 'android',
      browser: inApp || /; wv\)/.test(ua) ? 'inApp' : androidBrowser(ua),
      iosVersion: '26',
    });
  }
  return normalizeSelection({
    device: 'computer',
    browser: desktopBrowser(ua),
    iosVersion: '26',
    desktopOs: desktopOs(ua),
  });
}

/**
 * Safari reports a frozen OS number in its user agent since iOS 26, but its
 * own version follows the system's. Anything older than 27 gets the iOS 26
 * steps, the nearest match; the reader can switch in the card.
 */
function iosVersion(ua: string): IosVersion {
  const safari = ua.match(/Version\/(\d+)/);
  return safari && Number(safari[1]) >= 27 ? '27' : '26';
}

function desktopOs(ua: string): DesktopOs {
  if (/CrOS/.test(ua)) return 'chromeos';
  if (/Windows/.test(ua)) return 'windows';
  if (/Macintosh/.test(ua)) return 'macos';
  return 'linux';
}

function appleMobileBrowser(ua: string): Browser {
  if (/CriOS/.test(ua)) return 'chrome';
  if (/FxiOS/.test(ua)) return 'firefox';
  if (/EdgiOS/.test(ua)) return 'edge';
  // Other iOS browsers add their own token; plain Safari has only these.
  if (
    /Version\/[\d.]+.*Safari/.test(ua) &&
    !/OPiOS|OPT\/|DuckDuckGo|YaBrowser/.test(ua)
  ) {
    return 'safari';
  }
  return 'other';
}

function androidBrowser(ua: string): Browser {
  if (/SamsungBrowser/.test(ua)) return 'samsung';
  if (/EdgA/.test(ua)) return 'edge';
  if (/Firefox/.test(ua)) return 'firefox';
  if (/OPR|Opera|YaBrowser|UCBrowser|MiuiBrowser|HuaweiBrowser/.test(ua)) {
    return 'other';
  }
  // Brave sends Chrome's user agent; it installs the same way.
  if (/Chrome\//.test(ua)) return 'chrome';
  return 'other';
}

function desktopBrowser(ua: string): Browser {
  if (/Edg\//.test(ua)) return 'edge';
  if (/OPR\//.test(ua)) return 'other';
  if (/Firefox\//.test(ua)) return 'firefox';
  // Brave and Vivaldi send Chrome's user agent and use its install flow.
  if (/Chrome\/|Chromium\//.test(ua)) return 'chrome';
  if (/Safari\//.test(ua)) return 'safari';
  return 'other';
}
