'use client';

import { useAnonymousAuth } from '@/components/anonymous-auth';
import LoginDialog from '@/components/auth/login-dialog';
import {
  FLY_LANDED_EVENT,
  FLY_TARGET_ATTRIBUTE,
} from '@/components/daily/stimmts-fly-in';
import DeleteOpinionsDialog from '@/components/delete-opinions-dialog';
import FeedbackDialog from '@/components/feedback-dialog';
import { AiInfoDialog } from '@/components/legal/ai-disclaimer';
import { useCurrentContext } from '@/components/providers/context-provider';
import { usePushPrompt } from '@/components/push/push-prompt-provider';
import { useInstallGuide } from '@/components/pwa/use-install-guide';
import { markWeeklySignupOpened } from '@/lib/daily/weekly-signup';
import { claimButtonHint } from '@/lib/stimmts/menu-hint';
import { usePlayedToday } from '@/lib/stimmts/use-todays-result';
import { type UserDetails, cn } from '@/lib/utils';
import * as Dialog from '@radix-ui/react-dialog';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import MobileNavbarItems from './mobile-navbar-items';

// With its drawings, and needed only on a tap: kept out of every page's load.
const InstallGuideDialog = dynamic(
  () =>
    import('@/components/pwa/install-guide-dialog').then(
      (module) => module.InstallGuideDialog,
    ),
  { ssr: false },
);

type Props = {
  userDetails?: UserDetails;
  /** Shows the menu at every width, for pages without a desktop navbar. */
  alwaysVisible?: boolean;
  /** The server's reading of the Stimmt’s? switch, where the page has one. */
  stimmtsServerEnabled?: boolean;
};

const HINT_MS = 4000;
const HINT_FADE_MS = 300;

type Hint = 'shown' | 'fading' | null;

/** Storage can throw when site data is blocked: then nothing is taught. */
function browserLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * After the result card has flown into the menu button: a pulse, and, once
 * per device, the message that says where Stimmt’s? lives now.
 */
function useLanding(reduceMotion: boolean): { pulse: boolean; hint: Hint } {
  const [pulse, setPulse] = useState(false);
  const [hint, setHint] = useState<Hint>(null);

  useEffect(() => {
    const onLanded = () => {
      if (!claimButtonHint(browserLocalStorage())) {
        return;
      }
      setPulse(!reduceMotion);
      setHint('shown');
    };
    window.addEventListener(FLY_LANDED_EVENT, onLanded);
    return () => window.removeEventListener(FLY_LANDED_EVENT, onLanded);
  }, [reduceMotion]);

  useEffect(() => {
    if (hint === null) {
      return;
    }
    const timer = setTimeout(
      () => setHint(hint === 'shown' ? 'fading' : null),
      hint === 'shown' ? HINT_MS : HINT_FADE_MS,
    );
    return () => clearTimeout(timer);
  }, [hint]);

  return { pulse, hint };
}

function MobileNavbar({
  userDetails,
  alwaysVisible = false,
  stimmtsServerEnabled,
}: Props) {
  const t = useTranslations('nav');
  const [isOpen, setIsOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isDeleteOpinionsOpen, setIsDeleteOpinionsOpen] = useState(false);
  const [isWeeklySignupOpen, setIsWeeklySignupOpen] = useState(false);
  const [isAiInfoOpen, setIsAiInfoOpen] = useState(false);
  const { user } = useAnonymousAuth();
  const push = usePushPrompt();
  const installGuide = useInstallGuide();
  // An election's pages answer from party programmes, the feed from sittings.
  const context = useCurrentContext({ optional: true });
  const reduceMotion = useReducedMotion() ?? false;
  const { pulse, hint } = useLanding(reduceMotion);
  // Keeps the presence mark current on every page that has this menu.
  usePlayedToday();

  const handleClose = () => {
    setIsOpen(false);
  };

  const handleFeedback = () => {
    setIsOpen(false);
    setIsFeedbackOpen(true);
  };

  const handleInstall = () => {
    setIsOpen(false);
    installGuide.openGuide('menu');
  };

  const handleAiInfo = () => {
    setIsOpen(false);
    setIsAiInfoOpen(true);
  };

  const handleWeeklySignup = () => {
    // Clears the "new" dot the header button shows in the installed app.
    markWeeklySignupOpened();
    setIsOpen(false);
    setIsWeeklySignupOpen(true);
  };

  const handleNotifications = () => {
    setIsOpen(false);
    push.openSettings();
  };

  const handleDeleteOpinions = () => {
    setIsOpen(false);
    setIsDeleteOpinionsOpen(true);
  };

  const hiddenOnDesktop = !alwaysVisible && 'md:hidden';

  return (
    <>
      <Dialog.Root open={isOpen} onOpenChange={setIsOpen}>
        <span className={cn('relative shrink-0', hiddenOnDesktop)}>
          <Dialog.Trigger asChild>
            <button
              {...{ [FLY_TARGET_ATTRIBUTE]: '' }}
              className={cn(
                'group relative flex size-10 shrink-0 flex-col items-end justify-center gap-1 rounded-md p-2.5 transition-colors hover:bg-muted',
                hiddenOnDesktop,
              )}
              type="button"
              aria-label={t('openMenu')}
            >
              <div className="h-[2px] w-4 rounded-full bg-foreground transition-all duration-300 group-data-[state=open]:translate-y-[3px] group-data-[state=open]:rotate-45" />
              <div className="h-[2px] w-5 rounded-full bg-foreground transition-all duration-300 group-data-[state=open]:w-4 group-data-[state=open]:-translate-y-[3px] group-data-[state=open]:-rotate-45" />
              {pulse && <span aria-hidden className="stimmts-icon-pulse" />}
            </button>
          </Dialog.Trigger>

          {/* Always in the page, so screen readers announce what is put in. It
          hangs under the button, which sits at the header's right edge, so
          it is aligned to that edge to stay on screen. */}
          <span
            role="status"
            className={cn(
              'pointer-events-none absolute right-0 top-full z-40 flex flex-col items-end transition-opacity motion-reduce:transition-none',
              hint === 'fading' ? 'opacity-0' : 'opacity-100',
            )}
            style={{ transitionDuration: `${HINT_FADE_MS}ms` }}
          >
            {hint && (
              <>
                <span
                  aria-hidden
                  className="mr-[13px] size-0 border-x-[7px] border-b-[7px] border-x-transparent border-b-[var(--daily-ink)]"
                />
                <span className="whitespace-nowrap rounded-lg bg-[var(--daily-ink)] px-2.5 py-[7px] text-[13px] font-semibold text-[var(--daily-canvas)]">
                  {t('stimmtsHint')}
                </span>
              </>
            )}
          </span>
        </span>

        <Dialog.Portal>
          <Dialog.Overlay
            className={cn(
              'fixed inset-0 top-[var(--header-height)] z-50 bg-background/80',
              hiddenOnDesktop,
            )}
          />

          <Dialog.Content
            className={cn(
              'fixed inset-x-0 bottom-0 top-[calc(var(--header-height)-1px)] z-50 flex flex-col items-center overflow-y-auto bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
              hiddenOnDesktop,
            )}
          >
            <VisuallyHidden>
              <Dialog.Title>{t('menuTitle')}</Dialog.Title>
              <Dialog.Description>{t('menuDescription')}</Dialog.Description>
            </VisuallyHidden>

            <MobileNavbarItems
              userDetails={userDetails}
              mobileClose={handleClose}
              onFeedback={handleFeedback}
              onInstall={handleInstall}
              onAiInfo={handleAiInfo}
              onWeeklySignup={
                user && !user.isAnonymous ? undefined : handleWeeklySignup
              }
              onNotifications={push.available ? handleNotifications : undefined}
              onDeleteOpinions={
                user?.feed_opinion_consent ? handleDeleteOpinions : undefined
              }
              stimmtsServerEnabled={stimmtsServerEnabled}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Outside the menu, whose content unmounts when it closes. */}
      <FeedbackDialog open={isFeedbackOpen} onOpenChange={setIsFeedbackOpen} />
      <InstallGuideDialog
        open={installGuide.open}
        onOpenChange={installGuide.setOpen}
      />
      <AiInfoDialog
        open={isAiInfoOpen}
        onOpenChange={setIsAiInfoOpen}
        variant={context ? 'chat' : 'feed'}
      />
      <LoginDialog
        open={isWeeklySignupOpen}
        onOpenChange={setIsWeeklySignupOpen}
        purpose="briefings"
      />
      <DeleteOpinionsDialog
        open={isDeleteOpinionsOpen}
        onOpenChange={setIsDeleteOpinionsOpen}
      />
    </>
  );
}

export default MobileNavbar;
