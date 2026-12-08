import type { PushSupport } from './client';
import type { PushTopic } from './topics';

/** Where a push offer comes from. */
export type PromptTrigger = 'welcome' | 'stimmts';

/** What to show for a trigger: our consent sheet, the install card's
 * nudge (an iPhone outside the app), or nothing. */
export type PromptDecision = 'sheet' | 'install' | 'none';

export type PromptSignals = {
  trigger: PromptTrigger;
  /** The project has a Web Push key; without it nothing can subscribe. */
  configured: boolean;
  support: PushSupport;
  permission: NotificationPermission;
  standalone: boolean;
  /** This device was offered push for this trigger before. */
  asked: boolean;
  topics: readonly PushTopic[];
  /** While the PledgeTracker study runs, its questionnaire is the only
   * thing anyone is asked for. */
  studyRunning: boolean;
};

/**
 * Offers come once per device and trigger, never over the study, and never
 * to a device that blocked notifications: the system dialog would not show
 * again, so the sheet could only fail.
 */
export function promptDecision(signals: PromptSignals): PromptDecision {
  const { trigger, configured, support, permission, asked, studyRunning } =
    signals;
  if (!configured || asked || studyRunning) {
    return 'none';
  }
  if (trigger === 'welcome') {
    // The first launch of the installed app, with nothing chosen yet.
    return signals.standalone &&
      support === 'supported' &&
      permission === 'default' &&
      signals.topics.length === 0
      ? 'sheet'
      : 'none';
  }
  if (support === 'needs-install') {
    return 'install';
  }
  return support === 'supported' &&
    permission !== 'denied' &&
    !signals.topics.includes('stimmts')
    ? 'sheet'
    : 'none';
}
