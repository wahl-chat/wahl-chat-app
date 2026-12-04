import { sanitizeChatAnchor } from '@/lib/chat-anchor';
import { chatViewScrollToBottom } from '@/lib/scroll-utils';
import type { ChatStoreActionHandlerFor } from '@/lib/stores/chat-store.types';
import { storeMessage } from '@/lib/stores/store-messages';
import { areSetsEqual, generateUuid } from '@/lib/utils';
import { toast } from 'sonner';

export const hydrateChatSession: ChatStoreActionHandlerFor<
  'hydrateChatSession'
> =
  (get, set) =>
  async ({
    chatSession,
    chatSessionId,
    messages,
    preSelectedPartyIds,
    initialQuestion,
    prefilledQuestion,
    userId,
    tenant,
    anchor,
    preset,
  }) => {
    const {
      chatSessionId: currentChatSessionId,
      partyIds: currentPartyIds,
      loadChatSession,
      initializeChatSession,
      addUserMessage,
    } = get();

    const partyIds = new Set(preSelectedPartyIds ?? []);

    const changedPage =
      chatSessionId !== currentChatSessionId ||
      !areSetsEqual(partyIds, currentPartyIds);

    set((state) => {
      const sessionId = changedPage ? chatSessionId : state.chatSessionId;
      const preliminarySessionId =
        (changedPage ? sessionId : state.localPreliminaryChatSessionId) ??
        generateUuid();

      state.chatSessionId = sessionId;
      state.localPreliminaryChatSessionId = preliminarySessionId;
      state.partyIds = partyIds;
      state.initialQuestionError = undefined;
      state.pendingInitialQuestion = initialQuestion;
      state.pendingPreset = initialQuestion ? preset : undefined;
      state.userId = userId;
      state.tenant = tenant;
      // A stored session's anchor arrives with it, or with loadChatSession.
      state.anchor = chatSessionId
        ? sanitizeChatAnchor(chatSession?.anchor)
        : anchor;
    });

    // A prefilled question is only ever offered, never sent, so it loses to an
    // initialQuestion if both somehow arrive.
    const effectivePrefill = initialQuestion ? undefined : prefilledQuestion;

    if (
      (initialQuestion || effectivePrefill) &&
      typeof window !== 'undefined'
    ) {
      const url = new URL(window.location.href);
      url.searchParams.delete('q');
      url.searchParams.delete('prefill');
      url.searchParams.delete('preset');
      // The router's entry state stays, so Back and Forward restore.
      window.history.replaceState(window.history.state, '', url.toString());
    }

    if (chatSession && messages !== undefined) {
      set((state) => {
        const lastMessage = messages[messages.length - 1];

        return {
          messages,
          chatSessionId: chatSession.id,
          currentQuickReplies: lastMessage
            ? (lastMessage.quick_replies ?? [])
            : [],
          currentChatTitle: chatSession.title,
          chatSessionIsPublic: chatSession.is_public,
          currentStreamingMessages: undefined,
          partyIds: new Set(chatSession.party_ids ?? []),
          preSelectedPartyIds: new Set(chatSession.party_ids ?? []),
          loading: {
            ...state.loading,
            chatSession: false,
            newMessage: false,
          },
          sharingSnapshot: chatSession.sharing_snapshot
            ? {
                id: chatSession.sharing_snapshot?.id,
                messagesLengthAtSharing:
                  chatSession.sharing_snapshot?.messages_length_at_sharing ?? 0,
              }
            : undefined,
        };
      });

      chatViewScrollToBottom();
    } else if (chatSessionId && changedPage) {
      await toast
        .promise(loadChatSession(chatSessionId), {
          loading: storeMessage('sessionLoading'),
          success: storeMessage('sessionLoaded'),
          error: storeMessage('sessionLoadFailed'),
        })
        .unwrap();
    } else {
      set((state) => ({
        messages: [],
        currentQuickReplies: [],
        currentChatTitle: undefined,
        chatSessionIsPublic: false,
        currentStreamingMessages: undefined,
        loading: {
          ...state.loading,
          chatSession: false,
          newMessage: false,
        },
        sharingSnapshot: undefined,
      }));
    }

    initializeChatSession();

    if (initialQuestion && userId) {
      addUserMessage(userId, initialQuestion, true);
    } else if (effectivePrefill) {
      // Written after the branches above so a session load cannot clobber it.
      // Nothing is sent: the question sits in the input until the user submits.
      set((state) => {
        state.input = effectivePrefill;
      });
    }
  };
