import ChatProlificWrapper from '@/components/chat/chat-prolific-wrapper';
import ChatStudyWrapper from '@/components/chat/chat-study-wrapper';
import AiDisclaimer from '@/components/legal/ai-disclaimer';
import LoadingSpinner from '@/components/loading-spinner';
import { TranslationNotice } from '@/components/locale/translation-notice';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { DEFAULT_CONTEXT_ID, GENERAL_CONTEXT_ID } from '@/lib/constants';
import {
  getCurrentUser,
  getSystemStatus,
} from '@/lib/firebase/firebase-server';
import type { ChatAnchor, ChatPreset } from '@/lib/firebase/firebase.types';
import { getLocale, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import ChatAnchorCard from './chat-anchor-card';
import ChatDynamicChatInput from './chat-dynamic-chat-input';
import { ChatJumpBackPill, ChatJumpProvider } from './chat-jump';
import ChatLiveElectionCard from './chat-live-election-card';
import ChatScrollDownIndicator from './chat-scroll-down-indicator';
import ChatViewSsr from './chat-view-ssr';

type Props = {
  sessionId?: string;
  partyIds?: string[];
  initialQuestion?: string;
  prefilledQuestion?: string;
  contextId?: string;
  anchor?: ChatAnchor;
  preset?: ChatPreset;
};

async function ChatView({
  sessionId,
  partyIds,
  initialQuestion,
  prefilledQuestion,
  contextId = DEFAULT_CONTEXT_ID,
  anchor,
  preset,
}: Props) {
  const systemStatus = await getSystemStatus();
  const user = await getCurrentUser();
  const t = await getTranslations('chat.view');
  const locale = await getLocale();

  return (
    <ChatJumpProvider>
      <section className="relative mx-auto flex size-full max-w-2xl flex-col overflow-hidden">
        <ChatAnchorCard />
        <Suspense
          fallback={
            <div className="flex grow flex-col items-center justify-center gap-2">
              <LoadingSpinner />
              <p className="text-center text-sm text-muted-foreground">
                {t('loading')}
              </p>
            </div>
          }
        >
          <ChatViewSsr
            chatSessionId={sessionId}
            partyIds={partyIds}
            initialQuestion={initialQuestion}
            prefilledQuestion={prefilledQuestion}
            contextId={contextId}
            anchor={anchor}
            preset={preset}
          />
        </Suspense>

        {/* Clears the home indicator in the installed app, where the page
            runs under it (viewport-fit=cover). */}
        <div className="relative px-3 pb-[env(safe-area-inset-bottom)] md:px-4 md:pb-0">
          <ChatJumpBackPill />
          <ChatProlificWrapper />
          <ChatStudyWrapper />
          <ChatScrollDownIndicator />
          <ChatLiveElectionCard />
          <ChatDynamicChatInput
            initialSystemStatus={systemStatus}
            hasValidServerUser={!user?.isAnonymous}
          />
          {/* The general chat answers in the reader's language from German
              sources; the election chat answers in German whatever the UI
              language, so readers of any other language are told before
              they ask. */}
          {contextId === GENERAL_CONTEXT_ID ? (
            <TranslationNotice kind="answers" className="mt-2 text-center" />
          ) : (
            locale !== DEFAULT_LOCALE && (
              <p className="mt-2 text-center text-xs text-muted-foreground">
                {t('answerLanguageNote')}
              </p>
            )
          )}
          <AiDisclaimer />
        </div>
      </section>
    </ChatJumpProvider>
  );
}

export default ChatView;
