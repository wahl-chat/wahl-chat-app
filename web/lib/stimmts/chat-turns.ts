import type { ChatPreset } from '@/lib/firebase/firebase.types';
import { upsertToolStatus } from '@/lib/stores/actions/update-tool-status';
import type { Source, ToolStatus } from '@/lib/stores/chat-store.types';
import type { ChatAnswerEvent } from './chat-answer';
import type { ChatChip } from './chat-chips';

export type ChatTurn = {
  /** Keys the turn: the same question can be asked twice. */
  id: number;
  question: string;
  answer: string;
  sources: Source[];
  /** What the agent is looking up, shown until the answer's words arrive. */
  toolStatus: ToolStatus[];
  /** The chip's preset, which "Im Chat weiter" passes on. */
  preset?: ChatPreset;
  status: 'streaming' | 'done' | 'error';
  /** Whether an older turn is unfolded; the latest is always shown open. */
  open: boolean;
};

/**
 * Adds the question as a streaming turn. Only the latest answer stays open,
 * so the card does not push the result off the screen.
 */
export function appendTurn(
  turns: ChatTurn[],
  id: number,
  question: string,
  preset?: ChatPreset,
): ChatTurn[] {
  return [
    ...turns.map((turn) => (turn.open ? { ...turn, open: false } : turn)),
    {
      id,
      question: question.trim(),
      answer: '',
      sources: [],
      toolStatus: [],
      ...(preset ? { preset } : {}),
      status: 'streaming',
      open: true,
    },
  ];
}

export function applyEvent(turn: ChatTurn, event: ChatAnswerEvent): ChatTurn {
  if (turn.status !== 'streaming') return turn;
  switch (event.kind) {
    case 'text':
      return { ...turn, answer: turn.answer + event.delta };
    case 'sources':
      // A later list covers sources a tool found after the text began.
      return { ...turn, sources: event.sources };
    case 'status':
      return {
        ...turn,
        toolStatus: upsertToolStatus(turn.toolStatus, event.status),
      };
    case 'done':
      return {
        ...turn,
        status: 'done',
        answer: event.text ? event.text : turn.answer,
      };
    case 'error':
      return { ...turn, status: 'error' };
  }
}

/** A stream that ended without saying how is a failed answer. */
export function finishTurn(turn: ChatTurn): ChatTurn {
  return turn.status === 'streaming' ? { ...turn, status: 'error' } : turn;
}

export function toggleTurn(turns: ChatTurn[], id: number): ChatTurn[] {
  return turns.map((turn) =>
    turn.id === id ? { ...turn, open: !turn.open } : turn,
  );
}

export function isStreaming(turns: ChatTurn[]): boolean {
  return turns.some((turn) => turn.status === 'streaming');
}

/** A chip asks once: after that its answer is in the card already. */
export function remainingChips(
  chips: ChatChip[],
  turns: ChatTurn[],
): ChatChip[] {
  const asked = new Set(turns.map((turn) => turn.question));
  return chips.filter((chip) => !asked.has(chip.question));
}

/** What the chat is told was said before: answered turns only. */
export function turnHistory(
  turns: ChatTurn[],
): { question: string; answer: string }[] {
  return turns
    .filter((turn) => turn.status === 'done' && turn.answer)
    .map(({ question, answer }) => ({ question, answer }));
}
