import type { Locale } from '@/i18n/locales';
import { stimmtsT } from './i18n';
import type { KeyPointSource } from './types';

const PDF_BASE = 'https://dserver.bundestag.de/btd';

/**
 * The Bundestag files each Drucksache under its Wahlperiode and the first
 * three digits of its number zero-padded to five, so the link can be built
 * from the number alone instead of being stored beside every source.
 */
export function drucksachePdfUrl(number: string): string {
  const [period, serial] = number.split('/');
  const padded = serial.padStart(5, '0');
  return `${PDF_BASE}/${period}/${padded.slice(0, 3)}/${period}${padded}.pdf`;
}

/** `#page=N` opens the PDF viewer on the page that backs the key point. */
export function keyPointSourceUrl(source: KeyPointSource): string {
  return `${drucksachePdfUrl(source.document)}#page=${source.page}`;
}

export function keyPointSourceLabel(
  source: KeyPointSource,
  locale: Locale,
): string {
  return stimmtsT(locale)('keyPoints.source', {
    document: source.document,
    page: source.page,
  });
}

/**
 * Read after the chip's own label, never instead of it: the accessible name
 * has to start with the visible text so voice control finds the chip by
 * what it shows.
 */
export function keyPointSourceContext(
  source: KeyPointSource,
  locale: Locale,
): string {
  return stimmtsT(locale)('keyPoints.sourceContext', {
    document: source.document,
    page: source.page,
  });
}
