import { Link } from '@/i18n/navigation';
import type { AnchorCard } from '@/lib/chat-anchor';
import { cn } from '@/lib/utils';
import {
  ChevronLeftIcon,
  LandmarkIcon,
  ListChecksIcon,
  VoteIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';

const ICONS = {
  vote: VoteIcon,
  debate: LandmarkIcon,
  procedure: ListChecksIcon,
} as const;

/** The anchor card as the reader sees it, once its data is loaded. */
function AnchorCardView({ card }: { card: AnchorCard }) {
  const t = useTranslations('generalChat');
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

  const back = (label: string, className: string) =>
    card.feedHref && (
      <Link
        href={card.feedHref}
        aria-label={t('anchor.backToFeed')}
        className={cn(
          'flex shrink-0 items-center gap-0.5 rounded-md font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className,
        )}
      >
        <ChevronLeftIcon className="size-4" />
        {label}
      </Link>
    );

  return (
    <div className="mx-3 mt-3 flex items-center gap-3 rounded-lg border bg-muted/50 px-3 py-2 md:mx-[35px] md:py-2.5">
      <span className="hidden size-9 shrink-0 items-center justify-center rounded-md bg-muted md:flex">
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 grow flex-col">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Icon className="size-3.5 shrink-0 md:hidden" />
            <span className="truncate">{meta}</span>
          </span>
          {back(
            t('anchor.backToFeedShort'),
            '-my-1 -mr-1.5 min-h-6 px-1.5 py-1 text-xs md:hidden',
          )}
        </div>
        <span className="line-clamp-2 text-sm font-semibold">{title}</span>
      </div>
      {back(t('anchor.backToFeed'), 'hidden text-sm md:flex')}
    </div>
  );
}

export default AnchorCardView;
