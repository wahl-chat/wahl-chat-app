# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""The feed job's subtitle step: a German and an English track per card video.

For each published debate card it fetches the Bundestag's subtitle file,
measures the one shift that puts the cues on the words, and stores the
shifted German file and its checked English translation in the env bucket.
It runs after the feed is published and the posters are cut, so neither a
slow video host nor a slow recogniser holds back the feed.

What counts against a speech, and what does not:

- A file the Bundestag has not published yet (the usual wait of a few days)
  is no failure at all: the speech is simply tried again next run.
- A host that times out or errors is the host's fault, not the speech's. It
  counts towards ``MAX_FAILURES_IN_A_ROW``, which ends the step for this run,
  and never against the speech.
- A speech with no clear shift, whose English the checks refused, or whose
  audio did not download within the full timeout counts one attempt; after
  ``MAX_SUBTITLE_ATTEMPTS`` it is left alone. A refused English keeps the
  German track: German readers lose nothing over it.

The step runs after the build, against the same deadline as the job's other
late steps (the time budget plus a short grace), which ends before the task's
hard cap. A speech starts only while ``SUBTITLE_SPEECH_RESERVE_S`` remain
before that deadline, so on a run whose build used most of its budget the step
makes nothing and a later run catches up. A speech's download and word timing
end in time for the deadline, and each card is stored as soon as it is made, so a
stop loses at most the speech in hand.
"""

from __future__ import annotations

import hashlib
import logging
import time
from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Literal, Optional, Protocol

import requests

from ingestion.connectors.manifesto_uploads.bucket_listing import storage_client
from ingestion.connectors.manifesto_uploads.storage_paths import bucket_for_env
from ingestion.feed.models import CardSubtitles, CardVideo, FeedItem
from ingestion.feed.posters import MAX_FAILURES_IN_A_ROW
from ingestion.feed.prompts import SUBTITLE_PROMPT_VERSION
from ingestion.feed.subtitles.sentences import (
    TimedSentence,
    cues_to_sentences,
    sentences_to_cues,
)
from ingestion.feed.subtitles.transcribe import (
    DOWNLOAD_TIMEOUT_S,
    DownloadTimeout,
    WORD_PROBE_MAX_S,
    TranscriptionError,
    WordTimer,
    default_word_timer,
    local_audio,
)
from ingestion.feed.subtitles.vtt import (
    Cue,
    content_id,
    fetch_bundestag_vtt,
    shift_cues,
    write_vtt,
)
from ingestion.feed.subtitles.word_shift import measure_shift_by_words

if TYPE_CHECKING:
    from google.cloud.storage import Bucket

logger = logging.getLogger(__name__)

# Under ``public/``: the only prefix the Storage rules let anyone read.
SUBTITLE_PREFIX = "public/feed/subtitles/"
# The path holds a hash of everything in the file, so a stored file never
# changes and may be cached for good.
SUBTITLE_CACHE_CONTROL = "public, max-age=31536000, immutable"
# Without the charset a browser may read the umlauts as Latin-1.
SUBTITLE_CONTENT_TYPE = "text/vtt; charset=utf-8"
# A card is done once it has a track in each.
SUBTITLE_LOCALES = ("de", "en")
MAX_SUBTITLE_ATTEMPTS = 3
# Word-timing time per speech, so a sitting day's debates fit the job's runs.
SPEECH_SECONDS = 60.0
# Worst case after the download: word timing stops starting calls
# ``WORD_PROBE_MAX_S`` before the deadline, so the last call ends by the
# deadline; the 20 s left cover the translation and the uploads.
LISTEN_AND_STORE_S = SPEECH_SECONDS + WORD_PROBE_MAX_S + 20.0
# What a speech may take at most: its full download and everything after.
SUBTITLE_SPEECH_RESERVE_S = DOWNLOAD_TIMEOUT_S + LISTEN_AND_STORE_S

# ``not_yet``: nothing failed, try again next run (the file is not out, or the
# time budget ended the speech). ``host_error``: the Bundestag, the video host
# or the bucket failed. ``no_shift``, ``translation_failed`` and
# ``audio_timeout`` count an attempt; ``audio_timeout`` is a host error too.
SubtitleOutcome = Literal[
    "written",
    "not_yet",
    "host_error",
    "audio_timeout",
    "no_shift",
    "translation_failed",
]
# The outcome, and the subtitles to store when there is anything new.
SubtitleResult = tuple[SubtitleOutcome, Optional[CardSubtitles]]
SubtitleMaker = Callable[[CardVideo], SubtitleResult]
# German sentences in, one English sentence each out, or None when refused.
Translate = Callable[[list[str]], Optional[list[str]]]
# Called with each card as soon as its subtitles changed.
StoreCard = Callable[[str, CardVideo], None]


class AudioSource(Protocol):
    """A video URL in, a local audio file to cut the clips from while open."""

    def __call__(
        self, video_url: str, *, timeout: float = ...
    ) -> AbstractContextManager[str]: ...


_COUNTED: frozenset[SubtitleOutcome] = frozenset(
    {"no_shift", "translation_failed", "audio_timeout"}
)
_HOST_FAILURES: frozenset[SubtitleOutcome] = frozenset({"host_error", "audio_timeout"})


def no_speech_after(
    grace_end: Optional[float], *, clock: Callable[[], float] = time.monotonic
) -> Callable[[], bool]:
    """``out_of_time`` for ``add_subtitles``: true once less than a speech's
    reserve is left before ``grace_end`` (a ``clock()`` reading)."""

    def out_of_time() -> bool:
        return grace_end is not None and grace_end - clock() < SUBTITLE_SPEECH_RESERVE_S

    return out_of_time


def subtitle_hash(cues: list[Cue], shift: float) -> str:
    """Names the files made from ``cues`` at ``shift``: a corrected source
    file, another shift or a new translation prompt makes new paths."""
    source = f"{write_vtt(cues)}\n{shift}\n{SUBTITLE_PROMPT_VERSION}"
    return hashlib.sha256(source.encode("utf-8")).hexdigest()[:20]


def track_path(content: str, key: str, locale: str) -> str:
    """The path under ``SUBTITLE_PREFIX``, as stored on the card."""
    return f"{content}/{key}.{locale}.vtt"


def _known_shift(previous: Optional[CardSubtitles], cues: list[Cue]) -> Optional[float]:
    """The stored shift while the German track was made from this very file:
    a retry for English then costs no listening."""
    if previous is None or previous.shift is None or "de" not in previous.tracks:
        return None
    if previous.source_hash != subtitle_hash(cues, previous.shift):
        return None
    return previous.shift


def subtitles_maker(
    env: Optional[str] = None,
    bucket: Optional["Bucket"] = None,
    transcribe: Optional[WordTimer] = None,
    fetch: Callable[[str], list[Cue]] = fetch_bundestag_vtt,
    *,
    translate: Translate,
    audio: AudioSource = local_audio,
    clock: Callable[[], float] = time.monotonic,
    deadline: Optional[float] = None,
) -> SubtitleMaker:
    """Makes and uploads a card's subtitles into the env's bucket.

    ``transcribe`` is the word timer and defaults to ``default_word_timer()``;
    it gets the path of the speech's downloaded audio. ``deadline`` (a
    ``clock()`` reading) is the end of the step's time: the download and the
    word timing end in time for it.
    """
    target = (
        bucket if bucket is not None else storage_client().bucket(bucket_for_env(env))
    )
    hear = transcribe if transcribe is not None else default_word_timer()
    if hear is None:
        raise ValueError("no speech recogniser available")

    def upload(content: str, key: str, locale: str, cues: list[Cue]) -> str:
        path = track_path(content, key, locale)
        blob = target.blob(SUBTITLE_PREFIX + path)
        if not blob.exists():
            blob.cache_control = SUBTITLE_CACHE_CONTROL
            blob.upload_from_string(
                write_vtt(cues),
                content_type=SUBTITLE_CONTENT_TYPE,
                predefined_acl="publicRead",
            )
        return path

    def download_timeout() -> float:
        if deadline is None:
            return DOWNLOAD_TIMEOUT_S
        return min(DOWNLOAD_TIMEOUT_S, deadline - clock() - LISTEN_AND_STORE_S)

    def measure(
        cues: list[Cue], video_url: str, timeout: float
    ) -> tuple[Optional[float], bool]:
        with audio(video_url, timeout=timeout) as path:
            listen_until = clock() + SPEECH_SECONDS
            run_capped = (
                deadline is not None and deadline - WORD_PROBE_MAX_S < listen_until
            )
            if deadline is not None:
                listen_until = min(listen_until, deadline - WORD_PROBE_MAX_S)
            result = measure_shift_by_words(
                cues, path, hear, deadline=listen_until, clock=clock
            )
        logger.info(
            "Shift for %s: %s (%d of %d probes agree, %d calls)",
            video_url,
            result.shift,
            result.hits,
            result.probes,
            result.calls,
        )
        # Only the run's end says nothing about the speech; one that cannot
        # finish within its own minute is a speech without a clear shift.
        return result.shift, result.out_of_time and run_capped

    def make(card: CardVideo) -> SubtitleResult:
        content = content_id(card.video_url)
        if content is None:
            return "not_yet", None
        try:
            cues = fetch(card.video_url)
        except requests.RequestException as exc:
            logger.warning("No subtitle file for %s: %s", card.video_url, exc)
            return "host_error", None
        if not cues:
            return "not_yet", None
        shift = _known_shift(card.subtitles, cues)
        if shift is None:
            timeout = download_timeout()
            if timeout <= 0:
                return "not_yet", None
            try:
                shift, out_of_time = measure(cues, card.video_url, timeout)
            except DownloadTimeout as exc:
                logger.warning("Could not download %s: %s", card.video_url, exc)
                # Only the full timeout says something about the speech; one
                # the step's time cut short is the run's end.
                if timeout < DOWNLOAD_TIMEOUT_S:
                    return "not_yet", None
                return "audio_timeout", None
            except TranscriptionError as exc:
                logger.warning("Could not listen to %s: %s", card.video_url, exc)
                return "host_error", None
            if shift is None:
                # Time that ran out says nothing about the speech.
                return ("not_yet" if out_of_time else "no_shift"), None
        key = subtitle_hash(cues, shift)
        shifted = shift_cues(cues, shift)
        german = CardSubtitles(
            shift=shift,
            tracks={"de": upload(content, key, "de", shifted)},
            source_hash=key,
        )
        sentences = cues_to_sentences(shifted)
        try:
            english = translate([s.text for s in sentences])
        except TimeoutError:
            return "not_yet", german
        if english is None:
            return "translation_failed", german
        timed = [
            TimedSentence(s.start, s.end, text) for s, text in zip(sentences, english)
        ]
        try:
            english_path = upload(content, key, "en", sentences_to_cues(timed))
        except Exception as exc:  # noqa: BLE001 — the German track stays
            logger.warning("English subtitles not stored for %s: %s", content, exc)
            return "host_error", german
        tracks = {**german.tracks, "en": english_path}
        return "written", german.model_copy(update={"tracks": tracks})

    return make


@dataclass
class SubtitleReport:
    # Card videos with new tracks, by item id: what readers will see.
    written: dict[str, CardVideo] = field(default_factory=dict)
    # Card videos whose tracks stayed as they were but whose attempts moved.
    attempted: dict[str, CardVideo] = field(default_factory=dict)
    failed: list[str] = field(default_factory=list)
    out_of_time: bool = False
    # Stopped after ``MAX_FAILURES_IN_A_ROW`` host errors.
    gave_up: bool = False


def _due(subtitles: CardSubtitles) -> bool:
    done = all(locale in subtitles.tracks for locale in SUBTITLE_LOCALES)
    return not done and subtitles.attempts < MAX_SUBTITLE_ATTEMPTS


def _merged(
    previous: CardSubtitles, made: Optional[CardSubtitles], counted: bool
) -> CardSubtitles:
    """What to store. A failure never takes away a track made from the same
    source and shift (a forced redo that fails at the same shift keeps what
    readers see). Tracks of another shift are dropped: English timed to the
    old shift would run early or late over the new German."""
    attempts = previous.attempts + (1 if counted else 0)
    if made is None:
        return previous.model_copy(update={"attempts": attempts})
    tracks = dict(made.tracks)
    if previous.source_hash == made.source_hash:
        tracks = {**previous.tracks, **made.tracks}
    return made.model_copy(update={"tracks": tracks, "attempts": attempts})


def add_subtitles(
    items: list[FeedItem],
    make: SubtitleMaker,
    out_of_time: Callable[[], bool] = lambda: False,
    *,
    force: bool = False,
    store: Optional[StoreCard] = None,
) -> SubtitleReport:
    """Make the subtitles of each published debate card that lacks a track,
    handing each changed card to ``store`` before the next speech starts.

    ``force`` redoes every card from scratch, measuring the shift again (see
    ``_merged`` for what a failed redo keeps).
    """
    report = SubtitleReport()
    in_a_row = 0
    for item in items:
        card = item.debate.card_video if item.debate is not None else None
        if item.status != "published" or card is None:
            continue
        previous = card.subtitles or CardSubtitles()
        if not force and not _due(previous):
            continue
        if out_of_time():
            report.out_of_time = True
            break
        if in_a_row >= MAX_FAILURES_IN_A_ROW:
            report.gave_up = True
            break
        asked = card.model_copy(update={"subtitles": None}) if force else card
        try:
            outcome, made = make(asked)
        except Exception as exc:  # noqa: BLE001 — one speech never stops a run
            logger.warning("No subtitles for %s: %s", card.video_url, exc)
            outcome, made = "host_error", None
        in_a_row = in_a_row + 1 if outcome in _HOST_FAILURES else 0
        if outcome not in ("written", "not_yet"):
            report.failed.append(item.id)
        stored = _merged(previous, made, outcome in _COUNTED)
        if stored == previous:
            continue
        updated = card.model_copy(update={"subtitles": stored})
        if store is not None:
            store(item.id, updated)
        if stored.tracks != previous.tracks:
            report.written[item.id] = updated
        else:
            report.attempted[item.id] = updated
    return report
