'use client';

import { useChatStore } from '@/components/providers/chat-store-provider';
import { useRouter } from '@/i18n/navigation';
import { markReturnChat } from '@/lib/daily/chat-handoff';
import { feedItemHref } from '@/lib/daily/share';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';

/** Opens a feed item from the chat; the item's view then leads back. */
export function useLeaveForFeed() {
  const t = useTranslations('generalChat');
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
          label: title || question || t('yourChat'),
          itemId: item.id,
        });
      }
      router.push(feedItemHref(item.id, item.region));
    },
    [sessionId, title, question, router, t],
  );

  return { openItem };
}
