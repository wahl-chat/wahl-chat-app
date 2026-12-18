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
  it('reads the other languages the chat answers in', () => {
    expect(
      answerLanguage(
        'Zieloni głosowali przeciwko ustawie, ponieważ nie ma na to pieniędzy.',
      ),
    ).toBe('pl');
    expect(
      answerLanguage(
        'Yeşiller bu yasaya karşı oy verdi, çünkü kesintiler için değil.',
      ),
    ).toBe('tr');
    expect(answerLanguage('Зелені голосували проти закону.')).toBe('uk');
    expect(answerLanguage('صوّت حزب الخضر ضد القانون.')).toBe('ar');
  });
  it('is not swayed by a quoted name', () => {
    expect(
      answerLanguage('Die Abgeordnete Łucja Wójcik stimmte gegen das Gesetz.'),
    ).toBe('de');
  });
  it('falls back to German', () => {
    expect(answerLanguage('')).toBe('de');
  });
});
