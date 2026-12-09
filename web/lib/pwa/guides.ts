import type pwa from '@/messages/de/pwa.json';

// How to install wahl.chat on each device and browser. When a browser moves
// its menus, this file is the one place to change. The labels in `pwa.ui` are
// what the browser itself shows, so they must match its German and English UI
// word for word; the drawings in components/pwa/drawings.tsx use the same
// labels.

export const DEVICES = ['apple', 'android', 'computer'] as const;
export type Device = (typeof DEVICES)[number];

export type Browser =
  | 'safari'
  | 'chrome'
  | 'firefox'
  | 'edge'
  | 'samsung'
  | 'inApp'
  | 'other';

/** Safari's page menu moved between these two versions. */
export const IOS_VERSIONS = ['26', '27'] as const;
export type IosVersion = (typeof IOS_VERSIONS)[number];

export type DesktopOs = 'windows' | 'macos' | 'linux' | 'chromeos';

export type Selection = {
  device: Device;
  browser: Browser;
  /** Asked only for Safari on iPhone and iPad, where the steps differ. */
  iosVersion: IosVersion;
  /**
   * Detected, never asked: on a computer only Firefox depends on it
   * (Windows only), and it names the device in the summary.
   */
  desktopOs?: DesktopOs;
  /** Detected: names the device "iPad" rather than "iPhone". */
  ipad?: boolean;
};

export const BROWSERS_BY_DEVICE: Record<Device, readonly Browser[]> = {
  apple: ['safari', 'chrome', 'firefox', 'edge', 'inApp', 'other'],
  android: ['chrome', 'samsung', 'firefox', 'edge', 'inApp', 'other'],
  computer: ['chrome', 'edge', 'safari', 'firefox', 'other'],
};

/** Keeps the browser if the device has it, else falls back to the first. */
export function normalizeSelection(selection: Selection): Selection {
  const browsers = BROWSERS_BY_DEVICE[selection.device];
  return browsers.includes(selection.browser)
    ? selection
    : { ...selection, browser: browsers[0] };
}

/** Whether the iOS version changes the steps for this selection. */
export function asksIosVersion({ device, browser }: Selection): boolean {
  return device === 'apple' && browser === 'safari';
}

/** Every selection the card can show, with each detected detail. */
export function allSelections(): Selection[] {
  const desktopOses: (DesktopOs | undefined)[] = [
    undefined,
    'windows',
    'macos',
    'linux',
    'chromeos',
  ];
  return DEVICES.flatMap((device) =>
    BROWSERS_BY_DEVICE[device].flatMap((browser): Selection[] =>
      device === 'computer'
        ? desktopOses.map((desktopOs) => ({
            device,
            browser,
            iosVersion: '26',
            desktopOs,
          }))
        : IOS_VERSIONS.map((iosVersion) => ({ device, browser, iosVersion })),
    ),
  );
}

/** Browser UI labels, in `pwa.ui`. */
export type UiLabel = keyof typeof pwa.ui;

/** Step texts, in `pwa.steps`. `tap`, `click` and `choose` take `{label}`. */
export type StepText = keyof typeof pwa.steps;

/** Lines under the steps, in `pwa.hints`. */
export type Hint = keyof typeof pwa.hints;

/** One drawing per distinct screen, in components/pwa/drawings.tsx. */
export const VISUAL_IDS = [
  'ios26-safari-toolbar',
  'ios27-safari-toolbar',
  'ios-safari-page-menu',
  'ios-share-view-more',
  'ios-share-add-home',
  'ios-add-web-app',
  'ios-add',
  'ios-safari-tabs-share',
  'ios-chrome-share',
  'ios-firefox-share',
  'in-app-menu',
  'in-app-open-browser',
  'android-install-dialog',
  'android-chrome-toolbar',
  'android-chrome-menu',
  'android-install-choice',
  'firefox-android-toolbar',
  'firefox-android-menu',
  'firefox-android-more',
  'firefox-android-add',
  'samsung-install-icon',
  'desktop-chrome-install-icon',
  'desktop-chrome-install-dialog',
  'desktop-edge-app-available',
  'desktop-edge-install-dialog',
  'windows-firefox-web-apps',
  'windows-firefox-pin',
  'mac-safari-file-menu',
  'mac-safari-add-dialog',
] as const;
export type VisualId = (typeof VISUAL_IDS)[number];

export type Step = {
  text: StepText;
  /** The browser's label for texts that name one. */
  label?: UiLabel;
  /** Steps without a drawing show their text alone. */
  visual?: VisualId;
};

/**
 * - `steps`: follow the steps in this browser.
 * - `openInBrowser`: this browser cannot install; the steps get the reader to
 *   `switchTo`, whose guide the card then offers.
 * - `unsupported`: no way in this browser; the reader switches browser.
 *
 * Where the browser can install with one tap, the card adds a button on top
 * of any of these; that is known only at runtime.
 */
export type Guide = {
  kind: 'steps' | 'openInBrowser' | 'unsupported';
  steps: Step[];
  /** Another way to the same result, with its own drawing. */
  alternative?: { text: StepText; label?: UiLabel; visual: VisualId };
  /** One-line notes under the steps. */
  hints: Hint[];
  switchTo?: Browser;
  /**
   * The installed app starts with empty storage: iOS and Safari on macOS keep
   * it apart from the browser's, so chats and settings do not carry over.
   */
  storageNote: boolean;
};

function step(text: StepText, label?: UiLabel, visual?: VisualId): Step {
  return {
    text,
    ...(label ? { label } : {}),
    ...(visual ? { visual } : {}),
  };
}

const IOS_SHARE_TO_HOME: Step[] = [
  step('tap', 'viewMore', 'ios-share-view-more'),
  step('tap', 'addToHomeScreen', 'ios-share-add-home'),
  step('keepWebAppAndAdd', 'add', 'ios-add-web-app'),
];

function appleGuide({ browser, iosVersion }: Selection): Guide {
  switch (browser) {
    case 'safari':
      return iosVersion === '27'
        ? {
            kind: 'steps',
            storageNote: true,
            hints: ['ios27ShrunkBar'],
            steps: [
              step('tapMenuLeft', undefined, 'ios27-safari-toolbar'),
              step('tap', 'share', 'ios-safari-page-menu'),
              ...IOS_SHARE_TO_HOME,
            ],
          }
        : {
            kind: 'steps',
            storageNote: true,
            hints: [],
            steps: [
              step(
                'tapMoreNextToAddressBar',
                undefined,
                'ios26-safari-toolbar',
              ),
              step('tap', 'share', 'ios-safari-page-menu'),
              ...IOS_SHARE_TO_HOME,
            ],
            alternative: {
              text: 'tabsShareInstead',
              label: 'share',
              visual: 'ios-safari-tabs-share',
            },
          };
    case 'chrome':
      // Chrome's share sheet fills its first row with its own actions, so
      // "Zum Home-Bildschirm" always sits behind "Mehr anzeigen".
      return {
        kind: 'steps',
        storageNote: true,
        hints: ['addressBarBottom'],
        steps: [
          step('tapShareInAddressBar', 'share', 'ios-chrome-share'),
          ...IOS_SHARE_TO_HOME,
        ],
      };
    case 'firefox':
      return {
        kind: 'steps',
        storageNote: true,
        hints: ['addressBarBottom'],
        steps: [
          step('tapShareInAddressBar', 'share', 'ios-firefox-share'),
          step(
            'tapAddToHomeScreenOrMore',
            'addToHomeScreen',
            'ios-share-add-home',
          ),
          step('tap', 'add', 'ios-add'),
        ],
      };
    case 'inApp':
      return {
        kind: 'openInBrowser',
        switchTo: 'safari',
        storageNote: true,
        hints: [],
        steps: [
          step('tapMoreTopRight', undefined, 'in-app-menu'),
          step('tap', 'openInExternalBrowser', 'in-app-open-browser'),
        ],
      };
    default:
      // Edge and the rest: whether they can add to the home screen differs
      // by browser and version, so the reliable way is through Safari.
      return {
        kind: 'openInBrowser',
        switchTo: 'safari',
        storageNote: true,
        hints: [],
        steps: [step('copyLink'), step('pasteInSafari')],
      };
  }
}

const CHROME_ANDROID_MENU: Step[] = [
  step('tapMenuTopRight', undefined, 'android-chrome-toolbar'),
  step('tap', 'addToHomeScreenAndroid', 'android-chrome-menu'),
  step('chooseInstallThenInstall', 'install', 'android-install-choice'),
];

function androidGuide({ browser }: Selection): Guide {
  switch (browser) {
    case 'chrome':
      return {
        kind: 'steps',
        storageNote: false,
        hints: ['chromeAndroidLabel'],
        steps: CHROME_ANDROID_MENU,
      };
    case 'samsung':
      return {
        kind: 'steps',
        storageNote: false,
        hints: [],
        steps: [
          step('tapInstallIcon', undefined, 'samsung-install-icon'),
          step('tap', 'install', 'android-install-dialog'),
        ],
      };
    case 'firefox':
      return {
        kind: 'steps',
        storageNote: false,
        hints: ['firefoxAndroidOpens'],
        steps: [
          step('tapMenuBottomBar', undefined, 'firefox-android-toolbar'),
          step('tap', 'more', 'firefox-android-menu'),
          step('tap', 'addToHomeScreenAndroid', 'firefox-android-more'),
          step('tap', 'addAutomatically', 'firefox-android-add'),
        ],
      };
    case 'edge':
      return {
        kind: 'steps',
        storageNote: false,
        hints: [],
        steps: [
          step('tapMoreBottomBar'),
          step('tap', 'addToPhone'),
          step('tap', 'install', 'android-install-dialog'),
        ],
      };
    case 'inApp':
      return {
        kind: 'openInBrowser',
        switchTo: 'chrome',
        storageNote: false,
        hints: [],
        steps: [
          step('tapMoreTopRight', undefined, 'in-app-menu'),
          step('tap', 'openInExternalBrowser', 'in-app-open-browser'),
        ],
      };
    default:
      // Opera, Brave and the rest put it under similar names.
      return {
        kind: 'steps',
        storageNote: false,
        hints: [],
        steps: [
          step('openBrowserMenu', undefined, 'android-chrome-toolbar'),
          step('chooseAddOrInstall', undefined, 'android-chrome-menu'),
        ],
      };
  }
}

function computerGuide({ browser, desktopOs }: Selection): Guide {
  switch (browser) {
    case 'chrome':
      return {
        kind: 'steps',
        storageNote: false,
        hints: ['chromeMenu'],
        steps: [
          step('clickInstallIcon', undefined, 'desktop-chrome-install-icon'),
          step('click', 'install', 'desktop-chrome-install-dialog'),
        ],
      };
    case 'edge':
      return {
        kind: 'steps',
        storageNote: false,
        hints: [],
        steps: [
          step(
            'clickInAddressBar',
            'appAvailable',
            'desktop-edge-app-available',
          ),
          step('click', 'install', 'desktop-edge-install-dialog'),
        ],
      };
    case 'safari':
      return {
        kind: 'steps',
        storageNote: true,
        hints: ['safariShareToDock'],
        steps: [
          step('chooseFileAddToDock', undefined, 'mac-safari-file-menu'),
          step('click', 'add', 'mac-safari-add-dialog'),
        ],
      };
    case 'firefox':
      // Firefox has web apps on Windows only (version 143 and later). An
      // unknown system gets the steps: the reader picked Firefox on purpose.
      return desktopOs && desktopOs !== 'windows'
        ? { kind: 'unsupported', storageNote: false, hints: [], steps: [] }
        : {
            kind: 'steps',
            storageNote: false,
            hints: ['firefoxWindowsOnly'],
            steps: [
              step('clickWebAppsIcon', undefined, 'windows-firefox-web-apps'),
              step('clickYesToPin', 'yes', 'windows-firefox-pin'),
            ],
          };
    default:
      return { kind: 'unsupported', storageNote: false, hints: [], steps: [] };
  }
}

export function getGuide(selection: Selection): Guide {
  const valid = normalizeSelection(selection);
  if (valid.device === 'apple') return appleGuide(valid);
  if (valid.device === 'android') return androidGuide(valid);
  return computerGuide(valid);
}
