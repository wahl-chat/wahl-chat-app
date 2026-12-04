import { describe, expect, it } from 'bun:test';
import { originFromHeaders } from './request-origin';

const fake = (entries: Record<string, string>) => ({
  get: (key: string) => entries[key] ?? null,
});

describe('originFromHeaders', () => {
  it('prefers the forwarded host and protocol a proxy reports', () => {
    expect(
      originFromHeaders(
        fake({
          'x-forwarded-host': 'dev.wahl.chat',
          'x-forwarded-proto': 'https',
          host: 'internal',
        }),
      ),
    ).toBe('https://dev.wahl.chat');
  });

  it('uses plain http for localhost without a forwarded protocol', () => {
    expect(originFromHeaders(fake({ host: 'localhost:3000' }))).toBe(
      'http://localhost:3000',
    );
  });

  it('uses https for any other host without a forwarded protocol', () => {
    expect(originFromHeaders(fake({ host: 'wahl.chat' }))).toBe(
      'https://wahl.chat',
    );
  });

  it('falls back to the production site without a host', () => {
    expect(originFromHeaders(fake({}))).toBe('https://wahl.chat');
    expect(originFromHeaders(fake({ host: '' }))).toBe('https://wahl.chat');
  });
});
