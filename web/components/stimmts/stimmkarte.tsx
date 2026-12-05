import { CARD_SURFACE, FOCUS_RING } from '@/components/daily/card-styles';
import { feedDate, voteDateShort } from '@/lib/stimmts/labels';
import { MAX_SCORE } from '@/lib/stimmts/share-image';
import { topicLabel } from '@/lib/stimmts/topic';
import { cn } from '@/lib/utils';
import { useLocale, useTranslations } from 'next-intl';
import type { Ref } from 'react';
import PartyTile from './party-tile';
import StimmtsLogo from './stimmts-logo';
import { Verdict } from './verdict';

type Props = {
  playDate: string;
  title: string;
  topic: string;
  /** Once played: the score stamped on the card. */
  score?: number;
  /** A day nobody played: the stamp reads "Verpasst" instead of a score. */
  missed?: boolean;
  /** Right or wrong per party, in seating order; `null`: no tip that day. */
  verdicts?: readonly { partyId: string; correct: boolean | null }[];
  /** Animate the stamp landing (the first time the result shows). */
  stamping?: boolean;
  /** The whole card becomes the button that casts it into the urn. */
  onCast?: () => void;
  /** Applied to the root, for the cast animation. */
  className?: string;
  ref?: Ref<HTMLElement>;
};

/**
 * The player's Stimmkarte. In a namentliche Abstimmung every MP drops a
 * personal card into the urn; the player gets one for their prediction. The
 * game's own logo stands where a real card prints "Deutscher Bundestag", and
 * the card never takes the blue, red or white of a real vote, so it can never
 * pass for an official one. It always takes the look of the feed cards it
 * sits among: a button while waiting to be cast, a static group on a past
 * day or in the deck.
 */
function Stimmkarte(props: Props) {
  const { playDate, score, missed = false, onCast, className, ref } = props;
  const t = useTranslations('stimmts.card');
  const locale = useLocale();
  const date = voteDateShort(playDate, locale);
  const label =
    score !== undefined
      ? t('labelScore', { date, score, max: MAX_SCORE })
      : missed
        ? t('labelMissed', { date })
        : t('label', { date });
  const card = cn(
    CARD_SURFACE,
    'relative flex w-full flex-col gap-2.5 px-4 py-3.5 text-left text-[var(--daily-ink)]',
  );

  if (onCast) {
    return (
      <button
        ref={ref as Ref<HTMLButtonElement>}
        type="button"
        onClick={onCast}
        aria-label={t('cast', { label })}
        className={cn(card, 'cursor-pointer', FOCUS_RING, className)}
      >
        <CardFace {...props} />
      </button>
    );
  }
  return (
    <div
      ref={ref as Ref<HTMLDivElement>}
      role="group"
      aria-label={label}
      className={cn(card, className)}
    >
      <CardFace {...props} />
    </div>
  );
}

/**
 * The feed card's layout, with the stamp beside the title. The stamp keeps
 * its own column, so a long title wraps beside it instead of running under
 * it, down to the narrowest phone.
 */
function CardFace({
  playDate,
  title,
  topic,
  score,
  missed = false,
  verdicts,
  stamping = false,
}: Props) {
  const t = useTranslations('stimmts.card');
  const locale = useLocale();
  const stamp =
    score !== undefined
      ? t('stamp', { score, max: MAX_SCORE })
      : missed
        ? t('missed')
        : null;
  // The card's name is its aria-label; everything inside repeats it.
  return (
    <>
      <span
        aria-hidden
        className="flex items-center gap-1.5 text-[13px] text-[var(--daily-muted)]"
      >
        <StimmtsLogo className="text-[13px]" />
        <span>·</span>
        <span className="min-w-0 truncate">{feedDate(playDate, locale)}</span>
      </span>
      <span aria-hidden className="flex items-start justify-between gap-3.5">
        <span className="min-w-0 flex-1 hyphens-auto break-words text-xl font-bold leading-[26px]">
          {title}
        </span>
        {stamp && (
          <span
            className={cn(
              'mr-1 mt-1 flex-none -rotate-6 whitespace-nowrap rounded-sm border-[2.5px] border-brand-red px-2 py-px font-display text-[17px] font-extrabold leading-[22px] tabular-nums text-brand-red',
              stamping && 'animate-stimmts-stamp motion-reduce:animate-none',
            )}
          >
            {stamp}
          </span>
        )}
      </span>
      {verdicts && (
        <span aria-hidden className="grid grid-cols-5 gap-1">
          {verdicts.map((entry) => (
            <span
              key={entry.partyId}
              className="flex flex-col items-center gap-1"
            >
              <PartyTile partyId={entry.partyId} size="sm" />
              {entry.correct !== null && (
                <Verdict
                  correct={entry.correct}
                  className="size-5 text-[11px]"
                />
              )}
            </span>
          ))}
        </span>
      )}
      <span aria-hidden className="text-[13px] text-[var(--daily-muted)]">
        {topicLabel(topic, locale)}
      </span>
    </>
  );
}

export default Stimmkarte;
