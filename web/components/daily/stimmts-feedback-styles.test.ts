import { describe, expect, it } from 'bun:test';
import { ANSWER_BUTTON, FEEDBACK_SURFACE } from './stimmts-feedback-styles';

describe('StimmtsFeedbackCard look', () => {
  it('floats on a raised grey, not in the page colour of the feed below', () => {
    // `!`: the root also carries `.daily-theme`, whose background rule comes
    // after Tailwind's utilities and would otherwise win.
    expect(FEEDBACK_SURFACE).toContain('!bg-[var(--daily-surface)]');
    expect(FEEDBACK_SURFACE).not.toContain('bg-[var(--daily-canvas)]');
  });

  it('has an edge stronger than the feed cards’ border, in both themes', () => {
    expect(FEEDBACK_SURFACE).not.toContain('border-[var(--daily-border)]');
    expect(FEEDBACK_SURFACE).toContain('color-mix(in_srgb,var(--daily-ink)');
  });

  it('gives both answers one look, so neither is nudged', () => {
    // A single shared class string; the buttons render it as is.
    expect(ANSWER_BUTTON).toContain('bg-[var(--daily-canvas)]');
    expect(ANSWER_BUTTON).not.toContain('border-[var(--daily-border)]');
  });
});
