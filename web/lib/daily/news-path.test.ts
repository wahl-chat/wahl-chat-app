import { describe, expect, it } from 'bun:test';
import { newsItemPath } from './news-path';

describe('newsItemPath', () => {
  it("is the item's page without a language", () => {
    expect(newsItemPath('bundestag_2026-11-27_d113-top11')).toBe(
      '/news/bundestag_2026-11-27_d113-top11',
    );
  });

  it('keeps a local preview key readable', () => {
    expect(newsItemPath('bundestag_2026-11-27~s1')).toBe(
      '/news/bundestag_2026-11-27~s1',
    );
  });
});
