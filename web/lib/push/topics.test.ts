import { describe, expect, it } from 'bun:test';
import {
  normalizeTopics,
  parseSubscriptionDelete,
  parseSubscriptionUpsert,
} from './topics';

describe('parseSubscriptionUpsert', () => {
  const valid = {
    token: 'fcm-token',
    topics: ['hot_topic', 'stimmts', 'stimmts'],
    locale: 'en',
    display_mode: 'standalone',
  };

  it('accepts a choice and puts its topics in list order, each once', () => {
    const parsed = parseSubscriptionUpsert(valid);
    expect(parsed).toEqual({
      ok: true,
      data: {
        token: 'fcm-token',
        topics: ['stimmts', 'hot_topic'],
        locale: 'en',
        displayMode: 'standalone',
      },
    });
  });

  it('reads an unknown display mode as the browser', () => {
    const parsed = parseSubscriptionUpsert({ ...valid, display_mode: 'x' });
    expect(parsed.ok && parsed.data.displayMode).toBe('browser');
  });

  it('refuses no topics: turning push off is a DELETE', () => {
    expect(parseSubscriptionUpsert({ ...valid, topics: [] }).ok).toBe(false);
  });

  it('refuses topics outside the closed list', () => {
    expect(
      parseSubscriptionUpsert({ ...valid, topics: ['stimmts', 'migration'] })
        .ok,
    ).toBe(false);
  });

  it('refuses a missing or oversized token and an unknown locale', () => {
    expect(parseSubscriptionUpsert({ ...valid, token: '' }).ok).toBe(false);
    expect(
      parseSubscriptionUpsert({ ...valid, token: 'x'.repeat(1025) }).ok,
    ).toBe(false);
    expect(parseSubscriptionUpsert({ ...valid, locale: 'fr' }).ok).toBe(false);
    expect(parseSubscriptionUpsert(null).ok).toBe(false);
  });
});

describe('parseSubscriptionDelete', () => {
  it('needs a token', () => {
    expect(parseSubscriptionDelete({ token: 't' })).toEqual({
      ok: true,
      data: { token: 't' },
    });
    expect(parseSubscriptionDelete({}).ok).toBe(false);
    expect(parseSubscriptionDelete('t').ok).toBe(false);
  });
});

describe('normalizeTopics', () => {
  it('keeps list order', () => {
    expect(normalizeTopics(['hot_topic', 'stimmts'])).toEqual([
      'stimmts',
      'hot_topic',
    ]);
  });
});
