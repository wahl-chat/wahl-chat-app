import type { Locale } from '@/i18n/locales';
import type {
  FeedItem,
  LocalizedContent,
  ProcedureSummary,
} from '@/lib/firebase/firebase.types';
import { feedLocale } from './feed-locale';

/**
 * A stored item carries every language and everything its detail view
 * shows; a page of two weeks of them runs to megabytes. The feed list gets
 * each item cut to what its card draws, in the page's language, and the
 * detail view asks for the rest when it opens. A language switch is a new
 * page render, so no client ever needs a second language.
 */

/** The card's part of one language's texts. */
function cardContent(content: LocalizedContent): LocalizedContent {
  const teaser = content.teaser ?? '';
  return {
    headline: content.headline,
    teaser: content.teaser,
    key_points: [],
    positions: [],
    suggested_questions: [],
    quote_translation: null,
    origin: content.origin,
    // Only the terms the teaser writes: the card underlines no others.
    terms: content.terms?.filter((term) => teaser.includes(term.surface)),
  };
}

/** The page's language as stored, plus German, which `localized` falls back
 * to when the item has no translation yet. */
function contentIn(
  item: FeedItem,
  locale: Locale,
  shape: (content: LocalizedContent) => LocalizedContent,
): FeedItem['content'] {
  const own = feedLocale(locale);
  const translated = own === 'de' ? undefined : item.content[own];
  if (!translated) {
    return { de: shape(item.content.de) };
  }
  // German only as the fallback the page never reaches.
  return { de: cardContent(item.content.de), [own]: shape(translated) };
}

/** A procedure in one language: the others' translations dropped. */
function procedureIn(
  procedure: ProcedureSummary,
  locale: Locale,
): ProcedureSummary {
  const own = feedLocale(locale);
  const translation = own === 'de' ? undefined : procedure.translations?.[own];
  return {
    ...procedure,
    translations: translation ? { [own]: translation } : undefined,
  };
}

/** What a card on the list needs: its texts' card part, the facts that
 * rank and draw it, and a procedure's stages without their prose. */
export function forList(item: FeedItem, locale: Locale): FeedItem {
  return {
    ...item,
    content: contentIn(item, locale, cardContent),
    debate: item.debate && {
      ...item.debate,
      citations: [],
      parties: [],
      opening_quote: null,
      key_point_sources: [],
      speech_ids: [],
    },
    procedures: item.procedures?.map((procedure) => ({
      ...procedure,
      initiative: undefined,
      translations: undefined,
      milestones: procedure.milestones.map((m) => ({ ...m, summary: null })),
    })),
    detail_omitted: true,
  };
}

/** The whole item in one language: what its detail view and the chat read. */
export function inLocale(item: FeedItem, locale: Locale): FeedItem {
  return {
    ...item,
    content: contentIn(item, locale, (content) => content),
    procedures: item.procedures?.map((p) => procedureIn(p, locale)),
  };
}
