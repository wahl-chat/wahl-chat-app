import { sessionContextId } from '@/lib/chat-history';
import { GENERAL_CONTEXT_ID } from '@/lib/constants';
import type { ChatPreset, ChatSession } from '@/lib/firebase/firebase.types';

import type { DetailItem } from './items';

/** Shows the ask bars on the feed and in the detail view. */
export const FEED_CHAT_ENABLED = true;

/** The header's place for the feed's search field on wide screens. */
export const HEADER_ASK_SLOT = 'feed-header-ask';

/** The feed item id a detail item is stored under; a local preview has none. */
export function storedItemId(item: DetailItem): string | undefined {
  return item.kind === 'vote' ? item.vote.item_id : item.section.item_id;
}

/** The general chat with the question and the item as its anchor; `preset`
 * marks a button's fixed question. Without an item the question stands
 * alone. */
export function feedChatHref(
  item: DetailItem | undefined,
  question: string,
  preset?: ChatPreset,
): string {
  const params = new URLSearchParams({ q: question });
  const itemId = item && storedItemId(item);
  if (itemId) {
    params.set('feed_item', itemId);
    if (preset) params.set('preset', preset);
  }
  return `/chat?${params}`;
}

/** A new, empty general chat about the item, with its suggested questions. */
export function itemChatHref(item: DetailItem): string {
  const itemId = storedItemId(item);
  return itemId
    ? `/chat?${new URLSearchParams({ feed_item: itemId })}`
    : '/chat';
}

export function chatSessionHref(sessionId: string): string {
  return `/${GENERAL_CONTEXT_ID}/session/${sessionId}`;
}

/** A reader's chat about a feed item. */
export type ItemChat = { sessionId: string; title?: string };

/** The user's latest general chat that is about no item, by last
 * activity. History is newest first. */
export function latestGeneralChat(
  history: readonly ChatSession[],
): ItemChat | null {
  const session = history.find(
    (candidate) =>
      sessionContextId(candidate) === GENERAL_CONTEXT_ID && !candidate.anchor,
  );
  return session ? { sessionId: session.id, title: session.title } : null;
}

export type SavedChat = ItemChat & { updatedAt: Date | null };

/** The user's general chats, newest first. */
export function generalChats(
  history: readonly ChatSession[],
  limit: number,
): SavedChat[] {
  return history
    .filter((session) => sessionContextId(session) === GENERAL_CONTEXT_ID)
    .slice(0, limit)
    .map((session) => ({
      sessionId: session.id,
      title: session.title,
      updatedAt: asDate(session.updated_at ?? session.created_at),
    }));
}

// Firestore hands back Timestamps where the type says Date.
function asDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  const stamp = value as { toDate?: () => Date } | null | undefined;
  return typeof stamp?.toDate === 'function' ? stamp.toDate() : null;
}

/** The procedures (DIP Vorgänge) an item belongs to. */
export function itemProcedureIds(item: DetailItem): string[] {
  const procedures =
    item.kind === 'vote' ? item.vote.procedures : item.section.procedures;
  return (procedures ?? []).map((procedure) => procedure.vorgang_id);
}

/** The user's last active general chat about the item: started from the
 * item itself or from the timeline of one of its procedures. History is
 * newest first. */
export function chatAbout(
  history: readonly ChatSession[],
  itemId: string | undefined,
  vorgangIds: readonly string[],
): ItemChat | null {
  const session = history.find((candidate) => {
    const anchor = candidate.anchor;
    if (!anchor || sessionContextId(candidate) !== GENERAL_CONTEXT_ID) {
      return false;
    }
    if ('feed_item_id' in anchor) return anchor.feed_item_id === itemId;
    return 'vorgang_id' in anchor && vorgangIds.includes(anchor.vorgang_id);
  });
  return session ? { sessionId: session.id, title: session.title } : null;
}

// Marks that carry the way back between the feed and the chat page across
// one tab; blocked storage only costs the shortcut back.
function stored(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {}
}

const FROM_FEED_KEY = 'wahlchat:chat-from-feed';

/** Where in the feed a chat page was opened: an item's view, or the feed
 * itself (`itemId` null). */
export type FeedOrigin = { itemId: string | null };

/** Set when the feed hands a question to the chat page, so the way back can
 * return to the feed as it was. */
export function markFromFeed(itemId: string | null) {
  store(FROM_FEED_KEY, JSON.stringify({ itemId }));
}

/** Where this chat page was opened from, if the feed; reads the mark once,
 * so a later chat in the same tab does not inherit it. */
export function takeFromFeed(): FeedOrigin | null {
  const raw = stored(FROM_FEED_KEY);
  store(FROM_FEED_KEY, null);
  try {
    const value = JSON.parse(raw ?? '');
    return typeof value?.itemId === 'string' || value?.itemId === null
      ? { itemId: value.itemId }
      : null;
  } catch {
    return null;
  }
}

/** The chat page a reader left to look at a feed item, so that item's
 * view can lead back. */
export type ReturnChat = { sessionId: string; label: string; itemId: string };

const RETURN_KEY = 'wahlchat:return-to-chat';

export function markReturnChat(chat: ReturnChat) {
  store(RETURN_KEY, JSON.stringify(chat));
}

export function readReturnChat(): ReturnChat | null {
  try {
    const value = JSON.parse(stored(RETURN_KEY) ?? '');
    return typeof value?.sessionId === 'string' &&
      typeof value?.label === 'string' &&
      typeof value?.itemId === 'string'
      ? { sessionId: value.sessionId, label: value.label, itemId: value.itemId }
      : null;
  } catch {
    return null;
  }
}

export function clearReturnChat() {
  store(RETURN_KEY, null);
}

/** Leaving the feed for a chat page: its way back returns here, and no
 * earlier chat waits for the reader. */
export function handOffToChat(itemId: string | null) {
  clearReturnChat();
  markFromFeed(itemId);
}
