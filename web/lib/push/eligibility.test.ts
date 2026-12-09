import { describe, expect, it } from 'bun:test';
import { type PromptSignals, promptDecision } from './eligibility';

const welcome: PromptSignals = {
  trigger: 'welcome',
  configured: true,
  support: 'supported',
  permission: 'default',
  standalone: true,
  asked: false,
  topics: [],
  studyRunning: false,
};

const stimmts: PromptSignals = {
  ...welcome,
  trigger: 'stimmts',
  standalone: false,
};

describe('promptDecision: first launch of the app', () => {
  it('offers the sheet on the first launch', () => {
    expect(promptDecision(welcome)).toBe('sheet');
  });

  it('only in the installed app', () => {
    expect(promptDecision({ ...welcome, standalone: false })).toBe('none');
  });

  it('only once', () => {
    expect(promptDecision({ ...welcome, asked: true })).toBe('none');
  });

  it('not after the system dialog was answered', () => {
    expect(promptDecision({ ...welcome, permission: 'granted' })).toBe('none');
    expect(promptDecision({ ...welcome, permission: 'denied' })).toBe('none');
  });

  it('never while the study runs or without a push key', () => {
    expect(promptDecision({ ...welcome, studyRunning: true })).toBe('none');
    expect(promptDecision({ ...welcome, configured: false })).toBe('none');
  });
});

describe('promptDecision: after the first Stimmt’s? game', () => {
  it('offers the reminder in a browser that can get pushes', () => {
    expect(promptDecision(stimmts)).toBe('sheet');
  });

  it('also when notifications are allowed but the reminder is off', () => {
    expect(
      promptDecision({
        ...stimmts,
        permission: 'granted',
        topics: ['hot_topic'],
      }),
    ).toBe('sheet');
  });

  it('not when the reminder is on already, or push is blocked', () => {
    expect(promptDecision({ ...stimmts, topics: ['stimmts'] })).toBe('none');
    expect(promptDecision({ ...stimmts, permission: 'denied' })).toBe('none');
  });

  it('offers the app on an iPhone in Safari, which has no push there', () => {
    expect(promptDecision({ ...stimmts, support: 'needs-install' })).toBe(
      'install',
    );
  });

  it('nothing where push does not exist at all', () => {
    expect(promptDecision({ ...stimmts, support: 'unsupported' })).toBe('none');
  });

  it('once, and never over the study', () => {
    expect(promptDecision({ ...stimmts, asked: true })).toBe('none');
    expect(
      promptDecision({
        ...stimmts,
        support: 'needs-install',
        studyRunning: true,
      }),
    ).toBe('none');
  });
});
