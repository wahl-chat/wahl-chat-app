import type { Locale } from '@/i18n/locales';
import type { ChatPreset } from '@/lib/firebase/firebase.types';
import { stimmtsT } from './i18n';
import type { Puzzle } from './types';

/**
 * Shows the chat card on the result screen. It answers inline from the
 * general chat and its "Im Chat weiter" link opens the general chat, so it
 * only goes together with CHAT_ANSWERS on 'general-chat': with the
 * placeholder, players would see answers that do not exist.
 */
export const STIMMTS_CHAT_ENABLED = true;

export type ChatChipId = 'reasons';

export type ChatChip = {
  /** Stable across wording changes: what analytics records. */
  id: ChatChipId;
  /** What the chip shows and what the chat is asked. */
  question: string;
  /**
   * "why" makes the general chat gather each Fraktion's speeches on the vote
   * before answering, so the answer gives every party's reasoning rather
   * than whatever one search turns up. Its answers are cached, so the chip
   * answers fast.
   */
  preset: ChatPreset;
};

/**
 * One chip, the same for every player: why the parties voted as they did.
 * Chips naming a party ("Warum Nein, Linke?") asked about one Fraktion at a
 * time, and the preset answers for all of them at once.
 */
export function chatChips(locale: Locale): ChatChip[] {
  return [
    {
      id: 'reasons',
      question: stimmtsT(locale)('chat.reasons'),
      preset: 'why',
    },
  ];
}

/**
 * The general chat anchored on the day's vote. The anchor card carries the
 * vote's identity, so the question travels bare: no party filter (the chat
 * finds the parties from the vote). A chip's preset travels too, so the full
 * chat answers it the same way the card did.
 */
export function stimmtsChatHref(
  puzzle: Puzzle,
  question: string,
  preset?: ChatPreset,
): string {
  const params = new URLSearchParams({
    q: question.trim(),
    poll_id: String(puzzle.pollId),
  });
  if (preset) params.set('preset', preset);
  return `/chat?${params}`;
}
