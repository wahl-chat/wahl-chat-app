import { describe, expect, it } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  type DipVocabulary,
  dipKey,
  dipLabelOrNull,
} from './procedure-messages';
import { MAJORITY, plainStageName } from './procedures';

// DIP's vocabularies are closed but not ours: the values below are the ones
// our data and the ingestion tests hold. A value that turns up there without
// an English label fails here, before an English reader meets the German.

const REPO = join(import.meta.dir, '..', '..', '..');
const SOURCES = [
  join(REPO, 'firebase', 'firestore_data', 'emulator'),
  join(REPO, 'ingestion', 'tests', 'procedures', 'fixtures'),
];

// `_MILESTONE_PREFIXES` in packages/wahlchat-common/.../procedures.py: the
// DIP steps a feed item's timeline can show.
const MILESTONE_PREFIXES = [
  'Gesetzentwurf',
  'Antrag',
  'Entschließungsantrag',
  '1. Beratung',
  '2. Beratung',
  '3. Beratung',
  'Beratung',
  'Beschlussempfehlung',
  'Durchgang',
  '1. Durchgang',
  '2. Durchgang',
  'Abschließende Beratung',
  'Aktuelle Stunde',
  'Vereinbarte Debatte',
  'Regierungserklärung',
  'Befragung',
  'Verkündung',
];

type Found = {
  vorgangstyp: Set<string>;
  beratungsstand: Set<string>;
  initiative: Set<string>;
  majority: Set<string>;
  /** "name|chamber" */
  stage: Set<string>;
};

function collect(): Found {
  const found: Found = {
    vorgangstyp: new Set(),
    beratungsstand: new Set(),
    initiative: new Set(),
    majority: new Set(),
    stage: new Set(),
  };
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const o = value as Record<string, unknown>;
    const text = (key: string) =>
      typeof o[key] === 'string' ? (o[key] as string) : null;
    for (const key of ['vorgangstyp', 'beratungsstand'] as const) {
      const v = text(key);
      if (v) found[key].add(v);
    }
    if (Array.isArray(o.initiative)) {
      for (const v of o.initiative) {
        if (typeof v === 'string') found.initiative.add(v);
      }
    }
    for (const key of ['majority', 'mehrheit']) {
      const v = text(key);
      if (v) found.majority.add(v);
    }
    // A stored milestone (`name` + `chamber`) or a raw DIP Vorgangsposition.
    const name =
      text('vorgangsposition') ?? (text('chamber') ? text('name') : null);
    const chamber = text('zuordnung') ?? text('chamber');
    if (name && chamber) found.stage.add(`${name}|${chamber}`);
    Object.values(o).forEach(walk);
  };
  for (const dir of SOURCES) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      walk(JSON.parse(readFileSync(join(dir, file), 'utf8')));
    }
  }
  // Every Vorgangstyp the procedures job knows (`ingestion/.../scope.py`).
  const scope = readFileSync(
    join(REPO, 'ingestion', 'src', 'ingestion', 'procedures', 'scope.py'),
    'utf8',
  );
  for (const [, type] of scope.matchAll(/^\s+"([^"]+)"(?::|,)/gm)) {
    found.vorgangstyp.add(type);
  }
  return found;
}

const found = collect();

function unlabelled(vocabulary: DipVocabulary, values: Iterable<string>) {
  return [...values].filter((v) => !dipLabelOrNull(vocabulary, v, 'en'));
}

describe('DIP vocabulary', () => {
  it('finds the values it checks', () => {
    expect(found.vorgangstyp.has('Gesetzgebung')).toBe(true);
    expect(found.beratungsstand.size).toBeGreaterThan(2);
    expect(found.stage.size).toBeGreaterThan(5);
  });

  it('labels every Vorgangstyp', () => {
    expect(unlabelled('vorgangstyp', found.vorgangstyp)).toEqual([]);
  });

  it('labels every Beratungsstand', () => {
    expect(unlabelled('beratungsstand', found.beratungsstand)).toEqual([]);
  });

  it('labels every initiative that is not a Fraktion', () => {
    const others = [...found.initiative].filter(
      (v) => !v.startsWith('Fraktion '),
    );
    expect(unlabelled('initiative', others)).toEqual([]);
  });

  it('knows every majority', () => {
    expect([...found.majority].filter((v) => !(v in MAJORITY))).toEqual([]);
  });

  it('names every step a timeline can show in English', () => {
    const shown = [...found.stage]
      .map((entry) => entry.split('|'))
      .filter(([name]) => MILESTONE_PREFIXES.some((p) => name.startsWith(p)))
      // The timeline leaves out a Bundesrat step that is not a passage.
      .filter(([name, chamber]) => chamber !== 'BR' || /Durchgang/.test(name))
      .map(([name]) => name);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.filter((name) => plainStageName(name, 'en') === name)).toEqual(
      [],
    );
  });
});

describe('dipKey', () => {
  it('turns a DIP value into a catalog key', () => {
    expect(dipKey('Erledigt durch Ablauf der Wahlperiode')).toBe(
      'erledigt_durch_ablauf_der_wahlperiode',
    );
    expect(dipKey('Abgeschlossen - Ergebnis siehe Vorgangsablauf')).toBe(
      'abgeschlossen_ergebnis_siehe_vorgangsablauf',
    );
    expect(dipKey('Über- und außerplanmäßige Haushaltsausgaben')).toBe(
      'ueber_und_ausserplanmaessige_haushaltsausgaben',
    );
    expect(dipKey('1. Beratung (Einzelpläne)')).toBe('1_beratung_einzelplaene');
  });

  it('keeps German for German readers', () => {
    expect(dipLabelOrNull('beratungsstand', 'Überwiesen', 'de')).toBe(
      'An Ausschuss überwiesen',
    );
    expect(dipLabelOrNull('vorgangstyp', 'Gesetzgebung', 'en')).toBe(
      'Legislation',
    );
    expect(dipLabelOrNull('vorgangstyp', 'Neu', 'en')).toBeNull();
  });
});
