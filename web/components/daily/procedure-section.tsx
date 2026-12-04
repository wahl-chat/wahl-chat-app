'use client';

import { Link } from '@/i18n/navigation';
import { feedItemKeyOf, isPlainClick } from '@/lib/daily/feed-trail';
import { shortDate } from '@/lib/daily/procedure-messages';
import {
  type ProcedureMarker,
  type ProcedureRow,
  type StepFeedLink,
  type TimelineStep,
  passedVote,
  procedureChatHref,
  procedureMarker,
  procedureSection,
  stepFeedLinks,
  votedOnAmendment,
} from '@/lib/daily/procedures';
import { feedItemHref } from '@/lib/daily/share';
import type { FeedItem, ProcedureSummary } from '@/lib/firebase/firebase.types';
import { cn } from '@/lib/utils';
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  MessageCircleIcon,
  SparklesIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { FOCUS_RING, MUTED_TEXT, PILL, SECTION_LABEL } from './card-styles';
import { useOpenFeedItem } from './feed-nav';
import { SourceLink } from './vote-panels';

/** Marks prose the feed job translated from German with a model. */
function TranslatedTag() {
  const t = useTranslations('procedures');
  return (
    <span
      className={cn(
        'inline-block rounded-sm border border-[var(--daily-border)] px-1 text-[11px] font-normal leading-4',
        MUTED_TEXT,
      )}
    >
      {t('translatedTag')}
    </span>
  );
}

// One size for every dot; the item's own step is a little larger and in the
// accent colour, the step still to come only outlined.
function Dot({ state }: { state: TimelineStep['state'] }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative z-10 block shrink-0 rounded-full',
        state === 'here'
          ? 'size-[18px] bg-[var(--daily-accent)] ring-4 ring-[var(--daily-accent-soft)]'
          : state === 'next'
            ? 'size-3.5 border-2 border-dashed border-[var(--daily-muted)] bg-[var(--daily-canvas)]'
            : 'size-3.5 bg-[var(--daily-ink)]',
      )}
    />
  );
}

function FeedLink({ link }: { link: StepFeedLink }) {
  const t = useTranslations('procedures');
  const openItem = useOpenFeedItem();
  // In the feed the item opens over this one; elsewhere a full load, and the
  // feed opens it from the URL.
  const onClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    const key = feedItemKeyOf(link.href);
    if (openItem && key && isPlainClick(event) && openItem(key)) {
      event.preventDefault();
    }
  };
  return (
    <a
      href={link.href}
      onClick={onClick}
      className={cn(
        FOCUS_RING,
        'grid grid-cols-[minmax(0,1fr)_16px] items-center gap-x-2 rounded-lg border border-[var(--daily-border)] bg-[var(--daily-canvas)] px-3 py-2',
      )}
    >
      <span className="flex flex-col gap-0.5">
        <span className={cn('text-xs font-semibold', MUTED_TEXT)}>
          {t(`feedLink.${link.kind}`)}
        </span>
        <span className="text-[14px] font-semibold leading-snug text-[var(--daily-ink)]">
          {link.headline}
        </span>
        {link.detail && (
          <span className="text-[13px] leading-snug">{link.detail}</span>
        )}
      </span>
      <ChevronRightIcon className={cn('size-4', MUTED_TEXT)} aria-hidden />
    </a>
  );
}

function StepPanel({
  step,
  feed,
  vorgangId,
  from,
  id,
}: {
  step: TimelineStep;
  feed: StepFeedLink[];
  vorgangId: string;
  from: string;
  id: string;
}) {
  const t = useTranslations('procedures');
  return (
    <div
      id={id}
      className="mb-2 mt-1 flex flex-col gap-2.5 rounded-xl bg-[var(--daily-surface)] p-3 text-[14px] leading-relaxed text-[var(--daily-body)]"
    >
      {/* What the step's document says first; DIP's record after it. */}
      {step.summary && (
        <div className="flex flex-col gap-1">
          <p className="text-[15px] text-[var(--daily-ink)]">{step.summary}</p>
          <span
            className={cn('inline-flex items-center gap-1 text-xs', MUTED_TEXT)}
          >
            <SparklesIcon className="size-3.5" aria-hidden />
            {t('section.aiSummary')}
            {step.summaryTranslated && <TranslatedTag />}
          </span>
        </div>
      )}
      {step.facts && <p>{step.facts}</p>}
      {feed.map((link) => (
        <FeedLink key={link.href} link={link} />
      ))}
      {step.links.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {step.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                FOCUS_RING,
                'inline-flex items-center gap-1 rounded-sm text-[13px] underline underline-offset-4',
                MUTED_TEXT,
              )}
            >
              {link.label}
              <ArrowUpRightIcon className="size-3.5" aria-hidden />
            </a>
          ))}
        </div>
      )}
      {step.question && (
        <Link
          href={procedureChatHref(vorgangId, step.question, from)}
          className={cn(
            FOCUS_RING,
            'inline-flex min-h-9 items-center gap-1.5 self-start rounded-full border border-[var(--daily-border)] px-3 text-[13px] font-semibold text-[var(--daily-ink)] transition-colors hover:bg-[var(--daily-canvas)]',
          )}
        >
          <MessageCircleIcon className="size-3.5" aria-hidden />
          {t('section.moreInChat')}
        </Link>
      )}
    </div>
  );
}

function Timeline({
  steps,
  here,
  procedure,
  related,
  itemId,
}: {
  steps: TimelineStep[];
  here: string;
  procedure: ProcedureSummary;
  related: FeedItem[];
  itemId: string;
}) {
  const t = useTranslations('procedures');
  const locale = useLocale();
  const vorgangId = procedure.vorgang_id;
  const [open, setOpen] = useState<number | null>(null);
  const baseId = useId();
  return (
    <ol className="flex flex-col">
      {steps.map((step, i) => {
        const note =
          step.state === 'here'
            ? here
            : step.state === 'latest' && passedVote(step, procedure)
              ? t('section.note.passed')
              : step.state === 'latest'
                ? t('section.note.latest')
                : step.state === 'next'
                  ? t('section.note.next')
                  : null;
        const isOpen = open === i;
        const panelId = `${baseId}-${i}`;
        const toNext = steps[i + 1]?.state === 'next';
        return (
          <li key={`${step.date ?? 'next'}-${step.label}`} className="relative">
            {/* The line to the next step: solid through the past, dashed
                into what is still to come. */}
            {i < steps.length - 1 && (
              <span
                aria-hidden
                className={cn(
                  // From this dot's centre to the next one's, under both.
                  'absolute -bottom-[18px] left-[9px] top-[18px] border-l-2 border-[var(--daily-muted)]',
                  toNext && 'border-dashed',
                )}
              />
            )}
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpen(isOpen ? null : i)}
              className={cn(
                FOCUS_RING,
                'grid w-full grid-cols-[20px_64px_minmax(0,1fr)_16px] items-start gap-x-2 rounded-md py-1.5 text-left',
              )}
            >
              <span className="flex h-6 items-center justify-center">
                <Dot state={step.state} />
              </span>
              <span
                className={cn('text-[13px] tabular-nums leading-6', MUTED_TEXT)}
              >
                {step.date
                  ? shortDate(step.date, locale)
                  : t('section.dateOpen')}
              </span>
              <span className="flex flex-col">
                <span
                  className={cn(
                    'text-[15px] leading-6',
                    step.state === 'here' &&
                      'font-bold text-[var(--daily-accent)]',
                    step.state === 'latest' && 'font-semibold',
                    step.state === 'next' && MUTED_TEXT,
                  )}
                >
                  {step.label}
                </span>
                {note && (
                  <span
                    className={cn(
                      'text-xs',
                      step.state === 'here'
                        ? 'font-semibold text-[var(--daily-accent)]'
                        : MUTED_TEXT,
                    )}
                  >
                    {note}
                  </span>
                )}
              </span>
              <ChevronDownIcon
                aria-hidden
                className={cn(
                  'mt-1 size-4 transition-transform',
                  MUTED_TEXT,
                  isOpen && 'rotate-180',
                )}
              />
            </button>
            {isOpen && (
              <div className="pl-[30px]">
                <StepPanel
                  step={step}
                  feed={stepFeedLinks(
                    step,
                    related,
                    itemId,
                    (item) => feedItemHref(item.id, item.region),
                    locale,
                  )}
                  vorgangId={vorgangId}
                  from={itemId}
                  id={panelId}
                />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function RowLink({ row, from }: { row: ProcedureRow; from: string }) {
  const t = useTranslations('procedures');
  return (
    <Link
      href={procedureChatHref(
        row.procedure.vorgang_id,
        t('question.howContinued'),
        from,
      )}
      className={cn(
        FOCUS_RING,
        'grid grid-cols-[minmax(0,1fr)_16px] items-center gap-x-2 rounded-md py-3',
      )}
    >
      <span className="flex flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          {row.authors.length > 0 && (
            <span className="rounded-md bg-[var(--daily-surface)] px-2 py-0.5">
              {row.authors.join(' · ')}
            </span>
          )}
          {row.status && (
            <span
              className={cn(
                'rounded-md px-2 py-0.5',
                row.statusTone === 'yes'
                  ? 'bg-[var(--daily-yes-bg)] text-[var(--daily-yes)]'
                  : row.statusTone === 'no'
                    ? 'bg-[var(--daily-no-bg)] text-[var(--daily-no)]'
                    : 'bg-[var(--daily-surface)]',
              )}
            >
              {row.status}
            </span>
          )}
        </span>
        <span className="text-[15px] leading-snug">
          {row.title}
          {row.titleTranslated && (
            <>
              {' '}
              <TranslatedTag />
            </>
          )}
        </span>
      </span>
      <ChevronRightIcon className={cn('size-4', MUTED_TEXT)} />
    </Link>
  );
}

function Rows({ rows, from }: { rows: ProcedureRow[]; from: string }) {
  return (
    <ul className="flex flex-col divide-y divide-[var(--daily-border)]">
      {rows.map((row) => (
        <li key={row.procedure.vorgang_id}>
          <RowLink row={row} from={from} />
        </li>
      ))}
    </ul>
  );
}

// DIP's German title names a resolution, whatever the reader's language.
const isResolution = (row: ProcedureRow) =>
  row.procedure.titel.startsWith('Entschließungsantrag');

/** Where the item's law stands, with this item's step highlighted, each
 * step opening what happened there, and the ways into the chat about it.
 * Nothing without procedures. */
/** The feed's other items about a procedure; empty until loaded or when
 * loading fails, and the timeline reads fine without them. */
function useRelatedItems(vorgangId: string | null): FeedItem[] {
  const [loaded, setLoaded] = useState<{ id: string; items: FeedItem[] }>();
  useEffect(() => {
    if (!vorgangId) {
      return;
    }
    let cancelled = false;
    // Loaded here rather than at the top: the Firebase client starts on
    // import, which a render without a project (tests, the server pass)
    // does not need.
    import('@/lib/firebase/firebase')
      .then(({ getFeedItemsForProcedure }) =>
        getFeedItemsForProcedure(vorgangId),
      )
      .catch((): FeedItem[] => [])
      .then((items) => {
        if (!cancelled) {
          setLoaded({ id: vorgangId, items });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [vorgangId]);
  return loaded?.id === vorgangId ? loaded.items : [];
}

export function ProcedureSection({
  day,
  kind,
  itemId,
  procedures,
  voteTitle,
}: {
  day: string;
  kind: 'vote' | 'debate';
  /** The item being read: left out of the step links, and the way back
   * from the chat. */
  itemId: string;
  procedures: ProcedureSummary[] | undefined;
  /** The vote's own title: tells an amendment from the law. */
  voteTitle?: string;
}) {
  const t = useTranslations('procedures');
  const locale = useLocale();
  const section = procedureSection(day, procedures, locale);
  const related = useRelatedItems(
    section?.type === 'timeline' ? section.main.vorgang_id : null,
  );
  if (!section) {
    return null;
  }
  if (section.type === 'list') {
    return (
      <section className="flex flex-col gap-1 px-4 pt-6">
        <h3 className={SECTION_LABEL}>
          {t('section.debatedMotions', { count: section.rows.length })}
        </h3>
        <Rows rows={section.rows} from={itemId} />
      </section>
    );
  }
  const { main, steps, questions, more } = section;
  return (
    <section className="flex flex-col gap-3 px-4 pt-6">
      <div className="flex flex-col gap-0.5">
        <p className={SECTION_LABEL}>{t('section.heading')}</p>
        <h3 className="text-[15px] font-semibold leading-snug">
          {section.title}
          {section.titleTranslated && (
            <>
              {' '}
              <TranslatedTag />
            </>
          )}
        </h3>
        {section.status && (
          <p className="text-[14px] font-semibold text-[var(--daily-accent)]">
            {section.status}
          </p>
        )}
        <p className={cn('text-[13px]', MUTED_TEXT)}>
          {t('section.chooseStep')}
        </p>
      </div>
      <Timeline
        steps={steps}
        here={
          kind === 'debate'
            ? t('section.here.debate')
            : votedOnAmendment(voteTitle)
              ? t('section.here.amendmentVote')
              : t('section.here.vote')
        }
        procedure={main}
        related={related}
        itemId={itemId}
      />
      {questions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {questions.map((question) => (
            <Link
              key={question}
              href={procedureChatHref(main.vorgang_id, question, itemId)}
              className={cn(
                FOCUS_RING,
                PILL,
                'whitespace-normal font-semibold',
              )}
            >
              <MessageCircleIcon className="size-4 shrink-0" aria-hidden />
              {question}
            </Link>
          ))}
        </div>
      )}
      {more.length > 0 && (
        <details className="group border-t border-[var(--daily-border)] pt-2">
          <summary
            className={cn(
              FOCUS_RING,
              'flex min-h-10 cursor-pointer items-center rounded-md text-[15px]',
            )}
          >
            {more.every(isResolution)
              ? t('section.moreResolutions', { count: more.length })
              : t('section.moreProcedures', { count: more.length })}
          </summary>
          <Rows rows={more} from={itemId} />
        </details>
      )}
      {main.dip_url.startsWith('https://') && (
        <SourceLink href={main.dip_url}>{t('section.dipLink')}</SourceLink>
      )}
    </section>
  );
}

/** On a feed card: the law's type, its course as dots and the step the item
 * belongs to, so a reader sees there is a timeline behind it. */
export function ProcedureMarkerLine({ marker }: { marker: ProcedureMarker }) {
  const t = useTranslations('procedures');
  return (
    <p
      className={cn('flex flex-col items-start gap-1 text-[13px]', MUTED_TEXT)}
    >
      {/* Plain text: the line is a hint, the card itself opens the detail. */}
      <span className="text-xs font-semibold uppercase tracking-wide">
        {marker.tag}
      </span>
      <span className="flex items-center gap-2.5 whitespace-nowrap">
        <span aria-hidden className="flex items-center">
          {marker.states.map((state, i) => (
            <span key={`${i}-${state}`} className="flex items-center">
              {i > 0 && (
                <span
                  className={cn(
                    'block w-3 border-t-2',
                    state === 'next'
                      ? 'border-dashed border-[var(--daily-muted)]'
                      : 'border-[var(--daily-muted)]',
                  )}
                />
              )}
              <span
                className={cn(
                  'block rounded-full',
                  state === 'here'
                    ? 'size-[11px] bg-[var(--daily-accent)] ring-[3px] ring-[var(--daily-accent-soft)]'
                    : state === 'next'
                      ? 'size-2.5 border-[1.5px] border-dashed border-[var(--daily-muted)]'
                      : 'size-2.5 bg-[var(--daily-ink)]',
                )}
              />
            </span>
          ))}
        </span>
        <span aria-hidden className="font-semibold text-[var(--daily-ink)]">
          {marker.step}
        </span>
      </span>
      <span className="sr-only">
        {t('marker.stepOf', {
          index:
            marker.states.findIndex((s) => s === 'here') + 1 ||
            marker.states.filter((s) => s !== 'next').length,
          total: marker.states.length,
          step: marker.step,
        })}
      </span>
    </p>
  );
}

export function CardProcedureMarker({
  day,
  procedures,
  voteTitle,
}: {
  day: string;
  procedures: ProcedureSummary[] | undefined;
  voteTitle?: string;
}) {
  const locale = useLocale();
  const marker = procedureMarker(day, procedures, voteTitle, locale);
  return marker ? <ProcedureMarkerLine marker={marker} /> : null;
}
