import type { Locale } from '@/i18n/locales';
import type { StorageLike } from '@/lib/browser-storage';
import { saveSubtitlesChoice, subtitlesOn } from './subtitles';

// The parts of a <video> the subtitle logic touches, so tests can pass a fake.
type Listenable = {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
};

type TrackLike = { kind: string; language: string; mode: TextTrackMode };

export type SubtitleVideo = Listenable & {
  readyState: number;
  textTracks: Listenable & ArrayLike<TrackLike>;
};

// `HTMLMediaElement.HAVE_METADATA`, spelled out so this runs outside a DOM.
const HAVE_METADATA = 1;

type SubtitleModeOptions = {
  srclang: Locale;
  locale: Locale;
  storage: () => StorageLike | null;
  /** Whether this player has played yet; see `watchSubtitleMode`. */
  hasPlayed: () => boolean;
  onShowing: (showing: boolean) => void;
  /** The reader switched subtitles; the choice is already saved. */
  onToggled: (on: boolean) => void;
};

/**
 * Keeps the subtitle track's mode on the reader's choice, and the choice on
 * what the reader picks in the browser's own controls. Returns a cleanup.
 *
 * The video loads nothing before play, and Safari picks tracks itself while
 * loading, which can overwrite a mode set earlier: so the mode is set again
 * on `loadedmetadata` and `play`. The `change` listener reads the real mode,
 * so the saved choice never disagrees with the screen, whichever way the
 * reader switched (menu, fullscreen player). A change that matches the saved
 * choice is our own. A change before the first play is the browser's (its
 * own pick while loading, or after a language switch), never the reader's,
 * since the controls only show once playing: it is not saved.
 */
export function watchSubtitleMode(
  video: SubtitleVideo,
  options: SubtitleModeOptions,
): () => void {
  const { srclang, locale, storage, hasPlayed, onShowing, onToggled } = options;
  const tracks = video.textTracks;
  const current = () =>
    Array.from(tracks).find(
      (track) => track.kind === 'subtitles' && track.language === srclang,
    );
  const apply = () => {
    const track = current();
    if (!track) {
      return;
    }
    const wanted = subtitlesOn(locale, storage()) ? 'showing' : 'disabled';
    if (track.mode !== wanted) {
      track.mode = wanted;
    }
    onShowing(track.mode === 'showing');
  };
  const onChange = () => {
    const track = current();
    if (!track || !hasPlayed()) {
      return;
    }
    const on = track.mode === 'showing';
    onShowing(on);
    const store = storage();
    if (on !== subtitlesOn(locale, store)) {
      saveSubtitlesChoice(locale, on, store);
      onToggled(on);
    }
  };
  // A language switch can swap the track under a video that already plays.
  if (video.readyState >= HAVE_METADATA) {
    apply();
  }
  video.addEventListener('loadedmetadata', apply);
  video.addEventListener('play', apply);
  tracks.addEventListener('change', onChange);
  return () => {
    video.removeEventListener('loadedmetadata', apply);
    video.removeEventListener('play', apply);
    tracks.removeEventListener('change', onChange);
  };
}

/**
 * Says when a player's first watch happens: the first moment it plays with
 * sound. The detail view starts muted on its own as it opens, so counting
 * any play would count opened dialogs, not readers who chose to watch; a
 * resume after a pause is the same watch.
 */
export function createWatchCounter() {
  let counted = false;
  const claim = () => {
    if (counted) {
      return false;
    }
    counted = true;
    return true;
  };
  return {
    /** On `play`; true when this play is the watch to count. */
    played: (muted: boolean) => !muted && claim(),
    /** When the reader unmutes; true when that is the watch to count. */
    unmuted: (paused: boolean) => !paused && claim(),
  };
}
