import type {
  DailyDigest,
  DigestSessionSection,
  DigestVote,
  TermRef,
} from '@/lib/firebase/firebase.types';

/** One news item: a debate (one agenda item of a sitting) or a vote. */
export type DetailItem =
  | {
      kind: 'section';
      key: string;
      digest: DailyDigest;
      section: DigestSessionSection;
    }
  | { kind: 'vote'; key: string; digest: DailyDigest; vote: DigestVote };

export type SectionItem = Extract<DetailItem, { kind: 'section' }>;
export type VoteItem = Extract<DetailItem, { kind: 'vote' }>;

// Feed items carry their own stable id. A local preview has none, so its key
// is derived; `~` never occurs in digest ids, so such a key stays readable in a
// shared `?item=` link.
export function sectionItems(digest: DailyDigest): SectionItem[] {
  return (digest.session?.sections ?? []).map((section, i) => ({
    kind: 'section',
    key: section.item_id ?? `${digest.id}~s${i}`,
    digest,
    section,
  }));
}

export function voteItems(digest: DailyDigest): VoteItem[] {
  return digest.votes.map((vote) => ({
    kind: 'vote',
    key: vote.item_id ?? `${digest.id}~v${vote.poll_id}`,
    digest,
    vote,
  }));
}

export function findItem(
  digests: readonly DailyDigest[],
  key: string,
): DetailItem | undefined {
  for (const digest of digests) {
    const found = [...sectionItems(digest), ...voteItems(digest)].find(
      (i) => i.key === key,
    );
    if (found) {
      return found;
    }
  }
  return undefined;
}

/** "21/91", or "21/90, 21/91" when a sitting day spans two protocols. A vote
 * carries the protocol of the sitting it was taken in. */
export function protocolLabel(digest: DailyDigest): string | null {
  const ids = digest.session?.protocols.map((p) => p.protocol_id) ?? [];
  return ids.length > 0 ? ids.join(', ') : null;
}

const OP_BASE = 'https://de.openparliament.tv';

/**
 * Where a debate's videos and aligned transcripts come from: its own page on
 * openparliament.tv, or, for an item the feed job has not linked yet, the
 * sitting's page there. A day spanning two protocols cannot tell which sitting
 * the debate belongs to, and a debate without video has nothing to credit.
 */
export function videoSourceUrl(
  section: DigestSessionSection,
  digest: DailyDigest,
): string | null {
  if (section.video_source_url) {
    return section.video_source_url;
  }
  const protocols = digest.session?.protocols ?? [];
  const match = /^(\d+)\/(\d+)$/.exec(protocols[0]?.protocol_id ?? '');
  if (!match || protocols.length !== 1) {
    return null;
  }
  if (!section.video_url && !section.card_video) {
    return null;
  }
  const [, period, sitting] = match;
  return `${OP_BASE}/session/DE-${period.padStart(3, '0')}${sitting.padStart(4, '0')}`;
}

// Speech citations carry the speaker's own party; positions are per Fraktion.
const FRAKTION_OF: Record<string, string> = { csu: 'cdu' };

/** The Fraktion that opened the debate. Older digests have no `opened_by`;
 * the quote's or the first cited speech's party stands in for it. */
export function openingParty(section: DigestSessionSection): string | null {
  const party =
    section.opened_by ??
    section.opening_quote?.party_id ??
    section.citations[0]?.party_id ??
    null;
  return party ? (FRAKTION_OF[party] ?? party) : null;
}

/** A debate's topics, primary first; filters match on any of them. */
export function sectionTopics(section: DigestSessionSection): string[] {
  return section.topics?.length ? section.topics : [section.topic];
}

export function itemTitle(item: DetailItem): string {
  return item.kind === 'section'
    ? item.section.headline
    : item.vote.short_title;
}

/** The card's two-line teaser. A vote without its own summary falls back to
 * the source's account of the motion. */
export function itemTeaser(item: DetailItem): string | null {
  return item.kind === 'section'
    ? item.section.summary || null
    : (item.vote.summary ?? item.vote.description ?? null);
}

export function itemTerms(item: DetailItem): TermRef[] {
  return (item.kind === 'section' ? item.section.terms : item.vote.terms) ?? [];
}

export function suggestedQuestions(item: DetailItem): string[] {
  return (
    (item.kind === 'section'
      ? item.section.suggested_questions
      : item.vote.suggested_questions) ?? []
  );
}
