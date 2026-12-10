'use client';

import {
  CARD_SURFACE,
  FOCUS_RING,
  META_TEXT,
} from '@/components/daily/card-styles';
import { TopicDot } from '@/components/daily/topic-chip';
import { yesMeaning } from '@/lib/stimmts/labels';
import { briefingFront, startMeta } from '@/lib/stimmts/start-view';
import { puzzleProseLocale } from '@/lib/stimmts/translation';
import type { Puzzle } from '@/lib/stimmts/types';
import { cn } from '@/lib/utils';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import KeyPoints from './key-points';
import MoreInfo from './more-info';
import { YesKey } from './yes-means';

/**
 * Front: the topic, title, what "Ja" means and the key points. "Mehr Info"
 * opens the rest under the points on a phone and turns the card over from md
 * up, where the front and the back each fit the screen.
 *
 * `inline` puts it inside another card (the guess card, so the briefing can
 * be read while answering): no frame of its own, its title one heading
 * level down, under the party being asked, and no line on what "Ja" means,
 * which that card already shows right above it.
 */
function BriefingCard({
  puzzle,
  inline = false,
}: {
  puzzle: Puzzle;
  inline?: boolean;
}) {
  const t = useTranslations('stimmts.start');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const moreId = useId();
  const titleId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const moreHeading = useRef<HTMLHeadingElement>(null);
  const front = briefingFront(puzzle);
  const meta = startMeta(puzzle, locale);
  // The prose is German until the puzzle has a current translation.
  const proseLang = puzzleProseLocale(puzzle);
  const Title = inline ? 'h3' : 'h2';

  // Focus follows the content: into the details when they open, and back to
  // "Mehr Info" when they close (from md up the back's own button is gone
  // then). Not on the first render, where nothing was toggled.
  const toggled = useRef(false);
  useEffect(() => {
    if (!toggled.current) {
      return;
    }
    if (open) {
      moreHeading.current?.focus({ preventScroll: true });
      // On a phone the details open under the key points, mostly below the
      // fold, so they move up under the sticky header: what just opened is
      // what the player wants to read next. From md up the card turns over
      // in place and the page stays put.
      if (!window.matchMedia('(min-width: 768px)').matches) {
        document.getElementById(moreId)?.scrollIntoView({ block: 'start' });
      }
    } else {
      toggle.current?.focus();
    }
  }, [open, moreId]);
  const setOpenFromUser = (next: boolean) => {
    toggled.current = true;
    setOpen(next);
  };

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        'flex flex-col gap-2.5 md:gap-3',
        !inline &&
          cn(CARD_SURFACE, 'px-4 pb-1.5 pt-3 md:px-5 md:pb-2 md:pt-[18px]'),
      )}
    >
      {/* From md up the open card shows only its back. */}
      <div
        className={cn('flex flex-col gap-2.5 md:gap-3', open && 'md:hidden')}
      >
        <div className="flex flex-col gap-1">
          <p className={cn(META_TEXT, 'flex items-center gap-1.5')}>
            <TopicDot topic={meta.feedTopic} />
            <span>{meta.label}</span>
          </p>
          <Title
            id={titleId}
            lang={proseLang}
            className="text-lg font-bold leading-6 md:text-xl md:leading-[26px]"
          >
            {puzzle.title}
          </Title>
        </div>
        {!inline && (
          <p className="flex items-start gap-2.5 text-sm leading-[21px] md:items-center md:gap-3 md:text-[15px] md:leading-[22px]">
            <YesKey className="h-[26px] gap-1.5 px-2.5 text-sm font-semibold md:h-7 md:gap-2 md:px-3 md:text-[15px]" />
            <span className="mt-0.5 md:mt-0">
              {t('yesIs', { meaning: yesMeaning(puzzle.yesMeans) })}
            </span>
          </p>
        )}
        {front.kind === 'points' ? (
          <KeyPoints points={front.points} lang={proseLang} />
        ) : (
          <p
            lang={proseLang}
            className="hyphens-auto text-[15px] leading-[22px] text-[var(--daily-body)]"
          >
            {front.text}
          </p>
        )}
        <button
          ref={toggle}
          type="button"
          aria-expanded={open}
          aria-controls={moreId}
          onClick={() => setOpenFromUser(!open)}
          className={cn(
            FOCUS_RING,
            'inline-flex min-h-11 items-center gap-1.5 self-start rounded-sm text-[15px] font-semibold text-[var(--daily-ink)] md:min-h-10',
          )}
        >
          {open ? t('less') : t('more')}
          <ChevronDown
            aria-hidden
            strokeWidth={2.25}
            className={cn(
              'size-4 transition-transform motion-reduce:transition-none md:hidden',
              open && 'rotate-180',
            )}
          />
          <ArrowRight
            aria-hidden
            strokeWidth={2.25}
            className="hidden size-4 md:block"
          />
        </button>
      </div>
      <MoreInfo
        id={moreId}
        puzzle={puzzle}
        briefingOnFront={front.kind === 'briefing'}
        hidden={!open}
        headingRef={moreHeading}
        onClose={() => setOpenFromUser(false)}
      />
    </article>
  );
}

export default BriefingCard;
