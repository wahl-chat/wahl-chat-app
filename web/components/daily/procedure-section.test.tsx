import { describe, expect, it } from 'bun:test';
import type { ProcedureSummary } from '@/lib/firebase/firebase.types';
import { withIntl } from '@/lib/testing/with-intl';
import { renderToStaticMarkup } from 'react-dom/server';

import { ProcedureMarkerLine, ProcedureSection } from './procedure-section';

const LAW: ProcedureSummary = {
  vorgang_id: '338785',
  titel: 'Startchancen-Gesetz',
  vorgangstyp: 'Gesetzgebung',
  kind: 'legislation',
  beratungsstand: 'Verabschiedet',
  latest_stage: null,
  latest_stage_on: null,
  stage_changed_on: null,
  milestones: [
    { date: '2026-09-28', chamber: 'BT', name: 'Gesetzentwurf' },
    { date: '2026-11-12', chamber: 'BT', name: '2. Beratung' },
    { date: '2026-11-12', chamber: 'BT', name: '3. Beratung' },
  ],
  dip_url: 'https://dip.bundestag.de/vorgang/338785',
  translations: { en: { titel: 'Start Opportunities Act', summaries: {} } },
};

function render(locale: 'de' | 'en') {
  return renderToStaticMarkup(
    withIntl(
      <ProcedureSection
        day="2026-11-12"
        kind="vote"
        itemId="bundestag_2026-11-12_v1"
        procedures={[LAW]}
      />,
      locale,
    ),
  );
}

describe('ProcedureSection', () => {
  it('shows the translated title with its tag in English', () => {
    const markup = render('en');
    expect(markup).toContain('How it progressed in the Bundestag');
    expect(markup).toContain('Start Opportunities Act');
    expect(markup).toContain('Translated');
    expect(markup).toContain('Second/third reading');
    expect(markup).toContain('This vote');
  });

  it("shows DIP's title untagged in German", () => {
    const markup = render('de');
    expect(markup).toContain('Startchancen-Gesetz');
    expect(markup).not.toContain('Übersetzt');
    expect(markup).toContain('2./3. Lesung');
  });
});

describe('ProcedureMarkerLine', () => {
  it('reads the step count out in the language', () => {
    const marker = {
      tag: 'Bill',
      states: ['done', 'here', 'next'] as const,
      step: 'First reading',
    };
    expect(
      renderToStaticMarkup(
        withIntl(
          <ProcedureMarkerLine
            marker={{ ...marker, states: [...marker.states] }}
          />,
          'en',
        ),
      ),
    ).toContain('Step 2 of 3: First reading');
  });
});
