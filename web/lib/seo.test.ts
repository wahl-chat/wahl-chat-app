import { describe, expect, it } from 'bun:test';
import type { Context } from '@/lib/firebase/firebase.types';
import {
  buildContextCanonical,
  buildContextJsonLd,
  buildContextMetadata,
  generalChatMetadata,
  isGeneralChatEntry,
  localeAlternates,
  localizedUrl,
} from './seo';

const context = {
  context_id: 'landtagswahl-berlin-2026',
  name: 'Abgeordnetenhauswahl Berlin 2026',
  location_name: 'Berlin',
  date: new Date('2026-09-20T00:00:00Z'),
} as unknown as Context;

describe('localeAlternates', () => {
  it('points the canonical at the page’s own language', () => {
    expect(localeAlternates('/about-us', 'de').canonical).toBe('/about-us');
    expect(localeAlternates('/about-us', 'en').canonical).toBe('/en/about-us');
  });

  it('lists every language plus a German x-default', () => {
    expect(localeAlternates('/', 'en').languages).toEqual({
      de: '/',
      en: '/en',
      pl: '/pl',
      tr: '/tr',
      uk: '/uk',
      ar: '/ar',
      'x-default': '/',
    });
  });

  it('names only the languages a page has', () => {
    const alternates = localeAlternates('/news/x', 'en', ['de', 'en']);
    expect(alternates.canonical).toBe('/en/news/x');
    expect(alternates.languages).toEqual({
      de: '/news/x',
      en: '/en/news/x',
      'x-default': '/news/x',
    });
  });

  it('points a page shown in German under another language at German', () => {
    expect(localeAlternates('/news/x', 'pl', ['de', 'en']).canonical).toBe(
      '/news/x',
    );
  });

  it('gives Einfache Sprache its own canonical but no hreflang', () => {
    const alternates = localeAlternates('/how-to', 'de-simple');
    expect(alternates.canonical).toBe('/einfach/how-to');
    expect(Object.values(alternates.languages ?? {})).not.toContain(
      '/einfach/how-to',
    );
  });
});

describe('localizedUrl', () => {
  it('keeps the bare origin for the German home page', () => {
    expect(localizedUrl('/', 'de')).toBe('https://wahl.chat');
    expect(localizedUrl('/', 'en')).toBe('https://wahl.chat/en');
    expect(localizedUrl('/chat', 'en')).toBe('https://wahl.chat/en/chat');
  });
});

describe('context metadata', () => {
  it('defaults to German so existing callers are unchanged', () => {
    const metadata = buildContextMetadata(context);
    expect(metadata.title).toBe(
      'Abgeordnetenhauswahl Berlin 2026 – Parteipositionen im Chat vergleichen',
    );
    expect(metadata.description).toContain('am 20. September 2026');
    expect(
      buildContextCanonical(context.context_id).alternates?.canonical,
    ).toBe('/landtagswahl-berlin-2026');
  });

  it('translates title, description and URLs for English', () => {
    const metadata = buildContextMetadata(context, {
      path: 'sources',
      pageSuffix: 'Sources',
      locale: 'en',
    });
    expect(metadata.title).toBe('Sources – Abgeordnetenhauswahl Berlin 2026');
    expect(metadata.description).toContain('on 20 September 2026');
    expect(metadata.openGraph?.url).toBe(
      'https://wahl.chat/en/landtagswahl-berlin-2026/sources',
    );

    const jsonLd = buildContextJsonLd(context, undefined, 'en');
    expect(jsonLd.url).toBe('https://wahl.chat/en/landtagswahl-berlin-2026');
    expect(jsonLd.inLanguage).toBe('en');
  });
});

describe('isGeneralChatEntry', () => {
  it('accepts the empty chat, with or without campaign parameters', () => {
    expect(isGeneralChatEntry({})).toBe(true);
    expect(isGeneralChatEntry({ utm_source: 'x' })).toBe(true);
  });

  it('rejects every question and conversation', () => {
    for (const key of [
      'session_id',
      'party_id',
      'q',
      'prefill',
      'feed_item',
      'procedure',
      'poll_id',
      'preset',
    ]) {
      expect(isGeneralChatEntry({ [key]: 'x' })).toBe(false);
    }
  });
});

describe('generalChatMetadata', () => {
  it('points the empty chat at /chat in its own language', () => {
    const metadata = generalChatMetadata('en', { indexable: true });
    expect(metadata.alternates?.canonical).toBe('/en/chat');
    expect(metadata.openGraph?.url).toBe('https://wahl.chat/en/chat');
    expect(metadata.title).toEqual({
      absolute: 'Bundestag chat: debates, votes and laws explained | wahl.chat',
    });
  });

  it('keeps a question out of search and gives it no canonical', () => {
    const metadata = generalChatMetadata('de', { indexable: false });
    expect(metadata.robots).toBe('noindex');
    expect(metadata.alternates).toBeUndefined();
  });
});
