'use client';

import { handOffToChat } from '@/lib/daily/chat-handoff';
import { feedItemKeyOf, isPlainClick } from '@/lib/daily/feed-trail';
import {
  type ProcedureMarker,
  type ProcedureRow,
  type StepFeedLink,
  type TimelineStep,
  passedVote,
  procedureChatHref,
  procedureMarker,
  procedureSection,
  procedureTimeline,
  stepFeedLinks,
  votedOnAmendment,
} from '@/lib/daily/procedures';
import { feedItemHref } from '@/lib/daily/share';
import { getFeedItemsForProcedure } from '@/lib/firebase/firebase';
import type { FeedItem, ProcedureSummary } from '@/lib/firebase/firebase.types';
import { cn } from '@/lib/utils';
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FileTextIcon,
  LandmarkIcon,
  type LucideIcon,
  MessageCircleIcon,
  MicIcon,
  SparklesIcon,
  StampIcon,
  UsersIcon,
  VoteIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { FOCUS_RING, MUTED_TEXT, PILL, SECTION_LABEL } from './card-styles';
import { useOpenFeedItem } from './feed-nav';
import { SourceLink } from './vote-panels';

const shortDay = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  timeZone: 'UTC',
});

function dayLabel(iso: string | null): string {
  return iso ? shortDay.format(new Date(`${iso}T00:00:00Z`)) : 'offen';
}

const dayMonth = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'numeric',
  timeZone: 'UTC',
});

/** "4 Tage, bis 28.11." */
function spanLabel(days: string[]): string {
  const last = dayMonth.format(new Date(`${days.at(-1)}T00:00:00Z`));
  return `${days.length} Tage, bis ${last}`;
}

const NOTE: Partial<Record<TimelineStep['state'], string>> = {
  latest: 'Aktueller Stand',
  next: 'Als Nächstes',
};

/** What kind of step it is, at a glance; the label names it. */
function stepIcon(label: string): LucideIcon {
  if (label === 'Eingebracht') return FileTextIcon;
  if (label.startsWith('Ausschuss')) return UsersIcon;
  if (label.startsWith('Bundesrat')) return LandmarkIcon;
  if (label.startsWith('Verkünd')) return StampIcon;
  if (/^((2\.\/3\.|2\.|3\.) Lesung|Beratung: )/.test(label)) return VoteIcon;
  return MicIcon;
}

// The item's own step in the accent colour, the step still to come only
// outlined.
function StepMark({
  state,
  label,
  small = false,
}: {
  state: TimelineStep['state'];
  label: string;
  small?: boolean;
}) {
  const Icon = stepIcon(label);
  return (
    <span
      aria-hidden
      className={cn(
        'relative z-10 flex shrink-0 items-center justify-center rounded-full',
        small ? 'size-4' : 'size-5',
        state === 'here'
          ? 'bg-[var(--daily-accent)] text-white ring-[3px] ring-[var(--daily-accent-soft)]'
          : state === 'next'
            ? 'border-[1.5px] border-dashed border-[var(--daily-muted)] bg-[var(--daily-canvas)] text-[var(--daily-muted)]'
            : 'bg-[var(--daily-ink)] text-[var(--daily-canvas)]',
      )}
    >
      <Icon className={small ? 'size-2.5' : 'size-3'} strokeWidth={2.5} />
    </span>
  );
}

function FeedLink({ link }: { link: StepFeedLink }) {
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
          {link.kind} im Feed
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

/** A link into a procedure chat from an item's view, handed over like the
 * item's own ask bar so the chat page leads back to the item. */
function ProcedureChatLink({
  vorgangId,
  question,
  from,
  className,
  children,
}: {
  vorgangId: string;
  question: string;
  from: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={procedureChatHref(vorgangId, question, from)}
      onClick={(event) => {
        if (isPlainClick(event)) handOffToChat(from);
      }}
      className={className}
    >
      {children}
    </Link>
  );
}

function StepPanel({
  step,
  feed,
  vorgangId,
  from,
  id,
  withChat,
}: {
  step: TimelineStep;
  feed: StepFeedLink[];
  vorgangId: string;
  from: string;
  id: string;
  withChat: boolean;
}) {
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
            KI-Zusammenfassung der Drucksache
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
      {withChat && step.question && (
        <ProcedureChatLink
          vorgangId={vorgangId}
          question={step.question}
          from={from}
          className={cn(
            FOCUS_RING,
            'inline-flex min-h-9 items-center gap-1.5 self-start rounded-full border border-[var(--daily-border)] px-3 text-[13px] font-semibold text-[var(--daily-ink)] transition-colors hover:bg-[var(--daily-canvas)]',
          )}
        >
          <MessageCircleIcon className="size-3.5" aria-hidden />
          Mehr dazu im Chat
        </ProcedureChatLink>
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
  withChat = true,
}: {
  steps: TimelineStep[];
  here: string;
  procedure: ProcedureSummary;
  related: FeedItem[];
  itemId: string;
  /** Off inside a chat, which the step questions would leave. */
  withChat?: boolean;
}) {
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
              ? 'Beschlossen'
              : NOTE[step.state];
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
                <StepMark state={step.state} label={step.label} />
              </span>
              <span
                className={cn('text-[13px] tabular-nums leading-6', MUTED_TEXT)}
              >
                {dayLabel(step.date)}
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
                {step.days.length > 1 && (
                  <span className={cn('text-xs', MUTED_TEXT)}>
                    {spanLabel(step.days)}
                  </span>
                )}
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
                  feed={stepFeedLinks(step, related, itemId, (item) =>
                    feedItemHref(item.id, item.region),
                  )}
                  vorgangId={vorgangId}
                  from={itemId}
                  id={panelId}
                  withChat={withChat}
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
  return (
    <ProcedureChatLink
      vorgangId={row.procedure.vorgang_id}
      question="Wie ging es weiter?"
      from={from}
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
                row.status === 'Angenommen'
                  ? 'bg-[var(--daily-yes-bg)] text-[var(--daily-yes)]'
                  : row.status === 'Abgelehnt'
                    ? 'bg-[var(--daily-no-bg)] text-[var(--daily-no)]'
                    : 'bg-[var(--daily-surface)]',
              )}
            >
              {row.status}
            </span>
          )}
        </span>
        <span className="text-[15px] leading-snug">{row.procedure.titel}</span>
      </span>
      <ChevronRightIcon className={cn('size-4', MUTED_TEXT)} />
    </ProcedureChatLink>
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

function moreLabel(more: ProcedureRow[]): string {
  const resolutions = more.every((r) =>
    r.procedure.titel.startsWith('Entschließungsantrag'),
  );
  if (resolutions) {
    return more.length === 1
      ? '+ 1 Entschließungsantrag'
      : `+ ${more.length} Entschließungsanträge`;
  }
  return more.length === 1
    ? '+ 1 weiteres Verfahren'
    : `+ ${more.length} weitere Verfahren`;
}

const DIP_LABEL = 'Verfahren im Dokumentationssystem des Bundestags (DIP)';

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
    getFeedItemsForProcedure(vorgangId)
      .catch(() => [])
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
  const section = procedureSection(day, procedures);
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
          {section.rows.length === 1
            ? 'Debattiert: 1 Antrag'
            : `Debattiert: ${section.rows.length} Anträge`}
        </h3>
        <Rows rows={section.rows} from={itemId} />
      </section>
    );
  }
  const { main, steps, questions, more } = section;
  return (
    <section className="flex flex-col gap-3 px-4 pt-6">
      <div className="flex flex-col gap-0.5">
        <p className={SECTION_LABEL}>So ging es im Bundestag voran</p>
        <h3 className="text-[15px] font-semibold leading-snug">{main.titel}</h3>
        {section.status && (
          <p className="text-[14px] font-semibold text-[var(--daily-accent)]">
            {section.status}
          </p>
        )}
        <p className={cn('text-[13px]', MUTED_TEXT)}>
          Wähle einen Schritt, um zu sehen, was dort passiert ist.
        </p>
      </div>
      <Timeline
        steps={steps}
        here={
          kind === 'debate'
            ? 'Diese Debatte'
            : votedOnAmendment(voteTitle)
              ? 'Diese Abstimmung: über einen Änderungsantrag'
              : 'Diese Abstimmung'
        }
        procedure={main}
        related={related}
        itemId={itemId}
      />
      {questions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {questions.map((question) => (
            <ProcedureChatLink
              key={question}
              vorgangId={main.vorgang_id}
              question={question}
              from={itemId}
              className={cn(
                FOCUS_RING,
                PILL,
                'whitespace-normal font-semibold',
              )}
            >
              <MessageCircleIcon className="size-4 shrink-0" aria-hidden />
              {question}
            </ProcedureChatLink>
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
            {moreLabel(more)}
          </summary>
          <Rows rows={more} from={itemId} />
        </details>
      )}
      {main.dip_url.startsWith('https://') && (
        <SourceLink href={main.dip_url}>{DIP_LABEL}</SourceLink>
      )}
    </section>
  );
}

/** On a feed card: the law's type, its course as step icons and the step the item
 * belongs to, so a reader sees there is a timeline behind it. */
export function ProcedureMarkerLine({ marker }: { marker: ProcedureMarker }) {
  return (
    <p
      className={cn('flex flex-col items-start gap-1 text-[13px]', MUTED_TEXT)}
    >
      {/* Plain text: the line is a hint, the card itself opens the detail. */}
      <span className="text-xs font-semibold uppercase tracking-wide">
        {marker.tag}
      </span>
      <span className="flex items-center gap-2.5 whitespace-nowrap">
        {/* The names open from the row's start, which lines up with the
            card's text, so none runs past the card's edge. */}
        <span className="relative flex items-center">
          {marker.states.map((state, i) => (
            <span key={`${i}-${state}`} className="flex items-center">
              {i > 0 && (
                <span
                  aria-hidden
                  className={cn(
                    'block w-2 border-t-2 border-[var(--daily-muted)]',
                    state === 'next' && 'border-dashed',
                  )}
                />
              )}
              {/* The name on hover, for a mouse; a tap opens the card. */}
              <span className="group/step flex">
                <StepMark state={state} label={marker.labels[i]} small />
                <span
                  aria-hidden
                  className={cn(
                    'pointer-events-none absolute bottom-full left-0 z-20 mb-2 hidden whitespace-nowrap rounded-md bg-[var(--daily-ink)] px-2 py-1 text-xs font-semibold text-[var(--daily-canvas)] [@media(pointer:fine)]:group-hover/step:block',
                  )}
                >
                  {marker.labels[i]}
                </span>
              </span>
            </span>
          ))}
        </span>
        <span aria-hidden className="font-semibold text-[var(--daily-ink)]">
          {marker.step}
        </span>
      </span>
      <span className="sr-only">
        {`Schritt ${marker.states.findIndex((s) => s === 'here') + 1 || marker.states.filter((s) => s !== 'next').length} von ${marker.states.length}: ${marker.step}`}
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
  const marker = procedureMarker(day, procedures, voteTitle);
  return marker ? <ProcedureMarkerLine marker={marker} /> : null;
}

/** A procedure's timeline inside a chat about it: each step unfolds to its
 * summary and documents, without the feed's item links or chat buttons. */
export function ProcedureTimeline({
  procedure,
}: {
  procedure: ProcedureSummary;
}) {
  const steps = procedureTimeline(procedure);
  if (!steps) return null;
  return (
    <Timeline
      steps={steps}
      here=""
      procedure={procedure}
      related={[]}
      itemId=""
      withChat={false}
    />
  );
}
