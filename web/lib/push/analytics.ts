import { track } from '@vercel/analytics/react';
import type { PromptTrigger } from './eligibility';
import type { PushTopic } from './topics';

// Categories only: which offer, what came of it, which topics.

export type SheetMode = PromptTrigger | 'settings';

export function trackPromptShown(mode: SheetMode) {
  track('push_prompt_shown', { mode });
}

export function trackPromptAnswer(
  mode: SheetMode,
  answer: 'allowed' | 'denied' | 'later' | 'failed',
  topics: readonly PushTopic[],
) {
  track('push_prompt_answer', {
    mode,
    answer,
    stimmts: topics.includes('stimmts'),
    hot_topic: topics.includes('hot_topic'),
  });
}

export function trackInstallNudge(action: 'shown' | 'opened') {
  track('push_install_nudge', { action });
}

export function trackPushOpened(kind: PushTopic) {
  track('push_opened', { kind });
}
