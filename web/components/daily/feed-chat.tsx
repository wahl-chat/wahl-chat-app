'use client';

import StickyInput from '@/components/sticky-input';
import {
  type ItemChat,
  type ReturnChat,
  chatAbout,
  chatSessionHref,
  clearReturnChat,
  feedChatHref,
  itemChatHref,
  itemProcedureIds,
  latestGeneralChat,
  markFromFeed,
  readReturnChat,
  storedItemId,
} from '@/lib/daily/chat-handoff';
import { type DetailItem, itemTitle } from '@/lib/daily/items';
import type { ChatPreset } from '@/lib/firebase/firebase.types';
import { useChatHistory } from '@/lib/hooks/use-chat-history';
import { cn } from '@/lib/utils';
import { ArrowRightIcon, MessageCircleIcon, PlusIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

export type FeedChatRequest =
  | { question: string; item?: DetailItem; preset?: ChatPreset }
  | { sessionId: string; label?: string }
  /** An empty chat about the item, opening with its suggested questions. */
  | { newChatAbout: DetailItem };

type Parked = {
  label: string;
  /** The feed item the reader left the chat for. */
  itemId: string;
  open: () => void;
};

type FeedChat = {
  ask: (request: FeedChatRequest) => void;
  /** The user's last active chat about the item or its procedures. */
  chatFor: (item: DetailItem) => ItemChat | null;
  /** The user's latest chat about no item. */
  general: ItemChat | null;
  /** The chat page the reader left for a feed item. */
  parked: Parked | null;
};

const FeedChatApi = createContext<FeedChat | null>(null);

function chatPageHref(request: FeedChatRequest): string {
  if ('sessionId' in request) return chatSessionHref(request.sessionId);
  if ('newChatAbout' in request) return itemChatHref(request.newChatAbout);
  return feedChatHref(request.item, request.question, request.preset);
}

/** Asking from the feed opens the chat page. */
export function useFeedChat(): FeedChat {
  const api = useContext(FeedChatApi);
  if (!api) throw new Error('useFeedChat needs a FeedChatProvider');
  return api;
}

type ProviderProps = {
  children: ReactNode;
  /** The item whose detail view is open, if any. */
  openItemId: string | null;
};

export function FeedChatProvider({ children, openItemId }: ProviderProps) {
  const router = useRouter();
  const history = useChatHistory();
  const chatFor = useCallback(
    (item: DetailItem) =>
      chatAbout(history, storedItemId(item), itemProcedureIds(item)),
    [history],
  );
  const general = useMemo(() => latestGeneralChat(history), [history]);
  // Read through a ref so `ask` stays stable across item changes.
  const openItem = useRef(openItemId);
  openItem.current = openItemId;

  const ask = useCallback(
    (request: FeedChatRequest) => {
      clearReturnChat();
      markFromFeed(openItem.current);
      router.push(chatPageHref(request));
    },
    [router],
  );

  const [returnChat, setReturnChat] = useState<ReturnChat | null>(null);
  useEffect(() => setReturnChat(readReturnChat()), []);
  // Back on the feed, the detour from the chat is over; the item opened
  // again later is a fresh visit.
  const itemOpen = openItemId !== null;
  const wasOpen = useRef(itemOpen);
  useEffect(() => {
    if (wasOpen.current && !itemOpen && returnChat) {
      clearReturnChat();
      setReturnChat(null);
    }
    wasOpen.current = itemOpen;
  }, [itemOpen, returnChat]);

  const parked = useMemo<Parked | null>(
    () =>
      returnChat
        ? {
            label: returnChat.label,
            itemId: returnChat.itemId,
            open: () => ask({ sessionId: returnChat.sessionId }),
          }
        : null,
    [returnChat, ask],
  );

  const api = useMemo(
    () => ({ ask, chatFor, general, parked }),
    [ask, chatFor, general, parked],
  );

  return <FeedChatApi.Provider value={api}>{children}</FeedChatApi.Provider>;
}

/** A chat's name in its resume buttons. */
function chatName(title: string | undefined): string {
  return title?.trim() || 'Weitermachen';
}

/** Back into a saved chat, labelled by its title or `fallback`. */
function resume(chat: ItemChat, fallback: string): FeedChatRequest {
  return { sessionId: chat.sessionId, label: chat.title || fallback };
}

/** "Dein Chat: <title> →" as a translucent bubble, narrower than the
 * input under it, so it reads as a hint above it, not a second bar. */
function ChatBubble({
  title,
  onClick,
  className,
}: {
  title: string | undefined;
  onClick: () => void;
  className?: string;
}) {
  const name = chatName(title);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Dein Chat: ${name}`}
      className={cn(
        'mx-auto flex min-h-10 w-[80%] min-w-0 items-center justify-center gap-1.5 rounded-full border border-[var(--daily-border)] bg-[var(--daily-canvas)]/70 px-3 text-[13px] text-[var(--daily-muted)] shadow-sm backdrop-blur-md transition-colors hover:text-[var(--daily-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--daily-ink)]',
        className,
      )}
    >
      <MessageCircleIcon className="size-4 shrink-0" aria-hidden />
      <span className="truncate">
        Dein Chat:{' '}
        <span className="font-medium text-[var(--daily-ink)]">{name}</span>
      </span>
      <ArrowRightIcon className="size-4 shrink-0" aria-hidden />
    </button>
  );
}

function useItemChatSlot(item: DetailItem) {
  const { chatFor, parked } = useFeedChat();
  const itemId = storedItemId(item);
  const cameFrom = parked && itemId && parked.itemId === itemId ? parked : null;
  return { cameFrom, chat: cameFrom ? null : chatFor(item) };
}

/** Room at the end of the item for its floating chat button, so the last
 * lines can scroll clear of it. */
export function ItemChatSlotSpace({ item }: { item: DetailItem }) {
  const { cameFrom, chat } = useItemChatSlot(item);
  return cameFrom || chat ? <div aria-hidden className="h-14" /> : null;
}

/** The one floating hint above an item's ask bar: back to the chat the
 * item was opened from, else the reader's own chat about it. A new chat
 * starts in the ask bar itself. */
export function ItemChatSlot({ item }: { item: DetailItem }) {
  const { ask } = useFeedChat();
  const { cameFrom, chat } = useItemChatSlot(item);
  if (!cameFrom && !chat) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 -top-14 z-10 flex justify-center px-4 [&>*]:pointer-events-auto">
      {cameFrom ? (
        <button
          type="button"
          onClick={cameFrom.open}
          title={cameFrom.label}
          className="flex min-h-10 max-w-full items-center gap-1.5 rounded-full bg-[var(--daily-ink)] px-4 text-[14px] font-semibold text-[var(--daily-canvas)] shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--daily-ink)] focus-visible:ring-offset-2"
        >
          <MessageCircleIcon className="size-4 shrink-0" aria-hidden />
          <span className="truncate">Zurück zum Chat</span>
          <ArrowRightIcon className="size-4 shrink-0" aria-hidden />
        </button>
      ) : (
        chat && (
          <ChatBubble
            title={chat.title}
            onClick={() => ask(resume(chat, itemTitle(item)))}
          />
        )
      )}
    </div>
  );
}

/** The feed's ask bar: a question on its own, not about the card in view;
 * matching feed items come with the answer. */
export function FeedAskBar({ className }: { className?: string }) {
  const { ask, general } = useFeedChat();
  return (
    <div className={className}>
      {general && (
        <ChatBubble
          title={general.title}
          onClick={() => ask(resume(general, 'Dein Chat'))}
          className="mb-1.5"
        />
      )}
      <StickyInput
        isLoading={false}
        clearOnSubmit
        onSubmit={(question) => {
          if (question.trim()) ask({ question });
        }}
        placeholder="Frag zur Politik im Bundestag …"
        className="relative mx-2 pb-3 md:pb-3"
      />
    </div>
  );
}

/** A card's way into its chats: the reader's last one and a new one, as
 * one compact button group. */
export function ChatButtons({
  item,
  className,
}: {
  item: DetailItem;
  className?: string;
}) {
  const { ask, chatFor } = useFeedChat();
  const chat = chatFor(item);
  if (!chat) return null;
  const segment =
    'flex min-h-10 items-center gap-1.5 transition-colors hover:bg-[var(--daily-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--daily-ink)]';
  return (
    <div
      className={cn(
        'flex min-w-0 max-w-full overflow-hidden rounded-full border border-[var(--daily-border)] bg-[var(--daily-surface)] text-[14px]',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => ask(resume(chat, itemTitle(item)))}
        title={chat.title}
        aria-label={`Dein Chat dazu${chat.title ? `: ${chat.title}` : ''}`}
        className={cn(segment, 'min-w-0 pl-3.5 pr-3')}
      >
        <MessageCircleIcon className="size-4 shrink-0" aria-hidden />
        <span className="truncate">
          <span className="text-[var(--daily-muted)]">Dein Chat:</span>{' '}
          <span className="font-semibold">{chatName(chat.title)}</span>
        </span>
      </button>
      <span aria-hidden className="w-px shrink-0 bg-[var(--daily-border)]" />
      <button
        type="button"
        onClick={() => ask({ newChatAbout: item })}
        aria-label="Neuer Chat zu diesem Beitrag"
        title="Neuer Chat"
        className={cn(segment, 'shrink-0 px-3')}
      >
        <PlusIcon className="size-4" aria-hidden />
      </button>
    </div>
  );
}
