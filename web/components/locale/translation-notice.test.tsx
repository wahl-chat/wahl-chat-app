import { describe, expect, it, mock } from 'bun:test';
import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';

// The notice's link switches language through the router, which needs the
// app router; rendering only needs it to exist.
mock.module('@/components/locale/use-switch-locale', () => ({
  useSwitchLocale: () => ({ switchTo: () => {}, pending: false }),
}));

const { TranslationNotice } = await import('./translation-notice');
const { rememberedLocaleCookie } = await import('./remembered-locale');
const { withIntl } = await import('@/lib/testing/with-intl');
const { default: AiDisclaimer } = await import(
  '@/components/legal/ai-disclaimer'
);
const { middleware } = await import('@/middleware');

describe('TranslationNotice', () => {
  it('says nothing in German, the reference language', () => {
    for (const kind of ['legal', 'site', 'content', 'answers'] as const) {
      expect(
        renderToStaticMarkup(withIntl(<TranslationNotice kind={kind} />, 'de')),
      ).toBe('');
    }
  });

  it('tells English readers that German is the reliable version', () => {
    const markup = renderToStaticMarkup(
      withIntl(<TranslationNotice kind="content" />, 'en'),
    );
    expect(markup).toContain('Translated from German with AI');
    expect(markup).toContain('Read in German');
  });

  it('offers the German page only where there is one to read', () => {
    const answers = renderToStaticMarkup(
      withIntl(<TranslationNotice kind="answers" />, 'en'),
    );
    expect(answers).toContain('German sources');
    expect(answers).not.toContain('Read in German');
  });
});

describe('the AI notice on the feed', () => {
  it('names the AI and leads to the explanation', () => {
    const notice = (locale: 'de' | 'en') =>
      renderToStaticMarkup(withIntl(<AiDisclaimer variant="feed" />, locale));
    expect(notice('de')).toContain('wahl.chat arbeitet mit KI.');
    expect(notice('de')).toContain('Erfahre hier mehr</button>');
    expect(notice('en')).toContain('wahl.chat works with AI.');
    expect(notice('en')).toContain('Find out more</button>');
  });
});

describe('reading in German', () => {
  it('remembers German, so the middleware does not send the reader back', async () => {
    const cookie = rememberedLocaleCookie('de').split(';')[0];
    const response = await middleware(
      new NextRequest('https://wahl.chat/impressum', { headers: { cookie } }),
    );
    expect(response.headers.get('location')).toBeNull();

    const english = await middleware(
      new NextRequest('https://wahl.chat/impressum', {
        headers: { cookie: rememberedLocaleCookie('en').split(';')[0] },
      }),
    );
    expect(english.headers.get('location')).toBe(
      'https://wahl.chat/en/impressum',
    );
  });
});
