import { describe, expect, it } from 'bun:test';
import type { FeedItem } from '@/lib/firebase/firebase.types';
import {
  anchorCard,
  chatAnchorFromParams,
  chatPresetFromParam,
  sanitizeChatAnchor,
} from './chat-anchor';

const VOTE_ITEM: FeedItem = {
  id: 'bundestag_2026-07-10_v7',
  kind: 'vote',
  edition_id: 'bundestag_2026-07-10',
  parliament: 'bundestag',
  parliament_name: 'Bundestag',
  region: 'DE',
  date: '2026-07-10',
  rank: 0,
  topics: ['health_care'],
  status: 'published',
  debate: null,
  vote: {
    poll_id: 7,
    official_title: 'Gesetzentwurf',
    outcome: 'angenommen',
    citation_url: null,
    description: null,
    parties: [],
  },
  content: {
    de: {
      headline: 'Stabile Kassenbeiträge',
      teaser: null,
      key_points: [],
      positions: [],
      suggested_questions: [],
      quote_translation: null,
      origin: 'generated',
    },
  },
};

describe('chatAnchorFromParams', () => {
  it('reads a feed item, which wins over a poll id', () => {
    expect(
      chatAnchorFromParams({
        feed_item: 'bundestag_2026-07-10_d90-top17',
        poll_id: '7',
      }),
    ).toEqual({ feed_item_id: 'bundestag_2026-07-10_d90-top17' });
  });

  it('reads a poll id as a number', () => {
    expect(chatAnchorFromParams({ poll_id: ['6402'] })).toEqual({
      poll_id: 6402,
    });
  });

  it('ignores malformed values', () => {
    expect(chatAnchorFromParams({})).toBeUndefined();
    expect(chatAnchorFromParams({ feed_item: '../x y' })).toBeUndefined();
    expect(chatAnchorFromParams({ poll_id: '-1' })).toBeUndefined();
    expect(chatAnchorFromParams({ poll_id: '0' })).toBeUndefined();
    expect(chatAnchorFromParams({ poll_id: '12abc' })).toBeUndefined();
  });
});

describe('sanitizeChatAnchor', () => {
  it('keeps exactly one well-formed key', () => {
    expect(
      sanitizeChatAnchor({ feed_item_id: 'bundestag_2026-07-10_v7', x: 1 }),
    ).toEqual({ feed_item_id: 'bundestag_2026-07-10_v7' });
    expect(sanitizeChatAnchor({ poll_id: 7 })).toEqual({ poll_id: 7 });
  });

  it('drops anything else', () => {
    expect(sanitizeChatAnchor(undefined)).toBeUndefined();
    expect(sanitizeChatAnchor('bundestag')).toBeUndefined();
    expect(sanitizeChatAnchor({ poll_id: 1.5 })).toBeUndefined();
    expect(sanitizeChatAnchor({ feed_item_id: 'a b' })).toBeUndefined();
  });
});

describe('anchorCard', () => {
  it('shows a vote item with kind, title, date, outcome and the way back', () => {
    expect(anchorCard({ feed_item_id: VOTE_ITEM.id }, 'de', VOTE_ITEM)).toEqual(
      {
        kind: 'vote',
        title: 'Stabile Kassenbeiträge',
        pollId: null,
        date: '10. Juli 2026',
        stage: null,
        outcome: 'angenommen',
        back: {
          itemId: 'bundestag_2026-07-10_v7',
          href: '/?item=bundestag_2026-07-10_v7&land=de',
          kind: 'vote',
        },
      },
    );
  });

  it('reads the English text and date in English, German until translated', () => {
    const translated: FeedItem = {
      ...VOTE_ITEM,
      content: {
        ...VOTE_ITEM.content,
        en: { ...VOTE_ITEM.content.de, headline: 'Stable contributions' },
      },
    };
    const card = anchorCard({ feed_item_id: VOTE_ITEM.id }, 'en', translated);
    expect(card?.title).toBe('Stable contributions');
    expect(card?.date).toBe('10 July 2026');
    expect(
      anchorCard({ feed_item_id: VOTE_ITEM.id }, 'en', VOTE_ITEM)?.title,
    ).toBe('Stabile Kassenbeiträge');
  });

  it('calls a debate item a debate, without an outcome', () => {
    const card = anchorCard({ feed_item_id: 'd' }, 'de', {
      ...VOTE_ITEM,
      id: 'd',
      kind: 'debate',
      vote: null,
    });
    expect(card?.kind).toBe('debate');
    expect(card?.outcome).toBeNull();
    expect(card?.back?.kind).toBe('debate');
  });

  it('shows nothing for a missing or retracted item', () => {
    expect(anchorCard({ feed_item_id: 'gone' }, 'de', null)).toBeNull();
    expect(
      anchorCard({ feed_item_id: VOTE_ITEM.id }, 'de', {
        ...VOTE_ITEM,
        status: 'retracted',
      }),
    ).toBeNull();
  });

  it('shows a bare poll id as a plain vote card', () => {
    expect(anchorCard({ poll_id: 6402 }, 'de', null)).toEqual({
      kind: 'vote',
      title: null,
      pollId: 6402,
      date: null,
      stage: null,
      outcome: null,
      back: null,
    });
  });
});

describe('procedure anchors', () => {
  it('reads a procedure from the URL and keeps it when sanitized', () => {
    expect(chatAnchorFromParams({ procedure: '338366' })).toEqual({
      vorgang_id: '338366',
    });
    expect(sanitizeChatAnchor({ vorgang_id: '338366' })).toEqual({
      vorgang_id: '338366',
    });
    expect(chatAnchorFromParams({ procedure: '33x' })).toBeUndefined();
    expect(sanitizeChatAnchor({ vorgang_id: 338366 })).toBeUndefined();
  });

  it('shows the procedure with where it stands, once loaded', () => {
    const anchor = { vorgang_id: '338366' };
    expect(anchorCard(anchor, 'de', null, null)).toBeNull();
    expect(
      anchorCard(anchor, 'de', null, {
        vorgang_id: '338366',
        titel: 'Haushaltsbegleitgesetz 2027',
        latest_stage: 'Beschlussempfehlung und Bericht',
        latest_stage_on: '2026-11-16',
      }),
    ).toEqual({
      kind: 'procedure',
      title: 'Haushaltsbegleitgesetz 2027',
      pollId: null,
      date: '16. November 2026',
      stage: 'Ausschuss: Empfehlung',
      outcome: null,
      back: null,
    });
  });

  it('shows the translated title in English, German until there is one', () => {
    const anchor = { vorgang_id: '338366' };
    const procedure = {
      vorgang_id: '338366',
      titel: 'Haushaltsbegleitgesetz 2027',
      latest_stage: null,
      latest_stage_on: null,
    };
    expect(anchorCard(anchor, 'en', null, procedure)?.title).toBe(
      'Haushaltsbegleitgesetz 2027',
    );
    const translated = {
      ...procedure,
      translations: {
        en: { titel: 'Budget Accompanying Act 2027', summaries: {} },
      },
    };
    expect(anchorCard(anchor, 'en', null, translated)?.title).toBe(
      'Budget Accompanying Act 2027',
    );
    expect(anchorCard(anchor, 'de', null, translated)?.title).toBe(
      'Haushaltsbegleitgesetz 2027',
    );
  });

  it('names the third reading with the second and leads back to the item', () => {
    const card = anchorCard(
      { vorgang_id: '338341' },
      'de',
      null,
      {
        vorgang_id: '338341',
        titel: 'Gesetz zur Reform des Nachrichtendienstrechts',
        latest_stage: '3. Beratung',
        latest_stage_on: '2026-11-13',
      },
      {
        id: 'bundestag_2026-11-13_v6771',
        region: 'DE',
        kind: 'vote',
        status: 'published',
      } as FeedItem,
    );
    expect(card?.stage).toBe('2./3. Lesung');
    expect(card?.date).toBe('13. November 2026');
    expect(card?.back?.href).toContain('item=bundestag_2026-11-13_v6771');
    expect(card?.back?.kind).toBe('vote');
  });
});

describe('chatPresetFromParam', () => {
  it('keeps the two presets and drops anything else', () => {
    expect(chatPresetFromParam('why')).toBe('why');
    expect(chatPresetFromParam(['ask', 'why'])).toBe('ask');
    expect(chatPresetFromParam('cache')).toBeUndefined();
    expect(chatPresetFromParam(undefined)).toBeUndefined();
  });
});
