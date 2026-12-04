import { useAnonymousAuth } from '@/components/anonymous-auth';
import { useChatStore } from '@/components/providers/chat-store-provider';
import {
  useContextParties,
  useCurrentContext,
} from '@/components/providers/context-provider';
import { Button } from '@/components/ui/button';
import { focusLabel } from '@/lib/chat-focus';
import type { MessageItem } from '@/lib/stores/chat-store.types';
import { RotateCcwIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

export const INITIAL_MESSAGE_ID = 'initial-question';

type Props = {
  message: MessageItem;
  isLastMessage: boolean;
};

function ChatSingleUserMessage({ message, isLastMessage }: Props) {
  const shouldShowResendButton = useChatStore((state) => {
    if (message.id === INITIAL_MESSAGE_ID) {
      return state.initialQuestionError === message.content;
    }

    return isLastMessage && !state.loading.newMessage;
  });
  const addUserMessage = useChatStore((state) => state.addUserMessage);
  const { user } = useAnonymousAuth();
  const t = useTranslations('chat.userMessage');
  const isGeneral = useCurrentContext({ optional: true })?.type === 'general';
  const parties = useContextParties();
  const focus =
    isGeneral && message.focus_party_ids?.length
      ? focusLabel(message.focus_party_ids, parties)
      : null;

  const handleResendMessage = () => {
    if (!user) {
      toast.error(t('reloadToResend'));
      return;
    }

    addUserMessage(user.uid, message.content ?? '');
  };

  return (
    <article className="flex flex-col items-end justify-end gap-1">
      <div className="w-fit max-w-[90%] rounded-[20px] bg-muted px-4 py-2 text-foreground">
        {message.content ?? ''}
      </div>
      {focus && (
        <p className="px-2 text-xs text-muted-foreground">
          {t('focus', { parties: focus })}
        </p>
      )}
      {shouldShowResendButton && (
        <Button
          onClick={handleResendMessage}
          className="h-6 gap-1 p-0 px-2 text-xs text-red-500 hover:bg-red-500/10 hover:text-red-400"
          variant="ghost"
        >
          <RotateCcwIcon className="!size-3" />
          {t('resend')}
        </Button>
      )}
    </article>
  );
}

export default ChatSingleUserMessage;
