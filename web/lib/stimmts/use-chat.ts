'use client';

import { generateUuid } from '@/lib/utils';
import { useCallback, useEffect, useRef, useState } from 'react';
import { trackChatAsked } from './analytics';
import { answerStream } from './chat-answer';
import type { ChatChip } from './chat-chips';
import {
  type ChatTurn,
  appendTurn,
  applyEvent,
  finishTurn,
  isStreaming,
  toggleTurn,
  turnHistory,
} from './chat-turns';
import type { Puzzle } from './types';

export type StimmtsChat = {
  turns: ChatTurn[];
  streaming: boolean;
  /** Asks a typed question, or a chip's when `chip` is given. */
  ask: (question: string, chip?: ChatChip) => void;
  toggle: (id: number) => void;
};

/**
 * One conversation about the day's vote, shared by every chat card that shows
 * it: the result screen and the detailed vote. Held above both, so moving
 * between them keeps the answers, and an answer still streaming goes on.
 */
export function useStimmtsChat(day: number, puzzle: Puzzle): StimmtsChat {
  const abortRef = useRef<AbortController | null>(null);
  const nextId = useRef(0);
  // Set before the first render of a new turn, so a second tap in the same
  // frame cannot start a second answer the way the rendered state would let.
  const busyRef = useRef(false);
  // One conversation, as the general chat keys it.
  const [sessionId] = useState(generateUuid);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const turnsRef = useRef(turns);
  turnsRef.current = turns;
  useEffect(() => () => abortRef.current?.abort(), []);

  const ask = useCallback(
    async (question: string, chip?: ChatChip) => {
      const text = question.trim();
      if (!text || busyRef.current) return;
      busyRef.current = true;
      trackChatAsked(chip?.id ?? null, day);
      const controller = new AbortController();
      abortRef.current = controller;
      const id = nextId.current++;
      const history = turnHistory(turnsRef.current);
      setTurns((current) => appendTurn(current, id, text, chip?.preset));
      const update = (change: (turn: ChatTurn) => ChatTurn) =>
        setTurns((current) =>
          current.map((turn) => (turn.id === id ? change(turn) : turn)),
        );
      try {
        for await (const event of answerStream(
          { puzzle, sessionId, question: text, history, preset: chip?.preset },
          controller.signal,
        )) {
          if (controller.signal.aborted) return;
          update((turn) => applyEvent(turn, event));
        }
      } catch {
        // Falls through to finishTurn, which shows the error line.
      } finally {
        busyRef.current = false;
      }
      // Aborted means the game is gone: there is nothing left to update.
      if (!controller.signal.aborted) update(finishTurn);
    },
    [day, puzzle, sessionId],
  );

  const toggle = useCallback(
    (id: number) => setTurns((current) => toggleTurn(current, id)),
    [],
  );

  return {
    turns,
    streaming: isStreaming(turns),
    ask: (question, chip) => void ask(question, chip),
    toggle,
  };
}
