import { LOCALE_INFO, type Locale } from '@/i18n/locales';
import { localized } from '@/lib/daily/editions';
import { feedLocale } from '@/lib/daily/feed-locale';
import { newsItemPath } from '@/lib/daily/news-path';
import { plainStageName } from '@/lib/daily/procedures';
import type {
  ChatAnchor,
  ChatPreset,
  FeedItem,
  StoredProcedure,
} from '@/lib/firebase/firebase.types';

// Feed item ids: `bundestag_2026-07-10_v123`, `bundestag_2026-07-10_d90-top17`.
export const FEED_ITEM_ID = /^[\w.~-]{1,200}$/;
const POLL_ID = /^\d{1,10}$/;
// DIP Vorgang ids.
const VORGANG_ID = /^\d{1,12}$/;

type Param = string | string[] | undefined;

function first(value: Param): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function pollId(value: unknown): number | undefined {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !POLL_ID.test(text)) {
    return undefined;
  }
  const id = Number(text);
  return id > 0 && Number.isSafeInteger(id) ? id : undefined;
}

/** The anchor named by a chat URL's `feed_item`, `procedure` or `poll_id`.
 * A feed item wins: a vote's item names its poll too. */
export function chatAnchorFromParams(params: {
  feed_item?: Param;
  poll_id?: Param;
  procedure?: Param;
}): ChatAnchor | undefined {
  const feedItem = first(params.feed_item);
  if (feedItem && FEED_ITEM_ID.test(feedItem)) {
    return { feed_item_id: feedItem };
  }
  const procedure = first(params.procedure);
  if (procedure && VORGANG_ID.test(procedure)) {
    return { vorgang_id: procedure };
  }
  const poll = pollId(first(params.poll_id));
  return poll === undefined ? undefined : { poll_id: poll };
}

export function chatPresetFromParam(value: Param): ChatPreset | undefined {
  const preset = first(value);
  return preset === 'ask' || preset === 'why' ? preset : undefined;
}

/** An anchor from untrusted input (request body, stored session), reduced to
 * exactly one well-formed key. */
export function sanitizeChatAnchor(value: unknown): ChatAnchor | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const { feed_item_id, poll_id, vorgang_id } = value as Record<
    string,
    unknown
  >;
  if (typeof feed_item_id === 'string' && FEED_ITEM_ID.test(feed_item_id)) {
    return { feed_item_id };
  }
  if (typeof vorgang_id === 'string' && VORGANG_ID.test(vorgang_id)) {
    return { vorgang_id };
  }
  const poll = pollId(poll_id);
  return poll === undefined ? undefined : { poll_id: poll };
}

export type AnchorKind = 'vote' | 'debate' | 'procedure';

export type AnchorCard = {
  kind: AnchorKind;
  /** null for a bare poll id: the card names it by `pollId`. */
  title: string | null;
  pollId: number | null;
  /** "10. Juli 2026" in the reader's language; null when unknown. */
  date: string | null;
  /** A procedure's latest step ("2./3. Lesung"); null otherwise. */
  stage: string | null;
  outcome: 'angenommen' | 'abgelehnt' | null;
  /** The feed item the chat leads back to; null when there is none. */
  back: {
    itemId: string;
    href: string;
    kind: Exclude<AnchorKind, 'procedure'>;
  } | null;
};

function longDay(day: string, locale: Locale): string {
  return new Intl.DateTimeFormat(LOCALE_INFO[locale].intl, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

function published(item: FeedItem | null | undefined): item is FeedItem {
  return item?.status === 'published';
}

function backTo(item: FeedItem): NonNullable<AnchorCard['back']> {
  return {
    itemId: item.id,
    href: newsItemPath(item.id),
    kind: item.kind === 'vote' ? 'vote' : 'debate',
  };
}

/** What the chat's anchor card shows, in `locale`. A feed item that does not
 * exist (or is not published) shows nothing, nor does an unknown procedure; a
 * bare poll id a plain vote card. `from` is the feed item a procedure chat was
 * opened from, the way back. */
export function anchorCard(
  anchor: ChatAnchor,
  locale: Locale,
  item: FeedItem | null | undefined,
  procedure?: StoredProcedure | null,
  from?: FeedItem | null,
): AnchorCard | null {
  if ('vorgang_id' in anchor) {
    if (!procedure) {
      return null;
    }
    const stage = procedure.latest_stage
      ? plainStageName(procedure.latest_stage, locale)
      : null;
    const stored = feedLocale(locale);
    return {
      kind: 'procedure',
      title:
        (stored === 'de'
          ? undefined
          : procedure.translations?.[stored]?.titel) ?? procedure.titel,
      pollId: null,
      // The day dates the step; without a step there is nothing to date.
      date:
        stage && procedure.latest_stage_on
          ? longDay(procedure.latest_stage_on, locale)
          : null,
      stage,
      outcome: null,
      back: published(from) ? backTo(from) : null,
    };
  }
  if ('poll_id' in anchor) {
    return {
      kind: 'vote',
      title: null,
      pollId: anchor.poll_id,
      date: null,
      stage: null,
      outcome: null,
      back: null,
    };
  }
  if (!published(item)) {
    return null;
  }
  return {
    kind: item.kind === 'vote' ? 'vote' : 'debate',
    title: localized(item, locale).headline,
    pollId: null,
    date: longDay(item.date, locale),
    stage: null,
    outcome: item.vote?.outcome ?? null,
    back: backTo(item),
  };
}
