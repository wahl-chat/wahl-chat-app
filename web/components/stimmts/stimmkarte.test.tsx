import { describe, expect, it } from 'bun:test';
import { SEATING_ORDER } from '@/lib/stimmts/parties';
import { renderToStaticMarkup } from 'react-dom/server';
import Stimmkarte from './stimmkarte';

const CARD = {
  playDate: '2026-11-15',
  title: 'Tankrabatt für Benzin und Diesel',
  topic: 'Energie',
};

const V = SEATING_ORDER.map((partyId, index) => ({
  partyId,
  correct: index % 2 === 0,
}));

describe('Stimmkarte', () => {
  it('names the card to be cast by its day and score', () => {
    const markup = renderToStaticMarkup(
      <Stimmkarte {...CARD} score={4} onCast={() => {}} />,
    );
    expect(markup).toContain(
      'aria-label="Stimmkarte vom 15. November, 4 von 5 richtig. In die Urne werfen"',
    );
    expect(markup).not.toContain('<h1');
  });

  it('draws a static card in the feed look with its day and score', () => {
    const markup = renderToStaticMarkup(
      <Stimmkarte {...CARD} score={4} verdicts={V} />,
    );
    expect(markup).toContain(
      'aria-label="Stimmkarte vom 15. November, 4 von 5 richtig"',
    );
    expect(markup).toContain('4/5 richtig');
    expect(markup).not.toContain('<h1');
    expect(markup).not.toContain('<button');
  });

  it('stamps a missed day as Verpasst without verdicts', () => {
    const markup = renderToStaticMarkup(
      <Stimmkarte
        {...CARD}
        missed
        verdicts={V.map((entry) => ({ ...entry, correct: null }))}
      />,
    );
    expect(markup).toContain('Verpasst');
    expect(markup).toContain(
      'aria-label="Stimmkarte vom 15. November, verpasst"',
    );
    expect(markup).not.toContain('richtig');
    expect(markup.match(/bg-party-/g)).toHaveLength(5);
    // The Verdict mark draws these glyphs and its result colours.
    expect(markup).not.toContain('✓');
    expect(markup).not.toContain('✗');
    expect(markup).not.toContain('bg-result-');
  });
});
