'use client';

import { ProcedureTimeline } from '@/components/daily/procedure-section';
import { useChatStore } from '@/components/providers/chat-store-provider';
import { useRouter } from '@/i18n/navigation';
import { FEED_ITEM_ID, anchorCard } from '@/lib/chat-anchor';
import { feedPicks } from '@/lib/chat-feed';
import {
  type FeedOrigin,
  clearReturnChat,
  takeFromFeed,
} from '@/lib/daily/chat-handoff';
import { localized } from '@/lib/daily/editions';
import { DAILY_THEME_CLASSES } from '@/lib/daily/fonts';
import { procedureTimeline } from '@/lib/daily/procedures';
import {
  getFeedItem,
  getFeedItemsForProcedure,
  getProcedure,
} from '@/lib/firebase/firebase';
import type {
  FeedItem,
  ProcedureSummary,
  StoredProcedure,
} from '@/lib/firebase/firebase.types';
import { cn } from '@/lib/utils';
import { useLocale } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import AnchorCardView from './chat-anchor-card-view';

/** A procedure as feed items carry it, with its steps; null until loaded
 * or when no item does. */
function useProcedureSummary(vorgangId: string | null) {
  const [loaded, setLoaded] = useState<{
    id: string;
    procedure: ProcedureSummary | null;
  } | null>(null);
  useEffect(() => {
    if (!vorgangId) return;
    let cancelled = false;
    getFeedItemsForProcedure(vorgangId)
      .catch(() => [])
      .then((items) => {
        const procedure =
          items
            .flatMap((found) => found.procedures ?? [])
            .find((candidate) => candidate.vorgang_id === vorgangId) ?? null;
        if (!cancelled) setLoaded({ id: vorgangId, procedure });
      });
    return () => {
      cancelled = true;
    };
  }, [vorgangId]);
  return loaded?.id === vorgangId ? loaded.procedure : null;
}

/** The feed item, vote or procedure a general chat is about, pinned above
 * the conversation: its details one tap away, and the way back to the
 * feed. */
function ChatAnchorCard() {
  const locale = useLocale();
  const anchor = useChatStore((state) => state.anchor);
  const feedItemId =
    anchor && 'feed_item_id' in anchor ? anchor.feed_item_id : null;
  const vorgangId = anchor && 'vorgang_id' in anchor ? anchor.vorgang_id : null;
  const [loaded, setLoaded] = useState<{
    id: string;
    item: FeedItem | null;
  } | null>(null);
  const [procedure, setProcedure] = useState<StoredProcedure | null>(null);
  // The feed item a procedure chat was opened from, for the way back.
  const [from, setFrom] = useState<FeedItem | null>(null);
  const router = useRouter();
  const summary = useProcedureSummary(vorgangId);
  const hasTimeline = summary
    ? procedureTimeline(summary, locale) !== null
    : false;
  const [origin, setOrigin] = useState<FeedOrigin | null>(null);
  const marksRead = useRef(false);
  useEffect(() => {
    // Once: the marks are consumed on read, and StrictMode runs this twice.
    if (marksRead.current) return;
    marksRead.current = true;
    setOrigin(takeFromFeed());
    // Inside a chat, the feed's way back to it is stale.
    clearReturnChat();
  }, []);

  useEffect(() => {
    if (!vorgangId) {
      return;
    }
    const fromId = new URLSearchParams(window.location.search).get('from');
    if (!fromId || !FEED_ITEM_ID.test(fromId)) {
      return;
    }
    let cancelled = false;
    getFeedItem(fromId)
      .catch(() => null)
      .then((found) => {
        if (!cancelled) {
          setFrom(found);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [vorgangId]);

  useEffect(() => {
    if (!vorgangId) {
      return;
    }
    let cancelled = false;
    getProcedure(vorgangId)
      .catch((error) => {
        console.error('Failed to load the anchored procedure', error);
        return null;
      })
      .then((found) => {
        if (!cancelled) {
          setProcedure(found);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [vorgangId]);

  useEffect(() => {
    if (!feedItemId) {
      return;
    }
    let cancelled = false;
    getFeedItem(feedItemId)
      .catch((error) => {
        console.error('Failed to load the anchored feed item', error);
        return null;
      })
      .then((item) => {
        if (!cancelled) {
          setLoaded({ id: feedItemId, item });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [feedItemId]);

  if (!anchor) {
    return null;
  }
  const item = loaded?.id === feedItemId ? loaded.item : null;
  const card = anchorCard(
    anchor,
    locale,
    item,
    procedure?.vorgang_id === vorgangId ? procedure : null,
    from,
  );
  if (!card) {
    return null;
  }
  const content = item ? localized(item, locale) : null;
  return (
    <AnchorCardView
      card={card}
      origin={origin}
      onBack={() => router.back()}
      pick={item ? feedPicks([item], locale)[0] : undefined}
      details={
        content && {
          teaser: content.teaser,
          keyPoints: content.key_points,
        }
      }
      timeline={
        summary && hasTimeline ? (
          // The feed's theme, without its background: the card keeps its own.
          <div className={cn(DAILY_THEME_CLASSES, '!bg-transparent')}>
            <ProcedureTimeline procedure={summary} />
          </div>
        ) : null
      }
    />
  );
}

export default ChatAnchorCard;
