import { describe, expect, it } from 'bun:test';
import { rememberedLocaleCookie } from '@/components/locale/remembered-locale';
import { offersEnglish } from './english-hint';

describe('offering the feed in English', () => {
  it('is for browsers that list no German', () => {
    expect(offersEnglish(['en-GB', 'fr'], '')).toBe(true);
    expect(offersEnglish(['en-GB', 'de-DE'], '')).toBe(false);
    expect(offersEnglish(['de'], '')).toBe(false);
  });

  it('stays quiet when the browser names no language', () => {
    expect(offersEnglish([], '')).toBe(false);
  });

  it('respects a language already chosen, German included', () => {
    const chosen = rememberedLocaleCookie('de').split(';')[0];
    expect(offersEnglish(['en-GB'], `a=1; ${chosen}`)).toBe(false);
  });
});
