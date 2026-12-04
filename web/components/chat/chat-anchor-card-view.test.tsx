import { describe, expect, it } from 'bun:test';
import type { AnchorCard } from '@/lib/chat-anchor';
import { withIntl } from '@/lib/testing/with-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import AnchorCardView from './chat-anchor-card-view';

const VOTE: AnchorCard = {
  kind: 'vote',
  title: 'Stable contributions',
  pollId: null,
  date: '10 July 2026',
  stage: null,
  outcome: 'angenommen',
  feedHref: '/?item=bundestag_2026-07-10_v7&land=de',
};

describe('AnchorCardView', () => {
  it('labels a vote item in German', () => {
    const markup = renderToStaticMarkup(
      withIntl(<AnchorCardView card={VOTE} />),
    );
    expect(markup).toContain('Abstimmung · 10 July 2026 · angenommen');
    expect(markup).toContain('Zurück zum Feed');
  });

  it('labels a vote item in English', () => {
    const markup = renderToStaticMarkup(
      withIntl(<AnchorCardView card={VOTE} />, 'en'),
    );
    expect(markup).toContain('Vote · 10 July 2026 · passed');
    expect(markup).toContain('Back to the feed');
  });

  it('names a bare poll by its number, ungrouped', () => {
    const markup = renderToStaticMarkup(
      withIntl(
        <AnchorCardView
          card={{
            ...VOTE,
            title: null,
            pollId: 6402,
            date: null,
            outcome: null,
            feedHref: null,
          }}
        />,
        'en',
      ),
    );
    expect(markup).toContain('Vote no. 6402');
    expect(markup).not.toContain('Back to the feed');
  });

  it('says where a procedure stands', () => {
    const markup = renderToStaticMarkup(
      withIntl(
        <AnchorCardView
          card={{
            ...VOTE,
            kind: 'procedure',
            title: 'Haushaltsbegleitgesetz 2027',
            date: '16. November 2026',
            stage: 'Ausschuss: Empfehlung',
            outcome: null,
          }}
        />,
      ),
    );
    expect(markup).toContain(
      'Verfahren · Stand: Ausschuss: Empfehlung, 16. November 2026',
    );
  });
});
