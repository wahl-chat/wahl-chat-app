import { describe, expect, it } from 'bun:test';
import { answerLanguage } from './chat-language';

describe('answerLanguage', () => {
  it('reads English and German answers', () => {
    expect(
      answerLanguage('The Greens voted against the bill because of the cuts.'),
    ).toBe('en');
    expect(
      answerLanguage('Die Grünen stimmten gegen das Gesetz, weil es kürzt.'),
    ).toBe('de');
  });
  it('falls back to German', () => {
    expect(answerLanguage('')).toBe('de');
  });
});
