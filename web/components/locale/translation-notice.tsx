'use client';

import { DEFAULT_LOCALE } from '@/i18n/locales';
import { feedLocale } from '@/lib/daily/feed-locale';
import { cn } from '@/lib/utils';
import { useLocale, useTranslations } from 'next-intl';
import { useSwitchLocale } from './use-switch-locale';

/**
 * What a reader is told about a text that is not in German, the site's
 * reference language:
 * - `legal`: a courtesy translation of a legal text; only German binds.
 * - `site`: the site as a whole, in its footers.
 * - `content`: texts the jobs translated with AI (feed, procedures, puzzles).
 * - `sources`: next to a translated text's sources, which stay German.
 * - `glossary`: an explanation, whose official pages are German.
 * - `answers`: chat answers, written in the question's language from German
 *   sources rather than translated.
 *
 * Where a language has no translation to show, the reader sees the German
 * original and is told so instead: the legal pages exist only in German and
 * English, and the jobs translate into the languages `feedLocale` knows.
 */
export type TranslationNoticeKind =
  | 'legal'
  | 'site'
  | 'content'
  | 'sources'
  | 'glossary'
  | 'answers';

/** Kinds that offer the German version of the page they stand on. */
const WITH_GERMAN_LINK: ReadonlySet<TranslationNoticeKind> = new Set([
  'legal',
  'site',
  'content',
]);

type Props = {
  kind: TranslationNoticeKind;
  /** A boxed banner, or a line of small print. */
  display?: 'banner' | 'line';
  className?: string;
};

/**
 * Says that German is the reliable version, wherever a reader sees a
 * translation. Renders nothing in German, so every other language gets it.
 */
export function TranslationNotice({
  kind,
  display = 'line',
  className,
}: Props) {
  const locale = useLocale();
  const t = useTranslations('translation');
  if (locale === DEFAULT_LOCALE) {
    return null;
  }
  const text = t(noticeKey(kind, locale));
  const link = WITH_GERMAN_LINK.has(kind) ? <ReadInGerman /> : null;

  if (display === 'banner') {
    return (
      <aside
        className={cn('rounded-md border bg-muted p-4 text-sm', className)}
      >
        <p>{text}</p>
        {link}
      </aside>
    );
  }
  return (
    <p className={cn('text-xs text-muted-foreground', className)}>
      {text}
      {link && <> {link}</>}
    </p>
  );
}

/** Languages with a courtesy translation of the legal pages. */
const LEGAL_LOCALES: ReadonlySet<string> = new Set(['en']);

function noticeKey(
  kind: TranslationNoticeKind,
  locale: string,
): TranslationNoticeKind | 'germanOnly' | 'legalGermanOnly' {
  if (kind === 'legal') {
    return LEGAL_LOCALES.has(locale) ? 'legal' : 'legalGermanOnly';
  }
  if (
    (kind === 'content' || kind === 'sources' || kind === 'glossary') &&
    feedLocale(locale as Parameters<typeof feedLocale>[0]) === DEFAULT_LOCALE
  ) {
    return 'germanOnly';
  }
  return kind;
}

/** Opens this page in German and remembers it, so the reader stays there. */
export function ReadInGerman({
  className,
  children,
}: {
  className?: string;
  /** The link's text, where a sentence names it; "Read in German" else. */
  children?: React.ReactNode;
}) {
  const t = useTranslations('translation');
  const { switchTo, pending } = useSwitchLocale();
  return (
    <button
      type="button"
      onClick={() => switchTo(DEFAULT_LOCALE)}
      disabled={pending}
      className={cn('underline underline-offset-2', className)}
    >
      {children ?? t('readGerman')}
    </button>
  );
}
