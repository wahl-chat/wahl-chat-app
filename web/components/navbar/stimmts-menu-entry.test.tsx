import { describe, expect, it } from 'bun:test';
import { withIntl } from '@/lib/testing/with-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { StimmtsMenuEntryLink, glowWhenShown } from './stimmts-menu-entry-link';

describe('StimmtsMenuEntryLink', () => {
  it('links to the deck under the game’s name', () => {
    const markup = renderToStaticMarkup(
      withIntl(<StimmtsMenuEntryLink glow={false} />),
    );
    expect(markup).toContain('href="/stimmts/karten"');
    expect(markup).toContain('Stimmt’s?');
    expect(markup).not.toContain('✓');
  });

  it('glows only when asked', () => {
    expect(
      renderToStaticMarkup(withIntl(<StimmtsMenuEntryLink glow />)),
    ).toContain('animate-stimmts-entry-glow');
    expect(
      renderToStaticMarkup(withIntl(<StimmtsMenuEntryLink glow={false} />)),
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
