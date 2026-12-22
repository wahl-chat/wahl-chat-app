import { describe, expect, it } from 'bun:test';
import { rememberedLocaleCookie } from '@/components/locale/remembered-locale';
import { offeredLocale } from './language-hint';

describe('offering the feed in another language', () => {
  it('is for browsers that list no German', () => {
    expect(offeredLocale(['en-GB', 'fr'], '')).toBe('en');
    expect(offeredLocale(['en-GB', 'de-DE'], '')).toBeNull();
    expect(offeredLocale(['de'], '')).toBeNull();
  });

  it("offers the browser's first language the site speaks", () => {
    expect(offeredLocale(['pl-PL', 'en'], '')).toBe('pl');
    expect(offeredLocale(['fr', 'tr'], '')).toBe('tr');
    expect(offeredLocale(['uk'], '')).toBe('uk');
    expect(offeredLocale(['ar-SY'], '')).toBe('ar');
  });

  it('offers English to a browser in none of the site languages', () => {
    expect(offeredLocale(['fr-FR', 'it'], '')).toBe('en');
  });

  it('stays quiet when the browser names no language', () => {
    expect(offeredLocale([], '')).toBeNull();
  });

  it('respects a language already chosen, German included', () => {
    const chosen = rememberedLocaleCookie('de').split(';')[0];
    expect(offeredLocale(['en-GB'], `a=1; ${chosen}`)).toBeNull();
  });
});
