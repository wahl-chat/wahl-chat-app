# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from __future__ import annotations

import json
from pathlib import Path

import pytest

from ingestion.feed.subtitles.transcribe import TranscriptionError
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
