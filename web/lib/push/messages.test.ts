import { describe, expect, it } from 'bun:test';
import {
  BODY_MAX,
  TITLE_MAX,
  clip,
  hotTopicMessage,
  openedKind,
  stimmtsMessage,
} from './messages';

describe('clip', () => {
  it('leaves short texts alone, apart from spacing', () => {
    expect(clip('  Heute:   Das Tempolimit 130 ', 40)).toBe(
      'Heute: Das Tempolimit 130',
    );
  });

  it('cuts at a word and marks the cut', () => {
    const cut = clip('Bundestag stimmt heute über das Rentenpaket ab', 30);
    expect(cut).toBe('Bundestag stimmt heute über…');
    expect(cut.length).toBeLessThanOrEqual(30);
  });

  it('cuts a single long word where it must', () => {
    const cut = clip('Rindfleischetikettierungsüberwachungsaufgaben', 20);
    expect(cut.length).toBe(20);
    expect(cut.endsWith('…')).toBe(true);
  });
});

describe('stimmtsMessage', () => {
  it('opens the game, counted as opened from a push', () => {
    const message = stimmtsMessage({
      title: 'Stimmt’s? Teste dein Wissen.',
      body: 'Heute: Das Tempolimit 130',
      play: 'Jetzt spielen',
    });
    expect(message.path).toBe('/stimmts?via=push-stimmts');
    expect(message.actions).toEqual([
      { action: 'open', title: 'Jetzt spielen' },
    ]);
    expect(message.image).toBeUndefined();
  });

  it('keeps title and body within what iOS shows', () => {
    const message = stimmtsMessage({
      title: 'x '.repeat(40),
      body: 'y '.repeat(100),
      play: 'p',
    });
    expect(message.title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(message.body.length).toBeLessThanOrEqual(BODY_MAX);
  });
});

describe('hotTopicMessage', () => {
  const texts = {
    title: 'Hot Topic',
    headline: 'Bundestag stimmt heute über das Rentenpaket ab',
    read: 'Lesen',
    later: 'Später',
  };

  it('opens the item over the feed, with the poster when there is one', () => {
    const message = hotTopicMessage(
      texts,
      '2026-12-04_d12-rente',
      'https://x/p.webp',
    );
    expect(message.path).toBe('/?item=2026-12-04_d12-rente&via=push-hot_topic');
    expect(message.image).toBe('https://x/p.webp');
    expect(message.actions.map((a) => a.action)).toEqual(['open', 'later']);
  });

  it('has no image without a poster', () => {
    expect(hotTopicMessage(texts, 'id', null).image).toBeUndefined();
  });
});

describe('openedKind', () => {
  it('reads only our own markers', () => {
    expect(openedKind('push-stimmts')).toBe('stimmts');
    expect(openedKind('push-hot_topic')).toBe('hot_topic');
    expect(openedKind('push')).toBeNull();
    expect(openedKind(null)).toBeNull();
  });
});
