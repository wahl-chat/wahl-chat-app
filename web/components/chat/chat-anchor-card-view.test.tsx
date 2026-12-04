import { describe, expect, it } from 'bun:test';
import type { AnchorCard } from '@/lib/chat-anchor';
import type { FeedOrigin } from '@/lib/daily/chat-handoff';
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
  back: {
    itemId: 'bundestag_2026-07-10_v7',
    href: '/?item=bundestag_2026-07-10_v7&land=de',
    kind: 'vote',
  },
};

function render(
  card: AnchorCard,
  locale: 'de' | 'en' = 'de',
  origin: FeedOrigin | null = null,
  details: { teaser: string | null; keyPoints: string[] } | null = null,
) {
  return renderToStaticMarkup(
    withIntl(
      <AnchorCardView
        card={card}
        origin={origin}
        onBack={() => {}}
        details={details}
      />,
      locale,
    ),
  );
}

describe('AnchorCardView', () => {
  it('labels a vote item in German', () => {
    const markup = render(VOTE);
    expect(markup).toContain('Abstimmung · 10 July 2026 · angenommen');
    expect(markup).toContain('Zur Abstimmung');
  });

  it('labels a vote item in English', () => {
    const markup = render(VOTE, 'en');
    expect(markup).toContain('Vote · 10 July 2026 · passed');
    expect(markup).toContain('To the vote');
  });

  it('leads back where the reader came from', () => {
    const fromItem = { itemId: VOTE.back?.itemId ?? null };
    expect(render(VOTE, 'en', fromItem)).toContain('Back to the vote');
    expect(render(VOTE, 'de', fromItem)).toContain('Zurück zur Abstimmung');
    expect(
      render(
        {
          ...VOTE,
          kind: 'debate',
          back: { itemId: fromItem.itemId ?? '', href: '/', kind: 'debate' },
        },
        'en',
        fromItem,
      ),
    ).toContain('Back to the debate');
    expect(render(VOTE, 'en', { itemId: null })).toContain('Back to the feed');
    expect(render(VOTE, 'en', { itemId: 'other' })).toContain('>Back<');
  });

  it('names a bare poll by its number, ungrouped, without a way back', () => {
    const markup = render(
      {
        ...VOTE,
        title: null,
        pollId: 6402,
        date: null,
        outcome: null,
        back: null,
      },
      'en',
    );
    expect(markup).toContain('Vote no. 6402');
    expect(markup).not.toContain('href=');
  });

  it('says where a procedure stands', () => {
    const markup = render({
      ...VOTE,
      kind: 'procedure',
      title: 'Haushaltsbegleitgesetz 2027',
      date: '16. November 2026',
      stage: 'Ausschuss: Empfehlung',
      outcome: null,
      back: null,
    });
    expect(markup).toContain(
      'Verfahren · Stand: Ausschuss: Empfehlung, 16. November 2026',
    );
  });

  it('offers details only when there are some', () => {
    expect(render(VOTE, 'en')).not.toContain('Details');
    const markup = render(VOTE, 'en', null, {
      teaser: 'Contributions stay stable.',
      keyPoints: ['A point'],
    });
    expect(markup).toContain('Details');
    expect(markup).toContain('Contributions stay stable.');
  });
});
