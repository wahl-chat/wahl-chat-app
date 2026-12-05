import { describe, expect, it } from 'bun:test';
import type { DebateFacts, FeedItem } from '@/lib/firebase/firebase.types';
import en from '@/messages/en';
import { createTranslator } from 'next-intl';
import {
  type FeedPick,
  feedPicks,
  filterPicks,
  starterQuestions,
} from './chat-feed';

const GENERAL = ['Woche?', 'Debatten?', 'Gesetze?', 'Abstimmungen?'];

function item(
  id: string,
  date: string,
  rank: number,
  overrides: {
    headline?: string;
    questions?: string[];
    status?: FeedItem['status'];
    heat?: { interjections: number; minutes: number };
  } = {},
): FeedItem {
  return {
    id,
    kind: overrides.heat ? 'debate' : 'vote',
    edition_id: `bundestag_${date}`,
    parliament: 'bundestag',
    parliament_name: 'Bundestag',
    region: 'DE',
    date,
    rank,
    topics: ['health_care'],
    status: overrides.status ?? 'published',
    debate: overrides.heat
      ? ({
          interjections: overrides.heat.interjections,
          debate_minutes: overrides.heat.minutes,
        } as DebateFacts)
      : null,
    vote: null,
    content: {
      de: {
        headline: overrides.headline ?? id,
        teaser: null,
        key_points: [],
        positions: [],
        suggested_questions: overrides.questions ?? [],
        quote_translation: null,
        origin: 'generated',
      },
    },
  };
}

describe('feedPicks', () => {
  it('keeps published items, newest day first, agenda order within', () => {
    const picks = feedPicks(
      [
        item('a', '2026-11-12', 2),
        item('b', '2026-11-13', 1),
        item('c', '2026-11-12', 0),
        item('d', '2026-11-13', 0, { status: 'retracted' }),
      ],
      'de',
    );
    expect(picks.map((p) => p.id)).toEqual(['b', 'c', 'a']);
  });

  it('measures heat for debates only', () => {
    const [debate, vote] = feedPicks(
      [
        item('d', '2026-11-13', 0, {
          heat: { interjections: 30, minutes: 60 },
        }),
        item('v', '2026-11-13', 1),
      ],
      'de',
    );
    expect(debate.heat).toBe(0.5);
    expect(vote.heat).toBeNull();
  });

  it('drops blank questions', () => {
    const [pick] = feedPicks(
      [item('a', '2026-11-13', 0, { questions: ['', 'Warum?'] })],
      'de',
    );
    expect(pick.questions).toEqual(['Warum?']);
  });

  it("offers the reader's language, German until translated", () => {
    const german = item('a', '2026-11-13', 0, {
      headline: 'Mietpreisbremse',
      questions: ['Warum?'],
    });
    const translated: FeedItem = {
      ...german,
      id: 'b',
      content: {
        ...german.content,
        en: {
          ...german.content.de,
          headline: 'Rent cap',
          suggested_questions: ['Why?'],
        },
      },
    };
    const [first, second] = feedPicks([german, translated], 'en');
    expect([first.headline, first.questions]).toEqual([
      'Mietpreisbremse',
      ['Warum?'],
    ]);
    expect([second.headline, second.questions]).toEqual(['Rent cap', ['Why?']]);
  });
});

describe('filterPicks', () => {
  const picks = feedPicks(
    [
      item('a', '2026-11-13', 0, { headline: 'Mietpreisbremse verlängert' }),
      item('b', '2026-11-13', 1, { headline: 'Bundeswehr in Litauen' }),
    ],
    'de',
  );

  it('matches every term, ignoring case', () => {
    expect(filterPicks(picks, 'MIET verl', 'de').map((p) => p.id)).toEqual([
      'a',
    ]);
    expect(filterPicks(picks, 'miet litauen', 'de')).toEqual([]);
  });

  it('returns everything for an empty query', () => {
    expect(filterPicks(picks, '  ', 'en')).toHaveLength(2);
  });
});

describe('starterQuestions', () => {
  const picks: FeedPick[] = feedPicks(
    [
      item('old', '2026-11-06', 0, { questions: ['Alt?'] }),
      item('calm', '2026-11-13', 0, {
        questions: ['Ruhig?'],
        heat: { interjections: 1, minutes: 60 },
      }),
      item('hot', '2026-11-13', 1, {
        questions: ['Heiß?', 'Noch eine?'],
        heat: { interjections: 60, minutes: 60 },
      }),
      item('vote', '2026-11-13', 2, { questions: ['Abgestimmt?'] }),
      item('silent', '2026-11-13', 3),
      item('more', '2026-11-13', 4, { questions: ['Viertes?'] }),
    ],
    'de',
  );

  it("leads with the week question, then the newest day's liveliest items", () => {
    expect(starterQuestions(picks, GENERAL)).toEqual([
      { question: 'Woche?' },
      { question: 'Heiß?', feedItemId: 'hot' },
      { question: 'Ruhig?', feedItemId: 'calm' },
      { question: 'Abgestimmt?', feedItemId: 'vote' },
    ]);
  });

  it("offers an anchored item's own questions", () => {
    expect(starterQuestions(picks, GENERAL, 'hot')).toEqual([
      { question: 'Heiß?', feedItemId: 'hot' },
      { question: 'Noch eine?', feedItemId: 'hot' },
    ]);
  });

  it('falls back to general questions without a feed', () => {
    const questions = starterQuestions([], GENERAL, 'unknown');
    expect(questions).toEqual(GENERAL.map((question) => ({ question })));
  });

  it('asks the general questions in English under /en', () => {
    const t = createTranslator({
      locale: 'en',
      messages: en,
      namespace: 'generalChat.starters',
    });
    const general = [t('week'), t('debating')];
    expect(starterQuestions(picks, general)[0]).toEqual({
      question: 'What happened in the Bundestag this week?',
    });
    expect(starterQuestions([], general)[1].question).toBe(
      'What is the Bundestag debating right now?',
    );
  });
});
