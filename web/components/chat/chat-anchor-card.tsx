'use client';

import { useChatStore } from '@/components/providers/chat-store-provider';
import { FEED_ITEM_ID, anchorCard } from '@/lib/chat-anchor';
import { getFeedItem, getProcedure } from '@/lib/firebase/firebase';
import type { FeedItem, StoredProcedure } from '@/lib/firebase/firebase.types';
import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import AnchorCardView from './chat-anchor-card-view';

/** The feed item, vote or procedure a general chat is about, pinned above
 * the conversation, with the way back to the feed. */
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
  return <AnchorCardView card={card} />;
}

export default ChatAnchorCard;
