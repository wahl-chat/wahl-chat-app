'use client';

import { useChatStore } from '@/components/providers/chat-store-provider';
import { markReturnChat } from '@/lib/daily/chat-handoff';
import { feedItemHref } from '@/lib/daily/share';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

/** Opens a feed item from the chat; the item's view then leads back. */
export function useLeaveForFeed() {
  const router = useRouter();
  const sessionId = useChatStore((state) => state.chatSessionId);
  const title = useChatStore((state) => state.currentChatTitle);
  const question = useChatStore(
    (state) =>
      state.messages.find((group) => group.role === 'user')?.messages[0]
        ?.content,
  );

  const openItem = useCallback(
    (item: { id: string; region: string }) => {
      if (sessionId) {
        markReturnChat({
          sessionId,
          label: title || question || 'Dein Chat',
          itemId: item.id,
        });
      }
      router.push(feedItemHref(item.id, item.region));
    },
    [sessionId, title, question, router],
  );

  return { openItem };
}
