import LoginButton from '@/components/auth/login-button';
import UserAvatar from '@/components/auth/user-avatar';
import { LocaleSwitcher } from '@/components/locale/locale-switcher';
import MobileNavbar from '@/components/navbar/mobile-navbar';
import { InstallAppButton } from '@/components/pwa/install-app-button';
import { Link } from '@/i18n/navigation';
import { HEADER_ASK_SLOT } from '@/lib/daily/chat-handoff';
import { IS_EMBEDDED, cn } from '@/lib/utils';
import { useLocale, useTranslations } from 'next-intl';
import Image from 'next/image';
import { FOCUS_RING } from './card-styles';
import WeeklySignupButton from './weekly-signup-button';

/**
 * The site header on the feed's column width, so the logo and the login
 * button line up with the cards: the Hallo Politik wordmark in the page's
 * language. Both inks are rendered and CSS shows the one for the colour mode;
 * the wordmarks stay lazy, so the hidden one is never fetched. The language
 * switcher sits beside it. "Installier die App" opens the install guide; in
 * the installed app, where it has nothing to do, "Meine Woche" (the weekly
 * digest sign-up, otherwise in the menu) takes its place. Stimmt's? sits in
 * the menu while the game is switched on (`stimmtsEnabled`, the server's
 * reading of the switch), with the rest
 * (Chat, Anleitung, Spenden, Feedback, theme). The menu is shown at every
 * width, since the feed's column reads as the phone layout.
 */
function DailyHeader({ stimmtsEnabled }: { stimmtsEnabled: boolean }) {
  const locale = useLocale();
  const t = useTranslations('nav');
  const wordmark = `/images/hallo-politik/hallo-politik_${locale}`;
  const wordmarkClass = 'h-10 w-auto max-[380px]:h-9 sm:h-12';

  return (
    <header className="daily-header sticky top-0 z-30 h-header border-b border-[var(--daily-border)] bg-[var(--daily-canvas)]">
      <div className="mx-auto flex size-full max-w-screen-sm items-center justify-between gap-2 px-4 sm:gap-4">
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <Link
            href="/"
            aria-label={t('feedBrand')}
            className={cn(FOCUS_RING, 'flex items-center rounded-md')}
          >
            <Image
              src={`${wordmark}_light.svg`}
              alt=""
              width={531}
              height={269}
              unoptimized
              className={cn(wordmarkClass, 'dark:hidden')}
            />
            <Image
              src={`${wordmark}_dark.svg`}
              alt=""
              width={531}
              height={269}
              unoptimized
              className={cn(wordmarkClass, 'hidden dark:block')}
            />
          </Link>
          {/* Beside the brand rather than in the menu: the feed is published
              in more than one language, and readers should see that at a
              glance. Lowered onto the POLITIK line, whose middle sits a fifth
              of the wordmark's height below the wordmark's middle. */}
          {!IS_EMBEDDED && (
            <LocaleSwitcher
              align="start"
              chevron="leading"
              className="translate-y-2 gap-1 border-0 px-1.5 text-[var(--daily-ink)] hover:text-[var(--daily-ink)] max-[380px]:translate-y-[7px] sm:translate-y-[9.5px]"
            />
          )}
        </div>

        <div
          id={HEADER_ASK_SLOT}
          className="hidden min-w-0 flex-1 justify-center md:flex"
        />

        {!IS_EMBEDDED && (
          <nav className="flex items-center gap-1 sm:gap-2">
            <InstallAppButton />
            {/* The root layout seeds the auth state from the session, so a
                signed-in reader gets the avatar on first paint. Display
                mode is known in CSS before hydration, so neither button
                flashes in the wrong place. */}
            <LoginButton
              purpose="briefings"
              noUserChildren={
                <WeeklySignupButton className="hidden [@media(display-mode:standalone)]:flex" />
              }
              userChildren={<UserAvatar />}
            />
            <MobileNavbar
              alwaysVisible
              stimmtsServerEnabled={stimmtsEnabled}
              showLocaleSwitcher={false}
            />
          </nav>
        )}
      </div>
    </header>
  );
}

export default DailyHeader;
