import { describe, expect, it } from 'bun:test';
import { TANKRABATT_PUZZLE } from './fixtures';
import { briefingFront, startMeta } from './start-view';

describe('briefingFront', () => {
  it('shows the three key points when the puzzle has them', () => {
    const front = briefingFront(TANKRABATT_PUZZLE);
    expect(front.kind).toBe('points');
    if (front.kind !== 'points') return;
    expect(front.points).toHaveLength(3);
    expect(front.points[0].source).toEqual({
      document: '21/8157',
      page: 418,
    });
  });

  it('falls back to the briefing paragraph without key points', () => {
    const withoutPoints = {
      ...TANKRABATT_PUZZLE,
      keyPoints: undefined,
    };
    expect(briefingFront(withoutPoints)).toEqual({
      kind: 'briefing',
      text: withoutPoints.briefing,
    });
  });
});

describe('startMeta', () => {
  it('names the feed topic and the vote day', () => {
    expect(startMeta(TANKRABATT_PUZZLE, 'de')).toEqual({
      feedTopic: 'climate_environment',
      label: 'Energie · 25. September',
    });
  });

  it('translates the topic word, not the data', () => {
    expect(startMeta(TANKRABATT_PUZZLE, 'en')).toEqual({
      feedTopic: 'climate_environment',
      label: 'Energy · 25 September',
    });
  });
});
