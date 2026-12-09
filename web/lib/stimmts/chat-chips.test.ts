import { describe, expect, it } from 'bun:test';
import { chatPresetFromParam } from '@/lib/chat-anchor';
import { STIMMTS_CHAT_ENABLED, chatChips, stimmtsChatHref } from './chat-chips';
import { FIXTURE_PUZZLES } from './fixtures';

const base = FIXTURE_PUZZLES[0];

describe('chatChips', () => {
  it('is switched on, now that the general chat serves /chat', () => {
    expect(STIMMTS_CHAT_ENABLED).toBe(true);
  });

  it('offers one chip: the reasons given, asked with the "why" preset', () => {
    expect(chatChips('de')).toEqual([
      {
        id: 'reasons',
        question: 'Welche Gründe wurden für die Abstimmung genannt?',
        preset: 'why',
      },
    ]);
  });

  it('asks in English on the English site', () => {
    expect(chatChips('en')[0].question).toBe(
      'What reasons were given for the vote?',
    );
  });

  it('names no party, so every Fraktion gets its reasons', () => {
    for (const name of ['Linke', 'SPD', 'Grüne', 'Union', 'AfD']) {
      expect(chatChips('de')[0].question).not.toContain(name);
    }
  });
});

describe('stimmtsChatHref', () => {
  it('links to /chat with the question and the poll id', () => {
    const url = new URL(stimmtsChatHref(base, 'Warum?'), 'https://wahl.chat');
    expect(url.pathname).toBe('/chat');
    expect(url.searchParams.get('q')).toBe('Warum?');
    expect(url.searchParams.get('poll_id')).toBe(String(base.pollId));
  });

  it('trims the question', () => {
    const url = new URL(
      stimmtsChatHref(base, '  Warum?  \n'),
      'https://wahl.chat',
    );
    expect(url.searchParams.get('q')).toBe('Warum?');
  });

  it('has no party_id, and no preset for a typed question', () => {
    const url = new URL(stimmtsChatHref(base, 'Warum?'), 'https://wahl.chat');
    expect([...url.searchParams.keys()].sort()).toEqual(['poll_id', 'q']);
  });

  it("passes a chip's preset on, in a form the full chat accepts", () => {
    const url = new URL(
      stimmtsChatHref(base, 'Warum?', 'why'),
      'https://wahl.chat',
    );
    expect(
      chatPresetFromParam(url.searchParams.get('preset') ?? undefined),
    ).toBe('why');
  });

  it('encodes umlauts and quotes', () => {
    const question = 'Warum „Nein“ & „Enthaltung“ bei Grünen?';
    const href = stimmtsChatHref(base, question);
    expect(href).not.toContain(' ');
    expect(href).not.toContain('&Enthaltung');
    expect(new URL(href, 'https://wahl.chat').searchParams.get('q')).toBe(
      question,
    );
  });
});
