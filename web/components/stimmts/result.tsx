import { CARD_SURFACE } from '@/components/daily/card-styles';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { trackResultShared } from '@/lib/stimmts/analytics';
import { CHAT_ANSWERS } from '@/lib/stimmts/chat-answer';
import { STIMMTS_CHAT_ENABLED } from '@/lib/stimmts/chat-chips';
import {
  type Pose,
  REST_POSE,
  type SlotTarget,
  TAP_FINISH_MS,
  createCastLock,
  finishMs,
  sinkPose,
  slotTarget,
} from '@/lib/stimmts/drag';
import { feedDate, partyLabel } from '@/lib/stimmts/labels';
import { periodSeats } from '@/lib/stimmts/logo';
import {
  PERIOD_LENGTH,
  currentWahlperiode,
  dayRecords,
} from '@/lib/stimmts/period';
import { getGame } from '@/lib/stimmts/progress';
import { resultSections } from '@/lib/stimmts/result-layout';
import { scorePuzzle } from '@/lib/stimmts/score';
import { buildShareText } from '@/lib/stimmts/share';
import { sharedResultQuery } from '@/lib/stimmts/share-image';
import { useStimmtsStyle } from '@/lib/stimmts/style-store';
import type { Puzzle, Schedule } from '@/lib/stimmts/types';
import type { StimmtsChat } from '@/lib/stimmts/use-chat';
import { useProgress } from '@/lib/stimmts/use-progress';
import { cn } from '@/lib/utils';
import { ArrowLeft } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useMediaQuery } from 'usehooks-ts';
import CastHint from './cast-hint';
import Countdown from './countdown';
import PartyTile from './party-tile';
import PeriodChamber from './period-chamber';
import { GHOST_BUTTON } from './pill-button';
import ShareButton from './share-button';
import Stimmkarte from './stimmkarte';
import StimmtsLogo from './stimmts-logo';
import StyleButton from './style-button';
import StyleFrame from './style-frame';
import Urn from './urn';
import { useDrag, writePose } from './use-drag';
import { Verdict } from './verdict';
import VoteResultCard from './vote-result-card';

/** The back links at the top and foot of the result screen: a larger, arrowed text step. */
export const BACK_LINK = cn(GHOST_BUTTON, 'w-full text-base font-semibold');

/**
 * Loaded on demand: the card renders only when the chat switch or the
 * preview is on, so otherwise it stays out of the result screen's bundle.
 */
const ChatCard = dynamic(() => import('./chat-card'));

/**
 * The cast, step by step (see the stimmts-finish, -sink and -fall
 * animations): from where the finger let go the card goes on to the slot,
 * slides through it, falls onto the pile, and the space it took on the page
 * closes. A faster drag finishes faster.
 */
const castSteps = (finishingMs: number) =>
  [
    { step: 'finishing', ms: finishingMs },
    { step: 'sinking', ms: 250 },
    { step: 'falling', ms: 600 },
    { step: 'closing', ms: 300 },
  ] as const;

/**
 * With reduced motion the cast still shows, without anything travelling or
 * zooming: the card fades from the page as it fades into the urn.
 */
const CALM_CAST_STEPS = [{ step: 'fading', ms: 450 }] as const;

type CastStep =
  | ReturnType<typeof castSteps>[number]['step']
  | (typeof CALM_CAST_STEPS)[number]['step']
  | null;

/** Where the run stands today, for a past day's result. */
export type PastDay = {
  /** Today's puzzle number, or one past the last once the run is over. */
  todayNumber: number;
  /** Today's card is in the urn (always, once the run is over). */
  todayCast: boolean;
};

type Props = {
  number: number;
  playDate: string;
  puzzle: Puzzle;
  /** The whole library, for the Wahlperiode's other days. */
  puzzles: Puzzle[];
  schedule: Schedule;
  /** Stamp the score on with a little bounce (the first time only). */
  stamping: boolean;
  /** Opens the vote: the chamber with every member's vote, without tips. */
  onReview: () => void;
  /** Opens a past day of this Wahlperiode, already turned over. */
  onOpenDay: (number: number) => void;
  /** The page is in preview mode, which shows the chat card ahead of its switch. */
  preview: boolean;
  /** The day's conversation, which the vote opened from here shows too. */
  chat: StimmtsChat;
  /**
   * A day before today: its card stays on screen where the urn would be,
   * and the chamber shows the Wahlperiode as it stands today.
   */
  past?: PastDay;
  /**
   * A link to show at the very top, on the style's panel: outside the frame
   * it would leave a band of page background above a styled panel.
   */
  topLink?: ReactNode;
};

/**
 * The end of the day's puzzle, read top to bottom: the stamped Stimmkarte
 * for the player to cast into the urn, how the Bundestag actually voted,
 * the questions about it, and a closing card with the Wahlperiode the urn
 * fills and the share and style buttons. The card leads, so it is on screen
 * the moment the result opens. Once cast, it is gone, the urn rises into its
 * place, the countdown takes over, and the score row joins the top of the
 * closing card.
 *
 * A past day reads the same, settled: its card, already cast, sits under the
 * countdown, and there is nothing to cast, count or share.
 */
function Result({
  number,
  playDate,
  puzzle,
  puzzles,
  schedule,
  stamping,
  onReview,
  onOpenDay,
  preview,
  chat,
  past,
  topLink,
}: Props) {
  const t = useTranslations('stimmts.result');
  const locale = useLocale();
  const progress = useProgress((state) => state.progress);
  const castCard = useProgress((state) => state.cast);
  const reduceMotion = useReducedMotion() ?? false;
  const { style } = useStimmtsStyle();
  // Read once, so a later render cannot cut the stamp's bounce short.
  const [stampOnMount] = useState(stamping);
  const game = getGame(progress, puzzle.id);
  const score = scorePuzzle(puzzle, game.guesses);
  const sections = resultSections({
    cast: game.cast,
    chatEnabled: STIMMTS_CHAT_ENABLED,
    chatAnswersLive: CHAT_ANSWERS === 'general-chat',
    preview,
    past: !!past,
    missed: game.finishedOn === null,
  });
  // The card waits for its cast on today's result only.
  const casting = sections.urn && !game.cast;
  // The chamber's day: this one, or today's for a past day. Once the run is
  // over there is no today, and the last day's period is the one to show.
  const puzzleCount = schedule.puzzleIds.length;
  const chamberDay = past ? Math.min(past.todayNumber, puzzleCount) : number;
  const chamberCast = past ? past.todayCast : game.cast;

  const { cards, period } = useMemo(() => {
    const records = dayRecords({
      schedule,
      puzzles,
      progress,
      throughNumber: chamberDay,
    });
    const { days } = currentWahlperiode(records, chamberDay, chamberCast);
    // Today's calendar shows today in its seat, cast or not; a
    // past day shows the period exactly as it stands.
    const shown = currentWahlperiode(
      records,
      chamberDay,
      past ? chamberCast : true,
    );
    return {
      cards: days.filter((day) => day.kind === 'played').length,
      period: shown,
    };
  }, [schedule, puzzles, progress, chamberDay, chamberCast, past]);

  const cardRef = useRef<HTMLElement>(null);
  const dragRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<SVGPolygonElement>(null);
  const [castStep, setCastStep] = useState<CastStep>(null);
  const [justCast, setJustCast] = useState(false);
  // Whether the player has pressed the card yet; the touch hint's nudge
  // stops then.
  const [touched, setTouched] = useState(false);
  const castTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [castLock] = useState(createCastLock);
  useEffect(() => () => castTimers.current.forEach(clearTimeout), []);

  const finishCast = () => {
    castCard(puzzle.id);
    setCastStep(null);
    setJustCast(true);
  };
  /**
   * Where the card lands, from its untransformed box (the wrapper's parent),
   * so it can be measured mid-drag as well as at rest.
   */
  const measure = (): SlotTarget | null => {
    const from = dragRef.current?.parentElement?.getBoundingClientRect();
    const to = slotRef.current?.getBoundingClientRect();
    return from && to ? slotTarget(from, to) : null;
  };
  /** `release` is where a drag let go; null for a tap, click or Enter. */
  const cast = (release: { pose: Pose; speed: number } | null) => {
    const wrapper = dragRef.current;
    if (!castLock.claim()) {
      return;
    }
    const play = (
      steps: readonly { step: Exclude<CastStep, null>; ms: number }[],
    ) => {
      let elapsed = 0;
      castTimers.current = steps.map(({ step, ms }) => {
        const timer = setTimeout(() => setCastStep(step), elapsed);
        elapsed += ms;
        return timer;
      });
      castTimers.current.push(setTimeout(finishCast, elapsed));
    };
    const target = measure();
    if (!wrapper || !target) {
      finishCast();
      return;
    }
    if (reduceMotion) {
      // The card fades where the finger left it, without its shadow, which
      // sits on the wrapper and would outlast the fade.
      if (release) {
        writePose(wrapper, { ...release.pose, shadow: 0 });
      }
      play(CALM_CAST_STEPS);
      return;
    }
    // Measured again at release, so the card lands on the slot wherever the
    // layout puts it.
    const pose = release?.pose ?? REST_POSE;
    const height = wrapper.offsetHeight;
    writePose(wrapper, pose, '0');
    wrapper.style.setProperty('--dx', `${target.dx.toFixed(2)}px`);
    wrapper.style.setProperty('--drop', `${target.drop.toFixed(2)}px`);
    wrapper.style.setProperty('--s', target.scale.toFixed(4));
    wrapper.style.setProperty(
      '--sink',
      `${(sinkPose(1, target, height).y - target.drop).toFixed(2)}px`,
    );
    const ms = release
      ? finishMs(target.drop - pose.y, release.speed)
      : TAP_FINISH_MS;
    wrapper.style.setProperty('--finish-ms', `${ms}ms`);
    play(castSteps(ms));
  };
  // The moment the card is through the slot, Android phones give a short
  // buzz. iOS has no vibration API; the drag gave the page the user
  // activation the call needs.
  useEffect(() => {
    if (castStep === 'falling' && !reduceMotion) {
      navigator.vibrate?.(15);
    }
  }, [castStep, reduceMotion]);
  useDrag({
    cardRef,
    dragRef,
    enabled: casting && !castStep,
    measure,
    onPress: () => setTouched(true),
    onFinish: cast,
  });
  // Phones and tablets: the primary pointer is a finger. Read after
  // hydration, so the server and first client render agree.
  const touch = useMediaQuery('(pointer: coarse)', {
    initializeWithValue: false,
  });
  // From the moment it goes through the slot, today's card is in the urn.
  const cardsInUrn =
    castStep === 'falling' || castStep === 'closing' ? cards + 1 : cards;

  return (
    <StyleFrame style={style}>
      {/* Always in the page, so screen readers announce the change. */}
      <p className="sr-only" aria-live="polite">
        {justCast ? t('castDone') : ''}
      </p>
      <div className="flex flex-col gap-5">
        {topLink}
        <div className="flex flex-col gap-10">
          {casting && (
            // The card's space closes once it is in the urn, so the urn rises
            // into its place instead of jumping.
            <div
              className={cn(
                'grid transition-[grid-template-rows,margin] duration-300 ease-out',
                castStep === 'closing'
                  ? '-mb-10 grid-rows-[0fr]'
                  : 'grid-rows-[1fr]',
              )}
            >
              <div
                className={cn(
                  'relative min-h-0',
                  castStep === 'closing' && 'overflow-hidden',
                )}
              >
                {/* Carries the card: under the finger while dragged (the
                    pose variables), back to rest with a little overshoot,
                    or on through the slot. */}
                <div
                  ref={dragRef}
                  className={cn(
                    'group relative rounded-xl [box-shadow:0_calc(var(--shadow,0)*14px)_calc(var(--shadow,0)*28px)_rgb(0_0_0/calc(var(--shadow,0)*0.22))] [transform:translate(var(--x,0px),var(--y,0px))_rotate(var(--tilt,0deg))_scale(var(--scale,1))]',
                    // Arbitrary properties: Tailwind finds bracketed duration
                    // and easing classes ambiguous here and skips them.
                    'transition-[transform,box-shadow] [transition-duration:350ms] [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)] data-[held]:transition-none motion-reduce:transition-none',
                    // Over the hint and the urn while it travels to them.
                    'data-[held]:z-20',
                    castStep === 'finishing' && 'z-20 animate-stimmts-finish',
                    // Kept to the end: its last frame, fully clipped, hides
                    // the wrapper too, which would otherwise show the pose
                    // and shadow it was dragged to.
                    (castStep === 'sinking' ||
                      castStep === 'falling' ||
                      castStep === 'closing') &&
                      'z-20 animate-stimmts-sink',
                  )}
                >
                  {!castStep && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -inset-1.5 animate-stimmts-pulse rounded-[18px] border-[3px] border-[var(--daily-ink)] group-data-[held]:hidden motion-reduce:hidden"
                    />
                  )}
                  <Stimmkarte
                    ref={cardRef}
                    playDate={playDate}
                    title={puzzle.title}
                    topic={puzzle.topic}
                    score={score.correct}
                    verdicts={score.parties}
                    stamping={stampOnMount && !reduceMotion}
                    onCast={() => cast(null)}
                    className={cn(
                      // Only a finger moving up scrolls the page (`pan-down`
                      // names the scroll, not the finger); every other move
                      // drags the card. A sideways pan would let the browser
                      // take the gesture and cancel the drag. use-drag holds
                      // the page where this is not supported.
                      !castStep && '[touch-action:pan-down]',
                      // Until the first touch, shows that the card moves,
                      // and which way.
                      touch &&
                        !touched &&
                        !castStep &&
                        'animate-stimmts-nudge motion-reduce:animate-none',
                      castStep && 'pointer-events-none',
                      castStep === 'fading' &&
                        'opacity-0 transition-opacity duration-300',
                      (castStep === 'falling' || castStep === 'closing') &&
                        'invisible',
                    )}
                  />
                </div>
              </div>
            </div>
          )}

          {!casting && (
            // Once the card, which carries the score, is in the urn.
            <div className="flex flex-col items-center gap-1">
              <StimmtsLogo className="text-[19px]" />
              {/* Once the run is over no quiz follows to count down to. */}
              {(!past || past.todayNumber <= puzzleCount) && (
                <Countdown size="compact" />
              )}
            </div>
          )}

          {past && (
            <Stimmkarte
              playDate={playDate}
              title={puzzle.title}
              topic={puzzle.topic}
              {...(game.finishedOn === null
                ? {
                    missed: true,
                    verdicts: puzzle.parties.map((party) => ({
                      partyId: party.partyId,
                      correct: null,
                    })),
                  }
                : { score: score.correct, verdicts: score.parties })}
            />
          )}

          {sections.urn && (
            <div className="flex flex-col gap-4">
              {/* While the card waits, the urn sits a little lower, leaving
                  the hint room between the two. */}
              <div className={cn('relative', !game.cast && 'mt-8')}>
                {!game.cast && !castStep && <CastHint drag={touch} />}
                <Urn
                  cards={cardsInUrn}
                  casting={
                    castStep === 'falling'
                      ? 'falling'
                      : castStep === 'fading'
                        ? 'appearing'
                        : null
                  }
                  slotRef={slotRef}
                />
              </div>
              {game.cast && (
                <p
                  className={cn(
                    'text-center text-sm text-[var(--daily-muted)]',
                    justCast &&
                      'animate-stimmts-screen [animation-delay:0.5s] motion-reduce:animate-none',
                  )}
                >
                  {t.rich('cardsCast', {
                    count: cards,
                    total: PERIOD_LENGTH,
                    num: (chunks) => (
                      <span className="font-display text-2xl font-extrabold tabular-nums text-[var(--daily-ink)]">
                        {chunks}
                      </span>
                    ),
                  })}
                </p>
              )}
            </div>
          )}
        </div>

        <VoteResultCard puzzle={puzzle} onOpen={onReview} />

        {/* Right under the vote: questions come up while it is on screen. */}
        {sections.chatCard && <ChatCard puzzle={puzzle} chat={chat} />}

        <section
          aria-label={sections.scoreRow ? t('region') : t('regionPeriod')}
          className={cn(CARD_SURFACE, 'flex flex-col gap-4 px-4 py-4')}
        >
          {sections.scoreRow && (
            // The Stimmkarte showed the score until it went into the urn;
            // from then on this row keeps it on screen.
            <div
              className={cn(
                'flex flex-col gap-2.5',
                justCast &&
                  'animate-stimmts-screen [animation-delay:0.5s] motion-reduce:animate-none',
              )}
            >
              {/* Only the score is live: the buttons below carry their own
                  announcements. */}
              <p
                aria-live="polite"
                className="flex items-baseline justify-between gap-2"
              >
                <span className="font-display text-2xl font-extrabold tabular-nums leading-7 tracking-[-0.02em]">
                  {t.rich('score', {
                    correct: score.correct,
                    total: score.total,
                    label: (chunks) => (
                      <span className="font-sans text-[15px] font-semibold tracking-normal text-[var(--daily-muted)]">
                        {chunks}
                      </span>
                    ),
                  })}
                </span>
                <span className="text-[13px] text-[var(--daily-muted)]">
                  {feedDate(playDate, locale)}
                </span>
              </p>
              <ul
                aria-label={t('tipsPerParty')}
                className="grid grid-cols-5 gap-1"
              >
                {score.parties.map((entry) => (
                  <li
                    key={entry.partyId}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <PartyTile partyId={entry.partyId} size="sm" />
                    <span className="sr-only">{partyLabel(entry.partyId)}</span>
                    <Verdict
                      correct={entry.correct}
                      className="size-[18px] text-[11px]"
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="relative px-6">
            <PeriodChamber
              seats={periodSeats(period.days, false)}
              complete={period.complete}
              today={past ? past.todayNumber : number}
              onOpen={onOpenDay}
              className="mx-auto max-w-[300px]"
            />
            <div className="absolute bottom-0 left-1/2 flex -translate-x-1/2 flex-col items-center whitespace-nowrap">
              <span className="font-display text-[30px] font-extrabold tabular-nums leading-[34px] tracking-[-0.02em]">
                {t('day', { day: period.day })}
              </span>
              <span className="text-xs font-medium text-[var(--daily-muted)]">
                {t('ofDays', { total: PERIOD_LENGTH })}
              </span>
            </div>
          </div>

          {sections.share && (
            <ShareButton
              textOnly
              text={(url) =>
                buildShareText({
                  puzzleNumber: number,
                  score,
                  title: puzzle.title,
                  url,
                  locale,
                })
              }
              query={sharedResultQuery({
                number,
                score: score.correct,
                playDate,
                style,
              })}
              onShared={(method) => trackResultShared('result', method, number)}
              actions={<StyleButton />}
            />
          )}
        </section>

        <Button asChild variant="ghost" size="lg" className={BACK_LINK}>
          <Link href="/">
            <ArrowLeft aria-hidden strokeWidth={2.25} className="size-5" />
            {t('backToNews')}
          </Link>
        </Button>
      </div>
    </StyleFrame>
  );
}

export default Result;
