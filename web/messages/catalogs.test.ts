import { describe, expect, it } from 'bun:test';
import { LOCALES } from '@/i18n/locales';
import {
  type MessageFormatElement,
  TYPE,
  parse,
} from '@formatjs/icu-messageformat-parser';
import ar from './ar';
import de from './de';
import deSimple from './de-simple';
import en from './en';
import pl from './pl';
import tr from './tr';
import uk from './uk';

// Every locale's catalog, keyed like LOCALES. A new language that is in the
// registry but not here fails the first test.
const CATALOGS: Record<string, unknown> = {
  de,
  'de-simple': deSimple,
  en,
  pl,
  tr,
  uk,
  ar,
};

type Tree = { [key: string]: string | Tree };

/** `{ 'feed.seat.yes': 'Ja', … }` */
function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>(
    (flat, [key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return typeof value === 'string'
        ? Object.assign(flat, { [path]: value })
        : Object.assign(flat, flatten(value, path));
    },
    {},
  );
}

/** ICU argument names: `{name}`, `{count, plural, …}`. Parsed as next-intl
 * parses them, so a one-word branch (`one {Partei}`) is text, and a message
 * that would not render fails here. */
function argumentNames(message: string): string[] {
  const names = new Set<string>();
  const walk = (elements: MessageFormatElement[]) => {
    for (const element of elements) {
      if (element.type === TYPE.tag) {
        walk(element.children);
      } else if (element.type === TYPE.plural || element.type === TYPE.select) {
        names.add(element.value);
        for (const option of Object.values(element.options)) {
          walk(option.value);
        }
      } else if (element.type !== TYPE.literal && element.type !== TYPE.pound) {
        names.add(element.value);
      }
    }
  };
  walk(parse(message));
  return [...names].sort();
}

const source = flatten(de as unknown as Tree);

describe('message catalogs', () => {
  it('exist for every locale in the registry', () => {
    expect(Object.keys(CATALOGS).sort()).toEqual([...LOCALES].sort());
  });

  for (const locale of LOCALES.filter((l) => l !== 'de')) {
    const target = flatten(CATALOGS[locale] as Tree);

    it(`${locale} has exactly the German keys`, () => {
      expect(Object.keys(target).sort()).toEqual(Object.keys(source).sort());
    });

    it(`${locale} keeps every placeholder of the German message`, () => {
      const mismatches = Object.entries(source)
        .filter(([key]) => key in target)
        .filter(
          ([key, message]) =>
            argumentNames(message).join() !== argumentNames(target[key]).join(),
        )
        .map(([key]) => key);
      expect(mismatches).toEqual([]);
    });

    it(`${locale} has no empty messages`, () => {
      expect(
        Object.entries(target)
          .filter(([, message]) => !message.trim())
          .map(([key]) => key),
      ).toEqual([]);
    });
  }
});
