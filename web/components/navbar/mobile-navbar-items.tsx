import LoginButton from '@/components/auth/login-button';
import UserAvatar from '@/components/auth/user-avatar';
import { ThemeModeToggle } from '@/components/chat/theme-mode-toggle';
import { LocaleSwitcher } from '@/components/locale/locale-switcher';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SITE_LINKS } from '@/lib/site-links';
import { type UserDetails, cn } from '@/lib/utils';
import {
  BellIcon,
  HeartHandshakeIcon,
  HelpCircleIcon,
  MailIcon,
  MessageCircleIcon,
  MessageSquareIcon,
  NewspaperIcon,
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

type Props = {
  userDetails?: UserDetails;
  mobileClose?: () => void;
  onFeedback: () => void;
  /** The weekly digest sign-up; left out for readers with an account. */
  onWeeklySignup?: () => void;
  /** Push settings; left out where this browser cannot get pushes. */
  onNotifications?: () => void;
  /** Shown only to readers who consented to storing their opinions. */
  onDeleteOpinions?: () => void;
  stimmtsServerEnabled?: boolean;
  /** Off where the header shows the language switcher itself. */
  showLocaleSwitcher?: boolean;
};

function MobileNavbarItems({
  userDetails,
  mobileClose,
  onFeedback,
  onWeeklySignup,
  onNotifications,
  onDeleteOpinions,
  stimmtsServerEnabled,
  showLocaleSwitcher = true,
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
    <nav className={cn('flex flex-col items-center justify-center gap-2')}>
      <NavbarItem details={news} mobileClose={mobileClose} />
      <StimmtsMenuEntry
        serverEnabled={stimmtsServerEnabled}
        mobileClose={mobileClose}
      />
      {onWeeklySignup && (
        <button
          type="button"
          onClick={onWeeklySignup}
          className="relative flex items-center gap-1.5 rounded-md p-2 text-sm text-primary/50 hover:text-primary/70"
        >
          <MailIcon className={ICON} aria-hidden />
          {tWeekly('button')}
        </button>
      )}
      {onNotifications && (
        <button
          type="button"
          onClick={onNotifications}
          className="relative flex items-center gap-1.5 rounded-md p-2 text-sm text-primary/50 hover:text-primary/70"
        >
          <BellIcon className={ICON} aria-hidden />
          {tPush('menu')}
        </button>
      )}
      {rest.map((tab) => (
        <NavbarItem key={tab.href} details={tab} mobileClose={mobileClose} />
      ))}
      <button
        type="button"
        onClick={onFeedback}
        className="relative flex items-center gap-1.5 rounded-md p-2 text-sm text-primary/50 hover:text-primary/70"
      >
        <MessageCircleIcon className={ICON} aria-hidden />
        {t('feedback')}
      </button>
      {onDeleteOpinions && (
        <button
          type="button"
          onClick={onDeleteOpinions}
          className="relative flex items-center gap-1.5 rounded-md p-2 text-sm text-primary/50 hover:text-primary/70"
        >
          <Trash2Icon className={ICON} aria-hidden />
          {t('deleteOpinions')}
        </button>
      )}

      <Separator orientation="horizontal" className="my-4 w-1/2" />
      <LoginButton
        userDetails={userDetails}
        noUserChildren={
          <Button variant="default" size="sm">
            {t('login')}
          </Button>
        }
        userChildren={<UserAvatar details={userDetails} />}
      />
      {/* The feed shows this menu on desktop too, where the toggle would
          otherwise align its dropdown to the start. */}
      <ThemeModeToggle align="center" />
      {/* Sized like the theme toggle above, so the two read as a pair. */}
      {showLocaleSwitcher && (
        <LocaleSwitcher
          align="center"
          chevron={false}
          className="size-8 justify-center border-0 px-0 hover:bg-muted"
        />
      )}
    </nav>
  );
}

export default MobileNavbarItems;
