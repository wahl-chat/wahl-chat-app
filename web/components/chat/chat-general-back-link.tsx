'use client';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { generalChatHref } from '@/lib/chat-history';
import { useChatHistory } from '@/lib/hooks/use-chat-history';
import { ArrowLeftIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

/** From an election chat back to the user's latest general chat. */
function ChatGeneralBackLink() {
  const t = useTranslations('generalChat.nav');
  const href = generalChatHref(useChatHistory());

  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-8 shrink-0 gap-1.5 px-2"
      asChild
    >
      <Link href={href} aria-label={t('generalChat')}>
        <ArrowLeftIcon aria-hidden />
        {/* Short on phones, where it shares a row with the election switcher. */}
        <span aria-hidden className="sm:hidden">
          {t('generalShort')}
        </span>
        <span aria-hidden className="hidden sm:inline">
          {t('generalChat')}
        </span>
      </Link>
    </Button>
  );
}

export default ChatGeneralBackLink;
