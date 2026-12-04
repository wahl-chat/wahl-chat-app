import { describe, expect, it } from 'bun:test';
import type { Locale } from '@/i18n/locales';
import type {
  DigestVoteParty,
  FeedItem,
  ProcedureMilestone,
  ProcedureSummary,
  StageDecision,
} from '@/lib/firebase/firebase.types';
import {
  type StageId,
  type TimelineStep,
  fractionLine,
  plainStageName,
  procedureChatHref,
  procedureMarker,
  procedureSection,
  procedureTimeline,
  stepFeedLinks,
  stepHref,
  timelineSteps,
} from './procedures';

function law(
  id: string,
  milestones: [string, 'BT' | 'BR', string][],
  extra: Partial<ProcedureSummary> = {},
): ProcedureSummary {
  return {
    vorgang_id: id,
    titel: `Gesetz ${id}`,
    vorgangstyp: 'Gesetzgebung',
    kind: 'legislation',
    beratungsstand: 'Beschlussempfehlung liegt vor',
    latest_stage: null,
    latest_stage_on: null,
    stage_changed_on: null,
    milestones: milestones.map(([date, chamber, name]) => ({
      date,
      chamber,
      name,
    })),
    dip_url: `https://dip.bundestag.de/vorgang/gesetz-${id}/${id}`,
    ...extra,
  };
}

function motion(
  id: string,
  extra: Partial<ProcedureSummary> = {},
): ProcedureSummary {
  return {
    ...law(id, [['2026-11-06', 'BT', 'Antrag']]),
    kind: 'motion',
    vorgangstyp: 'Antrag',
    ...extra,
  };
}

// Startchancen-Gesetz, as DIP lists it.
const PASSED = law(
  '338785',
  [
    ['2026-09-04', 'BR', 'Gesetzentwurf'],
    ['2026-09-28', 'BT', 'Gesetzentwurf'],
    ['2026-10-09', 'BT', '1. Beratung'],
    ['2026-10-16', 'BR', '1. Durchgang'],
    ['2026-11-11', 'BT', 'Beschlussempfehlung und Bericht'],
    ['2026-11-12', 'BT', '2. Beratung'],
    ['2026-11-12', 'BT', '3. Beratung'],
  ],
  { beratungsstand: 'Verabschiedet' },
);

// Haushaltsbegleitgesetz 2027: debated 08.09., committee report 16.11.
const IN_COMMITTEE = law('338366', [
  ['2026-08-14', 'BR', 'Gesetzentwurf'],
  ['2026-09-07', 'BT', 'Gesetzentwurf'],
  ['2026-09-08', 'BT', '1. Beratung'],
  ['2026-09-25', 'BR', '1. Durchgang'],
  ['2026-11-16', 'BT', 'Beschlussempfehlung und Bericht'],
]);

/** The steps as the timeline names them: a motion's timeline shows every
 * step, with no next one and no item's own. */
function named(
  milestones: ProcedureMilestone[],
  locale: Locale = 'de',
): TimelineStep[] {
  return procedureTimeline({ ...motion('0'), milestones }, locale) ?? [];
}

describe('timelineSteps', () => {
  it('names steps plainly, introduces once and merges 2./3. Beratung', () => {
    expect(
      timelineSteps(PASSED.milestones).map((s) => [s.date, s.stage]),
    ).toEqual([
      ['2026-09-04', 'introduced'],
      ['2026-10-09', 'firstReading'],
      ['2026-10-16', 'bundesratOpinion'],
      ['2026-11-11', 'committeeRecommendation'],
      ['2026-11-12', 'secondThirdReading'],
    ]);
  });
});

describe('a stage over several days', () => {
  const ms = (date: string, name: string, chamber: 'BT' | 'BR' = 'BT') => ({
    date,
    chamber,
    name,
  });
  // A budget: each Einzelplan read on its own day, a committee report
  // during the readings, the final vote at the end of the week.
  const BUDGET = [
    ms('2026-08-14', 'Gesetzentwurf'),
    ms('2026-09-08', '1. Beratung'),
    ms('2026-09-09', '1. Beratung (Einzelpläne)'),
    ms('2026-09-11', '1. Beratung (Gesetzentwurf)'),
    ms('2026-09-26', '1. Durchgang', 'BR'),
    ms('2026-11-20', 'Beschlussempfehlung und Bericht'),
    ms('2026-11-24', '2. Beratung (Einzelpläne)'),
    ms('2026-11-25', 'Beschlussempfehlung und Bericht'),
    ms('2026-11-25', '2. Beratung (Einzelpläne)'),
    ms('2026-11-28', '2. Beratung (Gesetzentwurf)'),
    ms('2026-11-28', '3. Beratung'),
  ];

  it('is one step, with every day it took', () => {
    const steps = named(BUDGET);
    expect(steps.map((s) => [s.label, s.days])).toEqual([
      ['Eingebracht', ['2026-08-14']],
      ['1. Lesung', ['2026-09-08', '2026-09-09', '2026-09-11']],
      ['Bundesrat: Stellungnahme', ['2026-09-26']],
      ['Ausschuss: Empfehlung', ['2026-11-20']],
      ['2./3. Lesung', ['2026-11-24', '2026-11-25', '2026-11-28']],
    ]);
  });

  it("marks an item on any of its days as the item's step", () => {
    const section = procedureSection('2026-11-25', [
      law('1', [], { milestones: BUDGET }),
    ]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps.find((s) => s.state === 'here')?.label).toBe(
      '2./3. Lesung',
    );
    expect(section.steps.find((s) => s.state === 'here')?.question).toBe(
      'Wie haben die Fraktionen am 28.11. abgestimmt?',
    );
  });

  it('keeps a stage taken again after another as its own step', () => {
    const steps = named([
      ms('2026-11-05', 'Beratung'),
      ms('2026-11-11', 'Beschlussempfehlung und Bericht'),
      ms('2026-11-12', 'Beratung'),
    ]);
    expect(steps.map((s) => s.label)).toEqual([
      'Beratung',
      'Ausschuss: Empfehlung',
      'Beratung',
    ]);
  });

  it('keeps a stage taken again months later as its own step', () => {
    const steps = named([
      ms('2026-03-05', '1. Beratung'),
      ms('2026-06-18', '1. Beratung'),
    ]);
    expect(steps.map((s) => s.days)).toEqual([['2026-03-05'], ['2026-06-18']]);
  });

  it('puts the Bundesrat after the vote it decides the same day', () => {
    const steps = named([
      ms('2026-07-10', '2. Durchgang', 'BR'),
      ms('2026-07-10', '2. Beratung'),
      ms('2026-07-10', '3. Beratung'),
    ]);
    expect(steps.map((s) => s.label)).toEqual([
      '2./3. Lesung',
      'Bundesrat: Entscheidung',
    ]);
  });

  it('names a vote taken again and why the first did not count', () => {
    const decided = (result: string, vote_kind: string | null = null) => ({
      document_numbers: [],
      vote_kind,
      tenor: 'Annahme in Ausschussfassung',
      result,
      majority: 'Absolute Mehrheit',
      page: null,
    });
    const section = procedureSection('2026-09-25', [
      law('1', [], {
        beratungsstand: 'Verkündet',
        milestones: [
          ms('2026-07-10', '2. Beratung'),
          {
            ...ms('2026-07-10', '3. Beratung'),
            decisions: [
              decided(
                'keine Feststellung nach § 48 Abs 3 GO-BT über das Erreichen der erforderlichen absoluten Mehrheit',
              ),
            ],
          },
          ms('2026-09-25', '2. Durchgang', 'BR'),
          {
            ...ms('2026-09-25', '3. Beratung'),
            decisions: [decided('322:134:118', 'Namentliche Abstimmung')],
          },
        ],
      }),
    ]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps.map((s) => [s.label, s.state])).toEqual([
      ['2./3. Lesung', 'done'],
      ['3. Lesung (wiederholt)', 'here'],
      ['Bundesrat: Entscheidung', 'latest'],
      ['Verkündung', 'next'],
    ]);
    expect(section.steps[0].facts).toContain(
      'Ob die nötige absolute Mehrheit erreicht war, wurde nicht festgestellt.',
    );
    expect(section.steps[1].facts).toStartWith(
      'Angenommen in der Fassung des Ausschusses mit absoluter Mehrheit: 322 Ja',
    );
  });

  it('reads a single final vote as 2./3. Lesung', () => {
    expect(
      named([ms('2026-06-18', '2. Beratung und Schlussabstimmung')])[0].label,
    ).toBe('2./3. Lesung');
  });
});

describe('a step named by its outcome', () => {
  const ms = (date: string, name: string, tenor?: string) => ({
    date,
    chamber: 'BT' as const,
    name,
    decisions: tenor
      ? [
          {
            document_numbers: [],
            vote_kind: null,
            tenor,
            result: null,
            majority: null,
            page: null,
          },
        ]
      : undefined,
  });

  // Tempolimit: rejected in the 2nd reading, DIP lists that day twice.
  const REJECTED_BILL = law('333696', [], {
    beratungsstand: 'Abgelehnt',
    milestones: [
      ms('2026-04-14', 'Gesetzentwurf'),
      ms('2026-04-16', '1. Beratung', 'Überweisung'),
      ms('2026-06-25', 'Beschlussempfehlung und Bericht'),
      ms('2026-07-09', '2. Beratung', 'Ablehnung der Vorlage'),
      ms('2026-07-09', '2. Beratung'),
    ],
  });

  it('says a reading rejected the bill, and nothing follows', () => {
    const section = procedureSection('2026-07-09', [REJECTED_BILL]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps.map((s) => [s.label, s.state])).toEqual([
      ['Eingebracht', 'done'],
      ['1. Lesung', 'done'],
      ['Ausschuss: Empfehlung', 'done'],
      ['2. Lesung: abgelehnt', 'here'],
    ]);
    expect(section.status).toBe('Im Bundestag abgelehnt am 09.07.26');
  });

  it('ignores a rejected amendment', () => {
    const steps = named([
      ms('2026-11-12', '2. Beratung', 'Ablehnung des Änderungsantrags'),
      ms('2026-11-12', '3. Beratung', 'Annahme der Vorlage'),
    ]);
    expect(steps.map((s) => s.label)).toEqual(['2./3. Lesung']);
  });

  // Biomasseverordnung: sent back to the committee, then agreed to.
  const REGULATION = law('336796', [], {
    vorgangstyp: 'Rechtsverordnung',
    milestones: [
      ms('2026-11-05', 'Beratung', 'Zurückverweisung'),
      ms('2026-11-11', 'Beschlussempfehlung und Bericht'),
      ms('2026-11-12', 'Beratung', 'Zustimmung mit Änderungsmaßgaben'),
    ],
  });

  it("names a regulation's debates by what the Bundestag decided", () => {
    const section = procedureSection('2026-11-05', [REGULATION]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps.map((s) => [s.label, s.facts])).toEqual([
      [
        'Beratung: zurückverwiesen',
        'Der Bundestag hat die Verordnung zur weiteren Beratung an den Ausschuss zurückverwiesen.',
      ],
      [
        'Ausschuss: Empfehlung',
        'Der zuständige Ausschuss hat beraten und dem Bundestag empfohlen, wie er abstimmen soll.',
      ],
      ['Beratung: zugestimmt', 'Der Bundestag hat der Verordnung zugestimmt.'],
    ]);
    expect(section.status).toBe('Im Bundestag zugestimmt am 12.11.26');
    expect(procedureMarker('2026-11-05', [REGULATION])?.tag).toBe('Verordnung');
  });
});

describe('steps that do not run on', () => {
  const ms = (
    date: string,
    name: string,
    decision?: { tenor: string; result?: string },
  ) => ({
    date,
    chamber: 'BT' as const,
    name,
    decisions: decision
      ? [
          {
            document_numbers: [],
            vote_kind: null,
            tenor: decision.tenor,
            result: decision.result ?? null,
            majority: 'Absolute Mehrheit',
            page: null,
          },
        ]
      : undefined,
  });
  const labels = (milestones: ReturnType<typeof ms>[]) =>
    named(milestones).map((s) => [s.label, s.days]);

  it('keeps a vote sent back to the committee apart from the next one', () => {
    expect(
      labels([
        ms('2026-03-05', '2. Beratung', { tenor: 'Zurückverweisung' }),
        ms('2026-03-10', 'Beschlussempfehlung und Bericht'),
        ms('2026-03-12', '2. Beratung'),
        ms('2026-03-12', '3. Beratung'),
      ]),
    ).toEqual([
      ['2. Lesung', ['2026-03-05']],
      ['Ausschuss: Empfehlung', ['2026-03-10']],
      ['2./3. Lesung (wiederholt)', ['2026-03-12']],
    ]);
  });

  it('keeps a vote taken again at the next sitting apart, and marked', () => {
    const unsettled = {
      tenor: 'Annahme in Ausschussfassung',
      result: 'keine Feststellung über das Erreichen der absoluten Mehrheit',
    };
    const steps = named([
      ms('2026-07-09', '2. Beratung'),
      ms('2026-07-09', '3. Beratung', unsettled),
      ms('2026-07-16', '3. Beratung'),
    ]);
    expect(steps.map((s) => s.label)).toEqual([
      '2./3. Lesung',
      '3. Lesung (wiederholt)',
    ]);
  });

  it('does not call the next reading a repeat', () => {
    expect(
      labels([
        ms('2026-06-25', '2. Beratung'),
        ms('2026-07-10', '3. Beratung'),
      ]),
    ).toEqual([
      ['2. Lesung', ['2026-06-25']],
      ['3. Lesung', ['2026-07-10']],
    ]);
  });

  it('says when the Bundestag was not quorate', () => {
    const section = procedureSection('2023-07-07', [
      law('1', [], {
        milestones: [
          ms('2023-07-07', '2. Beratung', {
            tenor: 'Feststellung der Beschlussunfähigkeit',
          }),
          ms('2023-07-14', '2. Beratung'),
          ms('2023-07-14', '3. Beratung'),
        ],
      }),
    ]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(
      section.steps
        .filter((s) => s.state !== 'next')
        .map((s) => [s.label, s.facts]),
    ).toEqual([
      [
        '2. Lesung',
        'Der Bundestag war nicht beschlussfähig, die Abstimmung wurde vertagt.',
      ],
      [
        '2./3. Lesung (wiederholt)',
        'Der Bundestag hat abschließend über das Gesetz beraten.',
      ],
    ]);
  });

  it('gives a bill introduced twice one day', () => {
    expect(
      labels([
        ms('2026-05-02', 'Gesetzentwurf'),
        ms('2026-05-09', 'Gesetzentwurf'),
      ]),
    ).toEqual([['Eingebracht', ['2026-05-02']]]);
  });

  it('does not call a vote passed when its majority was not established', () => {
    const section = procedureSection('2026-07-10', [
      law('1', [], {
        milestones: [
          ms('2026-07-10', '2. Beratung'),
          ms('2026-07-10', '3. Beratung', {
            tenor: 'Annahme in Ausschussfassung',
            result:
              'keine Feststellung nach § 48 Abs 3 GO-BT über das Erreichen der erforderlichen absoluten Mehrheit',
          }),
        ],
      }),
    ]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps[0].facts).toBe(
      'Der Bundestag hat über das Gesetz abgestimmt. Ob die nötige absolute Mehrheit erreicht war, wurde nicht festgestellt.',
    );
    expect(section.status).toStartWith('Stand: 2./3. Lesung am 10.07.26');
  });
});

describe('procedureSection', () => {
  it('highlights the vote and expects the Bundesrat next', () => {
    const section = procedureSection('2026-11-12', [PASSED]);
    expect(section?.type).toBe('timeline');
    if (section?.type !== 'timeline') return;
    expect(section.steps.map((s) => [s.label, s.state])).toEqual([
      ['Eingebracht', 'done'],
      ['1. Lesung', 'done'],
      ['Bundesrat: Stellungnahme', 'done'],
      ['Ausschuss: Empfehlung', 'done'],
      ['2./3. Lesung', 'here'],
      ['Bundesrat: Entscheidung', 'next'],
    ]);
    expect(section.questions).toEqual([
      'Was wurde am Entwurf geändert?',
      'Wie kam das Gesetz zustande?',
    ]);
    expect(section.status).toBe(
      'Im Bundestag beschlossen am 12.11.26 · als Nächstes: Bundesrat: Entscheidung',
    );
  });

  it('shows a law from outside any item: newest step stands out, next open', () => {
    const steps = procedureTimeline(IN_COMMITTEE);
    expect(steps?.some((s) => s.state === 'here')).toBe(false);
    expect(steps?.find((s) => s.state === 'latest')?.label).toBe(
      'Ausschuss: Empfehlung',
    );
    expect(steps?.at(-1)?.state).toBe('next');
  });

  it('shows the steps of a motion too, without a next one', () => {
    const steps = procedureTimeline(
      motion('7', {
        milestones: [
          { date: '2026-10-01', chamber: 'BT', name: '1. Beratung' },
          { date: '2026-10-08', chamber: 'BT', name: 'Beschlussempfehlung' },
        ],
      }),
    );
    expect(steps?.map((s) => s.state)).toEqual(['done', 'latest']);
  });

  it('marks the latest step after a debate and asks how it went on', () => {
    const section = procedureSection('2026-09-08', [IN_COMMITTEE]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps.find((s) => s.state === 'here')?.label).toBe(
      '1. Lesung',
    );
    expect(section.steps.find((s) => s.state === 'latest')?.label).toBe(
      'Ausschuss: Empfehlung',
    );
    expect(section.steps.at(-1)).toEqual(
      expect.objectContaining({
        date: null,
        label: '2./3. Lesung',
        state: 'next',
        question: 'Was passiert als Nächstes?',
      }),
    );
    expect(section.questions).toEqual([
      'Wie ging es weiter?',
      'Was wurde am Entwurf geändert?',
    ]);
  });

  it('picks the law read that day and keeps the rest under "weitere"', () => {
    const resolution = motion('9', {
      titel: 'Entschließungsantrag zum Gesetz 338366',
    });
    const section = procedureSection('2026-09-08', [
      PASSED,
      resolution,
      IN_COMMITTEE,
    ]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.main.vorgang_id).toBe('338366');
    expect(section.more.map((r) => r.procedure.vorgang_id)).toEqual([
      '338785',
      '9',
    ]);
  });

  it('lists Anträge without a timeline, with authors and status', () => {
    const section = procedureSection('2026-11-06', [
      motion('1', {
        initiative: ['Fraktion der CDU/CSU', 'Fraktion der SPD'],
        beratungsstand: 'Angenommen',
      }),
      motion('2', {
        initiative: ['Fraktion BÜNDNIS 90/DIE GRÜNEN'],
        beratungsstand: 'Überwiesen',
      }),
    ]);
    expect(section).toEqual({
      type: 'list',
      rows: [
        expect.objectContaining({
          authors: ['CDU/CSU', 'SPD'],
          status: 'Angenommen',
        }),
        expect.objectContaining({
          authors: ['Grüne'],
          status: 'An Ausschuss überwiesen',
        }),
      ],
    });
  });

  it('shows nothing for bookkeeping procedures or none', () => {
    expect(procedureSection('2026-11-06', undefined)).toBeNull();
    expect(
      procedureSection('2026-11-06', [
        motion('3', { kind: 'procedural' }),
        motion('4', { kind: 'report' }),
      ]),
    ).toBeNull();
  });

  it('expects nothing after a procedure that ended', () => {
    const dead = {
      ...IN_COMMITTEE,
      beratungsstand: 'Erledigt durch Ablauf der Wahlperiode',
    };
    const section = procedureSection('2026-09-08', [dead]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps.some((s) => s.state === 'next')).toBe(false);
  });

  it('asks what the draft is about while it was only introduced', () => {
    const fresh = law('5', [['2026-11-01', 'BT', 'Gesetzentwurf']]);
    const section = procedureSection('2026-11-01', [fresh]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.questions).toEqual(['Worum geht es im Entwurf?']);
  });

  it('asks about the draft and what comes next after a latest debate', () => {
    const section = procedureSection('2026-11-16', [IN_COMMITTEE]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.questions).toEqual([
      'Worum geht es im Entwurf?',
      'Was passiert als Nächstes?',
    ]);
  });
});

describe('procedureChatHref', () => {
  it('opens the general chat with the procedure attached and the button question', () => {
    expect(procedureChatHref('338366', 'Wie ging es weiter?')).toBe(
      '/chat?procedure=338366&q=Wie+ging+es+weiter%3F&preset=ask',
    );
  });
});

// Reform des Nachrichtendienstrechts: DIP lists the 2. Beratung twice, the
// decisions of the day on both entries.
const VOTED: ProcedureSummary = {
  ...law('338341', []),
  initiative: ['Bundesregierung'],
  milestones: [
    {
      date: '2026-08-14',
      chamber: 'BR',
      name: 'Gesetzentwurf',
      document_kind: 'Drucksache',
      document_number: '453/26',
      url: 'https://dserver.bundestag.de/brd/2026/0453-26.pdf',
    },
    {
      date: '2026-09-07',
      chamber: 'BT',
      name: 'Gesetzentwurf',
      document_kind: 'Drucksache',
      document_number: '21/7868',
      url: 'https://dserver.bundestag.de/btd/21/078/2107868.pdf',
      summary:
        'Die Bundesregierung will das Verfassungsschutzgesetz neu fassen.',
    },
    {
      date: '2026-09-24',
      chamber: 'BT',
      name: '1. Beratung',
      decisions: [
        { tenor: 'Überweisung', vote_kind: null, result: null, majority: null },
      ],
    },
    {
      date: '2026-11-11',
      chamber: 'BT',
      name: 'Beschlussempfehlung und Bericht',
      document_kind: 'Drucksache',
      document_number: '21/9161',
      url: 'https://dserver.bundestag.de/btd/21/091/2109161.pdf',
      summary: 'Der Innenausschuss empfiehlt Änderungen.',
    },
    {
      date: '2026-11-13',
      chamber: 'BT',
      name: '2. Beratung',
      decisions: [
        {
          tenor: 'Ablehnung des Änderungsantrags',
          vote_kind: 'Namentliche Abstimmung',
          result: '257:313:2',
          majority: null,
        },
        {
          tenor: 'Ablehnung des Änderungsantrags',
          vote_kind: 'Namentliche Abstimmung',
          result: '207:313:52',
          majority: null,
        },
        {
          tenor: 'Annahme in Ausschussfassung',
          vote_kind: null,
          result: null,
          majority: null,
        },
        {
          tenor: 'Annahme einer Entschließung',
          vote_kind: null,
          result: null,
          majority: null,
        },
      ],
    },
    {
      date: '2026-11-13',
      chamber: 'BT',
      name: '3. Beratung',
      decisions: [
        {
          tenor: 'Annahme in Ausschussfassung',
          vote_kind: 'Namentliche Abstimmung',
          result: '308:190:71',
          majority: null,
        },
      ],
    },
  ],
};

describe('step details', () => {
  const section = procedureSection('2026-11-13', [VOTED]);
  if (section?.type !== 'timeline') throw new Error('timeline expected');
  const step = (label: string) => section.steps.find((s) => s.label === label);

  it('states the final vote from DIP, not an amendment', () => {
    expect(step('2./3. Lesung')?.facts).toBe(
      'Angenommen in der Fassung des Ausschusses: 308 Ja, 190 Nein, 71 Enthaltungen (namentliche Abstimmung). 2 Änderungsanträge wurden abgelehnt. Dazu wurde eine Entschließung angenommen.',
    );
  });

  it('says who introduced it, and where first', () => {
    expect(step('Eingebracht')?.facts).toBe(
      'Die Bundesregierung hat den Entwurf zuerst dem Bundesrat, dann dem Bundestag vorgelegt.',
    );
    expect(step('Eingebracht')?.links.map((l) => l.label)).toEqual([
      'Drucksache 453/26',
      'Drucksache 21/7868',
    ]);
  });

  it("carries the Bundestag Drucksache's summary", () => {
    expect(step('Eingebracht')?.summary).toBe(
      'Die Bundesregierung will das Verfassungsschutzgesetz neu fassen.',
    );
    expect(step('Ausschuss: Empfehlung')?.summary).toBe(
      'Der Innenausschuss empfiehlt Änderungen.',
    );
    expect(step('1. Lesung')?.summary).toBeNull();
  });

  it('asks about each step in the chat', () => {
    expect(step('1. Lesung')?.question).toBe(
      'Was wurde in der 1. Lesung am 24.09. gesagt?',
    );
    expect(step('1. Lesung')?.facts).toBe(
      'Erste Debatte im Bundestag. Danach wurde der Entwurf an die Ausschüsse überwiesen.',
    );
  });
});

describe('procedureMarker', () => {
  it("shows the law's steps and the item's step", () => {
    expect(procedureMarker('2026-11-13', [VOTED])).toEqual({
      tag: 'Gesetz',
      states: ['done', 'done', 'done', 'here', 'next'],
      labels: [
        'Eingebracht',
        '1. Lesung',
        'Ausschuss: Empfehlung',
        '2./3. Lesung',
        'Bundesrat: Entscheidung',
      ],
      kinds: ['introduced', 'debate', 'committee', 'vote', 'bundesrat'],
      step: '2./3. Lesung',
    });
  });

  it("falls back to the law's newest step, and to nothing for Anträge", () => {
    expect(procedureMarker('2026-10-01', [IN_COMMITTEE])?.step).toBe(
      'Ausschuss: Empfehlung',
    );
    expect(procedureMarker('2026-11-06', [motion('1')])).toBeNull();
  });
});

describe('edge cases from DIP', () => {
  const decision = (
    tenor: string,
    extra: Partial<StageDecision> = {},
  ): StageDecision => ({
    tenor,
    vote_kind: null,
    result: null,
    majority: null,
    ...extra,
  });

  it('reads a refusal as a refusal and expects nothing after it', () => {
    const refused = law('7', [
      ['2026-10-01', 'BT', 'Gesetzentwurf'],
      ['2026-10-20', 'BT', '2. Beratung'],
      ['2026-10-20', 'BT', '3. Beratung'],
      ['2026-11-06', 'BR', '2. Durchgang'],
    ]);
    refused.milestones[3] = {
      ...refused.milestones[3],
      decisions: [decision('Versagung der Zustimmung')],
    };
    const section = procedureSection('2026-10-20', [refused]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    const br = section.steps.find((s) => s.label === 'Bundesrat: Entscheidung');
    expect(br?.facts).toBe('Der Bundesrat hat dem Gesetz nicht zugestimmt.');
    expect(section.steps.some((s) => s.state === 'next')).toBe(false);
  });

  it('names the Bundesrat once for its own bill', () => {
    const own = law(
      '8',
      [
        ['2026-06-01', 'BR', 'Gesetzentwurf'],
        ['2026-07-01', 'BT', 'Gesetzentwurf'],
      ],
      { initiative: ['Bundesrat'] },
    );
    const section = procedureSection('2026-07-01', [own]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps[0].facts).toBe(
      'Der Bundesrat hat den Entwurf beschlossen und dem Bundestag vorgelegt.',
    );
  });

  it('states a two-thirds majority and ignores a recommendation tenor', () => {
    const gg = law('9', [
      ['2025-03-10', 'BT', 'Gesetzentwurf'],
      ['2025-03-18', 'BT', '3. Beratung'],
    ]);
    gg.milestones[1] = {
      ...gg.milestones[1],
      decisions: [
        decision('Annahme der Beschlussempfehlung'),
        decision('Annahme in Ausschussfassung', {
          vote_kind: 'Namentliche Abstimmung',
          result: '512:206:0',
          majority: 'Zweidrittelmehrheit',
        }),
      ],
    };
    const section = procedureSection('2025-03-18', [gg]);
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps[1].facts).toBe(
      'Angenommen in der Fassung des Ausschusses mit Zweidrittelmehrheit: 512 Ja, 206 Nein, 0 Enthaltungen (namentliche Abstimmung).',
    );
  });

  it("takes the vote as the item's step when the committee reported that day", () => {
    const urgent = law('10', [
      ['2026-11-01', 'BT', 'Gesetzentwurf'],
      ['2026-11-12', 'BT', 'Beschlussempfehlung und Bericht'],
      ['2026-11-12', 'BT', '2. Beratung'],
      ['2026-11-12', 'BT', '3. Beratung'],
    ]);
    expect(procedureMarker('2026-11-12', [urgent])?.step).toBe('2./3. Lesung');
  });
});

describe('amendment votes', () => {
  it('tags the card with what was voted on', () => {
    expect(
      procedureMarker(
        '2026-11-13',
        [VOTED],
        'Neue Befugnisse des Verfassungsschutzes begrenzen (Änderungsantrag)',
      )?.tag,
    ).toBe('Änderungsantrag zum Gesetz');
    expect(
      procedureMarker(
        '2026-11-13',
        [VOTED],
        'Reform des Nachrichtendienstrechts',
      )?.tag,
    ).toBe('Gesetz');
  });
});

const party = (
  party_id: string,
  name: string,
  yes: number,
  no: number,
  abstain: number,
): DigestVoteParty => ({
  party_id,
  name,
  color: '#000',
  yes,
  no,
  abstain,
  no_show: 0,
});

describe('step feed links', () => {
  const vote = {
    id: 'bundestag_2026-11-13_v6771',
    kind: 'vote',
    date: '2026-11-13',
    rank: 1,
    region: 'DE',
    status: 'published',
    content: { de: { headline: 'Reform beschlossen' } },
    vote: {
      outcome: 'angenommen',
      parties: [
        party('cdu', 'CDU/CSU', 200, 0, 0),
        party('spd', 'SPD', 110, 2, 0),
        party('afd', 'AfD', 0, 140, 0),
        party('gruene', 'Die Grünen', 1, 0, 70),
        party('fraktionslos', 'Fraktionslos', 1, 1, 0),
      ],
    },
  } as unknown as FeedItem;
  const debate = {
    ...vote,
    id: 'bundestag_2026-11-13_d110-top4',
    kind: 'debate',
    rank: 2,
    content: { de: { headline: 'Streit um Befugnisse' } },
    vote: null,
  } as unknown as FeedItem;
  const step = (stage: StageId, date: string | null): TimelineStep => ({
    date,
    days: date ? [date] : [],
    stage,
    outcome: null,
    label: stage,
    state: 'done',
    facts: '',
    passed: false,
    summary: null,
    summaryTranslated: false,
    links: [],
    question: '',
  });
  const href = (item: FeedItem) => `/?item=${item.id}`;

  it('names each Fraktion by how most of it voted', () => {
    expect(
      fractionLine((vote.vote as NonNullable<FeedItem['vote']>).parties),
    ).toBe('Ja: CDU/CSU, SPD · Nein: AfD · Enthalten: Die Grünen');
  });

  it('links the vote first, then the debate, never the item being read', () => {
    const links = stepFeedLinks(
      step('secondThirdReading', '2026-11-13'),
      [debate, vote],
      'other',
      href,
    );
    expect(links.map((l) => l.kind)).toEqual(['vote', 'debate']);
    expect(links[0].detail).toBe(
      'Angenommen. Ja: CDU/CSU, SPD · Nein: AfD · Enthalten: Die Grünen',
    );
    expect(
      stepFeedLinks(
        step('secondThirdReading', '2026-11-13'),
        [debate, vote],
        vote.id,
        href,
      ),
    ).toHaveLength(1);
  });

  it('links nothing for a step outside the plenary or another day', () => {
    expect(
      stepFeedLinks(step('bundesratDecision', '2026-11-13'), [vote], '', href),
    ).toEqual([]);
    expect(
      stepFeedLinks(step('firstReading', '2026-09-24'), [vote], '', href),
    ).toEqual([]);
    expect(
      stepFeedLinks(step('bundesratDecision', null), [vote], '', href),
    ).toEqual([]);
  });

  it('names the latest stage as the timeline does', () => {
    expect(plainStageName('3. Beratung')).toBe('2./3. Lesung');
    expect(plainStageName('1. Beratung')).toBe('1. Lesung');
    expect(plainStageName('2. Durchgang')).toBe('Bundesrat: Entscheidung');
    expect(plainStageName('Beschlussempfehlung und Bericht')).toBe(
      'Ausschuss: Empfehlung',
    );
  });

  it('carries the item to go back to', () => {
    expect(
      procedureChatHref('338341', 'Was?', 'bundestag_2026-11-13_v6771'),
    ).toBe(
      '/chat?procedure=338341&q=Was%3F&preset=ask&from=bundestag_2026-11-13_v6771',
    );
  });
});

describe('stepHref', () => {
  it('opens a protocol at its PDF page, not the printed one', () => {
    expect(
      stepHref('https://dserver.bundestag.de/btp/21/21089.pdf#P.13554', 42),
    ).toBe('https://dserver.bundestag.de/btp/21/21089.pdf#page=42');
  });
  it('opens the whole document without a page', () => {
    expect(
      stepHref('https://dserver.bundestag.de/btp/21/21089.pdf#P.13554', null),
    ).toBe('https://dserver.bundestag.de/btp/21/21089.pdf');
  });
});

describe('in English', () => {
  it('names the steps and the status line in English', () => {
    const section = procedureSection('2026-11-12', [PASSED], 'en');
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps.map((s) => s.label)).toEqual([
      'Introduced',
      'First reading',
      'Bundesrat: first passage',
      "Committee's recommendation",
      'Second/third reading',
      'Bundesrat: second passage',
    ]);
    expect(section.status).toBe(
      'Passed by the Bundestag on 12/11/26 · next: Bundesrat: second passage',
    );
    expect(section.questions).toEqual([
      'What was changed in the draft?',
      'How did the law come about?',
    ]);
  });

  it('names steps by their outcome and a repeated vote', () => {
    const decided = (tenor: string, result: string | null = null) => ({
      document_numbers: [],
      vote_kind: null,
      tenor,
      result,
      majority: 'Absolute Mehrheit',
      page: null,
    });
    const at = (
      date: string,
      name: string,
      tenor?: string,
      result?: string,
    ) => ({
      date,
      chamber: 'BT' as const,
      name,
      decisions: tenor ? [decided(tenor, result)] : undefined,
    });
    expect(
      named(
        [
          at('2026-07-09', '2. Beratung'),
          at(
            '2026-07-09',
            '3. Beratung',
            'Annahme in Ausschussfassung',
            'keine Feststellung über das Erreichen der absoluten Mehrheit',
          ),
          at('2026-07-16', '3. Beratung', 'Ablehnung der Vorlage'),
        ],
        'en',
      ).map((s) => [s.label, s.facts]),
    ).toEqual([
      [
        'Second/third reading',
        'The Bundestag voted on the bill. Whether the required absolute majority was reached was not established.',
      ],
      [
        'Third reading (repeated): rejected',
        'Rejected by an absolute majority.',
      ],
    ]);

    const regulation = law('2', [], {
      vorgangstyp: 'Rechtsverordnung',
      milestones: [at('2026-11-12', 'Beratung', 'Zustimmung')],
    });
    const section = procedureSection('2026-11-12', [regulation], 'en');
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps[0].label).toBe('Debate: approved');
    expect(section.steps[0].facts).toBe(
      'The Bundestag approved the statutory instrument.',
    );
    expect(section.status).toBe('Approved by the Bundestag on 12/11/26');
    expect(
      procedureMarker('2026-11-12', [regulation], undefined, 'en'),
    ).toEqual({
      tag: 'Statutory instrument',
      states: ['here'],
      labels: ['Debate: approved'],
      kinds: ['vote'],
      step: 'Debate: approved',
    });
  });

  it('asks about a debate over several days without a day', () => {
    const [reading] = named(
      [at('2026-09-08', '1. Beratung'), at('2026-09-10', '1. Beratung')],
      'en',
    );
    expect(reading.days).toEqual(['2026-09-08', '2026-09-10']);
    expect(reading.question).toBe('What was said in the first reading?');
    function at(date: string, name: string) {
      return { date, chamber: 'BT' as const, name };
    }
  });

  it('states the tally and narrates the steps', () => {
    const section = procedureSection('2026-11-13', [VOTED], 'en');
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    const step = (stage: StageId) =>
      section.steps.find((s) => s.stage === stage);
    expect(step('secondThirdReading')?.facts).toBe(
      'Passed as amended by the committee: 308 yes, 190 no, 71 abstentions (roll-call vote). 2 amendments were rejected. A resolution was also adopted.',
    );
    expect(step('introduced')?.facts).toBe(
      'The Federal Government submitted the draft first to the Bundesrat, then to the Bundestag.',
    );
    expect(step('firstReading')?.question).toBe(
      'What was said in the first reading on 24/09?',
    );
    expect(step('introduced')?.links.map((l) => l.label)).toEqual([
      'Drucksache 453/26',
      'Drucksache 21/7868',
    ]);
    expect(section.steps.at(-1)?.facts).toBe(
      'Next, the Bundesrat deliberates on the law passed by the Bundestag. No date has been set yet.',
    );
  });

  it('names a two-thirds majority and lists several authors', () => {
    const own = law(
      '11',
      [
        ['2026-06-01', 'BT', 'Gesetzentwurf'],
        ['2026-06-20', 'BT', '3. Beratung'],
      ],
      { initiative: ['Fraktion der CDU/CSU', 'Fraktion der SPD'] },
    );
    own.milestones[1] = {
      ...own.milestones[1],
      decisions: [
        {
          tenor: 'Annahme der Vorlage',
          vote_kind: null,
          result: '512:206:0',
          majority: 'Zweidrittelmehrheit',
        },
      ],
    };
    const section = procedureSection('2026-06-20', [own], 'en');
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.steps[0].facts).toBe(
      'CDU/CSU and SPD submitted the draft to the Bundestag.',
    );
    expect(section.steps[1].facts).toBe(
      'Passed by a two-thirds majority: 512 yes, 206 no, 0 abstentions.',
    );
    expect(procedureSection('2026-06-20', [own])).toMatchObject({
      steps: [
        {
          facts: 'CDU/CSU und SPD haben den Entwurf im Bundestag eingebracht.',
        },
        expect.anything(),
        expect.anything(),
      ],
    });
  });

  it('translates the status, the authors and the card marker', () => {
    const section = procedureSection(
      '2026-11-06',
      [
        motion('1', {
          initiative: ['Bundesregierung'],
          beratungsstand: 'Überwiesen',
        }),
      ],
      'en',
    );
    expect(section).toEqual({
      type: 'list',
      rows: [
        expect.objectContaining({
          authors: ['Federal Government'],
          status: 'Referred to committee',
          statusTone: null,
        }),
      ],
    });
    expect(
      procedureMarker('2026-11-13', [VOTED], undefined, 'en'),
    ).toMatchObject({ tag: 'Bill', step: 'Second/third reading' });
    expect(plainStageName('2. Durchgang', 'en')).toBe(
      'Bundesrat: second passage',
    );
  });

  it("keeps DIP's German for a value the catalog does not know", () => {
    const section = procedureSection(
      '2026-11-06',
      [motion('1', { beratungsstand: 'Ein neuer Stand' })],
      'en',
    );
    expect(section?.type === 'list' && section.rows[0].status).toBe(
      'Ein neuer Stand',
    );
    expect(plainStageName('Beratung', 'en')).toBe('Debate');
    expect(plainStageName('Unbekannter Schritt', 'en')).toBe(
      'Unbekannter Schritt',
    );
  });

  it('links feed items with their English headline and vote', () => {
    const vote = {
      id: 'v',
      kind: 'vote',
      date: '2026-11-13',
      rank: 1,
      region: 'DE',
      status: 'published',
      content: {
        de: { headline: 'Reform beschlossen' },
        en: { headline: 'Reform passed' },
      },
      vote: {
        outcome: 'abgelehnt',
        parties: [party('afd', 'AfD', 140, 0, 0), party('spd', 'SPD', 0, 0, 9)],
      },
    } as unknown as FeedItem;
    const [link] = stepFeedLinks(
      {
        ...blankStep(),
        stage: 'secondThirdReading',
        date: '2026-11-13',
        days: ['2026-11-13'],
      },
      [vote],
      '',
      () => '/',
      'en',
    );
    expect(link).toEqual({
      href: '/',
      kind: 'vote',
      headline: 'Reform passed',
      detail: 'Rejected. Yes: AfD · Abstained: SPD',
    });
  });
});

function blankStep(): TimelineStep {
  return {
    date: null,
    days: [],
    stage: null,
    outcome: null,
    label: '',
    state: 'done',
    facts: '',
    passed: false,
    summary: null,
    summaryTranslated: false,
    links: [],
    question: '',
  };
}

describe('translated procedure prose', () => {
  const translated: ProcedureSummary = {
    ...VOTED,
    translations: {
      en: {
        titel: 'Reform of the intelligence services law',
        summaries: {
          '21/7868': 'The Federal Government wants to recast the law.',
        },
      },
    },
  };

  it('shows the English title and summary, marked as translated', () => {
    const section = procedureSection('2026-11-13', [translated], 'en');
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.title).toBe('Reform of the intelligence services law');
    expect(section.titleTranslated).toBe(true);
    const introduced = section.steps.find((s) => s.stage === 'introduced');
    expect(introduced?.summary).toBe(
      'The Federal Government wants to recast the law.',
    );
    expect(introduced?.summaryTranslated).toBe(true);
  });

  it('falls back to German where no translation exists', () => {
    const section = procedureSection('2026-11-13', [translated], 'en');
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    const committee = section.steps.find(
      (s) => s.stage === 'committeeRecommendation',
    );
    expect(committee?.summary).toBe('Der Innenausschuss empfiehlt Änderungen.');
    expect(committee?.summaryTranslated).toBe(false);

    const untranslated = procedureSection('2026-11-13', [VOTED], 'en');
    if (untranslated?.type !== 'timeline') throw new Error('timeline expected');
    expect(untranslated.title).toBe('Gesetz 338341');
    expect(untranslated.titleTranslated).toBe(false);
  });

  it('never shows a translation to German readers', () => {
    const section = procedureSection('2026-11-13', [translated], 'de');
    if (section?.type !== 'timeline') throw new Error('timeline expected');
    expect(section.title).toBe('Gesetz 338341');
    expect(section.titleTranslated).toBe(false);
    expect(
      section.steps.find((s) => s.stage === 'introduced')?.summaryTranslated,
    ).toBe(false);
  });
});
