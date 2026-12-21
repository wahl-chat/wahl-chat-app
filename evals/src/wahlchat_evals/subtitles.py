# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Speech recognition engines for subtitle timing, against a gold set checked by ear.

The subtitle step shifts the Bundestag's cues by a measured number of seconds.
A wrong shift puts every line ahead of or behind the speaker, so the engine
that hears the probes is chosen on speeches whose shift a person has checked.

``--make-gold``: for each given video, times the words of the six probes with
whisper.cpp and appends the finder's shift (else the median of the probes'
estimates) to the ``--gold`` file as ``checked_by_ear: false``. An entry counts as gold only once a person has
listened at ``listen_at`` and set ``checked_by_ear`` to true (see the README
next to it).

Without it: runs the chosen method over the checked entries of each ``--gold``
file (``gold.json`` by default; ``gold_heldout.json`` is the held-out set) and
prints, per file and method, how many shifts land within 0.5 s of gold, how many are
found but wrong (and whether early or late), how often no shift is found,
which shifts were found (to re-tune the likely ones), and the
mean recognition calls and seconds per speech.

Usage (from the repo root):
    make eval-subtitles ARGS="--make-gold --videos-json /tmp/card_videos.json"
    make eval-subtitles
    make eval-subtitles ARGS="--gold data/subtitles_eval/gold_heldout.json"
    make eval-subtitles ARGS="--method old --engines whisper"
"""

from __future__ import annotations

# Load the env file before the imports below, as the other evals do: Vertex
# and whisper settings are read from the environment. override=False keeps
# exported variables in force.
if __name__ == "__main__":
    from ingestion.env_file import load_env_file

    load_env_file()

import json
import logging
import os
import sys
import statistics
import time
from collections import Counter
from collections.abc import Callable, Iterable, Sequence
from contextlib import AbstractContextManager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

from ingestion.feed.subtitles.shift import (
    CLIP_SECONDS,
    HIGHEST_SHIFT,
    LOWEST_SHIFT,
    MIN_HITS,
    REFINE_STEP,
    Transcriber,
    choose_probes,
    heard_first_words,
    measure_shift,
)
from ingestion.feed.subtitles.transcribe import (
    HeardWord,
    TranscriptionError,
    WordTimer,
    default_word_timer,
    gemini_transcriber,
    local_audio,
    whisper_from_env,
)
from ingestion.feed.subtitles.vtt import Cue, fetch_bundestag_vtt
from ingestion.feed.subtitles.word_shift import (
    clip_window,
    estimate,
    measure_shift_by_words,
)

logger = logging.getLogger(__name__)

DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "subtitles_eval"
GOLD_PATH = DATA_DIR / "gold.json"
# Half a second is about two words: further off, a line visibly leads or
# trails the speaker.
AGREEMENT_SECONDS = 0.5
# The step's budget per speech; a slower engine does not fit a sitting day
# into the job's runs.
SECONDS_PER_SPEECH = 60.0
ENGINES = ("whisper", "gemini")
METHODS = ("words", "old")
# The eval has no job cap, so a slow video host may take its time to download.
DOWNLOAD_TIMEOUT_SECONDS = 600.0

Fetch = Callable[[str], list[Cue]]
Clock = Callable[[], float]
Audio = Callable[[str], AbstractContextManager[str]]


def _download(video_url: str) -> AbstractContextManager[str]:
    return local_audio(video_url, timeout=DOWNLOAD_TIMEOUT_SECONDS)


@dataclass(frozen=True)
class GoldEntry:
    video_url: str
    shift: float


@dataclass(frozen=True)
class SpeechResult:
    video_url: str
    expected: float
    found: Optional[float]
    calls: int
    seconds: float
    error: Optional[str] = None


@dataclass(frozen=True)
class EngineScore:
    engine: str
    speeches: int
    agreed: int
    none_count: int
    errors: int
    distribution: dict[float, int]
    mean_calls: float
    mean_seconds: float
    over_time: int
    # Found minus gold, for each shift found more than AGREEMENT_SECONDS off:
    # above zero the lines come after the words (late), below before (early).
    # A wrong shift is worse than None, which only leaves a card without
    # subtitles.
    wrong_offsets: list[float] = field(default_factory=list)

    @property
    def wrong(self) -> int:
        return len(self.wrong_offsets)

    @property
    def early(self) -> int:
        return sum(1 for offset in self.wrong_offsets if offset < 0)

    @property
    def late(self) -> int:
        return sum(1 for offset in self.wrong_offsets if offset > 0)


def load_gold(path: Path = GOLD_PATH) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    entries = json.loads(path.read_text(encoding="utf-8"))
    return list(entries)


def checked_gold(entries: Iterable[dict[str, Any]]) -> list[GoldEntry]:
    """Only shifts a person has listened to are gold; a scan alone can be a
    whole band off on a speech whose probes are drowned out."""
    return [
        GoldEntry(entry["video_url"], float(entry["shift"]))
        for entry in entries
        if entry.get("checked_by_ear") is True
    ]


def _fetch(video_url: str) -> list[Cue]:
    return fetch_bundestag_vtt(video_url)


def run_engine(
    transcribe: Transcriber,
    gold: Sequence[GoldEntry],
    *,
    fetch: Fetch = _fetch,
    clock: Clock = time.monotonic,
) -> list[SpeechResult]:
    """`measure_shift` on every gold speech, under the step's deadline of
    `SECONDS_PER_SPEECH` (fetching the cues included). A failing call is kept as a result, so one
    bad host does not end the comparison."""
    results = []
    for entry in gold:
        began = clock()
        found: Optional[float] = None
        calls = 0
        error: Optional[str] = None
        try:
            measured = measure_shift(
                fetch(entry.video_url),
                entry.video_url,
                transcribe,
                deadline=began + SECONDS_PER_SPEECH,
                clock=clock,
            )
            found, calls = measured.shift, measured.calls
        except Exception as exc:
            error = f"{type(exc).__name__}: {exc}"
        seconds = clock() - began
        results.append(
            SpeechResult(entry.video_url, entry.shift, found, calls, seconds, error)
        )
    return results


def run_words(
    timer: WordTimer,
    gold: Sequence[GoldEntry],
    *,
    fetch: Fetch = _fetch,
    audio: Audio = _download,
    clock: Clock = time.monotonic,
) -> list[SpeechResult]:
    """`measure_shift_by_words` on every gold speech as the step runs it: one
    download per speech, then the finder under `SECONDS_PER_SPEECH`. Seconds
    cover the finder only, since the download has no cap here and a deployed
    run's cost is the recognition. A failure is kept as a result."""
    results = []
    for entry in gold:
        found: Optional[float] = None
        calls = 0
        seconds = 0.0
        error: Optional[str] = None
        try:
            cues = fetch(entry.video_url)
            with audio(entry.video_url) as path:
                began = clock()
                try:
                    measured = measure_shift_by_words(
                        cues,
                        path,
                        timer,
                        deadline=began + SECONDS_PER_SPEECH,
                        clock=clock,
                    )
                finally:
                    seconds = clock() - began
            found, calls = measured.shift, measured.calls
        except Exception as exc:
            error = f"{type(exc).__name__}: {exc}"
        results.append(
            SpeechResult(entry.video_url, entry.shift, found, calls, seconds, error)
        )
    return results


def score(engine: str, results: Sequence[SpeechResult]) -> EngineScore:
    count = len(results)
    found = [r.found for r in results if r.error is None and r.found is not None]
    return EngineScore(
        engine=engine,
        speeches=count,
        agreed=sum(
            1
            for r in results
            if r.error is None
            and r.found is not None
            and abs(r.found - r.expected) <= AGREEMENT_SECONDS
        ),
        none_count=sum(1 for r in results if r.error is None and r.found is None),
        errors=sum(1 for r in results if r.error is not None),
        distribution=dict(sorted(Counter(found).items())),
        mean_calls=sum(r.calls for r in results) / count if count else 0,
        mean_seconds=sum(r.seconds for r in results) / count if count else 0,
        over_time=sum(1 for r in results if r.seconds > SECONDS_PER_SPEECH),
        wrong_offsets=[
            r.found - r.expected
            for r in results
            if r.error is None
            and r.found is not None
            and abs(r.found - r.expected) > AGREEMENT_SECONDS
        ],
    )


def _distribution(shifts: dict[float, int]) -> str:
    return ", ".join(f"{shift:+.1f}: {n}" for shift, n in shifts.items()) or "-"


def _offsets(offsets: list[float]) -> str:
    return ", ".join(f"{offset:+.1f}" for offset in offsets) or "-"


def format_score(score: EngineScore) -> str:
    return "\n".join(
        [
            f"{score.engine}",
            f"  within {AGREEMENT_SECONDS} s of gold: {score.agreed}/{score.speeches}",
            f"  wrong (found, more than {AGREEMENT_SECONDS} s off gold): "
            f"{score.wrong}/{score.speeches}, {score.early} early, {score.late} late"
            f" (found minus gold: {_offsets(score.wrong_offsets)})",
            f"  None (no clear shift): {score.none_count}/{score.speeches}",
            f"  errors: {score.errors}/{score.speeches}",
            f"  shifts found: {_distribution(score.distribution)}",
            f"  mean calls per speech: {score.mean_calls:.1f}",
            f"  mean seconds per speech: {score.mean_seconds:.1f} "
            f"({score.over_time} over {SECONDS_PER_SPEECH:.0f} s)",
        ]
    )


def _misses(results: Sequence[SpeechResult]) -> list[str]:
    lines = []
    for r in results:
        if r.error is not None:
            lines.append(f"    {r.video_url}: {r.error}")
        elif r.found is None or abs(r.found - r.expected) > AGREEMENT_SECONDS:
            found = "None" if r.found is None else f"{r.found:+.1f}"
            lines.append(f"    {r.video_url}: gold {r.expected:+.1f}, found {found}")
    return lines


# --- Gold candidates -------------------------------------------------------


def _whole_shifts() -> list[float]:
    return [float(s) for s in range(int(LOWEST_SHIFT), int(HIGHEST_SHIFT) + 1)]


def _heard(transcribe: Transcriber, video_url: str, start: float) -> str:
    """One retry on a failed call, then nothing heard: the scan makes about
    seventy cuts per video, so a slow host is bound to fail one of them, and
    one miss costs a probe, not the video."""
    for attempt in (1, 2):
        try:
            return transcribe(video_url, start, CLIP_SECONDS)
        except TranscriptionError as exc:
            logger.warning(
                "%s at %.1f s, attempt %d: %s", video_url, start, attempt, exc
            )
    return ""


def _hits_at(
    probes: Sequence[Cue], video_url: str, transcribe: Transcriber, shift: float
) -> int:
    return sum(
        heard_first_words(
            cue.text, _heard(transcribe, video_url, max(0.0, cue.start + shift))
        )
        for cue in probes
    )


def scan_shifts(
    cues: list[Cue], video_url: str, transcribe: Transcriber
) -> dict[float, int]:
    """Hits per shift on the step's own probes: every whole second, then the
    half second above the best one, as the step refines."""
    probes = choose_probes(cues)
    hits = {
        shift: _hits_at(probes, video_url, transcribe, shift)
        for shift in _whole_shifts()
    }
    best = best_shift(hits)
    if best is not None and best + REFINE_STEP <= HIGHEST_SHIFT:
        half = best + REFINE_STEP
        hits[half] = _hits_at(probes, video_url, transcribe, half)
    return dict(sorted(hits.items()))


def best_shift(hits: dict[float, int]) -> Optional[float]:
    """The shift with the most hits; among equals the latest, since a band of
    hits ends where the words begin."""
    most = max(hits.values(), default=0)
    if most == 0:
        return None
    return max(shift for shift, n in hits.items() if n == most)


def _middle_probe(cues: list[Cue]) -> Cue:
    probes = choose_probes(cues)
    return probes[len(probes) // 2]


@dataclass(frozen=True)
class GoldRun:
    written: int
    skipped: int


def _candidate(
    video_url: str, transcribe: Transcriber, fetch: Fetch
) -> Optional[dict[str, Any]]:
    cues = fetch(video_url)
    if len(choose_probes(cues)) < MIN_HITS:
        logger.info("Skipping %s: no subtitles yet, or too few probes", video_url)
        return None
    hits = scan_shifts(cues, video_url, transcribe)
    shift = best_shift(hits)
    if shift is None:
        logger.info("Skipping %s: no shift heard any probe", video_url)
        return None
    logger.info("%s: shift %+.1f (%s)", video_url, shift, hits)
    listen = _middle_probe(cues)
    return {
        "video_url": video_url,
        "shift": shift,
        "checked_by_ear": False,
        "hits": {f"{s:+.1f}": n for s, n in hits.items()},
        "listen_cue_start": listen.start,
        "listen_at": round(listen.start + shift, 3),
        "listen_for": listen.text.replace("\n", " "),
    }


def _estimates(
    cues: list[Cue], path: str, timer: WordTimer
) -> tuple[dict[tuple[float, float], list[HeardWord]], list[float]]:
    """Each probe's estimate, with the heard words kept so the finder can
    reuse them instead of listening again."""
    heard: dict[tuple[float, float], list[HeardWord]] = {}
    found: list[float] = []
    for cue in choose_probes(cues):
        start, length = clip_window(cue)
        words = timer(path, start, length)
        heard[(start, length)] = words
        value = estimate(cue, words, start)
        if value is not None:
            found.append(value)
    return heard, found


def _word_candidate(
    video_url: str, timer: WordTimer, fetch: Fetch, audio: Audio
) -> Optional[dict[str, Any]]:
    cues = fetch(video_url)
    if len(choose_probes(cues)) < MIN_HITS:
        logger.info("Skipping %s: no subtitles yet, or too few probes", video_url)
        return None
    with audio(video_url) as path:
        heard, found = _estimates(cues, path, timer)
        measured = measure_shift_by_words(
            cues, path, lambda _path, start, length: heard[(start, length)]
        )
    if measured.shift is not None:
        shift = measured.shift
    elif found:
        # The finder doubts this speech; the person checking by ear gets the
        # median as a starting point and corrects it.
        shift = round(statistics.median(found), 1)
    else:
        logger.info("Skipping %s: no probe was heard", video_url)
        return None
    logger.info("%s: shift %+.1f (estimates %s)", video_url, shift, found)
    listen = _middle_probe(cues)
    return {
        "video_url": video_url,
        "shift": shift,
        "checked_by_ear": False,
        "estimates": [round(value, 2) for value in found],
        "listen_cue_start": listen.start,
        "listen_at": round(listen.start + shift, 3),
        "listen_for": listen.text.replace("\n", " "),
    }


def make_gold_by_words(
    video_urls: Sequence[str],
    timer: WordTimer,
    path: Path = GOLD_PATH,
    *,
    fetch: Fetch = _fetch,
    audio: Audio = _download,
) -> GoldRun:
    """Appends a candidate for every video not yet in the file, drafted with the
    word timer. Existing entries, checked or not, are left alone.

    The candidate shift is the word finder's when it accepts one, else the
    rounded median of the probes' estimates; a video with neither, or whose
    subtitle file or audio fails, is skipped and counted.
    """
    entries = load_gold(path)
    known = {entry["video_url"] for entry in entries}
    written = skipped = 0
    for video_url in video_urls:
        if video_url in known:
            continue
        try:
            entry = _word_candidate(video_url, timer, fetch, audio)
        except Exception as exc:
            logger.warning("Skipping %s: %s: %s", video_url, type(exc).__name__, exc)
            skipped += 1
            continue
        if entry is None:
            skipped += 1
            continue
        entries.append(entry)
        known.add(video_url)
        written += 1
        _write_gold(path, entries)
    return GoldRun(written, skipped)


def make_gold(
    video_urls: Sequence[str],
    transcribe: Transcriber,
    path: Path = GOLD_PATH,
    *,
    fetch: Fetch = _fetch,
) -> GoldRun:
    """The old drafter, kept for the old method only (see `make_gold_by_words`):
    appends a candidate for every video not yet in the file. Existing
    entries, checked or not, are left alone. A video that fails (its subtitle
    file, or the host) is skipped and counted, so one bad video does not end a
    run of twenty."""
    entries = load_gold(path)
    known = {entry["video_url"] for entry in entries}
    written = skipped = 0
    for video_url in video_urls:
        if video_url in known:
            continue
        try:
            entry = _candidate(video_url, transcribe, fetch)
        except Exception as exc:
            logger.warning("Skipping %s: %s: %s", video_url, type(exc).__name__, exc)
            skipped += 1
            continue
        if entry is None:
            skipped += 1
            continue
        entries.append(entry)
        known.add(video_url)
        written += 1
        _write_gold(path, entries)
    return GoldRun(written, skipped)


def _write_gold(path: Path, entries: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def read_video_list(path: Path) -> list[str]:
    """Video URLs from a JSON list of URLs or of card videos (objects with a
    ``video_url``, as stored on ``debate.card_video``), duplicates dropped."""
    items = json.loads(path.read_text(encoding="utf-8"))
    urls = [item if isinstance(item, str) else item["video_url"] for item in items]
    return list(dict.fromkeys(urls))


# --- Command line ----------------------------------------------------------


def _engines(names: Sequence[str]) -> dict[str, Transcriber]:
    engines: dict[str, Transcriber] = {}
    for name in names:
        if name == "whisper":
            whisper = whisper_from_env()
            if whisper is None:
                print(
                    "whisper: skipped (needs whisper-cli on the PATH, or WHISPER_CLI, "
                    "and WHISPER_MODEL_PATH naming a model file)"
                )
                continue
            engines[name] = whisper
        elif name == "gemini":
            try:
                engines[name] = gemini_transcriber()
            except Exception as exc:
                print(f"gemini: skipped ({type(exc).__name__}: {exc})")
    return engines


def _report(name: str, results: Sequence[SpeechResult]) -> None:
    print()
    print(format_score(score(name, results)))
    misses = _misses(results)
    if misses:
        print("  off or missing:")
        print("\n".join(misses))


def evaluate(
    names: Sequence[str],
    paths: Sequence[Path] = (GOLD_PATH,),
    method: str = "words",
    *,
    fetch: Fetch = _fetch,
    audio: Audio = _download,
) -> int:
    """Scores the method on each gold file separately, under its file name."""
    runner: Optional[WordTimer] = None
    engines: dict[str, Transcriber] = {}
    if method == "words":
        runner = default_word_timer()
        if runner is None:
            print(
                "words: needs whisper-cli on the PATH, or WHISPER_CLI, and "
                "WHISPER_MODEL_PATH naming a model file"
            )
            return 1
    else:
        engines = _engines(names)
        if not engines:
            return 1
    status = 0
    for path in paths:
        entries = load_gold(path)
        gold = checked_gold(entries)
        print()
        print(f"== {path.name} ==")
        if not gold:
            print(
                f"No gold yet: none of the {len(entries)} entries in {path} is "
                "checked_by_ear. Draft them with --make-gold and check them by "
                "ear (see the README there)."
            )
            status = 1
            continue
        print(f"{len(gold)} speeches checked by ear.")
        print(
            "Gold shifts: "
            + _distribution(dict(sorted(Counter(e.shift for e in gold).items())))
        )
        if runner is not None:
            _report(
                f"words ({path.name})",
                run_words(runner, gold, fetch=fetch, audio=audio),
            )
        for name, transcribe in engines.items():
            _report(f"{name} ({path.name})", run_engine(transcribe, gold))
    return status


def main(argv: Optional[list[str]] = None) -> int:
    import argparse

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    parser = argparse.ArgumentParser(
        description="Compare speech recognition engines for subtitle timing."
    )
    parser.add_argument(
        "--make-gold",
        action="store_true",
        help="Draft gold shifts for the given videos with whisper.cpp",
    )
    parser.add_argument(
        "--videos", nargs="*", default=[], help="With --make-gold: video URLs"
    )
    parser.add_argument(
        "--videos-json",
        type=Path,
        help="With --make-gold: a JSON list of video URLs or card videos",
    )
    parser.add_argument(
        "--method",
        choices=METHODS,
        default="words",
        help="words: shift from word timings, as the step does (default); "
        "old: the yes/no probe search, with --engines",
    )
    parser.add_argument(
        "--gold",
        type=Path,
        action="append",
        help=f"A gold file to score; may repeat (default: {GOLD_PATH.name})",
    )
    parser.add_argument(
        "--engines",
        default=",".join(ENGINES),
        help=f"Comma-separated engines to compare (default: {','.join(ENGINES)})",
    )
    args = parser.parse_args(argv)
    if args.make_gold:
        urls = list(args.videos)
        if args.videos_json is not None:
            urls += read_video_list(args.videos_json)
        if not urls:
            parser.error("--make-gold needs --videos or --videos-json")
        if args.gold and len(args.gold) > 1:
            parser.error("--make-gold drafts into one file: give --gold once")
        target = args.gold[0] if args.gold else GOLD_PATH
        timer = default_word_timer()
        if timer is None:
            print("--make-gold needs whisper-cli and WHISPER_MODEL_PATH")
            return 1
        run = make_gold_by_words(list(dict.fromkeys(urls)), timer, target)
        print(
            f"Wrote {run.written} candidates to {target} and skipped "
            f"{run.skipped} videos; check the candidates by ear."
        )
        return 0
    names = [name.strip() for name in args.engines.split(",") if name.strip()]
    unknown = sorted(set(names) - set(ENGINES))
    if unknown:
        parser.error(f"unknown engines: {', '.join(unknown)}")
    return evaluate(names, args.gold or [GOLD_PATH], args.method)


if __name__ == "__main__":
    exit_code = main()
    logging.shutdown()
    sys.stdout.flush()
    sys.stderr.flush()
    # Skip interpreter teardown: after any Gemini call a native extension
    # segfaults while being finalized (see feed.bulk).
    os._exit(exit_code)
