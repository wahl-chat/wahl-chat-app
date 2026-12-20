'use client';

import { TranslationNotice } from '@/components/locale/translation-notice';
import type { Locale } from '@/i18n/locales';
import { browserStorage } from '@/lib/browser-storage';
import {
  trackSpeechVideoPlay,
  trackSubtitlesToggled,
} from '@/lib/daily/analytics';
import {
  createWatchCounter,
  watchSubtitleMode,
} from '@/lib/daily/speech-player';
import {
  type SubtitleTrack,
  subtitleTrack,
  subtitlesOn,
} from '@/lib/daily/subtitles';
import type { DigestSessionSection } from '@/lib/firebase/firebase.types';
import { cn } from '@/lib/utils';
import { Loader2Icon, PlayIcon, VolumeXIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

// The same speech can sit in the feed and in the open detail at once; starting
// one pauses the other rather than playing both over each other.
let playingElement: HTMLMediaElement | null = null;

// The white disc of the play and unmute buttons.
const BUTTON_DISC =
  'flex items-center justify-center rounded-full bg-white text-zinc-900';

// Past the black first frames, as the feed job does when it has no start.
const FALLBACK_START = 0.5;

type Media = {
  kind: 'video' | 'audio';
  /** For video, a media fragment at the second playback starts. */
  src: string;
  /** A still of the frame at that very second; null shows a dark frame. */
  poster: string | null;
  badge: string;
  caption: string | null;
  /** The page locale's subtitles; null where that locale has none. */
  subtitles: (SubtitleTrack & { label: string }) | null;
};

function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** Formats "speaker · from 1:23" in the reader's language. */
export type StartCaption = (speaker: string, time: string) => string;

function startCaption(label: string, start: number, caption: StartCaption) {
  return Math.floor(start) > 0 ? caption(label, formatTime(start)) : label;
}

/**
 * The feed job chooses the speech and its start, and cuts the poster at that
 * start, so the card plays on from the frame it shows. Nothing is chosen
 * here: a second rule on this side would show one frame and play another.
 */
export function sectionMedia(
  section: DigestSessionSection,
  caption: StartCaption,
  locale: Locale,
  /** The track's name in the browser's subtitle menu. */
  subtitlesLabel: string,
): Media | null {
  if (section.audio) {
    const { duration_seconds: duration } = section.audio;
    return {
      kind: 'audio',
      src: section.audio.url,
      poster: null,
      badge: duration ? `Audio · ${formatTime(duration)}` : 'Audio',
      caption: section.audio.title,
      subtitles: null,
    };
  }
  const card = section.card_video;
  if (card) {
    const label =
      card.speaker && card.party_name
        ? `${card.speaker} (${card.party_name})`
        : card.speaker;
    return {
      kind: 'video',
      src: `${card.video_url}#t=${card.start}`,
      poster: card.poster_url,
      badge: 'Video',
      caption: label ? startCaption(label, card.start, caption) : null,
      subtitles: withLabel(subtitleTrack(card, locale), subtitlesLabel),
    };
  }
  return section.video_url
    ? {
        kind: 'video',
        src: `${section.video_url.split('#')[0]}#t=${FALLBACK_START}`,
        poster: null,
        badge: 'Video',
        caption: null,
        subtitles: null,
      }
    : null;
}

function withLabel(
  track: SubtitleTrack | null,
  label: string,
): Media['subtitles'] {
  return track ? { ...track, label } : null;
}

const noSubscription = () => () => {};

/**
 * Whether the reader's subtitles start on, read from the device after
 * hydration: the server cannot know the saved choice, and a `default`
 * attribute that differed between the two renders would be a mismatch.
 */
function useSubtitlesDefault(locale: Locale): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => subtitlesOn(locale, browserStorage()),
    () => subtitlesOn(locale, null),
  );
}

/** Whether the subtitles show; see `watchSubtitleMode`. */
function useSubtitleMode(
  ref: React.RefObject<HTMLMediaElement | null>,
  played: React.RefObject<boolean>,
  subtitles: Media['subtitles'],
  locale: Locale,
): boolean {
  const [showing, setShowing] = useState(false);
  const srclang = subtitles?.srclang;
  const src = subtitles?.src;

  useEffect(() => {
    const el = ref.current;
    if (!(el instanceof HTMLVideoElement) || !srclang || !src) {
      setShowing(false);
      return;
    }
    return watchSubtitleMode(el, {
      srclang,
      locale,
      storage: browserStorage,
      hasPlayed: () => played.current,
      onShowing: setShowing,
      onToggled: (on) => trackSubtitlesToggled({ locale, on }),
    });
  }, [ref, played, srclang, src, locale]);

  return showing && Boolean(subtitles);
}

/**
 * Dark 16:9 frame with a play button; native controls once playing. Nothing
 * of the media loads before play: a poster stands in for the first frame
 * and stays on top until the video paints, which is the same image, so the
 * switch does not flash. In a feed card, the play button and the playing
 * media sit above the card's stretched link (z-10), so they play rather than
 * open the detail.
 */
export function SectionMediaFrame({
  media,
  className,
  mediaClassName,
  small = false,
  autoPlayMuted = false,
}: {
  media: Media;
  className?: string;
  /** On the video until it plays, e.g. a card's hover zoom. */
  mediaClassName?: string;
  small?: boolean;
  /** The detail view: the video plays muted at once, and a tap unmutes it. */
  autoPlayMuted?: boolean;
}) {
  const t = useTranslations('feed');
  const locale = useLocale();
  const ref = useRef<HTMLMediaElement | null>(null);
  const played = useRef(false);
  const [watch] = useState(createWatchCounter);
  const [started, setStarted] = useState(false);
  const [painted, setPainted] = useState(false);
  const [muted, setMuted] = useState(false);
  const subtitles = media.kind === 'video' ? media.subtitles : null;
  const subtitlesDefault = useSubtitlesDefault(locale);
  const subtitlesShowing = useSubtitleMode(ref, played, subtitles, locale);

  // Browsers let only a muted video start without a tap. `muted` is set on
  // the element: React does not reliably reflect its prop to the DOM. A
  // refused start leaves the play button, which then plays with sound.
  useEffect(() => {
    const el = ref.current;
    if (
      !autoPlayMuted ||
      !el ||
      media.kind !== 'video' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    el.muted = true;
    setMuted(true);
    setStarted(true);
    el.play().catch(() => {
      el.muted = false;
      setMuted(false);
      setStarted(false);
    });
  }, [autoPlayMuted, media.kind]);

  // The poster covers the native controls until the video paints, so a play
  // that fails must bring the play button back rather than leave a still.
  const stop = () => setStarted(false);
  const play = () => {
    setStarted(true);
    ref.current?.play().catch((error: unknown) => {
      console.error(`[media] Could not play ${media.src}:`, error);
      stop();
    });
  };
  const onPlay = () => {
    if (playingElement && playingElement !== ref.current) {
      playingElement.pause();
    }
    playingElement = ref.current;
    played.current = true;
    if (watch.played(ref.current?.muted ?? false)) {
      countWatch();
    }
  };
  const countWatch = () => {
    if (media.kind !== 'video') {
      return;
    }
    trackSpeechVideoPlay({
      locale,
      has_subtitles: Boolean(subtitles),
      subtitles_on: Boolean(subtitles) && subtitlesOn(locale, browserStorage()),
    });
  };
  // From here on the native controls take over, clicks included.
  const unmute = () => {
    const el = ref.current;
    if (!el) {
      return;
    }
    el.muted = false;
    setMuted(false);
    if (watch.unmuted(el.paused)) {
      countWatch();
    }
    if (el.paused) {
      play();
    }
  };
  const spinner = (
    <Loader2Icon aria-hidden className="size-8 animate-spin text-white" />
  );

  return (
    <>
      <div
        className={cn(
          'relative aspect-video w-full overflow-hidden bg-zinc-800',
          className,
        )}
      >
        {media.kind === 'video' ? (
          <video
            ref={(el) => {
              ref.current = el;
            }}
            src={media.src}
            preload="none"
            playsInline
            controls={started && !muted}
            onPlay={onPlay}
            onPlaying={() => setPainted(true)}
            onError={stop}
            className={cn(
              'absolute inset-0 size-full object-cover',
              // Playing, the controls must stay put under the pointer.
              started ? 'z-10' : mediaClassName,
            )}
          >
            {subtitles && (
              // Keyed by language and file: a language switch replaces the
              // element, since Safari does not reliably reload a changed src.
              <track
                key={`${subtitles.srclang}:${subtitles.src}`}
                kind="subtitles"
                srcLang={subtitles.srclang}
                label={subtitles.label}
                src={subtitles.src}
                default={subtitlesDefault}
              />
            )}
          </video>
        ) : (
          <audio
            ref={(el) => {
              ref.current = el;
            }}
            src={media.src}
            preload="metadata"
            controls={started}
            onPlay={onPlay}
            className={cn(
              'absolute inset-x-3 bottom-3 w-[calc(100%-1.5rem)]',
              started && 'z-10',
            )}
          />
        )}
        {media.poster && !painted && (
          // A plain <img>, not the video's poster attribute: that one loads
          // with the page, this one only once the card nears the viewport.
          <img
            src={media.poster}
            alt=""
            loading="lazy"
            decoding="async"
            className={cn(
              'pointer-events-none absolute inset-0 size-full object-cover',
              started ? 'z-10' : mediaClassName,
            )}
          />
        )}
        {media.poster && started && !painted && !muted && (
          // Centred by the wrapper, not by translate: animate-spin sets the
          // icon's transform, which would drop a translate and swing it off
          // centre on every turn.
          <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            {spinner}
          </span>
        )}
        {started && muted && (
          <button
            type="button"
            onClick={unmute}
            aria-label={t('unmute')}
            className="absolute inset-0 z-10 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
          >
            {media.poster && !painted ? (
              spinner
            ) : (
              <span className={cn(BUTTON_DISC, small ? 'size-10' : 'size-14')}>
                <VolumeXIcon className="size-5" />
              </span>
            )}
          </button>
        )}
        {!started && (
          <>
            <span className="absolute left-3 top-3 rounded-md bg-zinc-100 px-2 py-0.5 text-[13px] font-semibold text-zinc-900">
              {media.badge}
            </span>
            <button
              type="button"
              onClick={play}
              aria-label={
                media.kind === 'video' ? t('playSpeech') : t('playAudio')
              }
              className={cn(
                BUTTON_DISC,
                'absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-800',
                small ? 'size-10' : 'size-14',
              )}
            >
              <PlayIcon className="ml-0.5 size-5" fill="currentColor" />
            </button>
            {media.caption && !small && (
              <span className="absolute inset-x-3 bottom-3 truncate text-[13px] text-white">
                {media.caption}
              </span>
            )}
          </>
        )}
      </div>
      {/* Not in the swipe row: its cards stretch to the tallest one. */}
      {started && subtitlesShowing && !small && (
        <div className="flex flex-col gap-0.5 px-4 pt-2">
          <p className="text-xs text-muted-foreground">
            {t('subtitlesCredit')}
          </p>
          <TranslationNotice kind="content" />
        </div>
      )}
    </>
  );
}
