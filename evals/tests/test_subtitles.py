# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from __future__ import annotations

import json
import statistics
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import pytest

from ingestion.feed.subtitles.transcribe import (
    HeardWord,
    TranscriptionError,
    WordTimer,
)
from ingestion.feed.subtitles.vtt import Cue
from wahlchat_evals import subtitles

URL = "https://example.invalid/app1/2/2_h264.mp4"


def _result(
    expected: float,
    found: float | None,
    *,
    calls: int = 10,
    seconds: float = 20.0,
    error: str | None = None,
) -> subtitles.SpeechResult:
    return subtitles.SpeechResult(URL, expected, found, calls, seconds, error)


def test_agreement_counts_shifts_within_half_a_second() -> None:
    score = subtitles.score(
        "whisper",
        [
            _result(2.0, 2.0),
            _result(2.0, 2.5),
            _result(2.0, 1.5),
            _result(2.0, 3.0),
            _result(2.0, None),
        ],
    )
    assert score.speeches == 5
    assert score.agreed == 3


def test_none_rate_and_errors_are_counted_apart() -> None:
    score = subtitles.score(
        "gemini",
        [
            _result(1.0, None),
            _result(1.0, None),
            _result(1.0, None, error="TimeoutError: slow"),
            _result(1.0, 1.0),
        ],
    )
    assert score.none_count == 2
    assert score.errors == 1
    assert score.agreed == 1


def test_wrong_shifts_are_counted_apart_from_none_with_their_sign() -> None:
    # A found shift above gold moves every line after the words: late.
    score = subtitles.score(
        "whisper",
        [
            _result(2.0, 2.5),
            _result(2.0, 3.0),
            _result(2.0, 4.0),
            _result(2.0, 0.0),
            _result(2.0, None),
            _result(2.0, 9.0, error="TimeoutError: slow"),
        ],
    )
    assert score.wrong_offsets == [1.0, 2.0, -2.0]
    assert (score.wrong, score.early, score.late) == (3, 1, 2)
    assert score.none_count == 1
    text = subtitles.format_score(score)
    assert "wrong (found, more than 0.5 s off gold): 3/6" in text
    assert "1 early, 2 late" in text
    assert "+1.0, +2.0, -2.0" in text


def test_the_distribution_lists_each_found_shift_once_in_order() -> None:
    score = subtitles.score(
        "whisper",
        [_result(0, 3.0), _result(0, -1.0), _result(0, 3.0), _result(0, None)],
    )
    assert score.distribution == {-1.0: 1, 3.0: 2}


def test_means_and_slow_speeches() -> None:
    score = subtitles.score(
        "whisper",
        [_result(0, 0, calls=9, seconds=10.0), _result(0, 0, calls=15, seconds=70.0)],
    )
    assert score.mean_calls == 12
    assert score.mean_seconds == 40
    assert score.over_time == 1


def test_no_speeches_scores_zero_without_dividing_by_it() -> None:
    score = subtitles.score("whisper", [])
    assert (score.speeches, score.agreed, score.mean_calls) == (0, 0, 0)


def test_the_report_names_the_figures_the_choice_rests_on() -> None:
    text = subtitles.format_score(
        subtitles.score("whisper", [_result(2.0, 2.0), _result(2.0, None)])
    )
    assert "whisper" in text
    assert "1/2" in text
    assert "None" in text
    assert "+2.0" in text


def test_only_entries_checked_by_ear_are_gold(tmp_path: Path) -> None:
    path = tmp_path / "gold.json"
    path.write_text(
        json.dumps(
            [
                {"video_url": "a", "shift": 1.0, "checked_by_ear": True},
                {"video_url": "b", "shift": 2.0, "checked_by_ear": False},
                {"video_url": "c", "shift": 3.0},
            ]
        )
    )
    gold = subtitles.checked_gold(subtitles.load_gold(path))
    assert gold == [subtitles.GoldEntry("a", 1.0)]


def test_a_run_times_each_speech_and_keeps_errors_as_results() -> None:
    cues = [Cue(float(i), float(i) + 1, "eins zwei drei vier") for i in range(3)]
    gold = [subtitles.GoldEntry("ok", 1.0), subtitles.GoldEntry("down", 1.0)]

    def fetch(video_url: str) -> list[Cue]:
        if video_url == "down":
            raise ConnectionError("host down")
        return cues

    def transcribe(video_url: str, start: float, duration: float) -> str:
        return ""

    ticks = iter([0.0, 4.0, 10.0, 11.0])
    results = subtitles.run_engine(
        transcribe, gold, fetch=fetch, clock=lambda: next(ticks)
    )
    assert results[0].video_url == "ok"
    assert results[0].found is None and results[0].error is None
    assert results[0].seconds == 4.0
    assert results[1].error is not None and "host down" in results[1].error


def _speech_heard_at(shift: float) -> tuple[list[Cue], subtitles.Transcriber]:
    """Cues whose words are heard `shift` seconds after the file says."""
    words = "Haushalt Bürger Wirtschaft Energie Zukunft Schule Arbeit Rente".split()
    cues = [
        Cue(
            4.0 * i,
            4.0 * i + 4.0,
            " ".join(words[i % 8 :] + words[: i % 8]),
        )
        for i in range(20)
    ]

    def transcribe(video_url: str, start: float, duration: float) -> str:
        # The clip hears a cue only if it opens within a second before it.
        for cue in cues:
            spoken = cue.start + shift
            if spoken - 1.0 <= start <= spoken:
                return cue.text
        return ""

    return cues, transcribe


def test_the_gold_scan_picks_the_latest_shift_with_most_hits() -> None:
    cues, transcribe = _speech_heard_at(2.7)
    hits = subtitles.scan_shifts(cues, URL, transcribe)
    assert set(hits) >= {float(s) for s in range(-2, 9)}
    # 2 and 2.5 both hit every probe; the later one is closer to the words.
    assert subtitles.best_shift(hits) == 2.5


def test_no_gold_shift_without_a_hit() -> None:
    assert subtitles.best_shift({0.0: 0, 1.0: 0}) is None


def test_make_gold_appends_unchecked_entries_and_keeps_existing_ones(
    tmp_path: Path,
) -> None:
    path = tmp_path / "gold.json"
    kept = {"video_url": "old", "shift": 1.0, "checked_by_ear": True}
    path.write_text(json.dumps([kept]))
    cues, transcribe = _speech_heard_at(2.0)

    run = subtitles.make_gold(
        ["old", URL],
        transcribe,
        path,
        fetch=lambda video_url: cues,
    )
    entries = json.loads(path.read_text())
    assert entries[0] == kept
    assert (run.written, run.skipped) == (1, 0)
    new = entries[1]
    assert new["video_url"] == URL
    assert new["shift"] == 2.0
    assert new["checked_by_ear"] is False
    # Where to listen for the check by ear.
    assert new["listen_at"] == pytest.approx(new["listen_cue_start"] + 2.0)


def test_video_lists_accept_urls_and_card_videos(tmp_path: Path) -> None:
    path = tmp_path / "videos.json"
    path.write_text(json.dumps(["a", {"video_url": "b", "start": 3.0}, "a"]))
    assert subtitles.read_video_list(path) == ["a", "b"]


def test_a_failing_video_is_skipped_and_the_rest_drafted(tmp_path: Path) -> None:
    path = tmp_path / "gold.json"
    cues, transcribe = _speech_heard_at(2.0)

    def fetch(video_url: str) -> list[Cue]:
        if video_url == "down":
            raise ConnectionError("host down")
        return cues

    run = subtitles.make_gold(["down", URL], transcribe, path, fetch=fetch)
    assert (run.written, run.skipped) == (1, 1)
    assert [e["video_url"] for e in json.loads(path.read_text())] == [URL]


def test_the_scan_retries_a_failed_probe_once(tmp_path: Path) -> None:
    cues, heard = _speech_heard_at(2.0)
    failed: set[float] = set()

    def flaky(video_url: str, start: float, duration: float) -> str:
        if start not in failed:
            failed.add(start)
            raise TranscriptionError("ffmpeg cut timed out after 15 s")
        return heard(video_url, start, duration)

    hits = subtitles.scan_shifts(cues, URL, flaky)
    assert subtitles.best_shift(hits) == 2.0


def test_a_probe_failing_twice_is_a_miss() -> None:
    cues, heard = _speech_heard_at(2.0)
    first_probe = subtitles.choose_probes(cues)[0]

    def broken_first(video_url: str, start: float, duration: float) -> str:
        if abs(start - (first_probe.start + 2.0)) < 1e-9:
            raise TranscriptionError("ffmpeg cut timed out after 15 s")
        return heard(video_url, start, duration)

    hits = subtitles.scan_shifts(cues, URL, broken_first)
    probes = len(subtitles.choose_probes(cues))
    assert hits[2.0] == probes - 1


def test_the_eval_gives_each_speech_the_step_s_deadline() -> None:
    cues, _ = _speech_heard_at(2.0)
    now = [0.0]

    def slow(video_url: str, start: float, duration: float) -> str:
        now[0] += 25.0
        return ""

    (result,) = subtitles.run_engine(
        slow,
        [subtitles.GoldEntry(URL, 2.0)],
        fetch=lambda _: cues,
        clock=lambda: now[0],
    )
    # Calls start at 0, 25 and 50 s; at 75 s the 60 s deadline has passed.
    assert result.calls == 3
    assert result.found is None and result.error is None


# --- Word-timing method ------------------------------------------------------

_WORDS = "Haushalt Bürger Wirtschaft Energie Zukunft Schule Arbeit Rente".split()


def _word_cues() -> list[Cue]:
    return [
        Cue(
            10.0 * i,
            10.0 * i + 4.0,
            f"{_WORDS[i % 8]} {_WORDS[(i + 1) % 8]} {_WORDS[(i + 2) % 8]} und mehr",
        )
        for i in range(12)
    ]


def _timer_heard_at(cues: list[Cue], shift: float) -> WordTimer:
    """A word timer for audio in which every cue is heard `shift` s late."""

    def timer(path: str, start: float, duration: float) -> list[HeardWord]:
        heard: list[HeardWord] = []
        for cue in cues:
            at = cue.start + shift
            if start <= at <= start + duration:
                for i, word in enumerate(cue.text.lower().split()):
                    heard.append(HeardWord(word, at - start + 0.4 * i))
        return heard

    return timer


@contextmanager
def _audio(video_url: str) -> Iterator[str]:
    yield "speech.wav"


def test_the_words_method_scores_a_found_shift() -> None:
    cues = _word_cues()
    (result,) = subtitles.run_words(
        _timer_heard_at(cues, 2.0),
        [subtitles.GoldEntry(URL, 2.0)],
        fetch=lambda _: cues,
        audio=_audio,
    )
    assert result.found == 2.0 and result.error is None
    assert result.calls == 6
    score = subtitles.score("words", [result])
    assert score.agreed == 1


def test_the_words_method_scores_a_wrong_shift_with_its_sign() -> None:
    cues = _word_cues()
    (result,) = subtitles.run_words(
        _timer_heard_at(cues, 4.0),
        [subtitles.GoldEntry(URL, 2.0)],
        fetch=lambda _: cues,
        audio=_audio,
    )
    score = subtitles.score("words", [result])
    assert score.wrong_offsets == [2.0] and score.late == 1


def test_the_words_method_keeps_none_and_errors() -> None:
    cues = _word_cues()

    def deaf(path: str, start: float, duration: float) -> list[HeardWord]:
        return []

    def broken(video_url: str) -> list[Cue]:
        raise ConnectionError("host down")

    (none,) = subtitles.run_words(
        deaf, [subtitles.GoldEntry(URL, 2.0)], fetch=lambda _: cues, audio=_audio
    )
    (error,) = subtitles.run_words(
        deaf, [subtitles.GoldEntry(URL, 2.0)], fetch=broken, audio=_audio
    )
    assert none.found is None and none.error is None
    assert error.error is not None and "host down" in error.error


def test_seconds_cover_the_finder_not_the_download() -> None:
    cues = _word_cues()
    now = [0.0]

    @contextmanager
    def slow_download(video_url: str) -> Iterator[str]:
        now[0] += 300.0
        yield "speech.wav"

    inner = _timer_heard_at(cues, 2.0)

    def timer(path: str, start: float, duration: float) -> list[HeardWord]:
        now[0] += 3.0
        return inner(path, start, duration)

    (result,) = subtitles.run_words(
        timer,
        [subtitles.GoldEntry(URL, 2.0)],
        fetch=lambda _: cues,
        audio=slow_download,
        clock=lambda: now[0],
    )
    assert result.seconds == 18.0


def test_the_words_method_gives_each_speech_the_step_s_deadline() -> None:
    cues = _word_cues()
    now = [0.0]

    def slow(path: str, start: float, duration: float) -> list[HeardWord]:
        now[0] += 25.0
        return []

    (result,) = subtitles.run_words(
        slow,
        [subtitles.GoldEntry(URL, 2.0)],
        fetch=lambda _: cues,
        audio=_audio,
        clock=lambda: now[0],
    )
    assert result.calls == 3


def test_two_gold_files_are_scored_apart_under_their_names(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    cues = _word_cues()
    for name in ("gold.json", "heldout.json"):
        (tmp_path / name).write_text(
            json.dumps([{"video_url": name, "shift": 2.0, "checked_by_ear": True}])
        )
    monkeypatch.setattr(
        subtitles, "default_word_timer", lambda: _timer_heard_at(cues, 2.0)
    )
    status = subtitles.evaluate(
        [],
        [tmp_path / "gold.json", tmp_path / "heldout.json"],
        "words",
        fetch=lambda _: cues,
        audio=_audio,
    )
    out = capsys.readouterr().out
    assert status == 0
    assert "== gold.json ==" in out and "== heldout.json ==" in out
    assert out.count("within 0.5 s of gold: 1/1") == 2


def test_make_gold_by_words_writes_the_finder_s_shift(tmp_path: Path) -> None:
    path = tmp_path / "gold.json"
    kept = {"video_url": "old", "shift": 1.0, "checked_by_ear": True}
    path.write_text(json.dumps([kept]))
    cues = _word_cues()
    run = subtitles.make_gold_by_words(
        ["old", URL],
        _timer_heard_at(cues, 2.0),
        path,
        fetch=lambda _: cues,
        audio=_audio,
    )
    entries = json.loads(path.read_text())
    assert entries[0] == kept and (run.written, run.skipped) == (1, 0)
    new = entries[1]
    assert new["shift"] == 2.0 and new["checked_by_ear"] is False
    assert new["listen_at"] == pytest.approx(new["listen_cue_start"] + 2.0)


def test_make_gold_by_words_falls_back_to_the_median_of_the_estimates(
    tmp_path: Path,
) -> None:
    path = tmp_path / "gold.json"
    cues = _word_cues()
    probes = subtitles.choose_probes(cues)
    # Only three probes are heard: too few agree for the finder, but the
    # median of what was heard is still a starting point.
    heard_starts = {subtitles.clip_window(c)[0] for c in probes[:3]}
    inner = _timer_heard_at(cues, 1.04)

    def timer(audio: str, start: float, duration: float) -> list[HeardWord]:
        return inner(audio, start, duration) if start in heard_starts else []

    assert subtitles.measure_shift_by_words(cues, "x.wav", timer).shift is None
    run = subtitles.make_gold_by_words(
        [URL], timer, path, fetch=lambda _: cues, audio=_audio
    )
    (entry,) = json.loads(path.read_text())
    assert run.written == 1
    assert entry["estimates"]
    assert entry["shift"] == round(statistics.median(entry["estimates"]), 1)
    assert entry["checked_by_ear"] is False


def test_make_gold_refuses_several_gold_files(tmp_path: Path) -> None:
    with pytest.raises(SystemExit):
        subtitles.main(
            [
                "--make-gold",
                "--videos",
                URL,
                "--gold",
                str(tmp_path / "a.json"),
                "--gold",
                str(tmp_path / "b.json"),
            ]
        )


def test_make_gold_by_words_skips_a_video_nothing_was_heard_in(
    tmp_path: Path,
) -> None:
    path = tmp_path / "gold.json"
    cues = _word_cues()
    run = subtitles.make_gold_by_words(
        [URL],
        lambda audio, start, duration: [],
        path,
        fetch=lambda _: cues,
        audio=_audio,
    )
    assert (run.written, run.skipped) == (0, 1)
    assert not path.exists()
