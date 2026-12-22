'use client';

import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from '@/components/chat/responsive-drawer-dialog';
import { FROSTED } from '@/components/daily/card-styles';
import StickyInput from '@/components/sticky-input';
import AutoGrowTextarea from '@/components/ui/auto-grow-textarea';
import { LOCALE_INFO } from '@/i18n/locales';
import { Link, useRouter } from '@/i18n/navigation';
import {
  type ItemChat,
  type ReturnChat,
  type SavedChat,
  chatAbout,
  chatSessionHref,
  clearReturnChat,
  feedChatHref,
  generalChats,
  handOffToChat,
  itemChatHref,
  itemProcedureIds,
  latestGeneralChat,
  readReturnChat,
  storedItemId,
} from '@/lib/daily/chat-handoff';
import { type DetailItem, itemTitle } from '@/lib/daily/items';
import type { ChatPreset } from '@/lib/firebase/firebase.types';
import { useChatHistory } from '@/lib/hooks/use-chat-history';
import { cn } from '@/lib/utils';
import {
  ArrowRightIcon,
  ArrowUpIcon,
  HistoryIcon,
  MessageCircleIcon,
  PlusIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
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
  /** The user's recent general chats, newest first. */
  saved: SavedChat[];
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
  const saved = useMemo(() => generalChats(history, 8), [history]);
  // Read through a ref so `ask` stays stable across item changes.
  const openItem = useRef(openItemId);
  openItem.current = openItemId;

  const ask = useCallback(
    (request: FeedChatRequest) => {
      handOffToChat(openItem.current);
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
    () => ({ ask, chatFor, general, saved, parked }),
    [ask, chatFor, general, saved, parked],
  );

  return <FeedChatApi.Provider value={api}>{children}</FeedChatApi.Provider>;
}

/** A chat's name in its resume buttons; `untitled` for one without. */
function chatName(title: string | undefined, untitled: string): string {
  return title?.trim() || untitled;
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
  const t = useTranslations('feed.chat');
  const name = chatName(title, t('untitled'));
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('yourChatNamed', { name })}
      className={cn(
        FROSTED,
        'mx-auto flex min-h-10 w-[80%] min-w-0 items-center justify-center gap-1.5 rounded-full border border-[var(--daily-border)] px-3 text-[13px] text-[var(--daily-muted)] shadow-sm transition-colors hover:text-[var(--daily-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--daily-ink)]',
        className,
      )}
    >
      <MessageCircleIcon className="size-4 shrink-0" aria-hidden />
      <span className="truncate">
        {t.rich('yourChatRich', {
          name,
          bold: (chunks) => (
            <span className="font-medium text-[var(--daily-ink)]">
              {chunks}
            </span>
          ),
        })}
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
  const t = useTranslations('feed.chat');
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
          <span className="truncate">{t('backToChat')}</span>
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

/** "vor 5 Minuten", "gestern", "vor 3 Wochen", in the reader's language. */
function sinceLabel(date: Date | null, ago: Intl.RelativeTimeFormat): string {
  if (!date) return '';
  const minutes = Math.round((date.getTime() - Date.now()) / 60_000);
  if (minutes > -60) return ago.format(Math.min(minutes, -1), 'minute');
  const hours = Math.round(minutes / 60);
  if (hours > -24) return ago.format(hours, 'hour');
  const days = Math.round(hours / 24);
  if (days > -7) return ago.format(days, 'day');
  return ago.format(Math.round(days / 7), 'week');
}

/** One saved chat in a list: its title and when it was last used. */
function ChatRow({ chat, onPick }: { chat: SavedChat; onPick?: () => void }) {
  const t = useTranslations('feed.chat');
  const locale = useLocale();
  const ago = new Intl.RelativeTimeFormat(LOCALE_INFO[locale].intl, {
    numeric: 'auto',
  });
  const { ask } = useFeedChat();
  return (
    <li>
      <button
        type="button"
        onClick={() => {
          onPick?.();
          ask(resume(chat, t('yourChat')));
        }}
        className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-start transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <MessageCircleIcon
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <span className="min-w-0 grow truncate text-[15px] font-medium">
          {chatName(chat.title, t('untitled'))}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {sinceLabel(chat.updatedAt, ago)}
        </span>
      </button>
    </li>
  );
}

/** The chat page, whose sidebar lists every chat. */
function AllChatsLink({ onPick }: { onPick?: () => void }) {
  const t = useTranslations('feed.chat');
  return (
    <Link
      href="/chat"
      onClick={onPick}
      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {t('allChats')}
      <ArrowRightIcon className="size-4" aria-hidden />
    </Link>
  );
}

/** The user's recent chats, one tap from the ask bar: a list from the
 * bottom on phones, a dialog on desktop. */
function MyChats() {
  const t = useTranslations('feed.chat');
  const { saved } = useFeedChat();
  const [open, setOpen] = useState(false);
  return (
    <ResponsiveDialog open={open} onOpenChange={setOpen}>
      <ResponsiveDialogTrigger asChild>
        <button
          type="button"
          aria-label={t('recentChats')}
          title={t('recentChats')}
          className={cn(
            FROSTED,
            'flex size-10 shrink-0 items-center justify-center rounded-full border border-[var(--daily-border)] text-[var(--daily-muted)] shadow-sm transition-colors hover:text-[var(--daily-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--daily-ink)]',
          )}
        >
          <HistoryIcon className="size-4" aria-hidden />
        </button>
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('recentChats')}</ResponsiveDialogTitle>
        </ResponsiveDialogHeader>
        <ul className="flex flex-col pb-2">
          {saved.map((chat) => (
            <ChatRow
              key={chat.sessionId}
              chat={chat}
              onPick={() => setOpen(false)}
            />
          ))}
        </ul>
        <div className="mt-1 border-t border-[var(--daily-border)] pt-1">
          <AllChatsLink onPick={() => setOpen(false)} />
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

/** The feed's ask bar: a question on its own, not about the card in view;
 * matching feed items come with the answer. */
export function FeedAskBar({ className }: { className?: string }) {
  const t = useTranslations('feed.chat');
  const { ask, general, saved } = useFeedChat();
  return (
    <div className={cn('relative', className)}>
      {/* The feed runs on under the bar to the screen's edge, and fades into
          a blur there instead of ending in a hard cut. */}
      <div
        aria-hidden
        className={cn(
          FROSTED,
          'pointer-events-none absolute inset-x-0 -top-6 bottom-0 -z-10 [mask-image:linear-gradient(to_top,#000_55%,transparent)]',
        )}
      />
      {saved.length > 0 && (
        <div className="mx-auto mb-1.5 flex w-[80%] min-w-0 justify-center gap-2">
          {general && (
            <ChatBubble
              title={general.title}
              onClick={() => ask(resume(general, t('yourChat')))}
              className="mx-0 w-auto grow"
            />
          )}
          <MyChats />
        </div>
      )}
      <StickyInput
        isLoading={false}
        clearOnSubmit
        onSubmit={(question) => {
          if (question.trim()) ask({ question });
        }}
        placeholder={t('askPlaceholder')}
        className="relative mx-2 pb-[max(12px,env(safe-area-inset-bottom))] md:pb-3"
      />
    </div>
  );
}

/** True when the key press is "/" outside any text field. */
function isSlashShortcut(event: KeyboardEvent): boolean {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
    return false;
  }
  const target = event.target as HTMLElement | null;
  return !(
    target?.isContentEditable ||
    target?.closest('input, textarea, select, [role="dialog"]')
  );
}

/** The feed's ask bar on wide screens: a chat field beside the filter
 * button, focused with "/". Focused, it grows with the question and lists
 * the reader's recent chats. */
export function FeedAskField({
  onBusyChange,
}: {
  /** A question is being written, so the row must not slide away. */
  onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations('feed.chat');
  const { ask, saved } = useFeedChat();
  const [question, setQuestion] = useState('');
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  const busy = open || question.trim() !== '';
  useEffect(() => {
    if (!busy) return;
    onBusyChange(true);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isSlashShortcut(event)) return;
      event.preventDefault();
      field.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const send = () => {
    if (!question.trim()) return;
    setQuestion('');
    field.current?.blur();
    ask({ question });
  };
  return (
    // Holds the row's height while the open field grows over the feed.
    <div className="relative hidden h-12 min-w-0 flex-1 md:block">
      <div
        role="group"
        aria-label={t('askLabel')}
        className={cn('absolute inset-x-0 top-0', open && 'z-40')}
        onFocus={() => setOpen(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setOpen(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          setOpen(false);
          field.current?.blur();
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
          className={cn(
            'flex min-h-12 gap-2.5 rounded-3xl text-[var(--daily-muted)] transition-colors',
            // 2px when open: a 1px line looks thinner on the round ends than on the
            // straight edges. The padding gives up that pixel, so nothing moves.
            open
              ? 'items-start border-2 border-[var(--daily-ink)] bg-[var(--daily-canvas)] py-1.5 ps-[15px] pe-[5px] shadow-lg'
              : 'h-12 items-center overflow-hidden border border-[var(--daily-muted)] bg-[var(--daily-canvas)] ps-4 pe-1.5 hover:bg-[var(--daily-surface)]/60',
          )}
        >
          <MessageCircleIcon
            className={cn('size-5 shrink-0', open && 'mt-1.5')}
            aria-hidden
          />
          <AutoGrowTextarea
            ref={field}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onSubmit={send}
            placeholder={t('askPlaceholder')}
            aria-label={t('askLabel')}
            maxLength={500}
            onBlur={(event) => {
              event.currentTarget.scrollTop = 0;
            }}
            className={cn(
              'min-w-0 grow bg-transparent py-1 text-base text-[var(--daily-ink)] placeholder:text-[var(--daily-muted)] focus-visible:outline-none',
              // Closed, the field shows the question's first line.
              !open && 'max-h-8 overflow-hidden',
            )}
          />
          {question && (
            <button
              type="submit"
              aria-label={t('send')}
              className="flex size-8 shrink-0 items-center justify-center self-end rounded-full bg-[var(--daily-ink)] text-[var(--daily-canvas)] transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--daily-ink)] focus-visible:ring-offset-2"
            >
              <ArrowUpIcon className="size-4" aria-hidden />
            </button>
          )}
        </form>
        {open && (
          // Keeps focus in the field, so a click on a row lands before the
          // list closes.
          <div
            role="group"
            aria-label={t('recentChats')}
            onMouseDown={(event) => event.preventDefault()}
            className="absolute inset-x-0 top-full mt-2 rounded-2xl border border-[var(--daily-border)] bg-popover p-2 text-popover-foreground shadow-lg"
          >
            {saved.length > 0 && (
              <>
                <p
                  aria-hidden
                  className="px-3 pb-1 pt-1 text-xs font-semibold text-muted-foreground"
                >
                  {t('recentChats')}
                </p>
                <ul className="flex flex-col">
                  {saved.map((chat) => (
                    <ChatRow key={chat.sessionId} chat={chat} />
                  ))}
                </ul>
              </>
            )}
            {/* The line is its own box: on the rounded row it would curl. */}
            <div
              className={cn(
                saved.length > 0 &&
                  'mt-1 border-t border-[var(--daily-border)] pt-1',
              )}
            >
              <AllChatsLink />
            </div>
          </div>
        )}
      </div>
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
  const t = useTranslations('feed.chat');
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
        aria-label={
          chat.title
            ? t('yourChatAboutNamed', { title: chat.title })
            : t('yourChatAbout')
        }
        className={cn(segment, 'min-w-0 ps-3.5 pe-3')}
      >
        <MessageCircleIcon className="size-4 shrink-0" aria-hidden />
        <span className="truncate">
          {t.rich('yourChatButton', {
            name: chatName(chat.title, t('untitled')),
            muted: (chunks) => (
              <span className="text-[var(--daily-muted)]">{chunks}</span>
            ),
            bold: (chunks) => <span className="font-semibold">{chunks}</span>,
          })}
        </span>
      </button>
      <span aria-hidden className="w-px shrink-0 bg-[var(--daily-border)]" />
      <button
        type="button"
        onClick={() => ask({ newChatAbout: item })}
        aria-label={t('newChatAbout')}
        title={t('newChat')}
        className={cn(segment, 'shrink-0 px-3')}
      >
        <PlusIcon className="size-4" aria-hidden />
      </button>
    </div>
  );
}
