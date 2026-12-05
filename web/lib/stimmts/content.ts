import { puzzleForDay } from './schedule';
import type { Puzzle, Schedule } from './types';
import {
  validatePollIds,
  validatePuzzle,
  validatePuzzleOrder,
} from './validate';

/**
 * The puzzle library and its running order, read from Firestore
 * (`stimmts_puzzles/{id}`, `stimmts_schedule/current`; see
 * docs/stimmts/CONTENT.md).
 */
export type StimmtsContent = {
  puzzles: Puzzle[];
  puzzleIds: string[];
};

/**
 * Checks the stored docs, as the committed files once were: a bad upload
 * fails loudly here instead of showing a broken puzzle to players.
 */
export function parseStimmtsContent(
  puzzleDocs: unknown[],
  schedule: unknown,
): StimmtsContent {
  const puzzles = puzzleDocs.map(validatePuzzle);
  validatePollIds(puzzles);
  return { puzzles, puzzleIds: validatePuzzleOrder(schedule, puzzles) };
}

export function puzzleCount(content: StimmtsContent): number {
  return content.puzzleIds.length;
}

/**
 * The title of puzzle `number` in the running order, or null outside it.
 * The order alone decides the number, so this needs no launch date.
 */
export function puzzleTitle(
  content: StimmtsContent,
  number: number,
): string | null {
  return (
    puzzleForDay({
      schedule: { puzzleIds: content.puzzleIds },
      puzzles: content.puzzles,
      number,
    })?.title ?? null
  );
}

/** The running order, starting on the launch date. */
export function createSchedule(
  content: StimmtsContent,
  launchDate: string,
): Schedule {
  return { startDate: launchDate, puzzleIds: content.puzzleIds };
}
