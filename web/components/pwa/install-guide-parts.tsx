'use client';

import { FOCUS_RING } from '@/components/daily/card-styles';
import {
  BROWSERS_BY_DEVICE,
  type Browser,
  DEVICES,
  type Guide,
  IOS_VERSIONS,
  type Selection,
  type Step,
  type UiLabel,
  type VisualId,
  asksIosVersion,
} from '@/lib/pwa/guides';
import { cn } from '@/lib/utils';
import { CheckIcon, ChevronRightIcon, LinkIcon } from 'lucide-react';
import { useMessages, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { DRAWINGS } from './drawings';

// The install card's body, apart from the dialog so it renders without the
// feed's fonts.

export const PILL_BUTTON = cn(
  FOCUS_RING,
  'flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold',
);

const NOTE =
  'rounded-[10px] bg-[var(--daily-surface)] px-2.5 py-2 text-xs leading-snug text-[var(--daily-muted)]';

/** The browser's labels by key, for the drawings and the step texts. */
function useUiLabels(): Record<UiLabel, string> {
  return useMessages().pwa.ui;
}

const bold = (chunks: ReactNode) => <b className="font-semibold">{chunks}</b>;

/** "iPhone · Safari · iOS 26", as the card's header shows the detection. */
export function useSelectionSummary(selection: Selection): string {
  const t = useTranslations('pwa');
  const { device, browser, ipad, desktopOs } = selection;
  const deviceName =
    device === 'apple'
      ? ipad
        ? 'ipad'
        : 'iphone'
      : device === 'android'
        ? 'android'
        : (desktopOs ?? 'computer');
  const parts = [
    t(`deviceName.${deviceName}`),
    browser === 'inApp' ? t('browserShort.inApp') : t(`browser.${browser}`),
  ];
  if (asksIosVersion(selection)) {
    parts.push(t(`iosVersion.${selection.iosVersion}.name`));
  }
  return parts.join(' · ');
}

export function Drawing({
  visual,
  className = 'h-[88px] w-36 shrink-0',
}: {
  visual: VisualId;
  className?: string;
}) {
  const ui = useUiLabels();
  const Picture = DRAWINGS[visual];
  return <Picture l={(key) => ui[key]} className={cn('block', className)} />;
}

/**
 * Where the detection can be corrected: device, browser, and for Safari on
 * iPhone and iPad the iOS version, shown as pictures so nobody needs to know
 * the number.
 */
export function SelectionPickers({
  selection,
  onChange,
}: {
  selection: Selection;
  onChange: (field: 'device' | 'browser' | 'iosVersion', value: string) => void;
}) {
  const t = useTranslations('pwa');

  return (
    <div className="flex flex-col gap-4">
      <Picker label={t('select.device')}>
        <div className="flex gap-1 rounded-[10px] bg-[var(--daily-surface)] p-[3px]">
          {DEVICES.map((device) => (
            <button
              key={device}
              type="button"
              aria-pressed={selection.device === device}
              onClick={() => onChange('device', device)}
              className={cn(
                FOCUS_RING,
                'h-[30px] flex-1 rounded-lg text-[13px] font-semibold',
                selection.device === device
                  ? 'bg-[var(--daily-canvas)] text-[var(--daily-ink)] shadow-sm'
                  : 'text-[var(--daily-muted)]',
              )}
            >
              {t(`device.${device}`)}
            </button>
          ))}
        </div>
      </Picker>

      <Picker label={t('select.browser')}>
        <div className="flex flex-wrap gap-2">
          {BROWSERS_BY_DEVICE[selection.device].map((browser) => (
            <button
              key={browser}
              type="button"
              aria-pressed={selection.browser === browser}
              onClick={() => onChange('browser', browser)}
              className={cn(
                FOCUS_RING,
                'h-[34px] rounded-full border px-3 text-[13px] font-semibold',
                selection.browser === browser
                  ? 'border-[var(--daily-ink)] bg-[var(--daily-ink)] text-[var(--daily-canvas)]'
                  : 'border-[var(--daily-border)] bg-[var(--daily-canvas)]',
              )}
            >
              {t(`browser.${browser}`)}
            </button>
          ))}
        </div>
      </Picker>

      {asksIosVersion(selection) && (
        <Picker label={t('select.iosVersion')}>
          <div className="flex gap-2">
            {IOS_VERSIONS.map((version) => (
              <button
                key={version}
                type="button"
                aria-pressed={selection.iosVersion === version}
                onClick={() => onChange('iosVersion', version)}
                className={cn(
                  FOCUS_RING,
                  'flex min-w-0 flex-1 flex-col gap-1.5 rounded-xl border-2 p-1.5 text-start',
                  selection.iosVersion === version
                    ? 'border-[var(--daily-ink)]'
                    : 'border-[var(--daily-border)]',
                )}
              >
                <Drawing
                  visual={`ios${version}-safari-toolbar`}
                  className="h-auto w-full"
                />
                <span className="text-[13px] font-semibold">
                  {t(`iosVersion.${version}.name`)}
                </span>
                <span className="-mt-1 text-xs leading-tight text-[var(--daily-muted)]">
                  {t(`iosVersion.${version}.hint`)}
                </span>
              </button>
            ))}
          </div>
        </Picker>
      )}
    </div>
  );
}

function Picker({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-xs font-semibold text-[var(--daily-muted)]">
        {label}
      </legend>
      {children}
    </fieldset>
  );
}

export function GuideBody({
  guide,
  afterOneTap,
  onSwitch,
}: {
  guide: Guide;
  afterOneTap: boolean;
  onSwitch: (browser: Browser) => void;
}) {
  const t = useTranslations('pwa');
  const ui = useUiLabels();
  const switchTo = guide.switchTo;

  return (
    <div className="flex flex-col gap-3.5">
      {guide.kind === 'unsupported' && (
        <p className="text-[15px]">{t('unsupported')}</p>
      )}
      {switchTo && (
        <p className="text-[15px]">
          {t('openInBrowser', { browser: t(`browser.${switchTo}`) })}
        </p>
      )}
      {afterOneTap && guide.steps.length > 0 && (
        <p className="text-sm font-medium text-[var(--daily-muted)]">
          {t('oneTap.manual')}
        </p>
      )}

      {guide.steps.length > 0 && (
        <ol className="flex flex-col gap-3.5">
          {guide.steps.map((step, index) => (
            <GuideStep
              key={`${index}-${step.text}`}
              step={step}
              number={index + 1}
            />
          ))}
        </ol>
      )}

      {guide.alternative && (
        <div className="flex items-center gap-3 border-t border-dashed border-[var(--daily-border)] pt-3">
          <Drawing visual={guide.alternative.visual} />
          <span className="text-[13px] leading-snug text-[var(--daily-muted)]">
            {t.rich(`steps.${guide.alternative.text}`, {
              ...ui,
              label: guide.alternative.label ? ui[guide.alternative.label] : '',
              b: bold,
            })}
          </span>
        </div>
      )}
      {guide.hints.map((hint) => (
        <p key={hint} className={NOTE}>
          {t.rich(`hints.${hint}`, { ...ui, b: bold })}
        </p>
      ))}
      {(guide.kind === 'unsupported' ||
        guide.steps.some((step) => step.text === 'copyLink')) && (
        <CopyLinkButton />
      )}
      {switchTo && (
        <button
          type="button"
          onClick={() => onSwitch(switchTo)}
          className={cn(
            PILL_BUTTON,
            'bg-[var(--daily-ink)] text-[var(--daily-canvas)]',
          )}
        >
          {t('switchTo', { browser: t(`browser.${switchTo}`) })}
        </button>
      )}
      {guide.storageNote && <p className={NOTE}>{t('storageNote')}</p>}
    </div>
  );
}

function GuideStep({ step, number }: { step: Step; number: number }) {
  const t = useTranslations('pwa');
  const ui = useUiLabels();
  const text = t.rich(`steps.${step.text}`, {
    ...ui,
    label: step.label ? ui[step.label] : '',
    b: bold,
  });

  return (
    <li className="flex items-center gap-3">
      {step.visual && <Drawing visual={step.visual} />}
      <p className="flex items-start gap-2 text-sm leading-snug">
        <span
          aria-label={t('step', { number })}
          className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--daily-ink)] text-[11px] font-bold text-[var(--daily-canvas)]"
        >
          {number}
        </span>
        <span>{text}</span>
      </p>
    </li>
  );
}

function CopyLinkButton() {
  const t = useTranslations('pwa');
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard refused (some in-app browsers): the address bar still has it.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      className={cn(
        PILL_BUTTON,
        'border border-[var(--daily-border)] bg-[var(--daily-surface)]',
      )}
    >
      {copied ? (
        <CheckIcon aria-hidden className="size-4" />
      ) : (
        <LinkIcon aria-hidden className="size-4" />
      )}
      <span aria-live="polite">{copied ? t('linkCopied') : t('copyLink')}</span>
    </button>
  );
}

/** "Erkannt: iPhone · Safari · iOS 26 ›", the toggle for the pickers. */
export function DetectedToggle({
  selection,
  open,
  onToggle,
}: {
  selection: Selection;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('pwa');
  const summary = useSelectionSummary(selection);
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={`${t('detected')} ${summary}. ${t('change')}`}
      onClick={onToggle}
      className={cn(
        FOCUS_RING,
        'inline-flex items-center gap-1 rounded text-[13px] text-[var(--daily-muted)]',
      )}
    >
      {t('detected')}{' '}
      <span className="font-semibold text-[var(--daily-ink)] underline decoration-[var(--daily-border)] underline-offset-[3px]">
        {summary}
      </span>
      <ChevronRightIcon
        aria-hidden
        className={cn(
          'size-3 text-[var(--daily-ink)] transition-transform motion-reduce:transition-none',
          open && 'rotate-90',
        )}
      />
    </button>
  );
}
