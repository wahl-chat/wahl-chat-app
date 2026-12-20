import type { Locale } from '@/i18n/locales';
import { track } from '@vercel/analytics/react';

// Categories only: whether readers watch the speeches, and whether they use
// subtitles, English readers in particular.

export function trackSpeechVideoPlay(props: {
  locale: Locale;
  has_subtitles: boolean;
  subtitles_on: boolean;
}) {
  track('speech_video_play', props);
}

export function trackSubtitlesToggled(props: { locale: Locale; on: boolean }) {
  track('speech_subtitles_toggled', props);
}
