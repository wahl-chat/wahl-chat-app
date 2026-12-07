import AnonymousUserChatStoreUpdater from '@/components/auth/anonymous-user-chat-store-updater';
import ChatHeader from '@/components/chat/chat-header';
import ChatSidebar from '@/components/chat/sidebar/chat-sidebar';
import { ChatStoreProvider } from '@/components/providers/chat-store-provider';
import SseChatProvider from '@/components/providers/sse-chat-provider';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import type { Metadata } from 'next';

// Covers both /[contextId]/session and /[contextId]/session/[chatSessionId]: chat
// sessions are user-generated and must never be indexed. The one exception is
// the empty general chat at /chat, which its page opts back in.
export const metadata: Metadata = {
  robots: 'noindex, nofollow',
};

type Props = {
  children: React.ReactNode;
  params: Promise<{
    contextId: string;
  }>;
};

async function SessionLayout({ children, params }: Props) {
  const { contextId } = await params;

  return (
    <ChatStoreProvider contextId={contextId}>
      <AnonymousUserChatStoreUpdater />
      <SseChatProvider>
        <SidebarProvider defaultOpen={true}>
          <ChatSidebar contextId={contextId} />
          <SidebarInset className="flex h-dvh flex-col overflow-hidden">
            <ChatHeader contextId={contextId} />
            {children}
          </SidebarInset>
        </SidebarProvider>
      </SseChatProvider>
    </ChatStoreProvider>
  );
}

export default SessionLayout;
