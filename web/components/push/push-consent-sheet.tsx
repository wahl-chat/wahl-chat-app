'use client';

import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/chat/responsive-drawer-dialog';
import { FOCUS_RING } from '@/components/daily/card-styles';
import { StimmtsMark } from '@/components/stimmts/stimmts-logo';
import type { Locale } from '@/i18n/locales';
import { Link } from '@/i18n/navigation';
import { DAILY_THEME_CLASSES } from '@/lib/daily/fonts';
import type { SheetMode } from '@/lib/push/analytics';
import {
  type EnableOutcome,
  enablePush,
  notificationPermission,
  savePushTopics,
} from '@/lib/push/client';
import { PUSH_TOPICS, type PushTopic } from '@/lib/push/topics';
import { cn } from '@/lib/utils';
import { FlameIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';

/** What the sheet ended with, for the caller's analytics. */
export type SheetResult =
  | { answer: 'allowed'; topics: PushTopic[] }
  | { answer: 'denied' | 'later' | 'failed'; topics: PushTopic[] };

/** The switches each offer starts with. */
function initialTopics(
  mode: SheetMode | 'install',
  current: readonly PushTopic[],
): PushTopic[] {
  // A device that gets nothing yet sees settings as an offer: everything on,
  // as on the first launch, rather than a button that does nothing.
  if (mode === 'settings' && current.length > 0) return [...current];
  if (mode === 'stimmts') {
    return current.includes('stimmts') ? [...current] : [...current, 'stimmts'];
  }
  return [...PUSH_TOPICS];
}

const TOPIC_ICONS: Record<PushTopic, ReactNode> = {
  stimmts: (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-[#0A0A0B]">
      <StimmtsMark className="h-3.5" />
    </span>
  ),
  hot_topic: (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FDECEC] dark:bg-[#3A1D1D]">
      <FlameIcon
        aria-hidden
        className="size-[18px] fill-[#E53935] text-[#E53935]"
      />
    </span>
  ),
};

/**
 * Our ask before the browser's. The system dialog can be answered only once
 * (a „Nicht erlauben" is undone only in the system settings), so it is never
 * shown cold: first this sheet says what we would send, and only its button
 * opens the system dialog.
 *
 * - `welcome`: the installed app's first launch, both topics on.
 * - `stimmts`: after the first finished game, the reminder on.
 * - `settings`: from the menu, the device's current choice.
 * - `install`: an iPhone in Safari, which has no push outside the app: the
 *   reminder needs the app first.
 */
export function PushConsentSheet({
  mode,
  current,
  onDone,
  onInstall,
}: {
  /** Null keeps the sheet closed. */
  mode: SheetMode | 'install' | null;
  current: readonly PushTopic[];
  onDone: (result: SheetResult) => void;
  onInstall: () => void;
}) {
  const t = useTranslations('push.sheet');
  const tInstall = useTranslations('push.installForReminder');
  const locale = useLocale() as Locale;
  const [topics, setTopics] = useState<PushTopic[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  // Read when an offer opens: the permission lives in the browser only.
  const [granted, setGranted] = useState(false);
  // ResponsiveDialog mounts a Drawer and a Dialog on the same handler, so a
  // close can still arrive after a button; the first answer wins.
  const finished = useRef(false);
  // Read when an offer opens, not followed: the daily token refresh can
  // rewrite the stored choice while the sheet is open, and must not undo
  // the switches the reader is flipping.
  const currentRef = useRef(current);
  currentRef.current = current;

  useEffect(() => {
    if (mode === null) return;
    finished.current = false;
    setTopics(initialTopics(mode, currentRef.current));
    setBusy(false);
    setFailed(false);
    setBlocked(notificationPermission() === 'denied');
    setGranted(notificationPermission() === 'granted');
  }, [mode]);

  const finish = (result: SheetResult) => {
    if (finished.current) return;
    finished.current = true;
    onDone(result);
  };

  const toggle = (topic: PushTopic) =>
    setTopics((on) =>
      on.includes(topic) ? on.filter((t) => t !== topic) : [...on, topic],
    );

  const subscribed = current.length > 0;
  const nothingChosen = topics.length === 0;

  const allow = () => {
    // Called first and synchronously: iOS opens the system dialog only
    // within the tap.
    const pending: Promise<EnableOutcome | boolean> =
      nothingChosen || granted
        ? savePushTopics(topics, locale)
        : enablePush(topics, locale);
    setBusy(true);
    setFailed(false);
    void pending.then((outcome) => {
      setBusy(false);
      if (outcome === true || outcome === 'subscribed') {
        finish({ answer: 'allowed', topics });
      } else if (outcome === 'denied') {
        setBlocked(true);
      } else if (outcome === 'dismissed') {
        finish({ answer: 'later', topics: [] });
      } else {
        setFailed(true);
      }
    });
  };

  const primaryLabel =
    mode === 'settings' && (granted || subscribed)
      ? nothingChosen
        ? t('turnOff')
        : t('save')
      : t('allow');

  const title =
    mode === 'install' ? t('stimmts.title') : mode ? t(`${mode}.title`) : '';
  const description =
    mode === 'install'
      ? tInstall('text')
      : mode
        ? t(`${mode}.description`)
        : '';

  return (
    <ResponsiveDialog
      open={mode !== null}
      onOpenChange={(isOpen) =>
        !isOpen && finish({ answer: blocked ? 'denied' : 'later', topics: [] })
      }
    >
      <ResponsiveDialogContent
        className={cn(
          DAILY_THEME_CLASSES,
          'border-[var(--daily-border)] bg-[var(--daily-canvas)] text-[var(--daily-ink)] md:max-w-md',
        )}
      >
        <ResponsiveDialogHeader className="text-left">
          <ResponsiveDialogTitle className="text-[22px] font-extrabold tracking-[-0.01em]">
            {title}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription className="text-[15px] leading-snug text-[var(--daily-muted)]">
            {description}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <div className="flex flex-col gap-3 px-4 pb-4 md:px-0 md:pb-0">
          {mode !== 'install' && (
            <ul className="flex flex-col border-t border-[var(--daily-surface)]">
              {PUSH_TOPICS.map((topic) => (
                <TopicRow
                  key={topic}
                  topic={topic}
                  on={topics.includes(topic)}
                  disabled={busy || blocked}
                  onToggle={() => toggle(topic)}
                />
              ))}
            </ul>
          )}

          {blocked && mode !== 'install' && (
            <p className="rounded-[10px] bg-[var(--daily-surface)] px-3 py-2 text-[13px] leading-snug">
              {t('denied')}
            </p>
          )}
          {failed && (
            <p role="alert" className="text-[13px] text-[#C2414B]">
              {t('failed')}
            </p>
          )}

          {mode === 'install' ? (
            <button
              type="button"
              onClick={() => {
                finish({ answer: 'later', topics: [] });
                onInstall();
              }}
              className={PRIMARY}
            >
              {tInstall('button')}
            </button>
          ) : (
            !blocked && (
              <button
                type="button"
                onClick={allow}
                disabled={busy || (nothingChosen && !subscribed)}
                className={PRIMARY}
              >
                {primaryLabel}
              </button>
            )
          )}
          {mode !== 'settings' && (
            <button
              type="button"
              onClick={() => finish({ answer: 'later', topics: [] })}
              className={cn(
                FOCUS_RING,
                'h-10 rounded-xl text-[15px] font-semibold text-[var(--daily-muted)]',
              )}
            >
              {t('later')}
            </button>
          )}
          {mode !== 'install' && (
            <p className="text-center text-xs text-[var(--daily-muted)]">
              {t.rich('footer', {
                link: (chunks) => (
                  <Link
                    href="/datenschutz#mPush"
                    target="_blank"
                    className="underline underline-offset-2"
                  >
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          )}
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

const PRIMARY = cn(
  FOCUS_RING,
  'h-[50px] rounded-[14px] bg-[var(--daily-ink)] text-base font-bold text-[var(--daily-canvas)] disabled:opacity-50',
);

function TopicRow({
  topic,
  on,
  disabled,
  onToggle,
}: {
  topic: PushTopic;
  on: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('push.sheet.topics');
  const labelId = `push-topic-${topic}`;
  return (
    <li className="flex items-center gap-3 border-b border-[var(--daily-surface)] py-3">
      {TOPIC_ICONS[topic]}
      <div className="min-w-0 flex-1">
        <div id={labelId} className="text-[15px] font-bold">
          {t(`${topic}.name`)}
        </div>
        <div className="text-[13px] leading-snug text-[var(--daily-muted)]">
          {t(`${topic}.hint`)}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={onToggle}
        className={cn(
          FOCUS_RING,
          'relative h-[26px] w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 motion-reduce:transition-none',
          on ? 'bg-[var(--daily-ink)]' : 'bg-[var(--daily-border)]',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'absolute top-[3px] size-5 rounded-full bg-[var(--daily-canvas)] shadow-sm transition-[left] motion-reduce:transition-none',
            on ? 'left-[21px]' : 'left-[3px]',
          )}
        />
      </button>
    </li>
  );
}
