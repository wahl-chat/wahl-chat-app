# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Measure how far the Bundestag's subtitle file runs ahead of the video we play.

The file and the MP4 are off by a near-constant shift per video. It is found by
listening: a short clip is cut at `cue.start + s` for a candidate shift `s`, and
`s` scores a hit when the cue's first words are heard at the start of the clip.
A clip that starts much earlier opens on the previous cue's words, one that
starts later has lost the first words, so a probe hits only in a narrow band of
shifts just before the true one.

Every clip costs a recognition call, so the search spends them sparingly and
stops at a hard budget:

1. **Locate** on one probe in the middle of the speech, trying the likely
   shifts first. If none of them hits there, that probe may simply be
   unheard (heckling, the chair talking over it), so a second middle probe
   tries the likely shifts before anything else. The unlikely shifts come
   last, with what the budget leaves. On a hit, the search climbs to the
   latest whole second that still hits, because the band of hits ends where
   the words begin.
2. **Refine** on the same probe: half a second later is tried first, since
   one call there decides which of the two is worth confirming.
3. **Confirm** that shift on the probes at the start and the end of the speech
   first: it needs `MIN_HITS` and a hit at both ends, so drift is refused. If
   the half second fails, the whole second is confirmed instead.
4. **Rule out rivals.** Every shift more than 1 s from the band that hit
   anything must trail the winner by `MARGIN` hits on the winner's own probes.

A shift that does not get there within the budget is no shift: no subtitles
are better than subtitles that run ahead of the speaker, and a whole-second
answer is never passed off as a refined one.
"""

from __future__ import annotations

import re
import time
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import Optional

from ingestion.feed.subtitles.vtt import Cue

Transcriber = Callable[[str, float, float], str]
"""(video_url, start second, duration) -> the German text heard in that clip."""

CLIP_SECONDS = 2.5
# Most measured videos run -1 to +3 s; other sources up to about +6 s.
LIKELY_SHIFTS = (0.0, 1.0, 2.0, 3.0, -1.0)
UNLIKELY_SHIFTS = (4.0, 5.0, -2.0, 6.0, 7.0, 8.0)
LOWEST_SHIFT, HIGHEST_SHIFT = -2.0, 8.0
REFINE_STEP = 0.5
PROBE_FRACTIONS = tuple((2 * i + 1) / 12 for i in range(6))
MIN_PROBE_WORDS = 4
MIN_HITS = 4
MARGIN = 2
# A shift this close to the winner belongs to the same band of hits.
NEIGHBOUR_SECONDS = 1.0
MAX_CALLS = 15

_WORD = re.compile(r"\w+")
_FIRST_WORDS = 3
_HEARD_WORDS = 5
_MIN_RATIO = 0.7


@dataclass(frozen=True)
class ShiftResult:
    shift: Optional[float]
    hits: int
    probes: int
    calls: int
    # The deadline stopped the search before every probe was timed and what was
    # timed did not settle a shift: the speech is undecided, not shiftless.
    out_of_time: bool = False


def _words(text: str) -> list[str]:
    return _WORD.findall(text.lower())


def heard_first_words(cue_text: str, heard: str) -> bool:
    """Whether the cue's first three words are among the first five heard.

    Fuzzy, because recognition bends endings and spelling ("geehrte" for
    "geehrter"); within five words, because a clip may open on the tail of the
    previous sentence. Words are compared one to one, not as one string: as a
    string, a clip that has lost the first word still matches on the next two
    whenever they are long, and the shift comes out a word late.
    """
    first = _words(cue_text)[:_FIRST_WORDS]
    opening = _words(heard)[:_HEARD_WORDS]
    if not first or len(opening) < len(first):
        return False
    return any(
        _similarity(first, opening[i : i + len(first)]) >= _MIN_RATIO
        for i in range(len(opening) - len(first) + 1)
    )


def _similarity(expected: list[str], heard: list[str]) -> float:
    ratios = [SequenceMatcher(None, a, b).ratio() for a, b in zip(expected, heard)]
    return sum(ratios) / len(ratios)


def _usable(cue: Cue) -> bool:
    # Interjections are bracketed ("(Beifall bei der SPD)"): applause or
    # heckling under the clip, not the speaker's words.
    return "(" not in cue.text and len(_words(cue.text)) >= MIN_PROBE_WORDS


def choose_probes(cues: Sequence[Cue]) -> list[Cue]:
    """Up to six usable cues spread over the speech, in time order."""
    usable = [cue for cue in cues if _usable(cue)]
    if not cues or not usable:
        return []
    begin, end = cues[0].start, max(cue.end for cue in cues)
    chosen: list[Cue] = []
    for fraction in PROBE_FRACTIONS:
        target = begin + fraction * (end - begin)
        left = [cue for cue in usable if cue not in chosen]
        if not left:
            break
        chosen.append(min(left, key=lambda cue: abs(cue.start - target)))
    return sorted(chosen, key=lambda cue: cue.start)


class _OutOfCalls(Exception):
    """The call budget or the deadline is spent."""


class _Probing:
    """The hits measured so far, and the calls they cost."""

    def __init__(
        self,
        probes: list[Cue],
        video_url: str,
        transcribe: Transcriber,
        max_calls: int,
        deadline: Optional[float] = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.probes = probes
        self.deadline = deadline
        self.clock = clock
        self.video_url = video_url
        self.transcribe = transcribe
        self.max_calls = max_calls
        self.calls = 0
        self.measured: dict[tuple[int, float], bool] = {}
        last = len(probes) - 1
        self.starts = {0, 1} & set(range(len(probes)))
        self.ends = {last, last - 1} & set(range(len(probes)))
        self.locating = len(probes) // 2
        self.second_locating = len(probes) // 2 - 1
        # Ends first, so drift shows on the fewest calls.
        ends_first = [0, last, 1, last - 1, *range(2, last - 1)]
        self.confirm_order = [i for i in dict.fromkeys(ends_first) if 0 <= i <= last]

    def hit(self, probe: int, shift: float) -> bool:
        key = (probe, shift)
        if key not in self.measured:
            if self.calls >= self.max_calls or self._past_deadline():
                raise _OutOfCalls
            self.calls += 1
            cue = self.probes[probe]
            heard = self.transcribe(
                self.video_url, max(0.0, cue.start + shift), CLIP_SECONDS
            )
            self.measured[key] = heard_first_words(cue.text, heard)
        return self.measured[key]

    def _past_deadline(self) -> bool:
        return self.deadline is not None and self.clock() >= self.deadline

    def hits_at(self, shift: float) -> set[int]:
        return {p for (p, s), hit in self.measured.items() if s == shift and hit}

    def misses_at(self, shift: float) -> set[int]:
        return {p for (p, s), hit in self.measured.items() if s == shift and not hit}

    def tested(self, probe: int, shift: float) -> bool:
        return (probe, shift) in self.measured

    def best_hits(self) -> int:
        shifts = {s for _, s in self.measured}
        return max((len(self.hits_at(s)) for s in shifts), default=0)

    def holds(self, shift: float) -> bool:
        """At least `MIN_HITS`, at the start and at the end of the speech.

        Measures the untested probes ends first and stops as soon as the
        answer is certain either way.
        """
        for probe in dict.fromkeys([self.locating, *self.confirm_order]):
            if self._settled(shift):
                break
            self.hit(probe, shift)
        return self._passes(shift)

    def _passes(self, shift: float) -> bool:
        hits = self.hits_at(shift)
        return (
            len(hits) >= MIN_HITS
            and bool(hits & self.starts)
            and bool(hits & self.ends)
        )

    def _settled(self, shift: float) -> bool:
        if self._passes(shift):
            return True
        misses = self.misses_at(shift)
        return (
            len(self.probes) - len(misses) < MIN_HITS
            or self.starts <= misses
            or self.ends <= misses
        )

    def beats_rivals(self, winner: float, band_top: float) -> bool:
        """Every shift more than 1 s from the band trails by `MARGIN` on the winner's probes.

        Distances count from the band's whole-second top, so the band's own
        lower edge (one second below the top) is no rival of a winner half a
        second above it.
        """
        own = self.hits_at(winner)
        rivals = {
            s
            for (_, s), hit in self.measured.items()
            if hit and abs(s - band_top) > NEIGHBOUR_SECONDS
        }
        for rival in sorted(rivals):
            for probe in sorted(own):
                if len(self.misses_at(rival) & own) >= MARGIN:
                    break
                self.hit(probe, rival)
            if len(self.misses_at(rival) & own) < MARGIN:
                return False
        return True

    def wins(self, shift: float, band_top: float) -> bool:
        return self.holds(shift) and self.beats_rivals(shift, band_top)


def _bands(probing: _Probing) -> Iterator[float]:
    """The whole-second top of each band of hits on the locating probe.

    Likely shifts first, on a second probe as well when the first hears none
    of them; the unlikely ones last, on whichever probe was used last.
    """
    seen: set[float] = set()

    def scan(shifts: tuple[float, ...]) -> Iterator[float]:
        for shift in shifts:
            if probing.tested(probing.locating, shift):
                continue
            if not probing.hit(probing.locating, shift):
                continue
            top = shift
            while top + 1.0 <= HIGHEST_SHIFT and probing.hit(
                probing.locating, top + 1.0
            ):
                top += 1.0
            if top not in seen:
                seen.add(top)
                yield top

    yield from scan(LIKELY_SHIFTS)
    if not seen and probing.second_locating >= 0:
        probing.locating = probing.second_locating
        yield from scan(LIKELY_SHIFTS)
    yield from scan(UNLIKELY_SHIFTS)


def _winner(probing: _Probing) -> Optional[float]:
    for top in _bands(probing):
        half = top + REFINE_STEP
        if half <= HIGHEST_SHIFT and probing.hit(probing.locating, half):
            if probing.wins(half, top):
                return half
        if probing.wins(top, top):
            return top
    return None


def measure_shift(
    cues: list[Cue],
    video_url: str,
    transcribe: Transcriber,
    *,
    max_calls: int = MAX_CALLS,
    deadline: Optional[float] = None,
    clock: Callable[[], float] = time.monotonic,
) -> ShiftResult:
    """The seconds to add to every cue so it starts when the words are spoken.

    `shift` is None when no shift wins clearly within `max_calls` recognition
    calls, or before `deadline` (a `clock()` reading, `time.monotonic()` by
    default); it is otherwise refined to half a second and within -2 to +8 s.
    The deadline is checked before each call, so a slow host ends the search
    like a spent budget does: with no shift, never a half-confirmed one.
    Errors from `transcribe` propagate: a failing host is the caller's to
    count, not a speech without a shift.
    """
    probes = choose_probes(cues)
    probing = _Probing(probes, video_url, transcribe, max_calls, deadline, clock)
    if len(probes) < MIN_HITS:
        return ShiftResult(None, 0, len(probes), 0)
    try:
        winner = _winner(probing)
    except _OutOfCalls:
        winner = None
    if winner is None:
        return ShiftResult(None, probing.best_hits(), len(probes), probing.calls)
    shift = min(HIGHEST_SHIFT, max(LOWEST_SHIFT, winner))
    return ShiftResult(shift, len(probing.hits_at(winner)), len(probes), probing.calls)
