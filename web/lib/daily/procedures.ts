import { DEFAULT_LOCALE, LOCALE_INFO, type Locale } from '@/i18n/locales';
import type {
  DigestVoteParty,
  FeedItem,
  ProcedureMilestone,
  ProcedureSummary,
  StageDecision,
} from '@/lib/firebase/firebase.types';
import {
  type ProceduresT,
  dipLabel,
  proceduresT,
  shortDate,
  shortDay,
} from './procedure-messages';

export type StepLink = { label: string; href: string };

/** The steps the timeline names itself; any other DIP step keeps DIP's name
 * (`stage: null`). */
export type StageId =
  | 'introduced'
  | 'firstReading'
  | 'secondReading'
  | 'thirdReading'
  | 'secondThirdReading'
  | 'committeeRecommendation'
  | 'bundesratOpinion'
  | 'bundesratDecision'
  | 'promulgated'
  | 'promulgation';

/** One step of the timeline. `here` is this feed item's step; `latest` the
 * procedure's newest step when it lies after `here`; `next` the usual next
 * step, not yet taken. */
export type TimelineStep = {
  /** ISO day; null for `next`. */
  date: string | null;
  stage: StageId | null;
  label: string;
  state: 'done' | 'here' | 'latest' | 'next';
  /** What happened, from DIP's record alone. */
  facts: string;
  /** DIP records that the Bundestag passed the law at this step. */
  passed: boolean;
  /** A checked model summary of the step's Drucksache. */
  summary: string | null;
  /** The summary is a model translation of the German one. */
  summaryTranslated: boolean;
  links: StepLink[];
  /** The chat question about this step. */
  question: string;
};

/** A feed item on a step's day: the debate or vote a reader can open. */
export type StepFeedLink = {
  href: string;
  kind: 'debate' | 'vote';
  headline: string;
  /** For a vote: the outcome and how the Fraktionen voted. */
  detail: string | null;
};

export type ProcedureRow = {
  procedure: ProcedureSummary;
  title: string;
  /** The title is a model translation of DIP's German one. */
  titleTranslated: boolean;
  /** "Fraktion der SPD" → "SPD"; empty when the summary has no initiative. */
  authors: string[];
  status: string | null;
  /** How the status reads at a glance; null for a step on the way. */
  statusTone: 'yes' | 'no' | null;
};

export type ProcedureSection =
  | {
      type: 'timeline';
      main: ProcedureSummary;
      title: string;
      titleTranslated: boolean;
      steps: TimelineStep[];
      /** Where the law stands, in one line: "Beschlossen am 13.11.26 · als
       * Nächstes: Bundesrat: Entscheidung". */
      status: string;
      /** Chat entries, the most telling first; empty while there is
       * nothing to ask about yet. */
      questions: string[];
      more: ProcedureRow[];
    }
  | { type: 'list'; rows: ProcedureRow[] };

/** What a feed card shows of its law: the type, the dots, the step. */
export type ProcedureMarker = {
  /** "Gesetz", or what the item voted on when that was not the law. */
  tag: string;
  states: TimelineStep['state'][];
  step: string;
};

// Bookkeeping kinds: petitions, reports, elections. Not what a reader follows.
const HIDDEN_KINDS = new Set<ProcedureSummary['kind']>([
  'procedural',
  'report',
  'questions',
]);

const READINGS = new Set(['2. Beratung', '3. Beratung']);

// Finished without passing (DIP Beratungsstand).
const DEAD = /^(Erledigt|Abgelehnt|Zurückgezogen|Für erledigt erklärt)/;

/** DIP's step as a timeline stage, `stage: null` for one the timeline
 * shows under DIP's own name; null for a step it leaves out. */
function plainStage(
  milestone: Pick<ProcedureMilestone, 'name' | 'chamber'>,
): { stage: StageId | null; name: string } | null {
  const { name, chamber } = milestone;
  const as = (stage: StageId | null) => ({ stage, name });
  if (name.startsWith('Gesetzentwurf') || name === 'Antrag') {
    return as('introduced');
  }
  if (name.startsWith('Beschlussempfehlung')) {
    return as('committeeRecommendation');
  }
  if (chamber === 'BR') {
    if (name === '1. Durchgang') return as('bundesratOpinion');
    if (name === '2. Durchgang' || name === 'Durchgang') {
      return as('bundesratDecision');
    }
    return null;
  }
  if (name === '1. Beratung') return as('firstReading');
  if (name === '2. Beratung') return as('secondReading');
  if (name === '3. Beratung') return as('thirdReading');
  if (name.startsWith('Verkündung')) return as('promulgated');
  if (name.startsWith('Entschließungsantrag')) return null;
  return as(null);
}

/** The steps a law can be waiting for; each has its own "next" line. */
type NextStage =
  | 'firstReading'
  | 'committeeRecommendation'
  | 'secondThirdReading'
  | 'bundesratDecision'
  | 'promulgation';

const NEXT_FOR_LAW: Partial<Record<StageId, NextStage>> = {
  introduced: 'firstReading',
  firstReading: 'committeeRecommendation',
  bundesratOpinion: 'committeeRecommendation',
  committeeRecommendation: 'secondThirdReading',
  secondThirdReading: 'bundesratDecision',
  thirdReading: 'bundesratDecision',
  bundesratDecision: 'promulgation',
};

const isVote = (stage: StageId | null) =>
  stage === 'secondThirdReading' ||
  stage === 'secondReading' ||
  stage === 'thirdReading';

type PlainStep = {
  date: string;
  /** Null for a step shown under DIP's own name (`name`). */
  stage: StageId | null;
  name: string;
  chamber: string;
  milestones: ProcedureMilestone[];
};

/** The step's name in the reader's language. */
function stageLabel(
  step: Pick<PlainStep, 'stage' | 'name'>,
  t: ProceduresT,
  locale: Locale,
): string {
  return step.stage
    ? t(`stage.${step.stage}`)
    : dipLabel('stage', step.name, locale);
}

/** Plain steps, oldest first: "Eingebracht" once (its first date), a
 * same-day 2. and 3. Beratung merged into "2./3. Lesung". */
export function timelineSteps(milestones: ProcedureMilestone[]): PlainStep[] {
  const steps: PlainStep[] = [];
  const sorted = [...milestones].sort((a, b) => a.date.localeCompare(b.date));
  for (const milestone of sorted) {
    const found = plainStage(milestone);
    if (!found) continue;
    const { stage, name } = found;
    const introduced = steps.find((s) => s.stage === 'introduced');
    if (stage === 'introduced' && introduced) {
      introduced.milestones.push(milestone);
      continue;
    }
    const last = steps.at(-1);
    if (
      last &&
      last.date === milestone.date &&
      READINGS.has(milestone.name) &&
      (last.stage === 'secondReading' || last.stage === 'secondThirdReading')
    ) {
      last.stage = 'secondThirdReading';
      last.milestones.push(milestone);
      continue;
    }
    if (
      last &&
      last.date === milestone.date &&
      (stage ? last.stage === stage : !last.stage && last.name === name)
    ) {
      last.milestones.push(milestone);
      continue;
    }
    steps.push({
      date: milestone.date,
      stage,
      name,
      chamber: milestone.chamber,
      milestones: [milestone],
    });
  }
  return steps;
}

function plainAuthors(
  initiative: string[] | undefined,
  locale: Locale,
): string[] {
  return (initiative ?? []).map((name) => {
    const fraktion = name
      .replace(/^Fraktion (der |des )?/, '')
      .replace(/^BÜNDNIS 90\/DIE GRÜNEN$/, 'Grüne');
    return fraktion === name ? dipLabel('initiative', name, locale) : fraktion;
  });
}

function listed(names: string[], locale: Locale): string {
  return new Intl.ListFormat(LOCALE_INFO[locale].intl, {
    type: 'conjunction',
  }).format(names);
}

/** "308:190:71" → "308 Ja, 190 Nein, 71 Enthaltungen". */
function tally(
  result: string | null,
  rollCall: boolean,
  t: ProceduresT,
): string | null {
  const match = result?.match(/^(\d+):(\d+):(\d+)$/);
  if (!match) return null;
  const [, yes, no, abstain] = match;
  return t('facts.vote.tally', {
    yes,
    no,
    abstain,
    rollCall: rollCall ? 'yes' : 'no',
  });
}

function decisionsOf(step: PlainStep): StageDecision[] {
  return step.milestones.flatMap((m) => m.decisions ?? []);
}

function introducedFacts(
  step: PlainStep,
  procedure: ProcedureSummary,
  t: ProceduresT,
  locale: Locale,
): string {
  const first = procedure.initiative?.[0];
  if (first === 'Bundesrat') {
    return t('facts.introduced.byBundesrat');
  }
  const viaBundesrat =
    step.milestones.some((m) => m.chamber === 'BR') &&
    step.milestones.some((m) => m.chamber === 'BT');
  const route = viaBundesrat ? 'bundesratFirst' : 'bundestag';
  const authors = plainAuthors(procedure.initiative, locale);
  if (authors.length === 0) {
    return t('facts.introduced.anonymous', { route });
  }
  if (first === 'Bundesregierung') {
    return t('facts.introduced.government', { route });
  }
  return t('facts.introduced.authors', {
    authors: listed(authors, locale),
    count: authors.length,
    route,
  });
}

// The tenors DIP records for the vote on the law itself; amendments,
// resolutions and motions about the agenda have their own.
const FINAL_TENOR =
  /^(Annahme (der Vorlage|in Ausschussfassung)|Ablehnung (der Vorlagen?|in Ausschussfassung)|Erklärung der Vorlage für erledigt)/;

/** DIP's `majority` values the vote line names; any other is left out. */
export const MAJORITY: Record<string, 'twoThirds' | 'absolute'> = {
  Zweidrittelmehrheit: 'twoThirds',
  'Absolute Mehrheit': 'absolute',
};

/** How the Bundesrat ended its second passage; null while undecided. */
function bundesratOutcome(
  tenors: string,
): 'refused' | 'mediation' | 'agreed' | 'passed' | null {
  if (/Versagung der Zustimmung/.test(tenors)) return 'refused';
  if (/^Anrufung des Vermittlungs/m.test(tenors) || /; Anrufung/.test(tenors)) {
    return 'mediation';
  }
  if (/^Zustimmung/m.test(tenors)) return 'agreed';
  if (/kein Antrag auf Einberufung/.test(tenors)) return 'passed';
  return null;
}

/** The vote on the law itself, not on amendments, resolutions or motions
 * about the agenda. */
function finalDecision(step: PlainStep): StageDecision | null {
  return (
    decisionsOf(step).findLast((d) => FINAL_TENOR.test(d.tenor.trim())) ?? null
  );
}

function voteFacts(step: PlainStep, t: ProceduresT): string {
  const decisions = decisionsOf(step);
  const final = finalDecision(step);
  const parts: string[] = [];
  if (final && /^Erklärung der Vorlage für erledigt/.test(final.tenor)) {
    parts.push(t('facts.vote.settled'));
  } else if (final) {
    const values = {
      version: /Ausschussfassung/.test(final.tenor) ? 'committee' : 'original',
      majority: (final.majority && MAJORITY[final.majority]) || 'none',
      tally:
        tally(final.result, final.vote_kind === 'Namentliche Abstimmung', t) ??
        'none',
    };
    parts.push(
      final.tenor.startsWith('Annahme')
        ? t('facts.vote.passed', values)
        : t('facts.vote.rejected', values),
    );
  } else {
    parts.push(t('facts.vote.deliberated'));
  }
  const amendments = decisions.filter((d) =>
    d.tenor.startsWith('Ablehnung des Änderungsantrags'),
  ).length;
  if (amendments > 0) {
    parts.push(t('facts.vote.amendmentsRejected', { count: amendments }));
  }
  if (
    decisions.some((d) => d.tenor.startsWith('Annahme einer Entschließung'))
  ) {
    parts.push(t('facts.vote.resolution'));
  }
  return parts.join(' ');
}

function bundesratDecisionFacts(step: PlainStep, t: ProceduresT): string {
  switch (
    bundesratOutcome(
      decisionsOf(step)
        .map((d) => d.tenor)
        .join('\n'),
    )
  ) {
    case 'refused':
      return t('facts.bundesrat.refused');
    case 'mediation':
      return t('facts.bundesrat.mediation');
    case 'agreed':
      return t('facts.bundesrat.agreed');
    case 'passed':
      return t('facts.bundesrat.passed');
    default:
      return t('facts.bundesrat.deliberated');
  }
}

function stepFacts(
  step: PlainStep,
  procedure: ProcedureSummary,
  t: ProceduresT,
  locale: Locale,
): string {
  const tenors = decisionsOf(step)
    .map((d) => d.tenor)
    .join(' ');
  switch (step.stage) {
    case 'introduced':
      return introducedFacts(step, procedure, t, locale);
    case 'firstReading':
      return /Überweisung/.test(tenors)
        ? t('facts.firstReadingReferred')
        : t('facts.firstReading');
    case 'bundesratOpinion':
      return /keine Einwendungen/i.test(tenors)
        ? t('facts.bundesratNoObjections')
        : t('facts.bundesratOpinion');
    case 'committeeRecommendation':
      return t('facts.committee');
    case 'bundesratDecision':
      return bundesratDecisionFacts(step, t);
    case 'promulgated':
      return t('facts.promulgated');
    default:
      return isVote(step.stage) ? voteFacts(step, t) : '';
  }
}

/** The step's PDF at its page; DIP's own anchor names the printed page. */
export function stepHref(url: string, page?: number | null): string {
  const bare = url.split('#')[0];
  return page ? `${bare}#page=${page}` : bare;
}

function stepLinks(step: PlainStep, t: ProceduresT): StepLink[] {
  const seen = new Set<string>();
  const links: StepLink[] = [];
  for (const m of step.milestones) {
    if (!m.url?.startsWith('https://') || !m.document_number) continue;
    if (seen.has(m.document_number)) continue;
    seen.add(m.document_number);
    links.push({
      label: t('documentLink', {
        kind: m.document_kind ?? 'other',
        number: m.document_number,
      }),
      href: stepHref(m.url, m.pdf_page),
    });
  }
  return links;
}

function stepQuestion(step: PlainStep, t: ProceduresT, locale: Locale): string {
  const day = shortDay(step.date, locale);
  switch (step.stage) {
    case 'introduced':
      return t('question.introduced');
    case 'firstReading':
      return t('question.firstReading', { day });
    case 'bundesratOpinion':
      return t('question.bundesratOpinion');
    case 'committeeRecommendation':
      return t('question.committeeRecommendation');
    case 'promulgated':
      return t('question.promulgated');
    default:
      return isVote(step.stage)
        ? t('question.vote', { day })
        : t('question.other', { day });
  }
}

/** The procedure's title in the reader's language: the feed job's
 * translation when there is one, else DIP's German. */
export function procedureTitle(
  procedure: ProcedureSummary,
  locale: Locale,
): { text: string; translated: boolean } {
  const translated =
    locale === 'de' ? undefined : procedure.translations?.[locale]?.titel;
  return translated
    ? { text: translated, translated: true }
    : { text: procedure.titel, translated: false };
}

const STATUS_TONE: Record<string, ProcedureRow['statusTone']> = {
  Angenommen: 'yes',
  Abgelehnt: 'no',
};

function row(procedure: ProcedureSummary, locale: Locale): ProcedureRow {
  const title = procedureTitle(procedure, locale);
  const status = procedure.beratungsstand;
  return {
    procedure,
    title: title.text,
    titleTranslated: title.translated,
    authors: plainAuthors(procedure.initiative, locale),
    status: status ? dipLabel('beratungsstand', status, locale) : null,
    statusTone: (status && STATUS_TONE[status]) || null,
  };
}

function onDay(procedure: ProcedureSummary, day: string): boolean {
  return procedure.milestones.some((m) => m.chamber === 'BT' && m.date === day);
}

/** The section's chat entries: what a reader most likely wants next. */
function sectionQuestions(steps: TimelineStep[], t: ProceduresT): string[] {
  const hereIndex = steps.findIndex((s) => s.state === 'here');
  const taken = steps.filter((s) => s.state !== 'next');
  if (taken.length <= 1) {
    return taken.length === 1 ? [t('question.whatAbout')] : [];
  }
  const nextStep = steps.find((s) => s.state === 'next');
  const committee = (from: number) =>
    steps.some(
      (s, i) =>
        i > from && s.stage === 'committeeRecommendation' && s.state !== 'next',
    );
  const here = hereIndex >= 0 ? steps[hereIndex] : null;
  const movedOn = steps.some((s) => s.state === 'latest');
  const out: string[] = [];
  if (here && isVote(here.stage)) {
    if (committee(-1)) out.push(t('question.whatChanged'));
    out.push(t('question.howCameAbout'));
    if (nextStep?.stage === 'bundesratDecision') {
      out.push(t('question.bundesratNow'));
    }
  } else if (movedOn) {
    out.push(t('question.howContinued'));
    if (committee(hereIndex)) out.push(t('question.whatChanged'));
  } else {
    out.push(t('question.whatAbout'));
    if (nextStep) out.push(t('question.next'));
  }
  // Two at most: the chat entry below the item brings its own questions.
  return out.slice(0, 2);
}

/** The Bundestag summary of a step, translated when the reader's language
 * has one for its Drucksache. */
function stepSummary(
  step: PlainStep,
  procedure: ProcedureSummary,
  locale: Locale,
): { summary: string | null; summaryTranslated: boolean } {
  const milestone = step.milestones.find(
    (m) => m.chamber === 'BT' && m.summary,
  );
  if (!milestone?.summary) {
    return { summary: null, summaryTranslated: false };
  }
  const translated =
    locale !== 'de' && milestone.document_number
      ? procedure.translations?.[locale]?.summaries[milestone.document_number]
      : undefined;
  return translated
    ? { summary: translated, summaryTranslated: true }
    : { summary: milestone.summary, summaryTranslated: false };
}

/** The step's facts and summary; a committee's generic line gives way to
 * the summary of what it recommends. */
function withSummary(
  step: PlainStep,
  procedure: ProcedureSummary,
  t: ProceduresT,
  locale: Locale,
): Pick<TimelineStep, 'facts' | 'passed' | 'summary' | 'summaryTranslated'> {
  const summary = stepSummary(step, procedure, locale);
  const generic = step.stage === 'committeeRecommendation';
  const final = isVote(step.stage) ? finalDecision(step) : null;
  return {
    facts:
      summary.summary && generic ? '' : stepFacts(step, procedure, t, locale),
    passed: final?.tenor.startsWith('Annahme') ?? false,
    ...summary,
  };
}

/** A Bundestag vote the law passed: by DIP's tally, or by its status. */
export function passedVote(
  step: TimelineStep,
  procedure: ProcedureSummary,
): boolean {
  return (
    isVote(step.stage) &&
    (step.passed || procedure.beratungsstand === 'Verabschiedet')
  );
}

function statusLine(
  steps: TimelineStep[],
  procedure: ProcedureSummary,
  t: ProceduresT,
  locale: Locale,
): string {
  const last = steps.findLast((s) => s.state !== 'next');
  const next = steps.find((s) => s.state === 'next');
  if (!last?.date) return '';
  const day = shortDate(last.date, locale);
  const where =
    last.stage === 'promulgated'
      ? t('status.promulgated', { day })
      : passedVote(last, procedure)
        ? t('status.passed', { day })
        : t('status.stage', { stage: last.label, day });
  return next ? t('status.withNext', { where, next: next.label }) : where;
}

/** A vote on an amendment or resolution to the law, not on the law. */
export function votedOnAmendment(voteTitle: string | undefined): boolean {
  return /\((Änderungsantrag|Entschließungsantrag)\)\s*$/.test(voteTitle ?? '');
}

/** What the detail view shows for an item's procedures:
 * a law gets a timeline with the item's step highlighted, a debate on
 * Anträge only a list, anything else nothing. */
export function procedureSection(
  day: string,
  procedures: ProcedureSummary[] | undefined,
  locale: Locale = DEFAULT_LOCALE,
): ProcedureSection | null {
  const t = proceduresT(locale);
  const shown = (procedures ?? []).filter((p) => !HIDDEN_KINDS.has(p.kind));
  const laws = shown.filter((p) => p.kind === 'legislation');
  const main = laws.find((p) => onDay(p, day)) ?? laws[0];
  if (!main) {
    return shown.length > 0
      ? { type: 'list', rows: shown.map((p) => row(p, locale)) }
      : null;
  }

  const plain = timelineSteps(main.milestones);
  const onItemDay = (s: PlainStep) =>
    s.chamber === 'BT' && s.date === day && s.stage !== 'introduced';
  // A committee report dated the day of the vote: the vote is the item's step.
  const voteIndex = plain.findIndex((s) => onItemDay(s) && isVote(s.stage));
  const hereIndex =
    voteIndex >= 0 ? voteIndex : plain.findIndex((s) => onItemDay(s));
  const lastIndex = plain.length - 1;
  const steps: TimelineStep[] = plain.map((s, i) => ({
    date: s.date,
    stage: s.stage,
    label: stageLabel(s, t, locale),
    state:
      i === hereIndex
        ? 'here'
        : i === lastIndex && hereIndex >= 0 && i > hereIndex
          ? 'latest'
          : 'done',
    ...withSummary(s, main, t, locale),
    links: stepLinks(s, t),
    question: stepQuestion(s, t, locale),
  }));
  const lastTenors = (plain.at(-1)?.milestones ?? [])
    .flatMap((m) => m.decisions ?? [])
    .map((d) => d.tenor)
    .join('\n');
  // After a refusal or a call for mediation, no step follows as a rule.
  const stalled = ['refused', 'mediation'].includes(
    bundesratOutcome(lastTenors) ?? '',
  );
  const finished =
    stalled ||
    DEAD.test(main.beratungsstand ?? '') ||
    plain.at(-1)?.stage === 'promulgated';
  const lastStage = plain.at(-1)?.stage;
  const next = lastStage ? NEXT_FOR_LAW[lastStage] : undefined;
  if (next && !finished) {
    steps.push({
      date: null,
      stage: next,
      label: t(`stage.${next}`),
      state: 'next',
      facts: `${t(`next.${next}`)} ${t('next.noDate')}`,
      passed: false,
      summary: null,
      summaryTranslated: false,
      links: [],
      question: t('question.next'),
    });
  }
  const title = procedureTitle(main, locale);
  return {
    type: 'timeline',
    main,
    title: title.text,
    titleTranslated: title.translated,
    steps,
    status: statusLine(steps, main, t, locale),
    questions: sectionQuestions(steps, t),
    more: shown.filter((p) => p !== main).map((p) => row(p, locale)),
  };
}

/** The type tag, dots and current step a feed card shows; null without a
 * law to follow. The step is the item's own, else the law's newest. */
export function procedureMarker(
  day: string,
  procedures: ProcedureSummary[] | undefined,
  voteTitle?: string,
  locale: Locale = DEFAULT_LOCALE,
): ProcedureMarker | null {
  const section = procedureSection(day, procedures, locale);
  if (section?.type !== 'timeline') return null;
  const { steps } = section;
  const current =
    steps.find((s) => s.state === 'here') ??
    steps.findLast((s) => s.state !== 'next');
  if (!current) return null;
  const t = proceduresT(locale);
  return {
    tag: votedOnAmendment(voteTitle) ? t('marker.amendment') : t('marker.law'),
    states: steps.map((s) => s.state),
    step: current.label,
  };
}

/** A procedure's latest step as the timeline names it; the third reading
 * is held with the second. */
export function plainStageName(
  name: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const chamber = /Durchgang/.test(name) ? 'BR' : 'BT';
  const found = plainStage({ name, chamber });
  const t = proceduresT(locale);
  if (!found?.stage) return dipLabel('stage', name, locale);
  return t(
    `stage.${found.stage === 'thirdReading' ? 'secondThirdReading' : found.stage}`,
  );
}

const STANCES = ['yes', 'no', 'abstain'] as const;

/** "Ja: CDU/CSU, SPD · Nein: AfD, Die Linke": each Fraktion by how most of
 * its members voted. */
export function fractionLine(
  parties: DigestVoteParty[],
  locale: Locale = DEFAULT_LOCALE,
): string {
  const t = proceduresT(locale);
  const by = new Map<(typeof STANCES)[number], string[]>();
  for (const party of parties) {
    if (party.party_id === 'fraktionslos') continue;
    const counts = STANCES.map((key) => Number(party[key]) || 0);
    const top = Math.max(...counts);
    if (top === 0) continue;
    const stance = STANCES[counts.indexOf(top)];
    by.set(stance, [...(by.get(stance) ?? []), party.name]);
  }
  return STANCES.flatMap((stance) => {
    const names = by.get(stance);
    return names
      ? [t(`feedLink.${stance}`, { parties: names.join(', ') })]
      : [];
  }).join(' · ');
}

// Bundestag steps that take place in the plenary, where the feed has items.
const PLENARY = (stage: StageId | null) =>
  stage === 'firstReading' || isVote(stage);

/** The feed's items on a step's day, other than the one being read. */
export function stepFeedLinks(
  step: TimelineStep,
  items: FeedItem[],
  currentId: string,
  href: (item: FeedItem) => string,
  locale: Locale = DEFAULT_LOCALE,
): StepFeedLink[] {
  if (!step.date || !PLENARY(step.stage)) return [];
  const t = proceduresT(locale);
  return items
    .filter(
      (item) =>
        item.date === step.date &&
        item.status === 'published' &&
        item.id !== currentId,
    )
    .sort((a, b) =>
      a.kind === b.kind ? a.rank - b.rank : a.kind === 'vote' ? -1 : 1,
    )
    .map((item) => ({
      href: href(item),
      kind: item.kind === 'vote' ? 'vote' : 'debate',
      headline: (item.content[locale] ?? item.content.de).headline,
      detail: item.vote
        ? [
            item.vote.outcome === 'angenommen'
              ? t('feedLink.passed')
              : item.vote.outcome === 'abgelehnt'
                ? t('feedLink.rejected')
                : null,
            fractionLine(item.vote.parties, locale),
          ]
            .filter(Boolean)
            .join('. ')
        : null,
    }));
}

/** The general chat about one procedure, with the question already asked;
 * `from` is the feed item to go back to. */
export function procedureChatHref(
  vorgangId: string,
  question: string,
  from?: string,
): string {
  const params = new URLSearchParams({
    procedure: vorgangId,
    q: question,
    preset: 'ask',
  });
  if (from) params.set('from', from);
  return `/chat?${params}`;
}
