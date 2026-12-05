import { describe, expect, it } from 'bun:test';
import { productionRobots } from '@/lib/seo';
import type { Metadata } from 'next';
import { stimmtsShareMetadata } from './share-metadata';

const TODAY = '2026-11-19';
const RESULT = { n: '5', s: '4', d: '2026-11-19' };
const DEV = 'https://dev.wahl.chat';

type Params = Record<string, string | string[] | undefined>;

const TEXTS = {
  title: 'Stimmt’s?',
  description: 'Das tägliche Quiz von wahl.chat',
  imageAlt: 'Stimmt’s?, das tägliche Quiz von wahl.chat',
};

const metadata = (
  params: Params,
  origin = DEV,
  puzzleCount: number | null = 30,
  locale: 'de' | 'en' = 'de',
) =>
  stimmtsShareMetadata({
    params,
    origin,
    puzzleCount,
    today: TODAY,
    locale,
    texts: TEXTS,
  });

function firstUrl(images: unknown): string {
  const first = (Array.isArray(images) ? images : [images])[0];
  return typeof first === 'string' ? first : String(first.url);
}

const ogImage = (meta: Metadata) => firstUrl(meta.openGraph?.images);

describe('stimmtsShareMetadata', () => {
  it('names the preview image on the domain the request came in on', () => {
    const url = ogImage(metadata(RESULT));
    expect(url.startsWith(`${DEV}/stimmts/share?`)).toBe(true);
    expect(url).toContain('n=5&s=4&d=2026-11-19');
    expect(ogImage(metadata(RESULT, 'http://localhost:3000'))).toStartWith(
      'http://localhost:3000/stimmts/share?',
    );
  });

  it('draws the preview in the style the link carries', () => {
    expect(ogImage(metadata({ ...RESULT, t: 'nacht' }))).toEndWith('&t=nacht');
  });

  it('draws Standard for an unknown or repeated style', () => {
    for (const t of ['GOLD', '../x', ['nacht', 'gold']]) {
      expect(ogImage(metadata({ ...RESULT, t }))).not.toContain('t=');
    }
  });

  it('shows the plain game card without a result', () => {
    expect(ogImage(metadata({}))).toBe(`${DEV}/stimmts/share?f=link`);
  });

  it('shows the plain game card when the puzzles could not be read', () => {
    expect(ogImage(metadata(RESULT, DEV, null))).toBe(
      `${DEV}/stimmts/share?f=link`,
    );
  });

  it('gives X the same image', () => {
    const meta = metadata({ ...RESULT, t: 'nacht' });
    expect(firstUrl(meta.twitter?.images)).toBe(ogImage(meta));
  });

  it('titles the preview without the site name, and names no other URL', () => {
    const meta = metadata(RESULT);
    expect(meta.openGraph?.title).toEqual({ absolute: 'Stimmt’s?' });
    expect(meta.openGraph?.url).toBeUndefined();
  });

  it('is indexable wherever the site is', () => {
    expect(metadata(RESULT).robots).toBe(productionRobots);
  });

  it('names the plain game in its language as canonical, even for a shared result', () => {
    expect(metadata(RESULT).alternates?.canonical).toBe('/stimmts');
    expect(metadata({}, DEV, 30, 'en').alternates?.canonical).toBe(
      '/en/stimmts',
    );
  });

  it('draws an English page’s card in English', () => {
    expect(ogImage(metadata(RESULT, DEV, 30, 'en'))).toBe(
      `${DEV}/stimmts/share?f=link&n=5&s=4&d=2026-11-19&l=en`,
    );
  });
});
