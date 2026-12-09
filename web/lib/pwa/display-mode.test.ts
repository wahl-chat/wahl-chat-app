import { describe, expect, it } from 'bun:test';
import { DISPLAY_MODE_SCRIPT, parseDisplayMode } from './display-mode';

/** Runs the head script against a fake window; returns what it set. */
function run(standaloneQuery: boolean, iosStandalone?: boolean) {
  const dataset: Record<string, string> = {};
  new Function('window', 'document', DISPLAY_MODE_SCRIPT)(
    {
      matchMedia: (query: string) => ({
        matches: query === '(display-mode: standalone)' && standaloneQuery,
      }),
      navigator: { standalone: iosStandalone },
    },
    { documentElement: { dataset } },
  );
  return dataset;
}

describe('DISPLAY_MODE_SCRIPT', () => {
  it('marks the installed app by its display mode', () => {
    expect(run(true)).toEqual({ displayMode: 'standalone' });
  });

  it('marks an iOS home-screen app that was added without the manifest', () => {
    expect(run(false, true)).toEqual({ displayMode: 'standalone' });
  });

  it('leaves a browser tab unmarked', () => {
    expect(run(false)).toEqual({});
    expect(run(false, false)).toEqual({});
  });
});

describe('parseDisplayMode', () => {
  it('keeps the two modes and drops anything else', () => {
    expect(parseDisplayMode('standalone')).toBe('standalone');
    expect(parseDisplayMode('browser')).toBe('browser');
    expect(parseDisplayMode('fullscreen')).toBeUndefined();
  });
});
