import type { Locale } from '@/i18n/locales';
import type {
  DailyDigest,
  DigestSessionSection,
  DigestVote,
  FeedEdition,
  FeedItem,
  LocalizedContent,
  ParliamentFeed,
} from '@/lib/firebase/firebase.types';
import { feedLocale } from './feed-locale';
import { feedLogoId } from './party-logos';

/** The item's text in `locale`, or the German original until it is translated. */
export function localized(item: FeedItem, locale: Locale): LocalizedContent {
  return item.content[feedLocale(locale)] ?? item.content.de;
}

function toSection(
  item: FeedItem,
  facts: NonNullable<FeedItem['debate']>,
  locale: Locale,
): DigestSessionSection {
  const content = localized(item, locale);
  const text = new Map(content.positions.map((p) => [p.party_id, p.text]));
  // Offices stay German in the facts; a translation replaces them per text.
  const roles = new Map(
    (content.speaker_roles ?? []).map((r) => [r.source, r.text]),
  );
  return {
    topic: item.topics[0],
    topics: item.topics,
    headline: content.headline,
    summary: content.teaser ?? '',
    positions: facts.parties.map(({ position_sources, ...party }) => ({
      ...party,
      speakers: party.speakers.map((speaker) => ({
        ...speaker,
        role: (speaker.role && roles.get(speaker.role)) || speaker.role,
      })),
      logo_id: feedLogoId(item.parliament, party.party_id),
      position: text.get(party.party_id) ?? null,
      sources: position_sources ?? [],
    })),
    agenda_items: [facts.agenda_item],
    citations: facts.citations,
    video_url: facts.video_url,
    card_video: facts.card_video ?? null,
    video_source_url: facts.video_source_url ?? null,
    key_points: content.key_points,
    key_point_sources: (facts.key_point_sources ?? []).map((k) => k.sources),
    debate_minutes: facts.debate_minutes,
    opening_quote: facts.opening_quote,
    opened_by: facts.opened_by,
    suggested_questions: content.suggested_questions,
    suggested_answers: content.suggested_answers ?? [],
    item_id: item.id,
    drucksachen: facts.drucksachen ?? [],
    procedures: item.procedures ?? [],
    interjections: facts.interjections ?? null,
    terms: content.terms ?? [],
  };
}

function toVote(
  item: FeedItem,
  facts: NonNullable<FeedItem['vote']>,
  locale: Locale,
): DigestVote {
  const content = localized(item, locale);
  return {
    poll_id: facts.poll_id,
    title: facts.official_title,
    short_title: content.headline,
    summary: content.teaser,
    description: facts.description,
    topics: item.topics,
    outcome: facts.outcome,
    citation_url: facts.citation_url,
    parties: facts.parties.map((party) => ({
      ...party,
      logo_id: feedLogoId(item.parliament, party.party_id),
    })),
    suggested_questions: content.suggested_questions,
    suggested_answers: content.suggested_answers ?? [],
    item_id: item.id,
    drucksachen: facts.drucksachen ?? [],
    procedures: item.procedures ?? [],
    terms: content.terms ?? [],
  };
}

/** One edition as the feed shows it, in the edition's order. Retracted items
 * stay out of the feed. */
export function editionToDigest(
  edition: FeedEdition,
  items: ReadonlyMap<string, FeedItem>,
  locale: Locale,
): DailyDigest {
  const sections: DigestSessionSection[] = [];
  const votes: DigestVote[] = [];
  for (const id of edition.item_ids) {
    const item = items.get(id);
    if (!item || item.status !== 'published') {
      continue;
    }
    if (item.debate) {
      sections.push(toSection(item, item.debate, locale));
    } else if (item.vote) {
      votes.push(toVote(item, item.vote, locale));
    }
  }
  const hasSession = sections.length > 0 || edition.protocols.length > 0;
  return {
    id: edition.id,
    parliament: edition.parliament,
    parliament_name: edition.parliament_name,
    region: edition.region,
    date: edition.date,
    votes,
    session: hasSession ? { protocols: edition.protocols, sections } : null,
  };
}

export function feedToDigests(
  feed: ParliamentFeed,
  locale: Locale,
): DailyDigest[] {
  const items = new Map(feed.items.map((item) => [item.id, item]));
  return feed.editions.map((edition) =>
    editionToDigest(edition, items, locale),
  );
}
