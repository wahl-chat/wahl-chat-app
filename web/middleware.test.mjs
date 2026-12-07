import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';
import { NextRequest } from 'next/server';
import {
  DEFAULT_CONTEXT_ID,
  GENERAL_CONTEXT_ID,
  REGION_CONTEXTS,
} from './lib/constants';
import { config, middleware } from './middleware';

afterEach(() => setSystemTime());

function requestFrom(url, region) {
  return new NextRequest(url, {
    headers: region
      ? {
          'x-vercel-ip-country': 'DE',
          'x-vercel-ip-country-region': region,
        }
      : {},
  });
}

describe('geo routing', () => {
  // Legacy links name no election of their own, so the region picks one. They
  // are the only requests allowed to vary by requester.
  test('falls back for past elections and keeps upcoming regional contexts', async () => {
    setSystemTime(new Date('2026-08-21T00:00:00Z'));

    for (const [region, context] of Object.entries(REGION_CONTEXTS)) {
      const response = await middleware(
        requestFrom('https://wahl.chat/sources', region),
      );
      const isPast =
        new Date(context.electionDate).getTime() <
        Date.now() - 5 * 24 * 60 * 60 * 1000;
      const expectedContext = isPast ? DEFAULT_CONTEXT_ID : context.contextId;

      expect(response.headers.get('location')).toBe(
        `https://wahl.chat/${expectedContext}/sources`,
      );
    }
  });

  test('an unmapped region falls back to the default election', async () => {
    const response = await middleware(
      requestFrom('https://wahl.chat/sources', 'HH'),
    );

    expect(response.headers.get('location')).toBe(
      `https://wahl.chat/${DEFAULT_CONTEXT_ID}/sources`,
    );
  });
});

describe('the landing page', () => {
  // / holds the site's inbound links. Redirecting it sent crawlers and German
  // visitors to different elections and pointed every backlink at a redirect
  // instead of a page, so it must return content for everyone alike.
  test('is never redirected, whatever the request says about its origin', async () => {
    setSystemTime(new Date('2026-08-21T00:00:00Z'));

    for (const region of [undefined, ...Object.keys(REGION_CONTEXTS)]) {
      const response = await middleware(
        requestFrom('https://wahl.chat/', region),
      );

      expect(response.headers.get('location')).toBeNull();
    }
  });
});

describe('legacy context-less URLs', () => {
  test('bare paths land permanently on /, so their link equity consolidates', async () => {
    const response = await middleware(requestFrom('https://wahl.chat/session'));

    expect(response.headers.get('location')).toBe('https://wahl.chat/');
    expect(response.status).toBe(308);
  });

  test('bare /chat serves the general chat under its own URL, keeping its parameters', async () => {
    const response = await middleware(
      requestFrom(
        'https://wahl.chat/chat?q=Wer%20war%20dagegen%3F&feed_item=bundestag_2026-07-10_v7&poll_id=7',
      ),
    );

    expect(response.headers.get('location')).toBeNull();
    const rewrite = new URL(response.headers.get('x-middleware-rewrite'));
    expect(rewrite.pathname).toBe(`/de/${GENERAL_CONTEXT_ID}/session`);
    expect(rewrite.searchParams.get('q')).toBe('Wer war dagegen?');
    expect(rewrite.searchParams.get('feed_item')).toBe(
      'bundestag_2026-07-10_v7',
    );
    expect(rewrite.searchParams.get('poll_id')).toBe('7');
  });

  test('the chat landing page is served, not taken for an election', async () => {
    const response = await middleware(
      requestFrom('https://wahl.chat/election-chat'),
    );

    expect(response.headers.get('location')).toBeNull();
  });

  test('paths carrying a party or session keep a context, temporarily', async () => {
    const party = await middleware(requestFrom('https://wahl.chat/chat/spd'));
    expect(party.headers.get('location')).toBe(
      `https://wahl.chat/${DEFAULT_CONTEXT_ID}/session?party_id=spd`,
    );
    expect(party.status).toBe(307);

    const session = await middleware(
      requestFrom('https://wahl.chat/session/abc'),
    );
    expect(session.headers.get('location')).toBe(
      `https://wahl.chat/${DEFAULT_CONTEXT_ID}/session/abc`,
    );
  });

  test('unknown paths are left to the route, which 404s them', async () => {
    for (const path of ['/foo', '/news', '/feed', '/bundestag']) {
      const response = await middleware(
        requestFrom(`https://wahl.chat${path}`),
      );

      expect(response.headers.get('location')).toBeNull();
    }
  });

  test('a path merely starting with the same letters is not a legacy /chat URL', async () => {
    const response = await middleware(requestFrom('https://wahl.chat/chatfoo'));

    expect(response.headers.get('location')).toBeNull();
  });
});

describe('the budget kill switch', () => {
  const configuredBudgetSpent = process.env.BUDGET_SPENT;

  afterEach(() => {
    // Empty reads as "not spent": the switch only trips on the exact string.
    process.env.BUDGET_SPENT = configuredBudgetSpent ?? '';
  });

  test('sends the site to /budget-spent without redirecting it to itself', async () => {
    process.env.BUDGET_SPENT = 'true';

    const landing = await middleware(requestFrom('https://wahl.chat/'));
    expect(landing.headers.get('location')).toBe(
      'https://wahl.chat/budget-spent',
    );

    // /budget-spent is itself a static page: redirecting it here would loop.
    const killSwitchPage = await middleware(
      requestFrom('https://wahl.chat/budget-spent'),
    );
    expect(killSwitchPage.headers.get('location')).toBeNull();
  });

  test('never diverts the metadata routes', async () => {
    process.env.BUDGET_SPENT = 'true';

    for (const path of [
      '/sitemap.xml',
      '/robots.txt',
      '/manifest.webmanifest',
    ]) {
      const response = await middleware(
        requestFrom(`https://wahl.chat${path}`),
      );

      expect(response.headers.get('location')).toBeNull();
    }
  });
});

describe('English pages', () => {
  test('the chat landing page is served under its prefix', async () => {
    const response = await middleware(
      requestFrom('https://wahl.chat/en/election-chat'),
    );

    expect(response.headers.get('location')).toBeNull();
  });

  test('bare /chat serves the general chat in the language it was reached in', async () => {
    const response = await middleware(
      requestFrom('https://wahl.chat/en/chat?q=Who%20voted%20against%3F'),
    );

    expect(response.headers.get('location')).toBeNull();
    const rewrite = new URL(response.headers.get('x-middleware-rewrite'));
    expect(rewrite.pathname).toBe(`/en/${GENERAL_CONTEXT_ID}/session`);
    expect(rewrite.searchParams.get('q')).toBe('Who voted against?');
  });

  test('legacy context-less URLs keep the language', async () => {
    const response = await middleware(
      requestFrom('https://wahl.chat/en/sources'),
    );

    expect(response.headers.get('location')).toBe(
      `https://wahl.chat/en/${DEFAULT_CONTEXT_ID}/sources`,
    );
  });

  test('unknown paths are left to the route, which 404s them', async () => {
    for (const path of ['/en/foo', '/en/news']) {
      const response = await middleware(
        requestFrom(`https://wahl.chat${path}`),
      );

      expect(response.headers.get('location')).toBeNull();
    }
  });

  test('a reader who chose English is sent there from prefix-less links', async () => {
    const request = new NextRequest('https://wahl.chat/how-to?x=1', {
      headers: { cookie: 'NEXT_LOCALE=en' },
    });
    const response = await middleware(request);

    expect(response.headers.get('location')).toBe(
      'https://wahl.chat/en/how-to?x=1',
    );
  });
});

describe('matcher', () => {
  // Next compiles the matcher like this regex; the share image is a route
  // handler outside app/[locale] that next-intl must not see.
  const matched = (path) => new RegExp(`^${config.matcher[0]}$`).test(path);

  test('leaves the Stimmt’s? share route alone and handles its pages', () => {
    expect(matched('/stimmts/share')).toBe(false);
    expect(matched('/stimmts')).toBe(true);
    expect(matched('/stimmts/karten')).toBe(true);
    expect(matched('/en/stimmts')).toBe(true);
  });
});
