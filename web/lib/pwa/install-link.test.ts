import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { LOCALES } from '@/i18n/locales';
import { installQrSrc, withoutInstallParam } from './install-link';

describe('the install link behind the QR code', () => {
  it('is recognised, and leaves the rest of the URL alone', () => {
    expect(withoutInstallParam('https://wahl.chat/en?app=1&land=de')).toBe(
      'https://wahl.chat/en?land=de',
    );
    expect(withoutInstallParam('https://wahl.chat/?land=de')).toBeNull();
  });

  it('has a code for every language', () => {
    for (const locale of LOCALES) {
      const file = path.join(
        import.meta.dir,
        '../../public',
        installQrSrc(locale),
      );
      expect(existsSync(file)).toBe(true);
    }
  });
});
