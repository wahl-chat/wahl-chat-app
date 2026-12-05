import { describe, expect, it } from 'bun:test';
import { MENU_HINT_KEY, claimButtonHint, claimEntryGlow } from './menu-hint';

function fakeStorage(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial };
  return {
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
    data,
  };
}

const blocked = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('menu hint', () => {
  it('teaches the menu button once', () => {
    const storage = fakeStorage();
    expect(claimButtonHint(storage)).toBe(true);
    expect(claimButtonHint(storage)).toBe(false);
  });

  it('glows the entry only after the button hint, once', () => {
    const storage = fakeStorage();
    expect(claimEntryGlow(storage)).toBe(false);
    expect(claimButtonHint(storage)).toBe(true);
    expect(claimEntryGlow(storage)).toBe(true);
    expect(claimEntryGlow(storage)).toBe(false);
    expect(storage.data[MENU_HINT_KEY]).toBe('done');
  });

  it('ignores the old icon hint', () => {
    const storage = fakeStorage({ 'stimmts:icon-hint-shown': '1' });
    expect(claimButtonHint(storage)).toBe(true);
  });

  it('teaches nothing without storage', () => {
    expect(claimButtonHint(null)).toBe(false);
    expect(claimEntryGlow(null)).toBe(false);
    expect(claimButtonHint(blocked)).toBe(false);
    expect(claimEntryGlow(blocked)).toBe(false);
  });
});
