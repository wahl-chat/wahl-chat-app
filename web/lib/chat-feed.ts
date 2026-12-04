import { LOCALE_INFO, type Locale } from '@/i18n/locales';
import { localized } from '@/lib/daily/editions';
import type { DigestVoteParty, FeedItem } from '@/lib/firebase/firebase.types';

/** A feed item as the general chat offers it: in the "Aus dem Feed" picker
 * and as an empty-state question. */
export type FeedPick = {
  id: string;
  kind: 'debate' | 'vote';
  /** ISO day, `YYYY-MM-DD`. */
  date: string;
  rank: number;
  headline: string;
  questions: string[];
  /** Interjections per minute; null for votes and unmeasured debates. */
  heat: number | null;
  /** A vote's result per Fraktion, drawn as its hemicycle; empty for debates. */
  parties: DigestVoteParty[];
  outcome: 'angenommen' | 'abgelehnt' | null;
  /** The frame the debate's card video opens on. */
  poster: string | null;
  minutes: number | null;
};

export type StarterQuestion = {
  question: string;
  /** The feed item the question is about; it becomes the chat's anchor. */
  feedItemId?: string;
};

const FEED_STARTERS = 3;

function heat(item: FeedItem): number | null {
  const minutes = item.debate?.debate_minutes;
  const interjections = item.debate?.interjections;
  return minutes && interjections != null ? interjections / minutes : null;
}

/** Published items in `locale`, newest day first, agenda order within a
 * day. An item not yet translated offers its German text. */
export function feedPicks(
  items: readonly FeedItem[],
  locale: Locale,
): FeedPick[] {
  return items
    .filter((item) => item.status === 'published')
    .map((item) => {
      const content = localized(item, locale);
      return {
        id: item.id,
        kind: item.kind,
        date: item.date,
        rank: item.rank,
        headline: content.headline,
        questions: (content.suggested_questions ?? []).filter((q) => q.trim()),
        heat: heat(item),
        parties: item.vote?.parties ?? [],
        outcome: item.vote?.outcome ?? null,
        poster: item.debate?.card_video?.poster_url ?? null,
        minutes: item.debate?.debate_minutes ?? null,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.rank - b.rank);
}

/** Every search term appears in the headline, ignoring case. */
export function filterPicks(
  picks: readonly FeedPick[],
  query: string,
  locale: Locale,
): FeedPick[] {
  const lang = LOCALE_INFO[locale].intl;
  const terms = query.toLocaleLowerCase(lang).split(/\s+/).filter(Boolean);
  if (terms.length === 0) {
    return [...picks];
  }
  return picks.filter((pick) => {
    const headline = pick.headline.toLocaleLowerCase(lang);
    return terms.every((term) => headline.includes(term));
  });
}

/**
 * A new general chat's opening questions. Anchored on a known item: that
 * item's own questions. Otherwise the week question plus one question from
 * each of the newest day's liveliest items, or the general questions without
 * a feed. `general` is in the reader's language and leads with the week
 * question.
 */
export function starterQuestions(
  picks: readonly FeedPick[],
  general: readonly string[],
  anchorFeedItemId?: string,
): StarterQuestion[] {
  const anchored = picks.find((pick) => pick.id === anchorFeedItemId);
  if (anchored && anchored.questions.length > 0) {
    return anchored.questions
      .slice(0, FEED_STARTERS)
      .map((question) => ({ question, feedItemId: anchored.id }));
  }
  const newest = picks.find((pick) => pick.questions.length > 0)?.date;
  const top = picks
    .filter((pick) => pick.date === newest && pick.questions.length > 0)
    .sort((a, b) => (b.heat ?? -1) - (a.heat ?? -1) || a.rank - b.rank)
    .slice(0, FEED_STARTERS);
  if (top.length === 0) {
    return general.map((question) => ({ question }));
  }
  return [
    ...general.slice(0, 1).map((question) => ({ question })),
    ...top.map((pick) => ({
      question: pick.questions[0],
      feedItemId: pick.id,
    })),
  ];
}
