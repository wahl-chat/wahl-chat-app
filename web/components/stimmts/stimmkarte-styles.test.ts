import { describe, expect, it } from 'bun:test';
import { STYLE_THEMES } from '@/lib/stimmts/style-themes';
import { INK_MUTED, INK_MUTED_SHARE } from './stimmkarte-styles';

/** The standard theme's light and dark pairs, from app/globals.css. */
const PAIRS = [
  { name: 'light', canvas: '#ffffff', ink: '#18181b' },
  { name: 'dark', canvas: '#09090b', ink: '#fafafa' },
  ...Object.entries(STYLE_THEMES).map(([name, theme]) => ({
    name,
    canvas: theme.canvas,
    ink: theme.ink,
  })),
];

const channels = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

/** `color-mix(in srgb, a share%, b)`, as the browser computes it. */
function mix(a: string, b: string, share: number): string {
  const [ca, cb] = [channels(a), channels(b)];
  return `#${ca
    .map((v, i) => Math.round((v * share + cb[i] * (100 - share)) / 100))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('INK_MUTED', () => {
  it('mixes the share it names', () => {
    expect(INK_MUTED).toContain(`_${INK_MUTED_SHARE}%`);
  });

  it('reads clearly on the ink card in every theme', () => {
    // The topic and date are 13 px: 7:1, the level for small text that
    // must not be missed, not the 4.5:1 floor.
    for (const { name, canvas, ink } of PAIRS) {
      const grey = mix(canvas, ink, INK_MUTED_SHARE);
      expect({ name, ratio: contrast(grey, ink) >= 7 }).toEqual({
        name,
        ratio: true,
      });
    }
  });
});
