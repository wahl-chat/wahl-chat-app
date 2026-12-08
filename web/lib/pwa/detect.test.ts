import { describe, expect, it } from 'bun:test';
import { detectPlatform } from './detect';

// Real user agents, shortened only where the tail does not matter.
const CASES = [
  {
    name: 'iPhone Safari',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
    expected: { device: 'apple', browser: 'safari', iosVersion: '26' },
  },
  {
    name: 'Chrome on iPhone',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1',
    expected: { device: 'apple', browser: 'chrome', iosVersion: '26' },
  },
  {
    name: 'Firefox on iPhone',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/141.0 Mobile/15E148 Safari/605.1.15',
    expected: { device: 'apple', browser: 'firefox', iosVersion: '26' },
  },
  {
    name: 'Edge on iPhone',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/138.3351.83 Mobile/15E148 Safari/605.1.15',
    expected: { device: 'apple', browser: 'edge', iosVersion: '26' },
  },
  {
    name: 'Instagram on iPhone',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 389.0.0.49.87 (iPhone15,3; iOS 18_5; de_DE; de; scale=3.00; 1290x2796; 761251197)',
    expected: { device: 'apple', browser: 'inApp', iosVersion: '26' },
  },
  {
    name: 'Facebook on iPhone',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/520.0.0.38.101;FBBV/123;FBDV/iPhone15,3;FBMD/iPhone;FBSN/iOS;FBSV/18.5;FBSS/3;FBLC/de_DE]',
    expected: { device: 'apple', browser: 'inApp', iosVersion: '26' },
  },
  {
    name: 'iPad Safari asking for the desktop site',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
    touch: 5,
    expected: {
      device: 'apple',
      browser: 'safari',
      iosVersion: '26',
      ipad: true,
    },
  },
  {
    name: 'Chrome on Android',
    ua: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
    expected: { device: 'android', browser: 'chrome', iosVersion: '26' },
  },
  {
    name: 'Chrome on an Android tablet',
    ua: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
    expected: { device: 'android', browser: 'chrome', iosVersion: '26' },
  },
  {
    name: 'Samsung Internet',
    ua: 'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
    expected: { device: 'android', browser: 'samsung', iosVersion: '26' },
  },
  {
    name: 'Firefox on Android',
    ua: 'Mozilla/5.0 (Android 14; Mobile; rv:141.0) Gecko/141.0 Firefox/141.0',
    expected: { device: 'android', browser: 'firefox', iosVersion: '26' },
  },
  {
    name: 'Edge on Android',
    ua: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36 EdgA/138.0.3351.83',
    expected: { device: 'android', browser: 'edge', iosVersion: '26' },
  },
  {
    name: 'Instagram on Android',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/127.0.6533.103 Mobile Safari/537.36 Instagram 343.0.0.33.101 Android',
    expected: { device: 'android', browser: 'inApp', iosVersion: '26' },
  },
  {
    name: 'an Android web view',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/127.0.6533.103 Mobile Safari/537.36',
    expected: { device: 'android', browser: 'inApp', iosVersion: '26' },
  },
  {
    name: 'Edge on Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.3351.83',
    expected: {
      device: 'computer',
      browser: 'edge',
      iosVersion: '26',
      desktopOs: 'windows',
    },
  },
  {
    name: 'Chrome on Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
    expected: {
      device: 'computer',
      browser: 'chrome',
      iosVersion: '26',
      desktopOs: 'windows',
    },
  },
  {
    name: 'Firefox on Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0',
    expected: {
      device: 'computer',
      browser: 'firefox',
      iosVersion: '26',
      desktopOs: 'windows',
    },
  },
  {
    name: 'Safari on a Mac',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
    expected: {
      device: 'computer',
      browser: 'safari',
      iosVersion: '26',
      desktopOs: 'macos',
    },
  },
  {
    name: 'Chrome on a Mac',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
    expected: {
      device: 'computer',
      browser: 'chrome',
      iosVersion: '26',
      desktopOs: 'macos',
    },
  },
  {
    name: 'Opera on a Mac',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/121.0.0.0',
    expected: {
      device: 'computer',
      browser: 'other',
      iosVersion: '26',
      desktopOs: 'macos',
    },
  },
  {
    name: 'Firefox on Linux',
    ua: 'Mozilla/5.0 (X11; Linux x86_64; rv:141.0) Gecko/20100101 Firefox/141.0',
    expected: {
      device: 'computer',
      browser: 'firefox',
      iosVersion: '26',
      desktopOs: 'linux',
    },
  },
  {
    name: 'Chrome on a Chromebook',
    ua: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
    expected: {
      device: 'computer',
      browser: 'chrome',
      iosVersion: '26',
      desktopOs: 'chromeos',
    },
  },
] as const;

describe('detectPlatform', () => {
  it('tells iOS 27 Safari by its version, not its frozen OS number', () => {
    const ios27 =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1';
    const ios26 = ios27.replace('Version/27.0', 'Version/26.1');
    expect(detectPlatform({ userAgent: ios27 }).iosVersion).toBe('27');
    expect(detectPlatform({ userAgent: ios26 }).iosVersion).toBe('26');
  });

  for (const { name, ua, expected, ...rest } of CASES) {
    it(`reads ${name}`, () => {
      const touch = 'touch' in rest ? rest.touch : 0;
      expect(detectPlatform({ userAgent: ua, maxTouchPoints: touch })).toEqual(
        expected,
      );
    });
  }

  it('reads a Mac user agent without touch as a Mac', () => {
    const ua =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
    expect(detectPlatform({ userAgent: ua, maxTouchPoints: 0 }).desktopOs).toBe(
      'macos',
    );
  });

  it('always returns a selection the card can show', () => {
    expect(detectPlatform({ userAgent: '' })).toEqual({
      device: 'computer',
      browser: 'other',
      iosVersion: '26',
      desktopOs: 'linux',
    });
  });
});
