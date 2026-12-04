import type { Progress } from './progress';
import { scorePuzzle } from './score';
import type { Puzzle } from './types';

export type TodaysResult = {
  correct: number;
  total: number;
  /** Right or wrong per party, in seating order. */
  verdicts: boolean[];
};

/**
 * The score of the game this device finished on `today`, if any. It needs no
 * schedule, so the header can name the score before the switch is known: a
 * game can only be finished on the day it runs.
 */
export function todaysResult(
  puzzles: Puzzle[],
  progress: Progress,
  today: string,
): TodaysResult | null {
  for (const [id, game] of Object.entries(progress.games)) {
    const puzzle = puzzles.find((candidate) => candidate.id === id);
    if (game.finishedOn !== today || !puzzle) {
      continue;
    }
    const score = scorePuzzle(puzzle, game.guesses);
    return {
      correct: score.correct,
      total: score.total,
      verdicts: score.parties.map((party) => party.correct),
    };
  }
  return null;
}

/**
 * Whether this device finished a game on `today`. Unlike the score it needs
 * no puzzles, so pages that never load them can still tell.
 */
export function playedOn(progress: Progress, today: string): boolean {
  return Object.values(progress.games).some(
    (game) => game.finishedOn === today,
  );
}
