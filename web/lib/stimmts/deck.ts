import { pastDayHref } from './past-day';
import { dayRecords } from './period';
import type { Progress } from './progress';
import { getGame } from './progress';
import { scorePuzzle } from './score';
import type { Puzzle, Schedule } from './types';

export type DeckCard = {
  number: number;
  playDate: string;
  title: string;
  shortName: string;
  topic: string;
  score: number;
  verdicts: { partyId: string; correct: boolean }[];
  /** `/stimmts` for today, the past day's address otherwise. */
  href: string;
};

type Args = {
  schedule: Schedule;
  puzzles: Puzzle[];
  progress: Progress;
  /** Today's number, or the last one once the run is over. */
  throughNumber: number;
  todayNumber: number;
};

/**
 * The cards the player has finished, newest first. A missed day has no card:
 * it is reachable from the chamber, not from the deck.
 */
export function deckCards({
  schedule,
  puzzles,
  progress,
  throughNumber,
  todayNumber,
}: Args): DeckCard[] {
  const byId = new Map(puzzles.map((puzzle) => [puzzle.id, puzzle]));
  const cards: DeckCard[] = [];
  for (const record of dayRecords({
    schedule,
    puzzles,
    progress,
    throughNumber,
  })) {
    const puzzle = byId.get(schedule.puzzleIds[record.number - 1]);
    if (record.kind !== 'played' || !puzzle) {
      continue;
    }
    const score = scorePuzzle(puzzle, getGame(progress, puzzle.id).guesses);
    cards.push({
      number: record.number,
      playDate: record.playDate,
      title: puzzle.title,
      shortName: puzzle.shortName,
      topic: puzzle.topic,
      score: score.correct,
      verdicts: score.parties.map((party) => ({
        partyId: party.partyId,
        correct: party.correct,
      })),
      href:
        record.number === todayNumber ? '/stimmts' : pastDayHref(record.number),
    });
  }
  return cards.reverse();
}
