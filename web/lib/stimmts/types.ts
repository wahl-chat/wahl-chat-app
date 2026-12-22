import type { Locale } from '@/i18n/locales';

/** How a party voted, or how a player guesses it did. */
export type VoteAnswer = 'yes' | 'no' | 'abstain';

export type PuzzleOutcome = 'accepted' | 'rejected';

export type SourceLink = {
  label: string;
  url: string;
};

export type PartyResult = {
  /** Canonical party slug, the same one the chat uses (e.g. 'gruene'). */
  partyId: string;
  /** The party as a whole: the option most of its members chose. */
  answer: VoteAnswer;
  yes: number;
  no: number;
  abstain: number;
  /** Members who did not vote; shown on the reveal, never part of the answer. */
  noShow: number;
};

/** The Drucksache version the Bundestag actually voted on, when it differs. */
export type VotedInDocument = {
  /** "Beschlussempfehlung des Ausschusses für Wirtschaft und Energie" */
  label: string;
  /** "21/7009" */
  number: string;
  url: string;
};

/**
 * Who submitted the bill, as the Drucksache prints it: either one line
 * ("der Bundesregierung") or a Fraktion with the members who signed it.
 */
export type DocumentSubmitter =
  | { initiator: string }
  | {
      fraktion: string;
      members: string[];
      /**
       * Everyone who signed, when only the first are named: the Bundestag's
       * DIP lists the first few signers by name, with the total.
       */
      memberCount?: number;
    };

/**
 * The bill behind the vote, copied exactly from its Drucksache. Only real
 * metadata goes here; a puzzle without a verified document shows the plain
 * briefing instead of the bill sheet.
 */
export type BillDocument = DocumentSubmitter & {
  /** "Gesetzentwurf", "Antrag", "Beschlussempfehlung und Bericht" */
  type: string;
  /** Wahlperiode and number, "21/6278". */
  number: string;
  /** The Drucksache's own date (YYYY-MM-DD), not the vote's. */
  date: string;
  /** The full official title, never shortened. */
  title: string;
  /** The PDF. */
  url: string;
  votedIn?: VotedInDocument;
};

/** The Drucksache page that backs a key point. */
export type KeyPointSource = {
  /** "21/8157" */
  document: string;
  /** The PDF page, which is what `#page=` opens (not the printed number). */
  page: number;
};

export type KeyPoint = {
  text: string;
  source: KeyPointSource;
};

/** A puzzle's prose in another language; facts (numbers, parties, the
 * document and its official German title, the source) stay as they are. */
export type PuzzleTranslation = {
  title: string;
  /** Starts with "The " in English, as the German one starts with its article. */
  shortName: string;
  briefing: string;
  /** The three key point texts, in order; their sources are the German ones. */
  keyPoints?: [string, string, string];
  yesMeans: string;
  /** puzzleSourceHash() of the German texts it was translated from. */
  sourceHash: string;
};

export type Puzzle = {
  /** Stable slug; the schedule refers to puzzles by it. */
  id: string;
  /**
   * The vote's id on Abgeordnetenwatch. The chat anchors a vote by it, so it
   * is unique across puzzles.
   */
  pollId: number;
  /** Day of the vote, ISO format (YYYY-MM-DD). */
  voteDate: string;
  topic: string;
  title: string;
  /**
   * What the feed card calls the puzzle after "Heute: ", so it starts with
   * its article ("Der Tankrabatt").
   */
  shortName: string;
  /** Shown before the guess, so it must not reveal the result. */
  briefing: string;
  /**
   * The short summary on the front of the briefing card, which leaves the
   * full `briefing` for the back. Shown before the guess like the briefing,
   * so it must not reveal the result either.
   */
  keyPoints?: [KeyPoint, KeyPoint, KeyPoint];
  /** Spells out what "Ja" means, which is not obvious for every vote. */
  yesMeans: string;
  outcome: PuzzleOutcome;
  /** In seating order, left to right. */
  parties: PartyResult[];
  /**
   * Members without a Fraktion. They are not part of the puzzle, but the
   * chamber draws them so it shows every seat.
   */
  unaffiliated: number;
  document?: BillDocument;
  source: SourceLink;
  /**
   * The prose in other languages. A translation whose `sourceHash` no longer
   * matches the German texts is ignored, so an edit never shows stale text.
   */
  translations?: Partial<Record<Exclude<Locale, 'de'>, PuzzleTranslation>>;
};

/** A player's answers so far, by party slug. */
export type Guesses = Record<string, VoteAnswer>;

/** Which puzzle runs on which day: the puzzle number is the day count. */
export type Schedule = {
  /** Berlin date of puzzle #1 (YYYY-MM-DD): the launch date from the switch. */
  startDate: string;
  puzzleIds: string[];
};
