'use client';

import { CARD_SURFACE } from '@/components/daily/card-styles';
import { partyLabel } from '@/lib/stimmts/labels';
import type { Puzzle } from '@/lib/stimmts/types';
import { useProgress } from '@/lib/stimmts/use-progress';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import BriefingCard from './briefing-card';
import HowToPlay from './how-to-play';
import PartyTile from './party-tile';
import StartBar from './start-bar';
import StimmtsLogo from './stimmts-logo';

type Props = {
  number: number;
  puzzle: Puzzle;
  playDate: string;
  /** A one-line notice above the game card, such as a goal for today. */
  banner?: ReactNode;
  onStart: () => void;
};

/**
 * The first screen, game first: what to do and with which five parties,
 * then what the vote is about in three sourced points, with "Los geht's"
 * always in reach. It never hints at the outcome.
 */
function StartScreen({ puzzle, banner, onStart }: Props) {
  const t = useTranslations('stimmts.start');
  // Someone with no game saved at all is new here.
  const newPlayer = useProgress(
    (state) => Object.keys(state.progress.games).length === 0,
  );

  return (
    <div className="flex flex-col gap-2.5 md:gap-3.5">
      {banner}
      <section
        aria-labelledby="stimmts-start-task"
        className={cn(
          CARD_SURFACE,
          'flex flex-col gap-2.5 px-4 py-3 md:gap-3 md:px-5 md:py-[18px]',
        )}
      >
        {/* The task comes first in reading order, so a screen reader opens on
            it; the brand row only sits above it on screen. */}
        <div className="flex flex-col gap-2.5">
          <h1
            id="stimmts-start-task"
            className="text-[19px] font-bold leading-[25px] md:text-xl md:leading-[26px]"
          >
            {t('task')}
          </h1>
          <ul aria-label={t('parties')} className="grid grid-cols-5 gap-1">
            {puzzle.parties.map(({ partyId }) => (
              <li key={partyId} className="flex flex-col items-center gap-1">
                <PartyTile partyId={partyId} size="responsive" />
                <span className="sr-only">{partyLabel(partyId)}</span>
                <span
                  aria-hidden
                  className="inline-flex h-5 w-[30px] items-center justify-center rounded-full border border-dashed border-[var(--daily-muted)] text-xs font-bold text-[var(--daily-muted)]"
                >
                  ?
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="order-first flex items-center gap-2">
          <StimmtsLogo className="text-[19px]" />
          <span className="inline-flex h-5 flex-none items-center rounded-full bg-[var(--daily-ink)] px-2 text-[11px] font-bold text-[var(--daily-canvas)]">
            {t('daily')}
          </span>
          <HowToPlay autoOpen={newPlayer} />
        </div>
      </section>
      <BriefingCard puzzle={puzzle} />
      <StartBar onStart={onStart} />
    </div>
  );
}

export default StartScreen;
