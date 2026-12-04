import { getSseChatAppend } from '@/components/providers/sse-chat-provider';
import { splitLocalePrefix } from '@/i18n/locale-path';
import { focusStamp } from '@/lib/chat-focus';
import { DEFAULT_CONTEXT_ID, GENERAL_CONTEXT_ID } from '@/lib/constants';
import {
  addUserMessageToChatSession,
  createChatSession,
} from '@/lib/firebase/firebase';
import {
  incrementWahlChatSessionMessageCount,
  isProlificStudy,
} from '@/lib/prolific-study/prolific-metadata';
import { chatViewScrollToBottom } from '@/lib/scroll-utils';
import type { ChatStoreActionHandlerFor } from '@/lib/stores/chat-store.types';
import { currentLocale, storeMessage } from '@/lib/stores/store-messages';
import { generateUuid } from '@/lib/utils';
import { Timestamp } from 'firebase/firestore';
import { toast } from 'sonner';

export const chatAddUserMessage: ChatStoreActionHandlerFor<'addUserMessage'> =
  (get, set) =>
  async (userId: string, message: string, fromInitialQuestion?: boolean) => {
    const {
      chatSessionId,
      contextId,
      localPreliminaryChatSessionId,
      partyIds,
      anchor,
      pendingPreset,
      messages: currentMessages,
      prolificMetadata,
      incrementProlificMessageCount,
      startTimeoutForStreamingMessages,
    } = get();

    const safeContextId = contextId ?? DEFAULT_CONTEXT_ID;

    // Reject concurrent sends: AI SDK v5 does not serialize a second
    // sendMessage — it REPLACES the active response, so trailing events from
    // the running turn would be aborted or applied to the wrong turn. The turn
    // stays busy until the stream is terminal (onFinish / error paths).
    if (get().loading.newMessage) {
      toast.error(storeMessage('waitForAnswer'));
      return;
    }

    // SSE model: no socket connectivity check needed — each message is a fresh
    // HTTP POST. There is no persistent connection to be "connected" to.

    chatViewScrollToBottom();

    const safeSessionId = chatSessionId ?? localPreliminaryChatSessionId;

    if (!safeSessionId) {
      if (!fromInitialQuestion) {
        toast.error(storeMessage('sessionOutOfSync'));
      } else {
        set((state) => {
          state.initialQuestionError = message;
        });
      }

      return;
    }

    // SSE: the backend echoes `session_id` in every streamed event, and the
    // store gates event handlers (selectRespondingParties, completeStreamingMessage,
    // ...) on `chatSessionId === session_id`. We send `safeSessionId` (which falls
    // back to localPreliminaryChatSessionId), but nothing in the SSE flow promotes
    // it to `chatSessionId` (the old socket init did). Set it here so events match.
    if (chatSessionId !== safeSessionId) {
      set((state) => {
        state.chatSessionId = safeSessionId;
      });
    }

    const focus =
      safeContextId === GENERAL_CONTEXT_ID ? focusStamp(partyIds) : {};

    let messages = currentMessages;
    const lastMessage = messages[messages.length - 1];
    const isMessageResend =
      messages.length > 0 &&
      lastMessage.role === 'user' &&
      lastMessage.messages[0].content === message;

    set((state) => {
      if (!isMessageResend) {
        state.messages.push({
          id: generateUuid(),
          role: 'user',
          messages: [
            {
              id: generateUuid(),
              content: message,
              sources: [],
              role: 'user',
              created_at: Timestamp.now(),
              ...focus,
            },
          ],
          quick_replies: [],
          created_at: Timestamp.now(),
        });

        state.input = '';
      }
      state.loading.newMessage = true;
    });

    if (!isMessageResend && isProlificStudy()) {
      incrementWahlChatSessionMessageCount(); // increment in session storage
      incrementProlificMessageCount(); // increment store for reactivity
    }

    messages = get().messages;
    const { tenant, studyCohort } = get();

    try {
      // Firebase writes — NOT Socket.IO; must be preserved.
      if (messages.length < 2 && !isMessageResend) {
        // Study telemetry: the first message of a session, for anyone who
        // answered the consent dialog either way.
        void get().recordStudyEvent('first_message');
        await createChatSession(
          userId,
          [...partyIds],
          safeSessionId,
          tenant?.id,
          safeContextId,
          prolificMetadata,
          // Stamped from the arm alone: declined users have one too, and the
          // cohort comparison is only as wide as the sessions carrying it.
          studyCohort,
          anchor,
        );

        if (typeof window !== 'undefined') {
          const url = new URL(window.location.href);
          const { path } = splitLocalePrefix(url.pathname);

          // Check if we're on a session page (context-specific or legacy)
          if (
            path.endsWith('/session') ||
            path === '/session' ||
            path === '/chat'
          ) {
            url.searchParams.set('session_id', safeSessionId);
            window.history.replaceState({}, '', url);
          }
        }
      }

      if (!isMessageResend) {
        await addUserMessageToChatSession(safeSessionId, message, focus);
      }

      // Build chat_history for the stateless SSE request
      // (client sends full history each request).
      const chatHistory = messages.flatMap((m) =>
        m.messages.map((innerMessage) => ({
          ...innerMessage,
          role: innerMessage.role,
          created_at: m.created_at,
          quick_replies: m.quick_replies,
        })),
      );

      // SSE replacement: call useChat append() exposed from
      // sse-chat-provider via getSseChatAppend() (SSE-03).
      const appendMessage = getSseChatAppend();
      if (!appendMessage) {
        // User-visible feedback via toast — the old `state.error` write was
        // dead (no component renders it).
        toast.error(storeMessage('chatNotReady'));
        set((state) => {
          state.loading.newMessage = false;
        });
        return;
      }

      appendMessage(
        { role: 'user', content: message },
        {
          session_id: safeSessionId,
          context_id: safeContextId,
          party_ids: Array.from(partyIds),
          chat_history: chatHistory,
          ...(anchor ? { anchor } : {}),
          ...(fromInitialQuestion && pendingPreset
            ? { preset: pendingPreset }
            : {}),
          // The general chat answers in the reader's language; the election
          // chat ignores it and answers in German.
          language: currentLocale(),
        },
      );

      const currentStreamingMessageId = generateUuid();

      set((state) => {
        state.currentStreamingMessages = {
          id: currentStreamingMessageId,
          messages: {},
        };

        state.initialQuestionError = undefined;
        state.pendingInitialQuestion = undefined;
        state.pendingPreset = undefined;
      });

      startTimeoutForStreamingMessages(currentStreamingMessageId);

      chatViewScrollToBottom();
    } catch (error) {
      console.error(error);

      // User-visible feedback via toast — the old `state.error` write was
      // dead (no component renders it).
      toast.error(storeMessage('answerFailed'));
      set((state) => {
        state.loading.newMessage = false;
      });
    }
  };
