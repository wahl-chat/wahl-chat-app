# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from __future__ import annotations

from collections.abc import Sequence

import pytest

from ingestion.feed.subtitles.transcribe import HeardWord, WordTimer
from ingestion.feed.subtitles.vtt import Cue
from ingestion.feed.subtitles.word_shift import (
    clip_window,
    estimate,
    measure_shift_by_words,
)

URL = "https://example.invalid/app1/2/2_h264.mp4"

# Six distinct openings, so every probe can be told apart by its words.
_OPENINGS = (
    "Haushalt Bürger Wirtschaft Energie",
    "Zukunft Schule Arbeit Rente",
    "Kommune Steuer Wohnung Pflege",
    "Familie Kinder Freiheit Würde",
    "Ausschuss Bericht Vorlage Debatte",
    "Investition Industrie Handwerk Forschung",
)


def _heard(*words: tuple[str, float]) -> list[HeardWord]:
    return [HeardWord(word=w, start=s) for w, s in words]


def _speech(count: int = 6) -> list[Cue]:
    """`count` usable cues, 100 s apart, so `choose_probes` takes each once."""
    return [
        Cue(start=100.0 + 100.0 * i, end=104.0 + 100.0 * i, text=_OPENINGS[i])
        for i in range(count)
    ]


def _timer_for(
    cues: Sequence[Cue], shifts: Sequence[float | None], calls: list[float]
) -> WordTimer:
    """A timer that hears each cue's words at `cue.start + shift` (None: noise)."""
    by_start = {cue.start: (cue, shift) for cue, shift in zip(cues, shifts)}

    def timer(audio: str, start: float, duration: float) -> list[HeardWord]:
        calls.append(start)
        cue, shift = next(
            by_start[s] for s in by_start if clip_window(by_start[s][0])[0] == start
        )
        if shift is None:
            return _heard(("ähm", 1.0), ("ja", 2.0))
        at = cue.start + shift - start
        words = cue.text.lower().split()
        return _heard(
            ("vorher", at - 1.0), *((w, at + 0.3 * i) for i, w in enumerate(words))
        )

    return timer


def test_clip_window_covers_every_shift() -> None:
    assert clip_window(Cue(100.0, 104.0, "x")) == (97.0, 14.0)
    start, length = clip_window(Cue(1.0, 4.0, "x"))
    assert start == 0.0
    assert start + length == pytest.approx(1.0 + 8.0 + 3.0)


def test_estimate_from_first_word() -> None:
    cue = Cue(100.0, 104.0, "Wir sind ein Parlament")
    heard = _heard(("und", 2.9), ("wir", 3.4), ("sind", 3.6), ("ein", 3.8))
    assert estimate(cue, heard, 97.0) == pytest.approx(0.4)


def test_estimate_allows_one_word_between() -> None:
    cue = Cue(100.0, 104.0, "Wir sind ein Parlament")
    heard = _heard(("wir", 3.4), ("sind", 3.6), ("äh", 3.7), ("ein", 3.9))
    assert estimate(cue, heard, 97.0) == pytest.approx(0.4)


def test_estimate_refuses_two_words_between() -> None:
    cue = Cue(100.0, 104.0, "Wir sind ein Parlament")
    heard = _heard(("wir", 3.4), ("sind", 3.6), ("äh", 3.7), ("ja", 3.8), ("ein", 3.9))
    assert estimate(cue, heard, 97.0) is None


def test_estimate_refuses_lost_first_word() -> None:
    cue = Cue(100.0, 104.0, "Wir sind ein Parlament")
    heard = _heard(("sind", 0.1), ("ein", 0.3), ("parlament", 0.5))
    assert estimate(cue, heard, 97.0) is None


def test_estimate_uses_clamped_clip_start() -> None:
    cue = Cue(1.0, 4.0, "Wir sind ein Parlament")
    start, _ = clip_window(cue)
    heard = _heard(("wir", 1.5), ("sind", 1.7), ("ein", 1.9))
    assert estimate(cue, heard, start) == pytest.approx(0.5)


def test_repeat_counts_only_in_likely_range() -> None:
    cue = Cue(100.0, 104.0, "Meine Damen und Herren")
    once_likely = _heard(
        ("meine", 3.5),
        ("damen", 3.7),
        ("und", 3.9),
        ("meine", 9.0),
        ("damen", 9.2),
        ("und", 9.4),
    )
    assert estimate(cue, once_likely, 97.0) == pytest.approx(0.5)
    twice_likely = _heard(
        ("meine", 3.5),
        ("damen", 3.7),
        ("und", 3.9),
        ("meine", 5.0),
        ("damen", 5.2),
        ("und", 5.4),
    )
    assert estimate(cue, twice_likely, 97.0) is None


def test_single_occurrence_outside_likely_range_counts() -> None:
    cue = Cue(100.0, 104.0, "Wir sind ein Parlament")
    heard = _heard(("wir", 9.0), ("sind", 9.2), ("ein", 9.4))
    assert estimate(cue, heard, 97.0) == pytest.approx(6.0)


def test_fuzzy_words() -> None:
    cue = Cue(100.0, 104.0, "Sehr geehrter Herr Präsident")
    assert estimate(
        cue, _heard(("sehr", 3.0), ("geehrte", 3.2), ("herr", 3.5)), 97.0
    ) == pytest.approx(0.0)
    law = Cue(100.0, 104.0, "Der Gesetzentwurf ist gut")
    assert (
        estimate(law, _heard(("der", 3.0), ("gesetz", 3.2), ("ist", 3.5)), 97.0) is None
    )


def test_shift_is_median_rounded() -> None:
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [0.31, 0.42, 0.38, 0.45, 0.29, 0.4], calls)
    result = measure_shift_by_words(cues, URL, timer)
    assert result.shift == pytest.approx(0.4)
    assert result.hits == 6
    assert result.probes == 6
    assert result.calls == 6


def test_needs_four_agreeing() -> None:
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [0.4, 0.5, 0.6, 3.0, 6.0, -1.8], calls)
    assert measure_shift_by_words(cues, URL, timer).shift is None


def test_drift_is_refused() -> None:
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [3.0, 3.2, 0.4, 0.4, 0.5, 0.4], calls)
    result = measure_shift_by_words(cues, URL, timer)
    assert result.shift is None
    assert result.hits == 4


def test_drift_is_refused_at_the_end() -> None:
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [0.4, 0.4, 0.5, 0.4, 3.0, 3.2], calls)
    assert measure_shift_by_words(cues, URL, timer).shift is None


def test_missing_estimates_cost_nothing_else() -> None:
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [1.0, None, 1.1, None, 0.9, 1.0], calls)
    result = measure_shift_by_words(cues, URL, timer)
    assert result.shift == pytest.approx(1.0)
    assert result.hits == 4
    assert result.calls == 6


@pytest.mark.parametrize("outside", [-2.4, 10.0])
def test_shift_outside_the_range_is_refused(outside: float) -> None:
    # The clip reaches 1 s before the lowest shift and 3 s past the highest, so
    # words can be heard at shifts the subtitles may not take. Clamping them
    # would publish subtitles that are seconds off.
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [outside] * 6, calls)
    result = measure_shift_by_words(cues, URL, timer)
    assert result.shift is None
    assert result.hits == 6
    assert result.calls == 6


def test_shift_on_the_edge_of_the_range_is_accepted() -> None:
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [8.0] * 6, calls)
    assert measure_shift_by_words(cues, URL, timer).shift == pytest.approx(8.0)


def test_probes_are_timed_ends_first() -> None:
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [0.4] * 6, calls)
    measure_shift_by_words(cues, URL, timer)
    order = [clip_window(cues[i])[0] for i in (0, 5, 1, 4, 2, 3)]
    assert calls == order


def test_a_full_run_does_not_depend_on_the_order() -> None:
    cues = _speech()
    shifts = [0.4, 0.5, None, 0.3, 0.4, 0.6]
    result = measure_shift_by_words(cues, URL, _timer_for(cues, shifts, []))
    assert result.shift == pytest.approx(0.4)
    assert result.hits == 5
    assert result.calls == 6
    assert not result.out_of_time


def test_a_run_cut_after_four_calls_is_accepted_on_the_ends() -> None:
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [0.4] * 6, calls)
    result = measure_shift_by_words(
        cues, URL, timer, deadline=10.0, clock=lambda: 10.0 if len(calls) >= 4 else 0.0
    )
    assert result.shift == pytest.approx(0.4)
    assert result.hits == 4
    assert result.calls == 4
    assert not result.out_of_time


def test_a_cut_run_that_is_not_accepted_is_out_of_time() -> None:
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [0.4] * 6, calls)
    result = measure_shift_by_words(
        cues, URL, timer, deadline=10.0, clock=lambda: 10.0 if len(calls) >= 3 else 0.0
    )
    assert result.shift is None
    assert result.out_of_time


def test_a_complete_run_without_agreement_is_not_out_of_time() -> None:
    cues = _speech()
    timer = _timer_for(cues, [None] * 6, [])
    result = measure_shift_by_words(cues, URL, timer)
    assert result.shift is None
    assert not result.out_of_time


def test_at_most_six_calls_and_deadline() -> None:
    cues = _speech()
    calls: list[float] = []
    timer = _timer_for(cues, [0.4] * 6, calls)
    result = measure_shift_by_words(
        cues, URL, timer, deadline=10.0, clock=lambda: 10.0 if len(calls) >= 2 else 0.0
    )
    assert result.shift is None
    assert result.calls == 2
    assert result.out_of_time


def test_never_more_than_six_calls() -> None:
    cues = [
        Cue(100.0 + 50.0 * i, 104.0 + 50.0 * i, _OPENINGS[i % 6]) for i in range(12)
    ]
    calls: list[float] = []

    def timer(audio: str, start: float, duration: float) -> list[HeardWord]:
        calls.append(start)
        return []

    assert measure_shift_by_words(cues, URL, timer).calls <= 6
    assert len(calls) <= 6


def test_too_few_probes_makes_no_call() -> None:
    cues = _speech(3)
    calls: list[float] = []
    timer = _timer_for(cues, [0.4] * 3, calls)
    result = measure_shift_by_words(cues, URL, timer)
    assert result.shift is None
    assert result.calls == 0
    assert calls == []


def test_timer_errors_propagate() -> None:
    def timer(audio: str, start: float, duration: float) -> list[HeardWord]:
        raise RuntimeError("host down")

    with pytest.raises(RuntimeError):
        measure_shift_by_words(_speech(), URL, timer)
