import { describe, expect, it } from 'bun:test';
import { TANKRABATT_PUZZLE } from '@/lib/stimmts/fixtures';
import { withIntl } from '@/lib/testing/with-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import GuessStep from './guess-step';

const markup = renderToStaticMarkup(
  withIntl(
    <GuessStep
      puzzle={TANKRABATT_PUZZLE}
      guesses={{}}
      today="2026-12-10"
      onEdit={() => {}}
    />,
  ),
);

describe('GuessStep', () => {
  it('opens on the briefing, under the answers, so it can be read while answering', () => {
    const answers = markup.indexOf('Wie hat die Partei abgestimmt?');
    const about = markup.indexOf('Worum geht’s?');
    expect(answers).toBeGreaterThan(-1);
    expect(about).toBeGreaterThan(answers);
    expect(markup).toContain('aria-expanded="true"');
  });

  it('shows the start screen’s key points, with their sources and Mehr Info', () => {
    const [first] = TANKRABATT_PUZZLE.keyPoints ?? [];
    expect(first).toBeDefined();
    expect(markup).toContain(first?.text ?? '');
    expect(markup).toContain('Kernpunkte');
    expect(markup).toContain('Mehr Info');
  });

  it('says what Ja means once: the card’s own line, not the briefing’s', () => {
    expect(markup.match(/Ja bedeutet/g)).toHaveLength(1);
    expect(markup).not.toContain('heißt:');
  });

  it('puts the vote title one level under the party being asked', () => {
    expect(markup).toMatch(/<h3[^>]*>Tankrabatt für Benzin und Diesel/);
  });
});
