import ChatContextSelector from '@/components/chat/chat-context-selector';
import HowToDialog from '@/components/how-to-dialog';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Link } from '@/i18n/navigation';
import { DEFAULT_CONTEXT_ID, GENERAL_CONTEXT_ID } from '@/lib/constants';
import { IS_EMBEDDED } from '@/lib/utils';
import { HelpCircleIcon, NewspaperIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import ChatEmbedHeader from './chat-embed-header';
import ChatGeneralBackLink from './chat-general-back-link';
import ChatHeaderTitleDescription from './chat-header-title-description';
import ChatShareButton from './chat-share-button';
import CreateNewChatDropdownButton from './create-new-chat-dropdown-button';
import NewGeneralChatButton from './new-general-chat-button';

type Props = {
  contextId?: string;
};

async function ChatHeader({ contextId = DEFAULT_CONTEXT_ID }: Props) {
  if (IS_EMBEDDED) {
    return <ChatEmbedHeader />;
  }

  const t = await getTranslations('chat.header');
  // The general chat spans every context, so it has no context to switch.
  const isGeneral = contextId === GENERAL_CONTEXT_ID;

  return (
    <header className="relative z-10 flex min-h-chat-header w-full flex-col">
      <div className="flex h-chat-header w-full gap-1 border-b border-b-muted bg-background px-4">
        <div className="flex min-w-0 items-center gap-2 overflow-x-hidden">
          <Tooltip>
            <TooltipTrigger asChild>
              <SidebarTrigger />
            </TooltipTrigger>
            <TooltipContent>{t('openMenu')}</TooltipContent>
          </Tooltip>
          {/* The general chat's partyIds are its focus, shown above the input. */}
          <ChatHeaderTitleDescription showPartyPopover={!isGeneral} />
        </div>
        {!isGeneral && (
          <div className="hidden items-center gap-2 md:flex">
            <Separator orientation="vertical" />
            <ChatGeneralBackLink />
            <ChatContextSelector />
          </div>
        )}
        <div className="flex-1" />
        <div className="flex items-center gap-1">
          {/* The way back to the parliament feed the Chat link came from. */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 px-2"
            asChild
          >
            <Link href="/">
              <NewspaperIcon aria-hidden />
              News
            </Link>
          </Button>
          <HowToDialog>
            <Button variant="ghost" size="icon" className="size-8">
              <HelpCircleIcon />
            </Button>
          </HowToDialog>
          <ChatShareButton contextId={contextId} />
          {isGeneral ? (
            <NewGeneralChatButton />
          ) : (
            <CreateNewChatDropdownButton contextId={contextId} />
          )}
        </div>
      </div>
      {!isGeneral && (
        <div className="flex h-chat-header w-full items-center gap-2 border-b border-b-muted bg-background px-4 md:hidden">
          <ChatGeneralBackLink />
          <div className="min-w-0 overflow-hidden">
            <ChatContextSelector />
          </div>
        </div>
      )}
    </header>
  );
}

export default ChatHeader;
