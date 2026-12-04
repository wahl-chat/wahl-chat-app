import type { Locale } from '@/i18n/locales';
import { stimmtsT } from './i18n';
import type { PeriodSummary } from './period';
import type { PuzzleScore } from './score';

type Score = Pick<PuzzleScore, 'correct' | 'total'>;

type ShareInput = {
  puzzleNumber: number;
  score: Score;
  /** The vote's title, as the start screen shows it. */
  title: string;
  url: string;
  locale: Locale;
};

/** The challenge to the friend: beat the score, or match a perfect one. */
export function shareInvitation(
  { correct, total }: Score,
  locale: Locale,
): string {
  return stimmtsT(locale)(
    correct === total ? 'share.invitationPerfect' : 'share.invitationMore',
  );
}

/**
 * The text a player shares: the vote, the score and a challenge. The title
 * is public on the start screen, so naming it gives nothing away; the text
 * deliberately says nothing about which parties were right or wrong, so it
 * gives the friend who opens it no hint about the answers (and reveals
 * nothing about the player's own views: they were predictions, not opinions).
 */
export function buildShareText({
  puzzleNumber,
  score,
  title,
  url,
  locale,
}: ShareInput): string {
  const squares =
    '🟩'.repeat(score.correct) + '⬜'.repeat(score.total - score.correct);
  return [
    `Stimmt's? #${puzzleNumber} · ${score.correct}/${score.total} ${squares}`,
    '',
    stimmtsT(locale)('share.resultText', {
      title,
      correct: score.correct,
      total: score.total,
      invitation: shareInvitation(score, locale),
    }),
    url,
  ].join('\n');
}

type ClosingShareInput = {
  summary: PeriodSummary;
  /** How many days the game ran. */
  days: number;
  url: string;
  locale: Locale;
};

/** The text shared once the game is over: the whole run, in numbers only. */
export function buildClosingShareText({
  summary,
  days,
  url,
  locale,
}: ClosingShareInput): string {
  const t = stimmtsT(locale);
  return [
    t('share.closingLine', {
      played: summary.played,
      days,
      correct: summary.correct,
      possible: summary.possible,
    }),
    '',
    t('share.closingText'),
    url,
  ].join('\n');
}

/**
 * The link to share: the page the player is on, with the result's query.
 * Built from the page's own address rather than a fixed domain, so a share
 * from dev opens dev and a moved game still links to itself. The page's own
 * query (a past day, a preview day) is left out: only the result travels.
 */
export function shareUrl(
  location: Pick<Location, 'origin' | 'pathname'>,
  query?: string,
): string {
  const page = `${location.origin}${location.pathname}`;
  return query ? `${page}?${query}` : page;
}
