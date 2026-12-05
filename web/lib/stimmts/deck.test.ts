import { describe, expect, it } from 'bun:test';
import { deckCards } from './deck';
import { FIXTURE_PUZZLES as PUZZLES } from './fixtures';
import {
  EMPTY_PROGRESS,
  type Progress,
  finishGame,
  recordAnswer,
} from './progress';
import { scorePuzzle } from './score';
import type { Schedule } from './types';

// Six days from three puzzles repeated would break the id lookup, so the
// schedule is three days long and the checks use days 1 to 3.
const SCHEDULE: Schedule = {
  startDate: '2026-11-01',
  puzzleIds: PUZZLES.map((puzzle) => puzzle.id),
};

function play(progress: Progress, index: number): Progress {
  const puzzle = PUZZLES[index];
  const answered = puzzle.parties.reduce(
    (state, party) =>
      recordAnswer(state, puzzle, party.partyId, 'no', '2026-11-01'),
    progress,
  );
  return finishGame(answered, puzzle, '2026-11-01');
}

const args = (progress: Progress, throughNumber: number, todayNumber = 3) => ({
  schedule: SCHEDULE,
  puzzles: PUZZLES,
  progress,
  throughNumber,
  todayNumber,
});

describe('deckCards', () => {
  it('lists finished days only, newest first', () => {
    const progress = play(play(EMPTY_PROGRESS, 0), 2);
    expect(deckCards(args(progress, 3)).map((card) => card.number)).toEqual([
      3, 1,
    ]);
  });

  it('leaves out a day that was started but not finished', () => {
    const puzzle = PUZZLES[1];
    const progress = recordAnswer(
      play(EMPTY_PROGRESS, 0),
      puzzle,
      puzzle.parties[0].partyId,
      'no',
      '2026-11-02',
    );
    expect(deckCards(args(progress, 3)).map((card) => card.number)).toEqual([
      1,
    ]);
  });

  it('links today to the game and a past day to its address', () => {
    const progress = play(play(EMPTY_PROGRESS, 0), 2);
    const [today, past] = deckCards(args(progress, 3));
    expect(today.href).toBe('/stimmts');
    expect(past.href).toBe('/stimmts?tag=1');
  });

  it('reports the score and the verdict per party', () => {
    const progress = play(EMPTY_PROGRESS, 0);
    const [card] = deckCards(args(progress, 3));
    const score = scorePuzzle(
      PUZZLES[0],
      progress.games[PUZZLES[0].id].guesses,
    );
    expect(card.score).toBe(score.correct);
    expect(card.verdicts).toEqual(
      score.parties.map((party) => ({
        partyId: party.partyId,
        correct: party.correct,
      })),
    );
    expect(card.shortName).toBe(PUZZLES[0].shortName);
    expect(card.title).toBe(PUZZLES[0].title);
    expect(card.playDate).toBe('2026-11-01');
  });

  it('is empty without progress', () => {
    expect(deckCards(args(EMPTY_PROGRESS, 3))).toEqual([]);
  });

  it('leaves out days after throughNumber', () => {
    const progress = play(play(EMPTY_PROGRESS, 0), 2);
    expect(deckCards(args(progress, 2)).map((card) => card.number)).toEqual([
      1,
    ]);
  });
});
