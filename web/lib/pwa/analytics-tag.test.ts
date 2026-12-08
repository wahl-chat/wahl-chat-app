import { describe, expect, it } from 'bun:test';
import { tagAppUrl } from './analytics-tag';

describe('tagAppUrl', () => {
  it('marks a URL as sent from the app', () => {
    expect(tagAppUrl('https://wahl.chat/stimmts?tag=3')).toBe(
      'https://wahl.chat/stimmts?tag=3&utm_source=app',
    );
  });

  it('keeps a campaign source the app was opened with', () => {
    expect(tagAppUrl('https://wahl.chat/?utm_source=newsletter')).toBe(
      'https://wahl.chat/?utm_source=newsletter',
    );
  });
});
