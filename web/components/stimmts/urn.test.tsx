import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import Urn from './urn';

const count = (markup: string, part: string) => markup.split(part).length - 1;

describe('Urn', () => {
  it('draws no card of its own at the lid', () => {
    const markup = renderToStaticMarkup(<Urn cards={3} casting="falling" />);
    expect(markup).not.toContain('animate-stimmts-insert');
  });

  it('draws every card in ink, the falling one included, like the Stimmkarte', () => {
    for (const markup of [
      renderToStaticMarkup(<Urn cards={3} casting="falling" />),
      renderToStaticMarkup(<Urn cards={3} />),
    ]) {
      expect(markup).not.toContain('fill-[var(--daily-canvas)]');
      expect(
        count(markup, 'fill-[var(--daily-ink)] stroke-[var(--daily-canvas)]'),
      ).toBe(3);
    }
  });

  it('gives a little as the card goes in, unless motion is reduced', () => {
    const casting = renderToStaticMarkup(<Urn cards={3} casting="falling" />);
    expect(casting).toContain('animate-stimmts-squash');
    expect(casting).toContain('motion-reduce:animate-none');
    expect(renderToStaticMarkup(<Urn cards={3} />)).not.toContain(
      'animate-stimmts-squash',
    );
  });
});
