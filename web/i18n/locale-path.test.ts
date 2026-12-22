import { describe, expect, it } from 'bun:test';
import { splitLocalePrefix } from './locale-path';

describe('splitLocalePrefix', () => {
  it('leaves German paths, which carry no prefix, as they are', () => {
    expect(splitLocalePrefix('/session/abc')).toEqual({
      locale: 'de',
      prefix: '',
      path: '/session/abc',
    });
    expect(splitLocalePrefix('/')).toEqual({
      locale: 'de',
      prefix: '',
      path: '/',
    });
  });

  it('splits a non-default language off', () => {
    expect(splitLocalePrefix('/en/session/abc')).toEqual({
      locale: 'en',
      prefix: '/en',
      path: '/session/abc',
    });
    expect(splitLocalePrefix('/en')).toEqual({
      locale: 'en',
      prefix: '/en',
      path: '/',
    });
  });

  it('does not mistake an election id or the default locale for a prefix', () => {
    expect(splitLocalePrefix('/landtagswahl-sachsen-anhalt-2026')).toEqual({
      locale: 'de',
      prefix: '',
      path: '/landtagswahl-sachsen-anhalt-2026',
    });
    expect(splitLocalePrefix('/english')).toEqual({
      locale: 'de',
      prefix: '',
      path: '/english',
    });
    expect(splitLocalePrefix('/de/how-to').prefix).toBe('');
  });

  it('maps a prefix that is not the locale code onto its locale', () => {
    expect(splitLocalePrefix('/einfach/how-to')).toEqual({
      locale: 'de-simple',
      prefix: '/einfach',
      path: '/how-to',
    });
    // The code itself is not a URL: only its prefix is.
    expect(splitLocalePrefix('/de-simple/how-to').prefix).toBe('');
    expect(splitLocalePrefix('/ar').locale).toBe('ar');
  });
});
