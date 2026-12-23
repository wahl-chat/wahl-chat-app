import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { LOCALES } from '@/i18n/locales';
import { wordmark, wordmarkPreviewPath } from './hallo-politik';

const PUBLIC_DIR = path.join(import.meta.dir, '..', '..', 'public');

describe('Hallo Politik wordmark', () => {
  for (const locale of LOCALES) {
    it(`has both inks and a preview image for ${locale}`, () => {
      const { light, dark } = wordmark(locale);
      for (const file of [light, dark, wordmarkPreviewPath(locale)]) {
        expect(existsSync(path.join(PUBLIC_DIR, file))).toBe(true);
      }
    });
  }

  it('greets in German in Einfache Sprache', () => {
    expect(wordmark('de-simple')).toEqual(wordmark('de'));
    expect(wordmarkPreviewPath('de-simple')).toBe(wordmarkPreviewPath('de'));
  });
});
