import { describe, expect, it } from 'bun:test';
import { withIntl } from '@/lib/testing/with-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import CastHint from './cast-hint';

const render = (drag: boolean, locale: 'de' | 'en' = 'de') =>
  renderToStaticMarkup(withIntl(<CastHint drag={drag} />, locale));

describe('CastHint', () => {
  it('asks for a tap where there is no finger', () => {
    const markup = render(false);
    expect(markup).toContain('Stimmkarte einwerfen');
    expect(markup).toContain('animate-stimmts-tap');
  });

  it('asks for a drag down on touch screens', () => {
    const markup = render(true);
    expect(markup).toContain('Stimmkarte in die Urne ziehen');
    expect(markup).toContain('animate-stimmts-drag');
    expect(markup).not.toContain('einwerfen');
  });

  it('asks in the reader’s language', () => {
    expect(render(false, 'en')).toContain('Cast your ballot card');
    expect(render(true, 'en')).toContain('Drag your ballot card into the box');
  });

  it('is hidden from screen readers, which hear the card’s own label', () => {
    expect(render(true)).toContain('aria-hidden="true"');
  });

  it('is drawn in the page’s colour, so it does not merge with the ink card above', () => {
    const markup = render(true);
    expect(markup).toContain('bg-[var(--daily-canvas)]');
    expect(markup).toContain('border-[var(--daily-ink)]');
    expect(markup).not.toContain('bg-[var(--daily-ink)]');
  });
});
