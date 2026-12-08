'use client';

import { useStudyRunning } from '@/components/providers/study-status-provider';
import { InstallGuideDialog } from '@/components/pwa/install-guide-dialog';
import type { Locale } from '@/i18n/locales';
import { browserStorage, claimOnce } from '@/lib/browser-storage';
import {
  type SheetMode,
  trackInstallNudge,
  trackPromptAnswer,
  trackPromptShown,
  trackPushOpened,
} from '@/lib/push/analytics';
import {
  type PushSupport,
  listenForForegroundPush,
  notificationPermission,
  pushConfigured,
  pushSupport,
  refreshPush,
  serverSubscribedTopics,
  subscribeToTopics,
  subscribedTopics,
} from '@/lib/push/client';
import { type PromptTrigger, promptDecision } from '@/lib/push/eligibility';
import type { ForegroundPush } from '@/lib/push/foreground';
import { OPENED_PARAM, openedKind } from '@/lib/push/messages';
import { displayMode } from '@/lib/pwa/display-mode';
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
  useSyncExternalStore,
} from 'react';
import { toast } from 'sonner';
import { PushConsentSheet, type SheetResult } from './push-consent-sheet';

type PushPrompt = {
  /** Push can be set up on this device; the menu entry shows only then. */
  available: boolean;
  openSettings: () => void;
  /** After a finished Stimmt's? game: offers the daily reminder, once. */
  offerStimmtsReminder: () => void;
};

const NOOP: PushPrompt = {
  available: false,
  openSettings: () => {},
  offerStimmtsReminder: () => {},
};

const PushPromptContext = createContext<PushPrompt>(NOOP);

export function usePushPrompt(): PushPrompt {
  return useContext(PushPromptContext);
}

// Lets the page settle first: a sheet sliding up while the app is still
// drawing reads as part of the loading, not as a question.
const WELCOME_DELAY_MS = 1500;
// Leaves the result screen its moment before the ask covers it.
const STIMMTS_DELAY_MS = 2500;
// While another dialog is open, wait for it rather than stacking on top.
const BUSY_RETRY_MS = 2000;
const BUSY_RETRIES = 30;

function askedKey(trigger: PromptTrigger) {
  return `push:asked:${trigger}`;
}

/** Without storage nothing can be remembered, so the device counts as asked:
 * an offer on every launch would be worse than none. */
function wasAsked(trigger: PromptTrigger): boolean {
  const storage = browserStorage();
  try {
    return storage === null || storage.getItem(askedKey(trigger)) !== null;
  } catch {
    return true;
  }
}

function dialogOpen(): boolean {
  return document.querySelector('[role="dialog"][data-state="open"]') !== null;
}

/** Counts a visit that came from a tap on a push, and takes the marker out
 * of the address so a reload or a share does not count again. */
function useOpenedFromPush() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const kind = openedKind(url.searchParams.get(OPENED_PARAM));
    if (!kind) return;
    trackPushOpened(kind);
    url.searchParams.delete(OPENED_PARAM);
    window.history.replaceState(window.history.state, '', url.toString());
  }, []);
}

// Long enough to read a headline; the Toaster's default is for confirmations.
const FOREGROUND_TOAST_MS = 10_000;

/** Shows a push that arrives while the page is in view as a toast: the
 * system would not show it then. A tap opens it as the notification would. */
function useForegroundPush(subscribed: boolean) {
  const t = useTranslations('push.notification');
  useEffect(() => {
    if (!subscribed || !pushConfigured()) return;
    const show = (push: ForegroundPush) => {
      // Every open window gets the push; only the one in view shows it.
      if (document.visibilityState !== 'visible') return;
      toast(push.title, {
        // One per kind, as the notification's tag: a newer push replaces it.
        id: `push-${push.kind}`,
        description: push.body,
        duration: FOREGROUND_TOAST_MS,
        action: {
          label:
            push.kind === 'stimmts' ? t('stimmts.play') : t('hotTopic.read'),
          // A full load: the page counts `via` and the feed reads `item`
          // only when it loads.
          onClick: () => window.location.assign(push.url),
        },
      });
    };
    let stop: (() => void) | null = null;
    let cancelled = false;
    void listenForForegroundPush(show)
      .then((unsubscribe) => {
        if (cancelled) unsubscribe();
        else stop = unsubscribe;
      })
      .catch((error) => console.error('Failed to listen for pushes', error));
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [subscribed, t]);
}

/**
 * Holds the push sheet for the whole app and decides when it is offered:
 * on the installed app's first launch, and after the first finished
 * Stimmt's? game. The rules are in lib/push/eligibility.ts.
 */
export function PushPromptProvider({
  enabled,
  children,
}: {
  /** Off in embedded deployments, which have no menu to undo a choice in. */
  enabled: boolean;
  children: ReactNode;
}) {
  if (!enabled) {
    return children;
  }
  return <ActivePushPrompt>{children}</ActivePushPrompt>;
}

function ActivePushPrompt({ children }: { children: ReactNode }) {
  const locale = useLocale() as Locale;
  const studyRunning = useStudyRunning();
  const topics = useSyncExternalStore(
    subscribeToTopics,
    subscribedTopics,
    serverSubscribedTopics,
  );
  const [support, setSupport] = useState<PushSupport>('unsupported');
  const [mode, setMode] = useState<SheetMode | 'install' | null>(null);
  const [installOpen, setInstallOpen] = useState(false);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  useOpenedFromPush();
  useForegroundPush(topics.length > 0);

  useEffect(() => {
    setSupport(pushSupport());
    if (pushConfigured()) {
      void refreshPush(locale);
    }
  }, [locale]);

  /** Shows `next` once nothing else is open, after `delay`. */
  const showWhenFree = useCallback(
    (next: SheetMode | 'install', delay: number, onShown?: () => void) => {
      if (pending.current) clearTimeout(pending.current);
      let tries = 0;
      const attempt = () => {
        if (dialogOpen()) {
          // Gives up rather than stack on a dialog that stays open; the
          // offer is not marked as made, so it comes again next time.
          pending.current =
            tries++ < BUSY_RETRIES ? setTimeout(attempt, BUSY_RETRY_MS) : null;
          return;
        }
        pending.current = null;
        onShown?.();
        setMode(next);
        if (next === 'install') {
          trackInstallNudge('shown');
        } else {
          trackPromptShown(next);
        }
      };
      pending.current = setTimeout(attempt, delay);
    },
    [],
  );

  useEffect(
    () => () => {
      if (pending.current) clearTimeout(pending.current);
    },
    [],
  );

  const decide = useCallback(
    (trigger: PromptTrigger) =>
      promptDecision({
        trigger,
        configured: pushConfigured(),
        support: pushSupport(),
        permission:
          pushSupport() === 'supported' ? notificationPermission() : 'default',
        standalone: displayMode() === 'standalone',
        asked: wasAsked(trigger),
        topics: subscribedTopics(),
        // Unknown counts as running: the study's rule must not be broken by
        // a slow snapshot.
        studyRunning: studyRunning !== false,
      }),
    [studyRunning],
  );

  // The installed app's first launch.
  useEffect(() => {
    if (studyRunning === undefined) return;
    if (decide('welcome') === 'sheet') {
      showWhenFree('welcome', WELCOME_DELAY_MS, () =>
        claimOnce(browserStorage(), askedKey('welcome')),
      );
    }
  }, [studyRunning, decide, showWhenFree]);

  const offerStimmtsReminder = useCallback(() => {
    const decision = decide('stimmts');
    if (decision === 'none') return;
    showWhenFree(
      decision === 'sheet' ? 'stimmts' : 'install',
      STIMMTS_DELAY_MS,
      () => claimOnce(browserStorage(), askedKey('stimmts')),
    );
  }, [decide, showWhenFree]);

  const openSettings = useCallback(() => {
    // The menu is closing; its dialog is still in the page for a moment.
    showWhenFree('settings', 0);
  }, [showWhenFree]);

  const onDone = useCallback(
    (result: SheetResult) => {
      if (mode && mode !== 'install') {
        trackPromptAnswer(mode, result.answer, result.topics);
      }
      setMode(null);
    },
    [mode],
  );

  const onInstall = useCallback(() => {
    trackInstallNudge('opened');
    setInstallOpen(true);
  }, []);

  const value = useMemo<PushPrompt>(
    () => ({
      available: pushConfigured() && support === 'supported',
      openSettings,
      offerStimmtsReminder,
    }),
    [support, openSettings, offerStimmtsReminder],
  );

  return (
    <PushPromptContext.Provider value={value}>
      {children}
      <PushConsentSheet
        mode={mode}
        current={topics}
        onDone={onDone}
        onInstall={onInstall}
      />
      <InstallGuideDialog open={installOpen} onOpenChange={setInstallOpen} />
    </PushPromptContext.Provider>
  );
}
