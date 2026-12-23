import LoginButton from '@/components/auth/login-button';
import UserAvatar from '@/components/auth/user-avatar';
import { ThemeModeToggle } from '@/components/chat/theme-mode-toggle';
import { LanguageChoice } from '@/components/locale/language-choice';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SITE_LINKS } from '@/lib/site-links';
import { type UserDetails, cn } from '@/lib/utils';
import {
  BellIcon,
  DownloadIcon,
  HeartHandshakeIcon,
  HelpCircleIcon,
  type LucideIcon,
  MailIcon,
  MessageCircleIcon,
  MessageSquareIcon,
  NewspaperIcon,
  SparklesIcon,
  Trash2Icon,
  UsersRoundIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { NavbarItemDetails } from './navbar-item';
import NavbarItem from './navbar-item';
import StimmtsMenuEntry from './stimmts-menu-entry';

// Each entry with the icon its function has elsewhere on the site (chat
// header, chat sidebar, support card), so the menu reads like Stimmt's?
// entry beside them.
const ICON = 'size-4 shrink-0';

/** A menu entry that opens something here instead of a page. */
function MenuAction({
  icon: Icon,
  label,
  onClick,
  className,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative flex items-center gap-1.5 rounded-md p-2 text-sm text-primary/50 hover:text-primary/70',
        className,
      )}
    >
      <Icon className={ICON} aria-hidden />
      {label}
    </button>
  );
}

type Props = {
  userDetails?: UserDetails;
  mobileClose?: () => void;
  onFeedback: () => void;
  /** The install guide; its entry is hidden in the installed app. */
  onInstall: () => void;
  onAiInfo: () => void;
  /** The weekly digest sign-up; left out for readers with an account. */
  onWeeklySignup?: () => void;
  /** Push settings; left out where this browser cannot get pushes. */
  onNotifications?: () => void;
  /** Shown only to readers who consented to storing their opinions. */
  onDeleteOpinions?: () => void;
  stimmtsServerEnabled?: boolean;
};

function MobileNavbarItems({
  userDetails,
  mobileClose,
  onFeedback,
  onInstall,
  onAiInfo,
  onWeeklySignup,
  onNotifications,
  onDeleteOpinions,
  stimmtsServerEnabled,
}: Props) {
  const t = useTranslations('nav');
  const tWeekly = useTranslations('feed.weekly');
  const tPush = useTranslations('push');
  const [news, ...rest] = [
    // The start page is the parliament feed, wahl.chat's News.
    {
      label: t('news'),
      href: '/',
      icon: <NewspaperIcon className={ICON} />,
    },
    {
      label: t('howTo'),
      href: '/how-to',
      icon: <HelpCircleIcon className={ICON} />,
    },
    {
      label: t(SITE_LINKS.chat.label),
      href: SITE_LINKS.chat.href,
      icon: <MessageSquareIcon className={ICON} />,
    },
    // {
    //   label: 'Wahl Swiper',
    //   href: '/swiper',
    //   highlight: true,
    //   icon: <SparklesIcon className="size-3" />,
    // },
    {
      label: t('supportUs'),
      href: '/donate',
      icon: <HeartHandshakeIcon className={ICON} />,
    },
    {
      label: t('aboutUs'),
      href: '/about-us',
      icon: <UsersRoundIcon className={ICON} />,
    },
  ] satisfies NavbarItemDetails[];

  return (
    <nav
      className={cn(
        // Auto margins centre it and, unlike justify-center, let a menu taller
        // than the screen scroll from its first entry.
        'my-auto flex flex-col items-center gap-2 py-4',
      )}
    >
      {/* First, so a reader who cannot read the rest finds it. */}
      <LanguageChoice className="mb-2 justify-center" />
      <NavbarItem details={news} mobileClose={mobileClose} />
      <StimmtsMenuEntry
        serverEnabled={stimmtsServerEnabled}
        mobileClose={mobileClose}
      />
      <MenuAction
        icon={DownloadIcon}
        label={t('installApp')}
        onClick={onInstall}
        className="pwa-browser-only"
      />
      {onWeeklySignup && (
        <MenuAction
          icon={MailIcon}
          label={tWeekly('button')}
          onClick={onWeeklySignup}
        />
      )}
      {onNotifications && (
        <MenuAction
          icon={BellIcon}
          label={tPush('menu')}
          onClick={onNotifications}
        />
      )}
      {rest.map((tab) => (
        <NavbarItem key={tab.href} details={tab} mobileClose={mobileClose} />
      ))}
      <MenuAction
        icon={MessageCircleIcon}
        label={t('feedback')}
        onClick={onFeedback}
      />
      <MenuAction icon={SparklesIcon} label={t('aiInfo')} onClick={onAiInfo} />
      {onDeleteOpinions && (
        <MenuAction
          icon={Trash2Icon}
          label={t('deleteOpinions')}
          onClick={onDeleteOpinions}
        />
      )}

      <Separator orientation="horizontal" className="my-2 w-1/2" />
      <LoginButton
        userDetails={userDetails}
        noUserChildren={
          <Button variant="default" size="sm">
            {t('login')}
          </Button>
        }
        userChildren={
          <span className="flex items-center gap-2 text-sm font-medium">
            <UserAvatar details={userDetails} />
            {t('account')}
          </span>
        }
      />
      {/* The feed shows this menu on desktop too, where the toggle would
          otherwise align its dropdown to the start. */}
      <ThemeModeToggle align="center" />
    </nav>
  );
}

export default MobileNavbarItems;
