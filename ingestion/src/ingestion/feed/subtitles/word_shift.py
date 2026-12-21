# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Find the subtitle shift from the times at which words are heard.

The Bundestag's subtitle file runs a near-constant number of seconds off the
MP4. For each probe cue, one clip wide enough for every allowed shift is
transcribed with word start times, the cue's first words are found in it, and
the probe's estimate is when its first word is heard minus when the cue says it
starts. The speech's shift is the median of the estimates.

Asking only whether a short clip opens on the cue's words (the search in
`shift.py`) fails when the recogniser cuts off or drops the first word: the
clip then looks like a miss at the right shift and a hit a word later. Timing
the words instead gives one estimate per probe from one call, and a probe
whose first word was lost gives no estimate rather than a wrong one.

Doubt always ends in no shift: no subtitles are better than subtitles that run
ahead of the speaker.
"""

from __future__ import annotations

import statistics
import time
from collections.abc import Callable, Iterator
from difflib import SequenceMatcher
from typing import Optional

from ingestion.feed.subtitles.shift import (
    HIGHEST_SHIFT,
    LIKELY_SHIFTS,
    LOWEST_SHIFT,
    ShiftResult,
    _words,
    choose_probes,
)
from ingestion.feed.subtitles.transcribe import HeardWord, WordTimer
from ingestion.feed.subtitles.vtt import Cue

MIN_AGREEING = 4
AGREE_SECONDS = 0.5
# Before the earliest allowed shift, so whisper hears some context before the
# first word; after the latest, so the cue's first words fit in at any shift.
LEAD = 1.0
TAIL = 3.0
MIN_WORD_RATIO = 0.75
# Recognisers insert fillers ("äh") or split a compound into two words.
MAX_WORDS_BETWEEN = 1
FIRST_WORDS = 3
LIKELY_LOW, LIKELY_HIGH = min(LIKELY_SHIFTS), max(LIKELY_SHIFTS)


def clip_window(cue: Cue) -> tuple[float, float]:
    """The clip (start, duration) that holds the cue's first words at any shift.

    The start is clamped at 0 near the beginning of the video; the end stays.
    """
    start = max(0.0, cue.start + LOWEST_SHIFT - LEAD)
    end = cue.start + HIGHEST_SHIFT + TAIL
    return start, end - start


def _same_word(expected: str, heard: str) -> bool:
    # Fuzzy, because recognition bends endings ("geehrte" for "geehrter"), but
    # strict enough that a part of a compound ("Gesetz") is not the whole word.
    return SequenceMatcher(None, expected, heard).ratio() >= MIN_WORD_RATIO


def _matches_from(expected: list[str], heard: list[HeardWord], at: int) -> bool:
    """Whether `expected` is heard in order with `heard[at]` as its first word."""
    if at >= len(heard) or not _same_word(expected[0], heard[at].word):
        return False
    if len(expected) == 1:
        return True
    return any(
        _matches_from(expected[1:], heard, at + 1 + skipped)
        for skipped in range(MAX_WORDS_BETWEEN + 1)
    )


def _occurrences(cue: Cue, heard: list[HeardWord]) -> Iterator[HeardWord]:
    """The heard words that open a match of the cue's first words.

    The match must open on the cue's first word: one that opens on the second
    word has an unknown offset from the cue's start.
    """
    expected = _words(cue.text)[:FIRST_WORDS]
    if not expected:
        return
    for at, word in enumerate(heard):
        if _matches_from(expected, heard, at):
            yield word


def estimate(cue: Cue, heard: list[HeardWord], clip_start: float) -> Optional[float]:
    """The shift this probe suggests, or None when the clip does not say.

    `clip_start` is the second the clip was cut at, clamped as `clip_window`
    clamps it. A phrase heard more than once ("meine Damen und Herren" said
    twice) counts only when exactly one occurrence lies within the likely
    shifts; a single occurrence counts wherever it lies.
    """
    estimates = [
        clip_start + word.start - cue.start for word in _occurrences(cue, heard)
    ]
    if len(estimates) == 1:
        return estimates[0]
    likely = [e for e in estimates if LIKELY_LOW <= e <= LIKELY_HIGH]
    return likely[0] if len(likely) == 1 else None


def _agreeing(estimates: dict[int, float]) -> tuple[float, set[int]]:
    """The median estimate and the probes within `AGREE_SECONDS` of it."""
    median = statistics.median(estimates.values())
    # The tolerance keeps float noise from excluding an estimate exactly on the edge.
    near = {
        probe
        for probe, value in estimates.items()
        if abs(value - median) <= AGREE_SECONDS + 1e-9
    }
    return median, near


def _ends_first(count: int) -> Iterator[int]:
    """Probe indices as 0, last, 1, last-1, 2, 3, ...: each index once.

    Acceptance needs a probe from each end, so a run the deadline cuts short
    must already hold both ends; time order would spend the time on the middle.
    """
    low, high = 0, count - 1
    while low <= high:
        yield low
        low += 1
        if low <= high:
            yield high
            high -= 1


def measure_shift_by_words(
    cues: list[Cue],
    audio: str,
    timer: WordTimer,
    *,
    deadline: Optional[float] = None,
    clock: Callable[[], float] = time.monotonic,
) -> ShiftResult:
    """The seconds to add to every cue so it starts when the words are spoken.

    One `timer` call per probe, so at most six. `shift` is the median estimate
    rounded to 0.1 s, and only when it lies within -2 to +8 s and at least
    `MIN_AGREEING` estimates lie within `AGREE_SECONDS` of it, including one of
    the first two probes and one of the last two (a drifting speech has no one
    shift). A shift outside the range is refused, not clamped: the clip hears
    words up to 1 s before -2 s and 3 s after +8 s, and clamping such a shift
    would publish subtitles that are that far off. `hits` counts the agreeing
    estimates. Probes are timed ends first, so a run the deadline cuts short can
    still be accepted; one that is cut short and not accepted sets
    `out_of_time` (undecided, not shiftless). The deadline (a `clock()` reading)
    is checked before each call; a call already started may end after it. Errors from `timer` propagate: a
    failing host is the caller's to count, not a speech without a shift.
    """
    probes = choose_probes(cues)
    if len(probes) < MIN_AGREEING:
        return ShiftResult(None, 0, len(probes), 0)
    estimates: dict[int, float] = {}
    calls = 0
    cut_short = False
    for index in _ends_first(len(probes)):
        if deadline is not None and clock() >= deadline:
            cut_short = True
            break
        start, length = clip_window(probes[index])
        calls += 1
        found = estimate(probes[index], timer(audio, start, length), start)
        if found is not None:
            estimates[index] = found
    if not estimates:
        return ShiftResult(None, 0, len(probes), calls, out_of_time=cut_short)
    median, agreeing = _agreeing(estimates)
    last = len(probes) - 1
    shift = round(median, 1)
    accepted = (
        LOWEST_SHIFT <= shift <= HIGHEST_SHIFT
        and len(agreeing) >= MIN_AGREEING
        and bool(agreeing & {0, 1})
        and bool(agreeing & {last - 1, last})
    )
    if not accepted:
        return ShiftResult(
            None, len(agreeing), len(probes), calls, out_of_time=cut_short
        )
    return ShiftResult(shift, len(agreeing), len(probes), calls)
