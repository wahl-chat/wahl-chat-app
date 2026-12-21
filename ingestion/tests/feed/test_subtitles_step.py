# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any, Optional

import pytest
import requests

from ingestion.feed.models import CardSubtitles, CardVideo, DebateFacts, FeedItem
from ingestion.feed.posters import MAX_FAILURES_IN_A_ROW
from ingestion.feed.subtitles import step
from ingestion.feed.subtitles.step import (
    MAX_SUBTITLE_ATTEMPTS,
    SUBTITLE_SPEECH_RESERVE_S,
    SubtitleResult,
    add_subtitles,
    subtitle_hash,
    subtitles_maker,
)
from ingestion.feed.subtitles.transcribe import (
    DOWNLOAD_TIMEOUT_S,
    DownloadTimeout,
    WORD_PROBE_MAX_S,
    HeardWord,
    TranscriptionError,
    WordTimer,
)
from ingestion.feed.subtitles.vtt import Cue, parse_vtt
from tests.feed.test_subtitles_shift import CUES, URL, _spoken_words


def fake(shift: float, cues: list[Cue] = CUES) -> WordTimer:
    """A word timer for a video that runs `shift` seconds behind the file."""
    words = _spoken_words(cues, lambda _: shift)

    def timer(audio: str, start: float, duration: float) -> list[HeardWord]:
        return [
            HeardWord(w.lower(), t - start)
            for t, w in words
            if start <= t < start + duration
        ]

    return timer


def deaf(audio: str, start: float, duration: float) -> list[HeardWord]:
    return []


DE = "2/aaaa.de.vtt"
EN = "2/aaaa.en.vtt"


def _item(item_id: str, subtitles: Optional[CardSubtitles] = None) -> FeedItem:
    # Only the id, the status and the card video matter to the step.
    card = CardVideo(video_url=URL, start=3.0, subtitles=subtitles)
    return FeedItem.model_construct(
        id=item_id,
        status="published",
        debate=DebateFacts.model_construct(card_video=card),
    )


class _Maker:
    """Answers each card with the next result, and records what it was asked."""

    def __init__(self, *results: SubtitleResult) -> None:
        self.results = list(results)
        self.asked: list[CardVideo] = []

    def __call__(self, card: CardVideo) -> SubtitleResult:
        self.asked.append(card)
        return self.results[min(len(self.asked), len(self.results)) - 1]


def _german(source_hash: str = "aaaa") -> CardSubtitles:
    return CardSubtitles(shift=2.0, tracks={"de": DE}, source_hash=source_hash)


def _both() -> CardSubtitles:
    return CardSubtitles(shift=2.0, tracks={"de": DE, "en": EN}, source_hash="aaaa")


def _rerun(items: list[FeedItem], report: step.SubtitleReport) -> list[FeedItem]:
    """The items as the next run reads them back."""
    stored = {**report.written, **report.attempted}
    out = []
    for item in items:
        card = stored.get(item.id)
        if card is not None:
            assert item.debate is not None
            debate = item.debate.model_copy(update={"card_video": card})
            item = item.model_copy(update={"debate": debate})
        out.append(item)
    return out


def test_skips_cards_that_have_tracks() -> None:
    items = [_item("a", _both())]
    maker = _Maker(("written", _both()))
    assert add_subtitles(items, maker, lambda: False).written == {}
    assert maker.asked == []
    # --force-subtitles redoes them, measuring afresh.
    redone = CardSubtitles(shift=3.0, tracks={"de": "2/b.de.vtt", "en": "2/b.en.vtt"})
    maker = _Maker(("written", redone.model_copy(update={"source_hash": "b"})))
    report = add_subtitles(items, maker, lambda: False, force=True)
    assert maker.asked[0].subtitles is None
    assert report.written["a"].subtitles is not None
    assert report.written["a"].subtitles.tracks == redone.tracks


def test_a_german_only_card_is_tried_again_for_english() -> None:
    items = [_item("a", _german().model_copy(update={"attempts": 1}))]
    maker = _Maker(("written", _both()))
    report = add_subtitles(items, maker, lambda: False)
    assert maker.asked[0].subtitles == items[0].debate.card_video.subtitles  # type: ignore[union-attr]
    written = report.written["a"].subtitles
    assert written is not None
    assert written.tracks == {"de": DE, "en": EN}
    assert written.attempts == 1


def test_not_yet_is_neither_failure_nor_attempt() -> None:
    items = [_item(f"d{n}") for n in range(MAX_FAILURES_IN_A_ROW + 2)]
    maker = _Maker(("not_yet", None))
    report = add_subtitles(items, maker, lambda: False)
    assert len(maker.asked) == len(items)
    assert not report.gave_up
    assert report.failed == []
    assert report.written == {} and report.attempted == {}


def test_host_errors_stop_after_three_in_a_row() -> None:
    items = [_item(f"d{n}") for n in range(10)]
    maker = _Maker(("host_error", None))
    report = add_subtitles(items, maker, lambda: False)
    assert report.gave_up
    assert len(maker.asked) == MAX_FAILURES_IN_A_ROW
    # A failing host is no fault of the speech: nothing is counted on it.
    assert report.attempted == {} and report.written == {}


def test_a_crashing_maker_counts_as_a_host_error() -> None:
    def crash(card: CardVideo) -> SubtitleResult:
        raise RuntimeError("bucket unavailable")

    report = add_subtitles([_item(f"d{n}") for n in range(5)], crash, lambda: False)
    assert report.gave_up
    assert len(report.failed) == MAX_FAILURES_IN_A_ROW


def test_no_shift_counts_an_attempt_and_stops_at_three() -> None:
    items = [_item("a")]
    maker = _Maker(("no_shift", None))
    for attempt in range(1, MAX_SUBTITLE_ATTEMPTS + 1):
        report = add_subtitles(items, maker, lambda: False)
        stored = report.attempted["a"].subtitles
        assert stored is not None
        assert (stored.attempts, stored.tracks, stored.shift) == (attempt, {}, None)
        assert report.failed == ["a"]
        assert report.written == {}
        items = _rerun(items, report)
    report = add_subtitles(items, maker, lambda: False)
    assert len(maker.asked) == MAX_SUBTITLE_ATTEMPTS
    assert report.attempted == {} and report.failed == []


def test_failed_english_keeps_german_and_counts_an_attempt() -> None:
    maker = _Maker(("translation_failed", _german()))
    report = add_subtitles([_item("a")], maker, lambda: False)
    stored = report.written["a"].subtitles
    assert stored is not None
    assert stored.tracks == {"de": DE}
    assert stored.attempts == 1
    assert report.failed == ["a"]


def test_a_repeated_english_failure_only_counts() -> None:
    items = [_item("a", _german().model_copy(update={"attempts": 1}))]
    report = add_subtitles(
        items, _Maker(("translation_failed", _german())), lambda: False
    )
    assert report.written == {}
    stored = report.attempted["a"].subtitles
    assert stored is not None and stored.attempts == 2
    assert stored.tracks == {"de": DE}


def test_a_forced_redo_that_fails_keeps_the_tracks_it_had() -> None:
    items = [_item("a", _both())]
    report = add_subtitles(items, _Maker(("no_shift", None)), lambda: False, force=True)
    stored = report.attempted["a"].subtitles
    assert stored is not None
    assert stored.tracks == _both().tracks
    report = add_subtitles(
        items, _Maker(("translation_failed", _german())), lambda: False, force=True
    )
    stored = report.attempted["a"].subtitles
    assert stored is not None and stored.tracks == _both().tracks


def test_nothing_is_asked_once_the_time_budget_is_spent() -> None:
    maker = _Maker(("written", _both()))
    report = add_subtitles([_item("a")], maker, lambda: True)
    assert report.out_of_time
    assert maker.asked == []


def test_unpublished_items_and_cards_without_video_are_skipped() -> None:
    hidden = _item("a").model_copy(update={"status": "retracted"})
    maker = _Maker(("written", _both()))
    assert add_subtitles([hidden], maker, lambda: False).written == {}
    assert maker.asked == []


# The maker, against fakes of the host, the bucket and the translation.


class _Blob:
    def __init__(self, name: str, exists: bool) -> None:
        self.name = name
        self._exists = exists
        self.cache_control: Optional[str] = None
        self.uploads: list[tuple[str, dict[str, Any]]] = []

    def exists(self) -> bool:
        return self._exists

    def upload_from_string(self, data: str, **kwargs: Any) -> None:
        self.uploads.append((data, kwargs))


class _Bucket:
    def __init__(self, exists: bool = False) -> None:
        self.exists = exists
        self.blobs: list[_Blob] = []

    def blob(self, name: str) -> _Blob:
        self.blobs.append(_Blob(name, self.exists))
        return self.blobs[-1]

    def uploaded(self) -> dict[str, tuple[str, dict[str, Any]]]:
        return {b.name: b.uploads[0] for b in self.blobs if b.uploads}


@contextmanager
def _same_url(video_url: str, *, timeout: float = 120.0) -> Iterator[str]:
    yield video_url


def _english(sentences: list[str]) -> Optional[list[str]]:
    return [f"In English: {s}" for s in sentences]


def _maker(
    bucket: _Bucket,
    *,
    cues: list[Cue] = CUES,
    shift: float = 2.0,
    translate: Any = _english,
    fetch: Any = None,
    audio: Any = _same_url,
) -> step.SubtitleMaker:
    return subtitles_maker(
        "dev",
        bucket=bucket,  # type: ignore[arg-type]
        transcribe=fake(shift),
        fetch=fetch or (lambda url: cues),
        translate=translate,
        audio=audio,
    )


def _card(subtitles: Optional[CardSubtitles] = None) -> CardVideo:
    return CardVideo(video_url=URL, start=3.0, subtitles=subtitles)


def test_upload_is_utf8_vtt_immutable_public() -> None:
    bucket = _Bucket()
    outcome, made = _maker(bucket)(_card())
    assert outcome == "written"
    assert made is not None and made.shift == 2.0
    key = subtitle_hash(CUES, 2.0)
    assert made.source_hash == key
    assert made.tracks == {"de": f"2/{key}.de.vtt", "en": f"2/{key}.en.vtt"}
    uploaded = bucket.uploaded()
    assert set(uploaded) == {f"public/feed/subtitles/{p}" for p in made.tracks.values()}
    for blob in bucket.blobs:
        assert blob.cache_control == "public, max-age=31536000, immutable"
    for _, kwargs in uploaded.values():
        assert kwargs == {
            "content_type": "text/vtt; charset=utf-8",
            "predefined_acl": "publicRead",
        }
    german = parse_vtt(uploaded[f"public/feed/subtitles/{made.tracks['de']}"][0])
    assert german[0] == Cue(CUES[0].start + 2.0, CUES[0].end + 2.0, CUES[0].text)
    english = parse_vtt(uploaded[f"public/feed/subtitles/{made.tracks['en']}"][0])
    assert english[0].text.startswith("In English:")
    assert english[0].start == pytest.approx(2.0)


def test_step_stores_shift_to_tenth() -> None:
    outcome, made = _maker(_Bucket(), shift=0.43)(_card())
    assert outcome == "written"
    assert made is not None and made.shift == 0.4


def test_a_stored_file_is_not_uploaded_again() -> None:
    bucket = _Bucket(exists=True)
    outcome, _ = _maker(bucket)(_card())
    assert outcome == "written"
    assert bucket.uploaded() == {}


def test_paths_change_with_the_shift() -> None:
    first = _maker(_Bucket(), shift=2.0)(_card())[1]
    second = _maker(_Bucket(), shift=3.0)(_card())[1]
    assert first is not None and second is not None
    assert (first.shift, second.shift) == (2.0, 3.0)
    assert first.tracks["de"] != second.tracks["de"]
    assert first.tracks["en"] != second.tracks["en"]
    assert subtitle_hash(CUES, 2.0) != subtitle_hash(CUES[1:], 2.0)


def test_the_hash_moves_with_the_prompt_version(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    before = subtitle_hash(CUES, 2.0)
    monkeypatch.setattr(step, "SUBTITLE_PROMPT_VERSION", "next")
    assert subtitle_hash(CUES, 2.0) != before
    assert len(before) == 20


def test_a_file_not_out_yet_is_not_yet() -> None:
    bucket = _Bucket()
    assert _maker(bucket, cues=[])(_card()) == ("not_yet", None)
    assert bucket.blobs == []


def test_an_unreachable_host_is_a_host_error() -> None:
    def down(url: str) -> list[Cue]:
        raise requests.ConnectionError("down")

    assert _maker(_Bucket(), fetch=down)(_card()) == ("host_error", None)


def test_a_failed_download_is_a_host_error() -> None:
    @contextmanager
    def failing(video_url: str, *, timeout: float = 120.0) -> Iterator[str]:
        raise TranscriptionError("ffmpeg timed out")
        yield video_url

    assert _maker(_Bucket(), audio=failing)(_card()) == ("host_error", None)


def test_the_audio_is_downloaded_once_and_the_clips_cut_from_it() -> None:
    opened: list[str] = []
    heard: list[str] = []
    spoken = fake(2.0)

    @contextmanager
    def local(video_url: str, *, timeout: float = 120.0) -> Iterator[str]:
        opened.append(video_url)
        yield "/tmp/speech.wav"

    def transcribe(path: str, start: float, duration: float) -> list[HeardWord]:
        heard.append(path)
        return spoken(path, start, duration)

    make = subtitles_maker(
        "dev",
        bucket=_Bucket(),  # type: ignore[arg-type]
        transcribe=transcribe,
        fetch=lambda url: CUES,
        translate=_english,
        audio=local,
    )
    assert make(_card())[0] == "written"
    assert opened == [URL]
    assert heard and set(heard) == {"/tmp/speech.wav"}


def test_no_clear_shift_writes_nothing() -> None:
    bucket = _Bucket()
    unheard = subtitles_maker(
        "dev",
        bucket=bucket,  # type: ignore[arg-type]
        transcribe=deaf,
        fetch=lambda url: CUES,
        translate=_english,
        audio=_same_url,
    )
    assert unheard(_card()) == ("no_shift", None)
    assert bucket.blobs == []


def test_a_speech_stops_listening_after_its_minute() -> None:
    clock = iter([0.0, *[61.0] * 100])
    make = subtitles_maker(
        "dev",
        bucket=_Bucket(),  # type: ignore[arg-type]
        transcribe=fake(2.0),
        fetch=lambda url: CUES,
        translate=_english,
        audio=_same_url,
        clock=lambda: next(clock),
    )
    assert make(_card()) == ("no_shift", None)


def test_refused_english_keeps_the_german_file() -> None:
    bucket = _Bucket()
    outcome, made = _maker(bucket, translate=lambda s: None)(_card())
    assert outcome == "translation_failed"
    assert made is not None
    assert set(made.tracks) == {"de"}
    assert len(bucket.uploaded()) == 1


def test_a_translation_cut_by_the_time_budget_keeps_the_german_file() -> None:
    def cut(sentences: list[str]) -> Optional[list[str]]:
        raise TimeoutError("time budget spent")

    outcome, made = _maker(_Bucket(), translate=cut)(_card())
    assert outcome == "not_yet"
    assert made is not None and set(made.tracks) == {"de"}


def test_a_known_shift_is_not_measured_again() -> None:
    key = subtitle_hash(CUES, 2.0)
    german = CardSubtitles(shift=2.0, tracks={"de": f"2/{key}.de.vtt"}, source_hash=key)

    def not_called(*_: Any) -> list[HeardWord]:
        raise AssertionError("the stored shift still fits the file")

    make = subtitles_maker(
        "dev",
        bucket=_Bucket(),  # type: ignore[arg-type]
        transcribe=not_called,
        fetch=lambda url: CUES,
        translate=_english,
        audio=_same_url,
    )
    outcome, made = make(_card(german))
    assert outcome == "written"
    assert made is not None and set(made.tracks) == {"de", "en"}


def test_a_changed_file_is_measured_again() -> None:
    german = CardSubtitles(shift=2.0, tracks={"de": "2/old.de.vtt"}, source_hash="old")
    outcome, made = _maker(_Bucket(), shift=3.0)(_card(german))
    assert outcome == "written"
    assert made is not None and made.shift == 3.0


def test_a_video_without_a_bundestag_id_gets_nothing() -> None:
    card = CardVideo(video_url="https://video/s1.mp4", start=0.0)
    assert _maker(_Bucket())(card) == ("not_yet", None)


def test_card_videos_stored_without_subtitles_still_validate() -> None:
    card = CardVideo.model_validate({"video_url": URL, "start": 3.0})
    assert card.subtitles is None
    with pytest.raises(ValueError):
        CardSubtitles.model_validate({"tracks": {}, "unknown": 1})


def test_a_failed_english_upload_keeps_the_german_track() -> None:
    class _Flaky(_Bucket):
        def blob(self, name: str) -> _Blob:
            blob = super().blob(name)
            if name.endswith(".en.vtt"):

                def refuse(data: str, **kwargs: Any) -> None:
                    raise RuntimeError("503")

                blob.upload_from_string = refuse  # type: ignore[method-assign]
            return blob

    outcome, made = _maker(_Flaky())(_card())
    assert outcome == "host_error"
    assert made is not None and set(made.tracks) == {"de"}


def test_a_forced_redo_at_a_new_shift_drops_the_old_english() -> None:
    # The old English was timed to the old shift: shown over the new German
    # timing it would run early or late.
    items = [_item("a", _both())]
    moved = CardSubtitles(shift=3.0, tracks={"de": "2/bbbb.de.vtt"}, source_hash="bbbb")
    report = add_subtitles(
        items, _Maker(("translation_failed", moved)), lambda: False, force=True
    )
    stored = report.written["a"].subtitles
    assert stored is not None
    assert stored.tracks == {"de": "2/bbbb.de.vtt"}
    assert stored.attempts == 1


def test_each_card_is_stored_as_soon_as_it_is_made() -> None:
    # A job killed mid-step keeps every card made before it.
    events: list[str] = []

    def make(card: CardVideo) -> SubtitleResult:
        events.append("make")
        return ("no_shift", None) if len(events) > 2 else ("written", _both())

    def store(item_id: str, card: CardVideo) -> None:
        events.append(f"store {item_id}")

    add_subtitles([_item("a"), _item("b")], make, lambda: False, store=store)
    assert events == ["make", "store a", "make", "store b"]


def test_a_download_timeout_counts_an_attempt() -> None:
    items = [_item(f"d{n}") for n in range(5)]
    report = add_subtitles(items, _Maker(("audio_timeout", None)), lambda: False)
    stored = report.attempted["d0"].subtitles
    assert stored is not None and stored.attempts == 1
    # The host is failing too: the step stops like on any host error.
    assert report.gave_up and len(report.attempted) == MAX_FAILURES_IN_A_ROW


class _Clock:
    def __init__(self, now: float) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


def test_no_speech_starts_without_its_reserve_of_time() -> None:
    clock = _Clock(0.0)
    out_of_time = step.no_speech_after(1000.0, clock=clock)
    clock.now = 1000.0 - SUBTITLE_SPEECH_RESERVE_S
    assert not out_of_time()
    clock.now += 1
    assert out_of_time()
    assert not step.no_speech_after(None, clock=clock)()


def _timed_maker(
    clock: _Clock, grace_end: float, opened: list[float], audio: Any = None
) -> step.SubtitleMaker:
    @contextmanager
    def local(video_url: str, *, timeout: float = DOWNLOAD_TIMEOUT_S) -> Iterator[str]:
        opened.append(timeout)
        yield video_url

    return subtitles_maker(
        "dev",
        bucket=_Bucket(),  # type: ignore[arg-type]
        transcribe=fake(2.0),
        fetch=lambda url: CUES,
        translate=_english,
        audio=audio or local,
        clock=clock,
        deadline=grace_end,
    )


def test_the_download_ends_in_time_to_listen_and_store() -> None:
    opened: list[float] = []
    assert _timed_maker(_Clock(0.0), 10_000.0, opened)(_card())[0] == "written"
    assert opened == [DOWNLOAD_TIMEOUT_S]
    opened.clear()
    # Late in the grace the download gets what listening and storing leave.
    _timed_maker(_Clock(0.0), 150.0, opened)(_card())
    assert opened == [150.0 - step.LISTEN_AND_STORE_S]


def test_no_download_starts_without_time_to_listen() -> None:
    opened: list[float] = []
    made = _timed_maker(_Clock(0.0), step.LISTEN_AND_STORE_S, opened)(_card())
    assert made == ("not_yet", None)
    assert opened == []


def test_listening_ends_with_the_grace(monkeypatch: pytest.MonkeyPatch) -> None:
    deadlines: list[Optional[float]] = []
    measure = step.measure_shift_by_words

    def spy(*args: Any, deadline: Optional[float] = None, **kwargs: Any) -> Any:
        deadlines.append(deadline)
        return measure(*args, deadline=deadline, **kwargs)

    monkeypatch.setattr(step, "measure_shift_by_words", spy)
    _timed_maker(_Clock(0.0), 10_000.0, [])(_card())
    clock = _Clock(0.0)
    grace_end = step.LISTEN_AND_STORE_S + 40.0

    @contextmanager
    def slow(video_url: str, *, timeout: float = DOWNLOAD_TIMEOUT_S) -> Iterator[str]:
        clock.now = 100.0  # the download took most of what was left
        yield video_url

    _timed_maker(clock, grace_end, [], audio=slow)(_card())
    assert deadlines == [step.SPEECH_SECONDS, grace_end - WORD_PROBE_MAX_S]


def test_the_last_probe_ends_by_the_deadline_and_the_download_leaves_room() -> None:
    assert WORD_PROBE_MAX_S == 45
    assert step.LISTEN_AND_STORE_S == step.SPEECH_SECONDS + WORD_PROBE_MAX_S + 20.0
    assert step.LISTEN_AND_STORE_S == 125.0


def test_a_download_gets_the_deadline_minus_what_follows() -> None:
    opened: list[float] = []
    _timed_maker(_Clock(10.0), 200.0, opened)(_card())
    assert opened == [min(DOWNLOAD_TIMEOUT_S, 200.0 - 10.0 - 125.0)]


def test_a_download_that_times_out_in_full_is_an_audio_timeout() -> None:
    @contextmanager
    def slow(video_url: str, *, timeout: float = DOWNLOAD_TIMEOUT_S) -> Iterator[str]:
        raise DownloadTimeout(f"timed out after {timeout} s")
        yield video_url

    full = _timed_maker(_Clock(0.0), 10_000.0, [], audio=slow)
    assert full(_card()) == ("audio_timeout", None)
    # One the grace cut short says nothing about the speech.
    cut = _timed_maker(_Clock(0.0), 150.0, [], audio=slow)
    assert cut(_card()) == ("not_yet", None)


def test_the_reserve_covers_a_full_download_and_what_follows() -> None:
    assert SUBTITLE_SPEECH_RESERVE_S >= DOWNLOAD_TIMEOUT_S + step.LISTEN_AND_STORE_S


def test_a_speech_cut_by_the_runs_end_is_not_yet_and_counts_nothing() -> None:
    clock = _Clock(0.0)
    grace_end = step.LISTEN_AND_STORE_S + 40.0

    @contextmanager
    def slow(video_url: str, *, timeout: float = DOWNLOAD_TIMEOUT_S) -> Iterator[str]:
        clock.now = grace_end  # no time left to listen once the download is done
        yield video_url

    made = _timed_maker(clock, grace_end, [], audio=slow)(_card())
    assert made == ("not_yet", None)


def test_a_speech_cut_by_its_own_minute_still_counts_with_a_late_deadline() -> None:
    # The grace is far away, so the speech's minute is the binding cap.
    ticks = iter([0.0, 0.0, *[100.0] * 100])
    made = subtitles_maker(
        "dev",
        bucket=_Bucket(),  # type: ignore[arg-type]
        transcribe=fake(2.0),
        fetch=lambda url: CUES,
        translate=_english,
        audio=_same_url,
        clock=lambda: next(ticks),
        deadline=10_000.0,
    )(_card())
    assert made == ("no_shift", None)
