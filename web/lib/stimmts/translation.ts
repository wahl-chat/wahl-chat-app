import { DEFAULT_LOCALE, LOCALE_INFO, type Locale } from '@/i18n/locales';
import type { StimmtsContent } from './content';
import { sha256Hex } from './sha256';
import type { KeyPoint, Puzzle, PuzzleTranslation } from './types';

/** The languages a puzzle can be translated into; German is the source.
 * Matches `LOCALES` in `ingestion/.../translate_stimmts.py`. */
export const TRANSLATED_LOCALES = [
  'en',
  'pl',
  'tr',
  'uk',
  'ar',
  'de-simple',
] as const satisfies readonly Exclude<Locale, 'de'>[];

type TranslatedLocale = (typeof TRANSLATED_LOCALES)[number];

function isTranslatedLocale(locale: Locale): locale is TranslatedLocale {
  return (TRANSLATED_LOCALES as readonly string[]).includes(locale);
}

// Each puzzle object is hashed once: the game renders the same objects again
// and again, and the briefing runs to a few hundred words.
const HASHES = new WeakMap<Puzzle, string>();

/**
 * Lowercase hex SHA-256 of the German prose a translation is made from, as
 * UTF-8 JSON: `[title, shortName, briefing, [key point texts], yesMeans]`.
 * The translator writes the same hash next to its text, so an edit to the
 * German retires the translation until it is redone. Python matches it with
 * `json.dumps(..., ensure_ascii=False, separators=(',', ':'))`.
 */
export function puzzleSourceHash(p: Puzzle): string {
  const known = HASHES.get(p);
  if (known !== undefined) {
    return known;
  }
  const hash = sha256Hex(
    JSON.stringify([
      p.title,
      p.shortName,
      p.briefing,
      (p.keyPoints ?? []).map((k) => k.text),
      p.yesMeans,
    ]),
  );
  HASHES.set(p, hash);
  return hash;
}

/** The translation into `locale`, if there is one for the current German. */
export function currentTranslation(
  puzzle: Puzzle,
  locale: Locale,
): PuzzleTranslation | null {
  if (!isTranslatedLocale(locale)) {
    return null;
  }
  const translation = puzzle.translations?.[locale];
  return translation && translation.sourceHash === puzzleSourceHash(puzzle)
    ? translation
    : null;
}

// Which language a localized puzzle's prose is in, so the page can mark it
// with `lang`: a puzzle without a current translation stays German on an
// English page.
const PROSE_LOCALES = new WeakMap<Puzzle, Locale>();

function translatedKeyPoints(
  keyPoints: Puzzle['keyPoints'],
  texts: PuzzleTranslation['keyPoints'],
): Puzzle['keyPoints'] {
  if (!keyPoints || !texts || texts.length !== keyPoints.length) {
    return keyPoints;
  }
  const [first, second, third] = keyPoints.map(
    (point, index): KeyPoint => ({ ...point, text: texts[index] }),
  );
  return [first, second, third];
}

/**
 * The puzzle with its prose in `locale`, or the German puzzle when there is
 * no current translation. Facts (numbers, parties, the document, the
 * source) are never translated.
 */
export function localizedPuzzle(puzzle: Puzzle, locale: Locale): Puzzle {
  const translation = currentTranslation(puzzle, locale);
  if (!translation) {
    return puzzle;
  }
  const keyPoints = translatedKeyPoints(
    puzzle.keyPoints,
    translation.keyPoints,
  );
  const localized: Puzzle = {
    ...puzzle,
    title: translation.title,
    shortName: translation.shortName,
    briefing: translation.briefing,
    ...(keyPoints ? { keyPoints } : {}),
    yesMeans: translation.yesMeans,
  };
  PROSE_LOCALES.set(localized, locale);
  return localized;
}

/** The language of a puzzle's prose: German unless localizedPuzzle swapped it. */
export function puzzleProseLocale(puzzle: Puzzle): Locale {
  return PROSE_LOCALES.get(puzzle) ?? DEFAULT_LOCALE;
}

/** The prose's `lang`: Einfache Sprache is German to a screen reader. */
export function puzzleProseLang(puzzle: Puzzle): string {
  return LOCALE_INFO[puzzleProseLocale(puzzle)].lang;
}

/** Every puzzle of the library in `locale`; the running order is unchanged. */
export function localizedContent(
  content: StimmtsContent,
  locale: Locale,
): StimmtsContent {
  if (locale === DEFAULT_LOCALE) {
    return content;
  }
  return {
    ...content,
    puzzles: content.puzzles.map((puzzle) => localizedPuzzle(puzzle, locale)),
  };
}
