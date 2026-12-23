'use client';

import Logo from '@/components/chat/logo';
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/chat/responsive-drawer-dialog';
import { SHEET_SURFACE } from '@/components/daily/card-styles';
import { useInstallState } from '@/components/pwa/pwa-install-provider';
import { DAILY_THEME_CLASSES } from '@/lib/daily/fonts';
import {
  trackInstallPrompted,
  trackInstallResult,
  trackSelectionChanged,
} from '@/lib/pwa/analytics';
import { detectCurrentPlatform } from '@/lib/pwa/detect';
import { type Selection, getGuide, normalizeSelection } from '@/lib/pwa/guides';
import { installQrSrc } from '@/lib/pwa/install-link';
import { install } from '@/lib/pwa/install-store';
import { cn } from '@/lib/utils';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import {
  DetectedToggle,
  GuideBody,
  PILL_BUTTON,
  SelectionPickers,
} from './install-guide-parts';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type Field = 'device' | 'browser' | 'iosVersion';

function sameSelection(a: Selection, b: Selection) {
  return (
    a.device === b.device &&
    a.browser === b.browser &&
    a.iosVersion === b.iosVersion
  );
}

/**
 * How to install wahl.chat. On a computer it leads with the phone, where the
 * app is used day to day, and offers this computer second.
 *
 * The steps for this device: the card names what it detected; a tap on
 * that line opens the pickers to correct it. Where the browser can install
 * from a click, a one-tap button comes before the steps.
 */
export function InstallGuideDialog({ open, onOpenChange }: Props) {
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent
        className={cn(
          DAILY_THEME_CLASSES,
          SHEET_SURFACE,
          'flex max-h-[95dvh] flex-col',
        )}
      >
        <InstallCard onInstalled={() => onOpenChange(false)} />
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

/** Mounts on every open, so a computer starts at the phone's code again. */
function InstallCard({ onInstalled }: { onInstalled: () => void }) {
  const [onComputer] = useState(
    () => detectCurrentPlatform().device === 'computer',
  );
  const [here, setHere] = useState(false);
  if (onComputer && !here) {
    return <PhoneFirst onInstallHere={() => setHere(true)} />;
  }
  return (
    <InstallGuide
      onInstalled={onInstalled}
      onBack={onComputer ? () => setHere(false) : undefined}
    />
  );
}

const CARD_ROW =
  'flex min-h-12 w-full items-center gap-2 rounded-lg text-start text-[15px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--daily-ink)]';

function PhoneFirst({ onInstallHere }: { onInstallHere: () => void }) {
  const t = useTranslations('pwa.phone');
  const locale = useLocale();
  return (
    <>
      <ResponsiveDialogHeader className="text-start">
        <ResponsiveDialogTitle className="flex items-center gap-2 text-[17px] font-bold">
          <span aria-hidden>
            <Logo variant="small" className="size-5 text-[var(--daily-ink)]" />
          </span>
          {t('title')}
        </ResponsiveDialogTitle>
        <ResponsiveDialogDescription className="sr-only">
          {t('scan')}
        </ResponsiveDialogDescription>
      </ResponsiveDialogHeader>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-4 md:px-0 md:pb-0">
        <div className="flex flex-col items-center gap-5 sm:flex-row">
          <Image
            src={installQrSrc(locale)}
            alt={t('qrAlt')}
            width={168}
            height={168}
            unoptimized
            className="size-[168px] shrink-0 rounded-xl border border-[var(--daily-border)]"
          />
          <div className="flex flex-col gap-3 text-[15px] leading-snug">
            <ol className="flex list-decimal flex-col gap-2 ps-5">
              <li>{t('scan')}</li>
              <li>{t('open')}</li>
            </ol>
            <p className="text-[13px] text-[var(--daily-muted)]">
              {t('manual')}
            </p>
          </div>
        </div>
        <div className="border-t border-[var(--daily-border)] pt-2">
          <button type="button" onClick={onInstallHere} className={CARD_ROW}>
            <span className="flex-1">{t('here')}</span>
            <ChevronRightIcon className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </>
  );
}

/**
 * The card's content. It mounts on every open, so the platform is detected
 * afresh each time: a correction made last time may no longer hold.
 */
function InstallGuide({
  onInstalled,
  onBack,
}: {
  onInstalled: () => void;
  /** Back to the phone's code, on a computer. */
  onBack?: () => void;
}) {
  const t = useTranslations('pwa');
  const { canOneTap, installs } = useInstallState();
  const [detected] = useState(detectCurrentPlatform);
  const [selection, setSelection] = useState(detected);
  const [picking, setPicking] = useState(false);
  const [oneTapFailed, setOneTapFailed] = useState(false);

  // An install from the browser's own dialog or menu closes the card too.
  const [installsAtOpen] = useState(installs);
  useEffect(() => {
    if (installs > installsAtOpen) onInstalled();
  }, [installs, installsAtOpen, onInstalled]);

  const change = (field: Field, value: string) => {
    trackSelectionChanged(field);
    setOneTapFailed(false);
    setSelection((current) =>
      normalizeSelection({ ...current, [field]: value } as Selection),
    );
  };

  const handleOneTap = () => {
    trackInstallPrompted();
    // No await before install(): the dialog needs this click's activation.
    install().then((outcome) => {
      trackInstallResult(outcome);
      if (outcome === 'failed') setOneTapFailed(true);
    });
  };

  const guide = getGuide(selection);
  // No browser on iPhone or iPad can install from a page. A Chromium that
  // claims to be one (a desktop's device mode) still could, and would show
  // an install button the steps then contradict.
  const showOneTap =
    canOneTap &&
    !oneTapFailed &&
    detected.device !== 'apple' &&
    sameSelection(detected, selection);

  return (
    <>
      <ResponsiveDialogHeader className="text-start">
        <ResponsiveDialogTitle className="flex items-center gap-2 text-[17px] font-bold">
          <span aria-hidden>
            <Logo variant="small" className="size-5 text-[var(--daily-ink)]" />
          </span>
          {t('title')}
        </ResponsiveDialogTitle>
        <ResponsiveDialogDescription className="sr-only">
          {t('description')}
        </ResponsiveDialogDescription>
        <div>
          <DetectedToggle
            selection={selection}
            open={picking}
            onToggle={() => setPicking((open) => !open)}
          />
        </div>
      </ResponsiveDialogHeader>

      {/* The inner box scrolls, so the drawer's handle stays put. Its
          children keep their height: in a scrolling flex column they would
          otherwise shrink to fit, squashing the buttons. */}
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-7 md:px-0 md:pb-0 [&>*]:shrink-0">
        {picking ? (
          <>
            <SelectionPickers selection={selection} onChange={change} />
            <button
              type="button"
              onClick={() => setPicking(false)}
              className={cn(
                PILL_BUTTON,
                'bg-[var(--daily-ink)] text-[var(--daily-canvas)]',
              )}
            >
              {t('showSteps')}
            </button>
          </>
        ) : (
          <>
            {showOneTap && (
              <button
                type="button"
                onClick={handleOneTap}
                className={cn(
                  PILL_BUTTON,
                  'bg-[var(--daily-ink)] text-[var(--daily-canvas)]',
                )}
              >
                <span aria-hidden>
                  <Logo
                    variant="small"
                    className="size-5 text-[var(--daily-canvas)]"
                  />
                </span>
                {t('oneTap.button')}
              </button>
            )}
            {oneTapFailed && (
              <p role="status" className="text-sm text-[var(--daily-muted)]">
                {t('oneTap.failed')}
              </p>
            )}
            <GuideBody
              guide={guide}
              afterOneTap={showOneTap}
              onSwitch={(browser) => change('browser', browser)}
            />
          </>
        )}
        {onBack && (
          <button type="button" onClick={onBack} className={CARD_ROW}>
            <ChevronLeftIcon className="size-4" aria-hidden />
            {t('phone.back')}
          </button>
        )}
      </div>
    </>
  );
}
