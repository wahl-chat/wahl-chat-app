import { afterEach, describe, expect, it, mock } from 'bun:test';
import { NextRequest } from 'next/server';
import { POST } from './route';

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

/** The language the proxy forwards for a page in ``language``. */
async function forwardedLanguage(language: unknown): Promise<unknown> {
  let sent: Record<string, unknown> = {};
  globalThis.fetch = mock(async (_url: unknown, init?: RequestInit) => {
    sent = JSON.parse(String(init?.body));
    return new Response('', { status: 200 });
  }) as unknown as typeof fetch;
  await POST(
    new NextRequest('http://localhost/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Wie hat die SPD abgestimmt?' }],
        language,
      }),
    }),
  );
  return sent.language;
}

describe('the chat proxy', () => {
  it('forwards every page language the site speaks', async () => {
    for (const language of ['de', 'de-simple', 'en', 'pl', 'tr', 'uk', 'ar']) {
      expect(await forwardedLanguage(language)).toBe(language);
    }
  });

  it('reads anything else as German', async () => {
    expect(await forwardedLanguage('fr')).toBe('de');
    expect(await forwardedLanguage(undefined)).toBe('de');
  });
});
