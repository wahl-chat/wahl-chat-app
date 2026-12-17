import type { StorageLike } from '@/lib/browser-storage';
import type { DigestParliamentId } from '@/lib/firebase/firebase.types';

type DailyState = {
  /** Only Länder whose Landtag the feed covers have one. None does yet:
   * abgeordnetenwatch publishes Landtag votes one to five months late, so a
   * Landtag's days would stay incomplete for months. The list stays, to show
   * the Länder that are coming. */
  parliament?: DigestParliamentId;
};

/** All Bundesländer, keyed by ISO 3166-2 subdivision code without `DE-`.
 * Their names are in the `feed.parliaments` messages. */
export const DAILY_STATES: Record<string, DailyState> = {
  BW: {},
  BY: {},
  BE: {},
  BB: {},
  HB: {},
  HH: {},
  HE: {},
  MV: {},
  NI: {},
  NW: {},
  RP: {},
  SL: {},
  SN: {},
  ST: {},
  SH: {},
  TH: {},
};

/** The Bundestag's code in a selection, next to the Länder codes. */
export const BUNDESTAG = 'DE';

/** Selected parliaments: `DE` for the Bundestag plus Länder with a covered
 * Landtag. Never empty; the Bundestag alone is the default. */
export type StateSelection = string[];

export const DEFAULT_SELECTION: StateSelection = [BUNDESTAG];

export const STATE_PARAM = 'land';
const STATE_STORAGE_KEY = 'wahlchat-feed-land';

function isSelectable(code: string): boolean {
  return code === BUNDESTAG || DAILY_STATES[code]?.parliament !== undefined;
}

/** Comma-separated codes, e.g. `de,st`; unknown or uncovered codes drop out.
 * `undefined` when nothing valid is left, so a stored choice or the default
 * can decide. */
export function parseStateParam(
  value: string | string[] | null | undefined,
): StateSelection | undefined {
  const raw = Array.isArray(value) ? value.join(',') : value;
  const codes = [
    ...new Set(
      (raw ?? '')
        .split(',')
        .map((code) => code.trim().toUpperCase())
        .filter(isSelectable),
    ),
  ];
  return codes.length > 0 ? codes : undefined;
}

export function parliamentsFor(
  selection: StateSelection,
): DigestParliamentId[] {
  // Bundestag first, whatever order the codes came in.
  return [
    ...(selection.includes(BUNDESTAG) ? (['bundestag'] as const) : []),
    ...selection.flatMap((code) => DAILY_STATES[code]?.parliament ?? []),
  ];
}

/** Länder the reader saved for later: no Landtag is covered for them yet.
 * Kept on the device only. */
const SAVED_STATES_STORAGE_KEY = 'wahlchat-feed-land-saved';

const ORDER = [BUNDESTAG, ...Object.keys(DAILY_STATES)];

function inListOrder(codes: Iterable<string>): string[] {
  const chosen = new Set(codes);
  return ORDER.filter((code) => chosen.has(code));
}

/** A panel's ticks as what the feed shows now and what is saved for later. */
export function splitSelection(codes: readonly string[]): {
  states: StateSelection;
  saved: string[];
} {
  return {
    states: inListOrder(codes.filter(isSelectable)),
    saved: inListOrder(codes.filter((code) => !isSelectable(code))),
  };
}

function store(storage: StorageLike | null, key: string, codes: string[]) {
  try {
    storage?.setItem(key, codes.join(','));
  } catch {
    // Storage blocked: the choice still holds for this visit.
  }
}

export function storeStates(
  storage: StorageLike | null,
  states: StateSelection,
) {
  store(storage, STATE_STORAGE_KEY, states);
}

export function storeSaved(storage: StorageLike | null, saved: string[]) {
  store(storage, SAVED_STATES_STORAGE_KEY, saved);
}

/**
 * This device's last choice. A saved Land whose Landtag has since been
 * covered joins the feed by itself, as the reader was promised. That is
 * stored at once: on a link with its own parliaments the choice is not shown,
 * and the Land would otherwise be in neither list.
 */
export function readSelection(storage: StorageLike | null): {
  states: StateSelection;
  saved: string[];
} {
  let states: string | null = null;
  let saved: string | null = null;
  try {
    states = storage?.getItem(STATE_STORAGE_KEY) ?? null;
    saved = storage?.getItem(SAVED_STATES_STORAGE_KEY) ?? null;
  } catch {
    // Storage blocked: the default stands.
  }
  const waiting = (saved ?? '').split(',');
  const selection = splitSelection([
    ...(parseStateParam(states) ?? DEFAULT_SELECTION),
    ...waiting,
  ]);
  if (waiting.some(isSelectable)) {
    storeStates(storage, selection.states);
    storeSaved(storage, selection.saved);
  }
  return selection;
}
