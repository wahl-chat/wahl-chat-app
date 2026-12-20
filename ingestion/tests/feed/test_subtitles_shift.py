# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from __future__ import annotations

import random
from typing import Callable

import pytest

from ingestion.feed.subtitles.shift import (
    Transcriber,
    choose_probes,
    heard_first_words,
    measure_shift,
)
from ingestion.feed.subtitles.vtt import Cue

URL = "https://example.invalid/app1/2/2_h264.mp4"

_VOCABULARY = (
    "Haushalt Bürger Wirtschaft Energie Zukunft Schule Arbeit Rente Gesetz Antrag "
    "Kommune Steuer Wohnung Pflege Klima Verkehr Bahn Straße Grenze Sicherheit "
    "Familie Kinder Freiheit Würde Respekt Vertrauen Mehrheit Regierung Opposition "
    "Ausschuss Bericht Vorlage Debatte Entscheidung Verantwortung Kosten Milliarden "
    "Investition Industrie Handwerk Landwirtschaft Forschung Hochschule Gesundheit "
    "Krankenhaus Polizei Justiz Europa Nachbarn Frieden Verteidigung Digitalisierung "
    "Netz Strom Wärme Heizung Mieten Löhne Preise Inflation Schulden Bremse"
).split()


def _speech(count: int, seed: int = 7) -> list[Cue]:
    """Contiguous 4 s cues of seven words; first words differ from cue to cue."""
    rng = random.Random(seed)
    return [
        Cue(4.0 * i, 4.0 * i + 4.0, " ".join(rng.sample(_VOCABULARY, 7)))
        for i in range(count)
    ]


CUES = _speech(40)


def _with_interjections(cues: list[Cue]) -> list[Cue]:
    """Every fifth cue is followed by a 3 s interjection; later cues move on."""
    out: list[Cue] = []
    offset = 0.0
    for i, cue in enumerate(cues):
        out.append(Cue(cue.start + offset, cue.end + offset, cue.text))
        if i % 5 == 2:
            text = (
                "(Beifall)" if i % 10 == 2 else "(Beifall bei der SPD und den Grünen)"
            )
            out.append(Cue(cue.end + offset, cue.end + offset + 3.0, text))
            offset += 3.0
    return out


CUES_WITH_APPLAUSE = _with_interjections(CUES)


def _spoken_words(cues: list[Cue], shift_at: Callable[[float], float]):
    """Each word of a spoken cue at its moment in the video, evenly over the cue."""
    words: list[tuple[float, str]] = []
    for cue in cues:
        if cue.text.startswith("("):  # interjections are not speech
            continue
        tokens = cue.text.split()
        step = (cue.end - cue.start) / len(tokens)
        offset = shift_at(cue.start)
        words += [(cue.start + offset + i * step, w) for i, w in enumerate(tokens)]
    return sorted(words)


def fake_with(
    shift_at: Callable[[float], float], cues: list[Cue] = CUES
) -> Transcriber:
    """What a recogniser hears in a clip when the video runs `shift_at` behind the file."""
    words = _spoken_words(cues, shift_at)

    def transcribe(url: str, start: float, duration: float) -> str:
        assert url == URL
        return " ".join(w for t, w in words if start <= t < start + duration)

    return transcribe


def fake(shift: float, cues: list[Cue] = CUES) -> Transcriber:
    return fake_with(lambda _: shift, cues)


def fake_drifting(start: float, end: float) -> Transcriber:
    first, last = CUES[0].start, CUES[-1].start
    return fake_with(lambda t: start + (end - start) * (t - first) / (last - first))


def echo_probes(url: str, start: float, duration: float) -> str:
    """Hears a probe's first words at every candidate shift: no shift can win."""
    for probe in choose_probes(CUES):
        if probe.start - 2.0 <= start <= probe.start + 8.5:
            return probe.text
    return ""


def recording(transcribe: Transcriber, asked: list[float]) -> Transcriber:
    def wrapped(url: str, start: float, duration: float) -> str:
        asked.append(start)
        return transcribe(url, start, duration)

    return wrapped


def test_heard_first_words_tolerates_recognition_noise():
    cue = "Sehr geehrter Herr Präsident!\nMeine Damen und Herren!"
    assert heard_first_words(cue, "sehr geehrte Herr Präsident, meine")
    assert heard_first_words(cue, "Kollegen. Sehr geehrter Herr Präsident")
    assert not heard_first_words(cue, "eins zwei drei vier Sehr geehrter Herr")
    assert not heard_first_words(cue, "Präsident meine Damen und Herren")
    assert not heard_first_words(cue, "")
    # The first word lost: the next two must not pass for the first three.
    assert not heard_first_words(
        "Verkehr Vertrauen Schulden Preise", "Vertrauen Schulden Preise"
    )


def test_finds_a_constant_shift():
    assert measure_shift(CUES, URL, fake(3.0)).shift == pytest.approx(3.0, abs=0.5)


def test_finds_a_negative_shift():
    assert measure_shift(CUES, URL, fake(-1.0)).shift == pytest.approx(-1.0, abs=0.5)


@pytest.mark.parametrize("true_shift", [-1.0, -0.5, 0.0, 1.5, 2.5, 3.3, 3.5, 4.0])
def test_finds_shifts_across_the_likely_range(true_shift: float):
    result = measure_shift(CUES, URL, fake(true_shift))
    assert result.shift == pytest.approx(true_shift, abs=0.5)
    assert result.hits >= 4
    assert result.probes == 6
    assert result.calls <= 15


def test_refines_to_half_seconds():
    assert measure_shift(CUES, URL, fake(2.5)).shift == 2.5


@pytest.mark.parametrize("true_shift", [-2.0, 4.5, 5.5, 6.9, 7.9, 8.0])
def test_a_shift_out_of_budget_is_none_never_unrefined(true_shift: float):
    # Searching a second probe for the likely shifts leaves too few calls to
    # confirm and refine these; a whole second early would be passed off as
    # refined, so the speech gets no shift instead.
    result = measure_shift(CUES, URL, fake(true_shift))
    assert result.calls <= 15
    if result.shift is not None:
        assert result.shift == pytest.approx(true_shift, abs=0.5)


def test_no_winner_when_nothing_matches():
    result = measure_shift(CUES, URL, lambda *_: "")
    assert result.shift is None
    assert result.hits == 0


def test_drift_is_refused():
    assert measure_shift(CUES, URL, fake_drifting(start=1.0, end=6.0)).shift is None


def test_start_and_end_must_agree():
    # The second half of the speech runs 4 s later than the first.
    half = CUES[len(CUES) // 2].start
    jump = fake_with(lambda t: 1.0 if t < half else 5.0)
    assert measure_shift(CUES, URL, jump).shift is None


def test_four_hits_without_the_end_are_refused():
    # Four probes agree, but the last two run 3 s later: the file drifts.
    late = choose_probes(CUES)[4].start - 1.0
    assert (
        measure_shift(CUES, URL, fake_with(lambda t: 3.0 if t < late else 6.0)).shift
        is None
    )


def test_stays_within_budget():
    assert measure_shift(CUES, URL, fake(3.0)).calls <= 15


@pytest.mark.parametrize(
    "transcribe",
    [
        lambda *_: "",
        echo_probes,
        fake_drifting(start=-2.0, end=8.0),
        fake(8.0),
    ],
)
def test_never_exceeds_the_budget(transcribe: Transcriber):
    calls: list[float] = []
    result = measure_shift(CUES, URL, recording(transcribe, calls))
    assert result.calls == len(calls) <= 15
    small = measure_shift(CUES, URL, transcribe, max_calls=5)
    assert small.calls <= 5


def test_hits_at_every_shift_are_no_clear_winner():
    assert measure_shift(CUES, URL, echo_probes).shift is None


def test_short_and_applause_cues_are_not_probes():
    asked: list[float] = []
    result = measure_shift(
        CUES_WITH_APPLAUSE, URL, recording(fake(0.0, CUES_WITH_APPLAUSE), asked)
    )
    assert result.shift == pytest.approx(0.0, abs=0.5)
    interjections = {c.start for c in CUES_WITH_APPLAUSE if c.text.startswith("(")}
    short = {c.start for c in CUES_WITH_APPLAUSE if len(c.text.split()) < 4}
    assert short and short < interjections
    assert not any(abs(t - s) < 2.5 for t in asked for s in interjections)


@pytest.mark.parametrize("true_shift", [-1.0, 0.0, 1.0, 2.5, 3.0])
@pytest.mark.parametrize("drowned", range(6))
def test_a_probe_that_never_hits_does_not_veto(true_shift: float, drowned: int):
    # Its words are never heard (say, drowned out by heckling); the middle
    # probes locate the shift, the others confirm it.
    probe = choose_probes(CUES)[drowned]
    heard = [Cue(c.start, c.end, "(Zurufe)") if c == probe else c for c in CUES]
    result = measure_shift(CUES, URL, fake(true_shift, heard))
    assert result.shift == pytest.approx(true_shift, abs=0.5)
    assert result.hits >= 4
    assert result.calls <= 15


def test_too_few_usable_cues_measure_nothing():
    cues = [Cue(0.0, 2.0, "(Beifall)"), Cue(2.0, 6.0, "Danke schön.")] + CUES[:3]
    result = measure_shift(cues, URL, fake(0.0, cues))
    assert result.shift is None
    assert result.calls == 0
    assert result.probes == 3


class _Clock:
    """Each recognition call takes `per_call` seconds."""

    def __init__(self, per_call: float) -> None:
        self.now = 0.0
        self.per_call = per_call

    def __call__(self) -> float:
        return self.now

    def slow(self, transcribe: Transcriber) -> Transcriber:
        def wrapped(url: str, start: float, duration: float) -> str:
            self.now += self.per_call
            return transcribe(url, start, duration)

        return wrapped


def test_a_passed_deadline_stops_the_search_with_no_shift():
    clock = _Clock(per_call=10.0)
    result = measure_shift(CUES, URL, clock.slow(fake(3.0)), deadline=35.0, clock=clock)
    assert result.shift is None
    # Calls start at 0, 10, 20 and 30 s; the one at 40 s is never made.
    assert result.calls == 4 < 15


def test_a_deadline_that_holds_changes_nothing():
    clock = _Clock(per_call=1.0)
    timed = measure_shift(CUES, URL, clock.slow(fake(3.0)), deadline=60.0, clock=clock)
    untimed = measure_shift(CUES, URL, fake(3.0))
    assert timed == untimed
    assert timed.shift == pytest.approx(3.0, abs=0.5)


def test_without_a_deadline_the_clock_is_never_read():
    def clock() -> float:
        raise AssertionError("read the clock")

    assert measure_shift(CUES, URL, fake(3.0), clock=clock).shift is not None
