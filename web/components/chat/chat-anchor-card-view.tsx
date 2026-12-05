'use client';

import { Link } from '@/i18n/navigation';
import type { AnchorCard } from '@/lib/chat-anchor';
import type { FeedPick } from '@/lib/chat-feed';
import type { FeedOrigin } from '@/lib/daily/chat-handoff';
import { cn } from '@/lib/utils';
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  LandmarkIcon,
  ListChecksIcon,
  VoteIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useId, useState } from 'react';
import FeedPickThumb from './feed-pick-thumb';

const ICONS = {
  vote: VoteIcon,
  debate: LandmarkIcon,
  procedure: ListChecksIcon,
} as const;

type Props = {
  card: AnchorCard;
  /** Where the reader came from: the feed (`itemId: null`) or an item's
   * view; null when the chat was opened directly. */
  origin: FeedOrigin | null;
  /** Returns to the origin, keeping it as it was. */
  onBack: () => void;
  pick?: FeedPick;
  /** A feed item's teaser and key points, in the reader's language. */
  details?: { teaser: string | null; keyPoints: string[] } | null;
  /** A procedure's steps, shown under "Details" when there is no item. */
  timeline?: ReactNode;
};

/** The anchor card as the reader sees it, once its data is loaded. */
function AnchorCardView({
  card,
  origin,
  onBack,
  pick,
  details,
  timeline,
}: Props) {
  const t = useTranslations('generalChat');
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const Icon = ICONS[card.kind];
  const when = card.stage
    ? card.date
      ? t('anchor.stageOn', { stage: card.stage, date: card.date })
      : t('anchor.stage', { stage: card.stage })
    : card.date;
  const meta = [
    t(`kind.${card.kind}`),
    when,
    card.outcome && t(`outcome.${card.outcome}`),
  ]
    .filter(Boolean)
    .join(' · ');
  // A string, so the id is not grouped into "6.402".
  const title =
    card.title ?? t('anchor.pollTitle', { id: String(card.pollId) });
  const teaser = details?.teaser;
  const expandable = Boolean(details || timeline);

  // Back leads where the reader came from: the item's view or the feed,
  // keeping it as it was; without either, the link opens the item.
  const back = card.back;
  const backLabel = !back
    ? null
    : !origin
      ? t('anchor.toItem', { kind: back.kind })
      : origin.itemId === null
        ? t('anchor.backToFeed')
        : origin.itemId === back.itemId
          ? t('anchor.backToItem', { kind: back.kind })
          : t('anchor.back');

  return (
    <div className="mx-3 mt-3 flex flex-col gap-1.5 md:mx-[35px]">
      {back && (
        <Link
          href={back.href}
          onClick={(event) => {
            if (origin) {
              event.preventDefault();
              onBack();
            }
          }}
          className="-ml-1 flex shrink-0 items-center gap-0.5 self-start rounded-md p-1 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeftIcon className="size-4" aria-hidden />
          {backLabel}
        </Link>
      )}
      <div className="flex flex-col rounded-xl border bg-muted/40">
        <div className="flex items-center gap-3 p-2 pr-3">
          {pick ? (
            <FeedPickThumb pick={pick} className="w-20 md:w-24" />
          ) : (
            <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-muted">
              <Icon className="size-4" />
            </span>
          )}
          <div className="flex min-w-0 grow flex-col gap-0.5">
            <span
              className={cn(
                'text-xs text-muted-foreground',
                !expanded && 'truncate',
              )}
            >
              {meta}
            </span>
            <span
              className={cn(
                'text-sm font-semibold leading-snug',
                !expanded && 'line-clamp-2',
              )}
            >
              {title}
            </span>
            {teaser && !expanded && (
              <span className="hidden text-xs text-muted-foreground md:line-clamp-1">
                {teaser}
              </span>
            )}
          </div>
          {expandable && (
            <button
              type="button"
              onClick={() => setExpanded((open) => !open)}
              aria-expanded={expanded}
              aria-controls={detailsId}
              className="flex min-h-11 shrink-0 items-center gap-0.5 rounded-md px-2 text-sm font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t('anchor.details')}
              <ChevronDownIcon
                className={cn(
                  'size-4 transition-transform',
                  expanded && 'rotate-180',
                )}
                aria-hidden
              />
            </button>
          )}
        </div>
        {expanded && !details && timeline && (
          <div
            id={detailsId}
            className="max-h-[40dvh] overflow-y-auto overscroll-contain border-t p-2"
          >
            {timeline}
          </div>
        )}
        {expanded && details && (
          <div
            id={detailsId}
            className="flex max-h-[40dvh] flex-col gap-2 overflow-y-auto overscroll-contain border-t px-3 pb-3 pt-2.5 text-sm leading-relaxed"
          >
            {teaser && <p>{teaser}</p>}
            {details.keyPoints.length > 0 && (
              <ul className="ml-4 list-disc space-y-1 text-muted-foreground">
                {details.keyPoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default AnchorCardView;
