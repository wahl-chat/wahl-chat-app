import { describe, expect, it } from 'bun:test';
import type { ChatChip } from './chat-chips';
import {
  type ChatTurn,
  appendTurn,
  applyEvent,
  finishTurn,
  isStreaming,
  remainingChips,
  toggleTurn,
  turnHistory,
} from './chat-turns';

const turn = (overrides: Partial<ChatTurn> = {}): ChatTurn => ({
  id: 0,
  question: 'Warum?',
  answer: '',
  sources: [],
  toolStatus: [],
  status: 'streaming',
  open: true,
  ...overrides,
});

describe('appendTurn', () => {
  it('adds a streaming, open turn and folds every older one', () => {
    const turns = appendTurn(
      [turn({ id: 0, status: 'done', open: true })],
      1,
      '  Und dann?  ',
    );
    expect(turns).toEqual([
      turn({ id: 0, status: 'done', open: false }),
      turn({ id: 1, question: 'Und dann?' }),
    ]);
  });

  it('keeps a chip\'s preset on its turn, for "Im Chat weiter"', () => {
    expect(appendTurn([], 0, 'Gründe?', 'why')[0].preset).toBe('why');
    expect(appendTurn([], 0, 'Getippt?')[0]).not.toHaveProperty('preset');
  });
});

describe('applyEvent', () => {
  it('appends text deltas', () => {
    const next = applyEvent(
      applyEvent(turn(), { kind: 'text', delta: 'Die ' }),
      { kind: 'text', delta: 'Grünen' },
    );
    expect(next.answer).toBe('Die Grünen');
  });

  it('replaces the sources, since a later list supersedes an earlier one', () => {
    const source = {
      source: 'A',
      url: 'https://a',
      page: 0,
      source_document: 'A',
      document_publish_date: '',
    };
    const next = applyEvent(
      applyEvent(turn(), { kind: 'sources', sources: [source] }),
      { kind: 'sources', sources: [] },
    );
    expect(next.sources).toEqual([]);
  });

  it('ends on done, taking the final text when it comes with one', () => {
    const streamed = turn({ answer: 'Entwurf [0]' });
    expect(applyEvent(streamed, { kind: 'done' })).toEqual(
      turn({ answer: 'Entwurf [0]', status: 'done' }),
    );
    expect(
      applyEvent(streamed, { kind: 'done', text: 'Final [1]' }).answer,
    ).toBe('Final [1]');
    expect(applyEvent(streamed, { kind: 'done', text: '' }).answer).toBe(
      'Entwurf [0]',
    );
  });

  it('keeps each tool call on one line, updated in place', () => {
    const running = {
      call_id: 'anchor',
      tool: 'get_vote',
      label: 'Suche Abstimmung',
      state: 'running' as const,
    };
    const next = [
      { kind: 'status' as const, status: running },
      {
        kind: 'status' as const,
        status: { ...running, call_id: 'c2', label: 'Suche Reden' },
      },
      {
        kind: 'status' as const,
        status: { ...running, state: 'done' as const },
      },
    ].reduce(applyEvent, turn());
    expect(next.toolStatus).toEqual([
      { ...running, state: 'done' },
      { ...running, call_id: 'c2', label: 'Suche Reden' },
    ]);
  });

  it('keeps every source on done, cited or not: "Quellen" lists both', () => {
    const sources = turn({ answer: 'Text [1]' }).sources;
    expect(
      applyEvent(turn({ answer: 'Text [1]', sources }), { kind: 'done' })
        .sources,
    ).toBe(sources);
  });

  it('ends on error', () => {
    expect(applyEvent(turn(), { kind: 'error' }).status).toBe('error');
  });

  it('ignores events after the turn ended', () => {
    const done = turn({ status: 'done', answer: 'Fertig' });
    expect(applyEvent(done, { kind: 'text', delta: ' mehr' })).toBe(done);
    expect(applyEvent(done, { kind: 'error' })).toBe(done);
  });
});

describe('finishTurn', () => {
  it('turns a stream that stopped without an ending into an error', () => {
    expect(finishTurn(turn()).status).toBe('error');
  });

  it('leaves an ended turn as it is', () => {
    const done = turn({ status: 'done' });
    expect(finishTurn(done)).toBe(done);
  });
});

describe('toggleTurn', () => {
  it('opens and closes one turn only', () => {
    const turns = [turn({ id: 0, open: false }), turn({ id: 1, open: false })];
    const opened = toggleTurn(turns, 0);
    expect(opened.map((t) => t.open)).toEqual([true, false]);
    expect(toggleTurn(opened, 0).map((t) => t.open)).toEqual([false, false]);
  });
});

describe('isStreaming', () => {
  it('is true while any turn streams', () => {
    expect(isStreaming([])).toBe(false);
    expect(isStreaming([turn({ status: 'done' }), turn()])).toBe(true);
  });
});

describe('remainingChips', () => {
  const chips: ChatChip[] = [
    { id: 'reasons', question: 'Frage A?', preset: 'why' },
  ];

  it('drops a chip once its question was asked, however it ended', () => {
    expect(
      remainingChips(chips, [turn({ question: 'Frage A?', status: 'error' })]),
    ).toEqual([]);
    expect(remainingChips(chips, [turn({ question: 'Anders?' })])).toEqual(
      chips,
    );
  });
});

describe('turnHistory', () => {
  it('sends answered turns only, before the current one', () => {
    expect(
      turnHistory([
        turn({ question: 'Eins', answer: 'A', status: 'done' }),
        turn({ question: 'Zwei', answer: 'halb', status: 'error' }),
        turn({ question: 'Drei', answer: '', status: 'done' }),
      ]),
    ).toEqual([{ question: 'Eins', answer: 'A' }]);
  });
});
