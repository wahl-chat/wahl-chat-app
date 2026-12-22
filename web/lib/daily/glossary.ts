import type { Locale } from '@/i18n/locales';
import type { GlossaryEntry, TermRef } from '@/lib/firebase/firebase.types';
import { feedLocale } from './feed-locale';

export type GlossaryIndex = Record<string, GlossaryEntry>;

/**
 * The glossary as a reader of `locale` sees it, by term id. Another
 * language gets only the entries translated into it, with its own term and
 * definition, and that term as the one form an office is matched against;
 * the rest would explain an English word in German, so they stay plain text.
 */
export function glossaryIndex(
  entries: readonly GlossaryEntry[],
  locale: Locale,
): GlossaryIndex {
  const stored = feedLocale(locale);
  const localized = entries.flatMap((entry): GlossaryEntry[] => {
    if (stored === 'de') {
      return [entry];
    }
    const translation = entry.translations?.[stored];
    return translation
      ? [{ ...entry, ...translation, forms: [translation.term] }]
      : [];
  });
  return Object.fromEntries(localized.map((e) => [e.term_id, e]));
}

/** A piece of text: plain, or a term the glossary explains. */
export type TextPart = { text: string; entry?: GlossaryEntry };

const WORD_CHAR = /[\p{L}\p{N}]/u;

/** Where `needle` stands in `text` as whole words, from `from` on; -1 if
 * nowhere. "Stunde" is not found inside "Stundenlohn". */
function wholeWordIndex(text: string, needle: string, from = 0): number {
  let at = text.indexOf(needle, from);
  while (at !== -1) {
    const before = at > 0 ? text[at - 1] : '';
    const after = text[at + needle.length] ?? '';
    if (!WORD_CHAR.test(before) && !WORD_CHAR.test(after)) {
      return at;
    }
    at = text.indexOf(needle, at + 1);
  }
  return -1;
}

type Match = { start: number; end: number; entry: GlossaryEntry };

/** The text split at the first occurrence of each term, longest first so
 * "Parlamentarische Staatssekretärin" wins over "Staatssekretärin". A term
 * appears once per text: underlining every repeat reads as noise. */
function split(
  text: string,
  candidates: { surface: string; entry: GlossaryEntry }[],
): TextPart[] {
  const matches: Match[] = [];
  const seen = new Set<string>();
  const ordered = [...candidates].sort(
    (a, b) => b.surface.length - a.surface.length,
  );
  for (const { surface, entry } of ordered) {
    if (seen.has(entry.term_id)) {
      continue;
    }
    let at = wholeWordIndex(text, surface);
    while (
      at !== -1 &&
      matches.some((m) => at < m.end && at + surface.length > m.start)
    ) {
      at = wholeWordIndex(text, surface, at + 1);
    }
    if (at !== -1) {
      matches.push({ start: at, end: at + surface.length, entry });
      seen.add(entry.term_id);
    }
  }
  matches.sort((a, b) => a.start - b.start);
  const parts: TextPart[] = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.start > cursor) {
      parts.push({ text: text.slice(cursor, match.start) });
    }
    parts.push({
      text: text.slice(match.start, match.end),
      entry: match.entry,
    });
    cursor = match.end;
  }
  if (cursor < text.length) {
    parts.push({ text: text.slice(cursor) });
  }
  return parts;
}

/** An item's text with the terms the feed job found in it. */
export function splitByRefs(
  text: string,
  refs: TermRef[],
  glossary: GlossaryIndex,
): TextPart[] {
  const candidates = refs.flatMap((ref) => {
    const entry = glossary[ref.term_id];
    return entry ? [{ surface: ref.surface, entry }] : [];
  });
  return candidates.length > 0 ? split(text, candidates) : [{ text }];
}

/** An office or Gremium role ("Parlamentarische Staatssekretärin beim …",
 * "Obfrau") with the glossary terms it contains. Offices are a small closed
 * vocabulary, so they are matched against every stored form. */
export function splitLabel(label: string, glossary: GlossaryIndex): TextPart[] {
  const candidates = Object.values(glossary).flatMap((entry) =>
    entry.forms.map((surface) => ({ surface, entry })),
  );
  return candidates.length > 0 ? split(label, candidates) : [{ text: label }];
}
