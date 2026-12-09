import { describe, expect, it } from 'bun:test';
import { DRAWINGS } from '@/components/pwa/drawings';
import de from '@/messages/de';
import en from '@/messages/en';
import {
  BROWSERS_BY_DEVICE,
  DEVICES,
  type IosVersion,
  type Selection,
  VISUAL_IDS,
  allSelections,
  asksIosVersion,
  getGuide,
  normalizeSelection,
} from './guides';

const iphone = (
  browser: Selection['browser'],
  iosVersion: IosVersion = '26',
): Selection => ({ device: 'apple', browser, iosVersion });
const computer = (
  browser: Selection['browser'],
  desktopOs?: Selection['desktopOs'],
): Selection => ({ device: 'computer', browser, iosVersion: '26', desktopOs });

describe('normalizeSelection', () => {
  it('keeps a browser the device has', () => {
    const selection: Selection = {
      device: 'android',
      browser: 'samsung',
      iosVersion: '26',
    };
    expect(normalizeSelection(selection)).toEqual(selection);
  });

  it('falls back to the first browser the device has', () => {
    expect(normalizeSelection(iphone('samsung')).browser).toBe('safari');
    expect(
      normalizeSelection({ ...iphone('inApp'), device: 'computer' }).browser,
    ).toBe('chrome');
  });

  it('offers Samsung Internet only on Android and in-app only on phones', () => {
    expect(BROWSERS_BY_DEVICE.apple).not.toContain('samsung');
    expect(BROWSERS_BY_DEVICE.computer).not.toContain('samsung');
    expect(BROWSERS_BY_DEVICE.computer).not.toContain('inApp');
  });
});

describe('asksIosVersion', () => {
  it('asks only for Safari on iPhone and iPad', () => {
    expect(asksIosVersion(iphone('safari'))).toBe(true);
    expect(asksIosVersion(iphone('chrome'))).toBe(false);
    expect(asksIosVersion(computer('safari'))).toBe(false);
  });
});

describe('getGuide', () => {
  const selections = allSelections();

  it('has a guide for every selection the card can show', () => {
    for (const selection of selections) {
      const guide = getGuide(selection);
      if (guide.kind === 'steps') {
        expect(guide.steps.length).toBeGreaterThan(1);
      }
      if (guide.kind === 'unsupported') {
        expect(guide.steps).toEqual([]);
      }
    }
  });

  it('follows Safari’s page menu to where it is in each iOS version', () => {
    expect(getGuide(iphone('safari', '26')).steps[0].visual).toBe(
      'ios26-safari-toolbar',
    );
    expect(getGuide(iphone('safari', '27')).steps[0].visual).toBe(
      'ios27-safari-toolbar',
    );
  });

  it('sends readers to a browser that can install, on the same device', () => {
    for (const selection of selections) {
      const { kind, switchTo } = getGuide(selection);
      expect(kind === 'openInBrowser').toBe(switchTo !== undefined);
      if (!switchTo) continue;
      expect(BROWSERS_BY_DEVICE[selection.device]).toContain(switchTo);
      expect(getGuide({ ...selection, browser: switchTo }).kind).toBe('steps');
    }
  });

  it('warns about separate storage on Apple systems with Safari’s engine', () => {
    expect(getGuide(iphone('chrome')).storageNote).toBe(true);
    expect(getGuide(computer('safari', 'macos')).storageNote).toBe(true);
    expect(getGuide(computer('chrome', 'macos')).storageNote).toBe(false);
    expect(
      getGuide({ device: 'android', browser: 'chrome', iosVersion: '26' })
        .storageNote,
    ).toBe(false);
  });

  it('has Chrome on iPhone open "Mehr anzeigen" before the home screen entry', () => {
    expect(getGuide(iphone('chrome')).steps.map((s) => s.label)).toEqual([
      'share',
      'viewMore',
      'addToHomeScreen',
      'add',
    ]);
  });

  it('has Firefox install on Windows, or where the system is unknown', () => {
    expect(getGuide(computer('firefox', 'windows')).kind).toBe('steps');
    expect(getGuide(computer('firefox')).kind).toBe('steps');
    expect(getGuide(computer('firefox', 'macos')).kind).toBe('unsupported');
    expect(getGuide(computer('firefox', 'linux')).kind).toBe('unsupported');
  });

  it('uses every drawing in some guide or in the iOS version picker', () => {
    const used = new Set<string>([
      'ios26-safari-toolbar',
      'ios27-safari-toolbar',
    ]);
    for (const selection of selections) {
      const guide = getGuide(selection);
      for (const step of guide.steps) if (step.visual) used.add(step.visual);
      if (guide.alternative) used.add(guide.alternative.visual);
    }
    expect([...used].sort()).toEqual([...VISUAL_IDS].sort());
  });

  it('has a drawing for every visual', () => {
    expect(Object.keys(DRAWINGS).sort()).toEqual([...VISUAL_IDS].sort());
  });
});

describe('messages', () => {
  const catalogs = { de: de.pwa, en: en.pwa };
  const allowed = new Set(['label', ...Object.keys(de.pwa.ui)]);

  for (const [locale, pwa] of Object.entries(catalogs)) {
    it(`name every option in ${locale}`, () => {
      for (const device of DEVICES) {
        expect(pwa.device[device]).toBeString();
        for (const browser of BROWSERS_BY_DEVICE[device]) {
          expect(pwa.browser[browser]).toBeString();
        }
      }
    });

    it(`give every step a label exactly where its text has one, in ${locale}`, () => {
      for (const selection of allSelections()) {
        const guide = getGuide(selection);
        const texts = [
          ...guide.steps,
          ...(guide.alternative ? [guide.alternative] : []),
        ];
        for (const step of texts) {
          const text: string = pwa.steps[step.text];
          expect(text.includes('{label}')).toBe(step.label !== undefined);
          for (const [, name] of text.matchAll(/\{(\w+)\}/g)) {
            expect(allowed.has(name)).toBe(true);
          }
        }
        for (const hint of guide.hints) {
          for (const [, name] of pwa.hints[hint].matchAll(/\{(\w+)\}/g)) {
            expect(allowed.has(name)).toBe(true);
          }
        }
      }
    });
  }
});
