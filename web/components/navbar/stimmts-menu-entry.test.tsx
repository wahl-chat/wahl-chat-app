import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { StimmtsMenuEntryLink, glowWhenShown } from './stimmts-menu-entry-link';

describe('StimmtsMenuEntryLink', () => {
  it('links to the deck under the game’s name', () => {
    const markup = renderToStaticMarkup(
      <StimmtsMenuEntryLink playedToday={false} glow={false} />,
    );
    expect(markup).toContain('href="/stimmts/karten"');
    expect(markup).toContain('Stimmt’s?');
    expect(markup).not.toContain('heute gespielt');
  });

  it('shows a labelled check once today is played', () => {
    const markup = renderToStaticMarkup(
      <StimmtsMenuEntryLink playedToday glow={false} />,
    );
    expect(markup).toContain('✓');
    expect(markup).toContain('heute gespielt');
  });

  it('glows only when asked', () => {
    expect(
      renderToStaticMarkup(<StimmtsMenuEntryLink playedToday={false} glow />),
    ).toContain('animate-stimmts-entry-glow');
    expect(
      renderToStaticMarkup(
        <StimmtsMenuEntryLink playedToday={false} glow={false} />,
      ),
    ).not.toContain('animate-stimmts-entry-glow');
  });
});

describe('glowWhenShown', () => {
  it('does not spend the claim while the entry is hidden', () => {
    let claims = 0;
    const claim = () => {
      claims += 1;
      return true;
    };
    expect(glowWhenShown(false, claim)).toBe(false);
    expect(claims).toBe(0);
  });

  it('glows when shown and the claim succeeds', () => {
    expect(glowWhenShown(true, () => true)).toBe(true);
    expect(glowWhenShown(true, () => false)).toBe(false);
  });
});
