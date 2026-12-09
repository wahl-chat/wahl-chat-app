import { describe, expect, it } from 'bun:test';
import type { DeckCard } from '@/lib/stimmts/deck';
import { SEATING_ORDER } from '@/lib/stimmts/parties';
import { withIntl } from '@/lib/testing/with-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import CardDeck from './card-deck';

function card(number: number, score: number): DeckCard {
  return {
    number,
    playDate: `2026-11-${String(number).padStart(2, '0')}`,
    title: `Titel ${number}`,
    shortName: `Der Fall ${number}`,
    topic: 'Energie',
    score,
    verdicts: SEATING_ORDER.map((partyId) => ({ partyId, correct: true })),
    href: number === 3 ? '/stimmts' : `/stimmts?tag=${number}`,
  };
}

const CARDS = [card(3, 4), card(2, 2), card(1, 5)];

describe('CardDeck', () => {
  it('opens the newest card with one link to its result', () => {
    const markup = renderToStaticMarkup(withIntl(<CardDeck cards={CARDS} />));
    expect(markup.match(/Ergebnis ansehen/g)?.length).toBe(2);
    expect(markup.match(/<a /g)?.length).toBe(1);
    expect(markup).toContain('href="/stimmts"');
    expect(markup).not.toContain('href="/stimmts?tag=');
    expect(markup).toContain('Deine Stimmkarten');
  });

  it('draws the others as strips naming day and score', () => {
    const markup = renderToStaticMarkup(withIntl(<CardDeck cards={CARDS} />));
    expect(markup.match(/<button /g)?.length).toBe(2);
    expect(markup).not.toContain('aria-expanded');
    expect(markup).toContain('Stimmkarte vom 2. November, 2 von 5 richtig');
    expect(markup).toContain('Stimmkarte vom 1. November, 5 von 5 richtig');
    expect(markup).toContain('Der Fall 2');
    expect(markup).toContain('Mo, 2. Nov.');
    expect(markup).toContain('<h1');
  });

  it('says where the cards will gather when there are none', () => {
    const markup = renderToStaticMarkup(withIntl(<CardDeck cards={[]} />));
    expect(markup).toContain('Hier sammeln sich deine Stimmkarten');
    expect(markup).not.toContain('<button');
  });

  it('names the cards in English on the English site', () => {
    const markup = renderToStaticMarkup(
      withIntl(<CardDeck cards={CARDS} />, 'en'),
    );
    expect(markup).toContain('Your ballot cards');
    expect(markup).toContain(
      'Ballot card for 2 November, 2 of 5 right. Unfold',
    );
    expect(markup).toContain('Mon, 2 Nov');
    expect(markup).toContain('See result');
  });

  it('draws every card, open or folded, in the Stimmkarte’s ink', () => {
    const markup = renderToStaticMarkup(withIntl(<CardDeck cards={CARDS} />));
    expect(markup).not.toContain('bg-[var(--daily-canvas)]');
    // The open card, its footer, and the two strips.
    expect(markup.match(/bg-\[var\(--daily-ink\)\]/g)?.length).toBe(4);
  });
});
