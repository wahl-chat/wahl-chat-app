import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TITLE_CHARACTERS } from '@/components/stimmts/share-image';
import { type StimmtsContent, parseStimmtsContent } from './content';
import { drucksachePdfUrl } from './drucksache';
import { shareTitleLines, shareTitleSize } from './share-image';
import { feedTopicFor } from './topic';
import { localizedPuzzle } from './translation';
import { validateTranslations } from './validate';

// The puzzles live in Firestore; this folder is the gitignored working copy
// that `make seed-stimmts` uploads (see docs/stimmts/CONTENT.md). Without it
// (CI, a fresh checkout) there is nothing to check.
const CONTENT_DIR = join(import.meta.dir, 'content');
const PRESENT = existsSync(join(CONTENT_DIR, 'puzzles.json'));

const SEATS = 630;
// Seats empty on the day of a vote, by Abgeordnetenwatch poll id: a member
// had left and the successor had not yet taken the seat. Checked against the
// Bundestag's own list of that vote, which names every member it counts.
const VACANT_SEATS: Record<number, number> = {
  6455: 1, // 26 March 2026, vote 2: SPD 119 members
  6528: 2, // 22 May 2026: CDU/CSU 206 members
};

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(join(CONTENT_DIR, file), 'utf8'));
}

describe.skipIf(!PRESENT)('the local content, before it is uploaded', () => {
  const raw = PRESENT ? (readJson('puzzles.json') as unknown[]) : [];
  // Parsed once per test, so a broken file fails the first test with the
  // validator's message instead of failing to load the suite.
  const content = (): StimmtsContent =>
    parseStimmtsContent(raw, readJson('schedule.json'));

  it('satisfies the puzzle contract and schedules only known puzzles', () => {
    expect(content().puzzles).toHaveLength(raw.length);
  });

  it('seats every member of the 21st Bundestag, Fraktion or not', () => {
    for (const puzzle of content().puzzles) {
      const members = puzzle.parties.reduce(
        (sum, party) =>
          sum + party.yes + party.no + party.abstain + party.noShow,
        puzzle.unaffiliated,
      );
      expect({ pollId: puzzle.pollId, members }).toEqual({
        pollId: puzzle.pollId,
        members: SEATS - (VACANT_SEATS[puzzle.pollId] ?? 0),
      });
    }
  });

  it('maps every topic to a feed topic', () => {
    const unmapped = content()
      .puzzles.map((puzzle) => puzzle.topic)
      .filter((topic) => feedTopicFor(topic) === undefined);
    expect(unmapped).toEqual([]);
  });

  it('reproduces every Drucksache URL from its number', () => {
    for (const { document } of content().puzzles) {
      if (!document) continue;
      expect(drucksachePdfUrl(document.number)).toBe(document.url);
      if (document.votedIn) {
        expect(drucksachePdfUrl(document.votedIn.number)).toBe(
          document.votedIn.url,
        );
      }
    }
  });

  it('has a current English translation of every scheduled puzzle', () => {
    const { puzzles, puzzleIds } = content();
    validateTranslations(puzzles, puzzleIds);
  });

  it('writes titles the share image can draw, in three lines at most', () => {
    const titles = content().puzzles.flatMap((puzzle) => [
      puzzle.title,
      localizedPuzzle(puzzle, 'en').title,
    ]);
    for (const title of new Set(titles)) {
      const missing = [...title].filter(
        (char) => !TITLE_CHARACTERS.includes(char),
      );
      expect(missing).toEqual([]);
      const lines = shareTitleLines(title, shareTitleSize(title));
      expect(lines).not.toBeNull();
      expect(lines).toBeLessThanOrEqual(3);
    }
  });
});
