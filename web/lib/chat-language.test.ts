import { describe, expect, it } from 'bun:test';
import { answerLanguage } from './chat-language';

describe('answerLanguage', () => {
  it("follows the site's language, not the answer's wording", () => {
    expect(answerLanguage('en')).toBe('en');
    expect(answerLanguage('de')).toBe('de');
  });
  it('falls back to German', () => {
    expect(answerLanguage('')).toBe('de');
  });
});
