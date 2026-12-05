import type { Locale } from '@/i18n/locales';
import { type Seat, seatCount } from './hemicycle';
import { stimmtsT } from './i18n';
import { answerLabel, partyLabel } from './labels';
import type { PartyResult, VoteAnswer } from './types';

/**
 * What the chamber shows for one party. It only ever shows what parties did
 * (or what the player guessed they did, as hollow rings); how the player did
 * is shown elsewhere, so no mark here can be read as a party's vote.
 */
export type PartyState =
  /** Not asked or not revealed yet; `dim` while another party is asked. */
  | { mode: 'pending'; dim?: boolean }
  /** Being asked right now. */
  | { mode: 'active' }
  /** Answered: rings in the guessed vote's colour. */
  | { mode: 'guessed'; guess: VoteAnswer; tappable?: boolean }
  /** Turned over: filled with the real split; tapping opens its counts. */
  | { mode: 'revealed'; tappable?: boolean };

export type SeatLook =
  | 'pending'
  | 'active'
  | `guess-${VoteAnswer}`
  | 'yes'
  | 'no'
  | 'abstain'
  | 'absent'
  | 'unaffiliated';

const PENDING: PartyState = { mode: 'pending' };

export function partyState(
  states: Record<string, PartyState>,
  partyId: string,
): PartyState {
  return states[partyId] ?? PENDING;
}

export function seatLook(seat: Seat, state: PartyState): SeatLook {
  if (seat.partyId === null || seat.vote === null) {
    return 'unaffiliated';
  }
  switch (state.mode) {
    case 'revealed':
      return seat.vote;
    case 'guessed':
      return `guess-${state.guess}`;
    case 'active':
      return 'active';
    default:
      return 'pending';
  }
}

function describe(
  party: PartyResult,
  state: PartyState,
  locale: Locale,
): string {
  const t = stimmtsT(locale);
  switch (state.mode) {
    case 'revealed':
      return t('chamber.revealed', {
        yes: party.yes,
        no: party.no,
        abstain: party.abstain,
        absent: party.noShow,
      });
    case 'guessed':
      return t('chamber.guessed', { answer: answerLabel(state.guess, locale) });
    case 'active':
      return t('chamber.active');
    default:
      return t('chamber.pending');
  }
}

/** Everything the chamber shows, read out for a screen reader. */
export function chamberLabel(
  parties: readonly PartyResult[],
  states: Record<string, PartyState>,
  unaffiliated: number,
  locale: Locale,
): string {
  const t = stimmtsT(locale);
  const total =
    parties.reduce((sum, party) => sum + seatCount(party), 0) + unaffiliated;
  const lines = parties.map((party) =>
    t('chamber.party', {
      party: partyLabel(party.partyId),
      state: describe(party, partyState(states, party.partyId), locale),
    }),
  );
  const extra =
    unaffiliated > 0
      ? ` ${t('chamber.unaffiliated', { count: unaffiliated })}`
      : '';
  return `${t('chamber.summary', { total })} ${lines.join('. ')}.${extra}`;
}
