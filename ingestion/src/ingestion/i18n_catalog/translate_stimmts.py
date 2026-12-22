# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Translate the Stimmt's? puzzles' prose into the site's other languages.

The puzzles live in the gitignored ``web/lib/stimmts/content/puzzles.json``
(see docs/stimmts/CONTENT.md). Each puzzle carries its translations in
``translations.{locale}``, with ``sourceHash``: the hash of the German texts
it was made from, computed exactly as ``puzzleSourceHash`` in
``web/lib/stimmts/translation.ts``. A puzzle whose translation is missing or
whose German changed goes to the model; the result is written back into the
file only when it keeps every number of its German and, in English, the short
name starts like an English one. The web's validator, which runs before every upload,
refuses a scheduled puzzle without a current translation.

Usage:
    make translate-stimmts
    uv run python -m ingestion.i18n_catalog.translate_stimmts --dry-run
"""

from __future__ import annotations

# Load the env file before the imports below (the LLM roster reads its keys
# and Vertex settings from the environment). override=False keeps exported
# variables in force.
if __name__ == "__main__":
    from pathlib import Path as _Path

    from dotenv import load_dotenv

    _env_path = _Path(__file__).resolve().parents[3] / ".env"
    # Use ai-backend/.env when ingestion/.env does not exist.
    if not _env_path.exists():
        _env_path = _env_path.parents[1] / "ai-backend" / ".env"
    if _env_path.exists():
        load_dotenv(_env_path, override=False)

import asyncio
import hashlib
import json
import logging
import os
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Optional

from ingestion.feed.builder import FeedBuilder, strip_refs
from ingestion.feed.prompts import TranslationBatch
from ingestion.feed.translate import segment_line, text_problems
from ingestion.i18n_catalog.prompts import SIMPLE_GERMAN_LOCALE, format_stimmts_prompt

logger = logging.getLogger(__name__)

DEFAULT_PUZZLES_FILE = (
    Path(__file__).resolve().parents[4]
    / "web"
    / "lib"
    / "stimmts"
    / "content"
    / "puzzles.json"
)
LOCALES = ("en", "pl", "tr", "uk", "ar", SIMPLE_GERMAN_LOCALE)
# How a short name starts in each language, as the German one starts with its
# article; the feed card puts it after "Today: ".
SHORT_NAME_START = {"en": "The "}
# The screens strip a leading „Ja bedeutet:“ or "Yes means:" and say it
# themselves. Every other language gets the meaning alone, so nothing is
# left for them to strip.
_KEEPS_YES_LEAD = ("en", SIMPLE_GERMAN_LOCALE)
_YES_LEAD = re.compile(r"^\s*Ja bedeutet:\s*")

Puzzle = dict[str, Any]


def german_texts(puzzle: Puzzle, locale: str = "en") -> dict[str, str]:
    """The prose a reader sees, by field; key points as keyPoints.0 to .2.
    ``locale`` decides whether „Ja bedeutet:“ comes along."""
    texts = {
        "title": puzzle["title"],
        "shortName": puzzle["shortName"],
        "briefing": puzzle["briefing"],
    }
    for n, point in enumerate(puzzle.get("keyPoints") or []):
        texts[f"keyPoints.{n}"] = point["text"]
    yes_means = puzzle["yesMeans"]
    texts["yesMeans"] = (
        yes_means if locale in _KEEPS_YES_LEAD else _YES_LEAD.sub("", yes_means)
    )
    return texts


def puzzle_source_hash(puzzle: Puzzle) -> str:
    """Matches the web's puzzleSourceHash: SHA-256 of JSON.stringify of the
    German texts, which writes no spaces and leaves non-ASCII as it is."""
    texts = [
        puzzle["title"],
        puzzle["shortName"],
        puzzle["briefing"],
        [point["text"] for point in puzzle.get("keyPoints") or []],
        puzzle["yesMeans"],
    ]
    encoded = json.dumps(texts, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def needs_translation(puzzle: Puzzle, locale: str) -> bool:
    current = (puzzle.get("translations") or {}).get(locale)
    return current is None or current.get("sourceHash") != puzzle_source_hash(puzzle)


def translation_problems(
    german: dict[str, str], translated: dict[str, str], locale: str
) -> list[str]:
    problems: list[str] = []
    for name, text in german.items():
        problems += text_problems(name, text, translated.get(name, ""), locale)
    start = SHORT_NAME_START.get(locale)
    if start and not translated.get("shortName", "").startswith(start):
        problems.append(f"shortName does not start with {start!r}")
    return problems


def assemble(puzzle: Puzzle, translated: dict[str, str]) -> dict[str, Any]:
    entry: dict[str, Any] = {
        "title": translated["title"],
        "shortName": translated["shortName"],
        "briefing": translated["briefing"],
    }
    if puzzle.get("keyPoints"):
        entry["keyPoints"] = [
            translated[f"keyPoints.{n}"] for n in range(len(puzzle["keyPoints"]))
        ]
    entry["yesMeans"] = translated["yesMeans"]
    entry["sourceHash"] = puzzle_source_hash(puzzle)
    return entry


@dataclass
class StimmtsReport:
    pending: list[str] = field(default_factory=list)
    translated: list[str] = field(default_factory=list)
    failed: dict[str, list[str]] = field(default_factory=dict)


async def translate_puzzle(
    builder: FeedBuilder, puzzle: Puzzle, locale: str
) -> tuple[Optional[dict[str, Any]], list[str]]:
    """The translation entry, or None and why."""
    german = german_texts(puzzle, locale)
    refs = {f"S{n}": name for n, name in enumerate(german, start=1)}
    prompt = format_stimmts_prompt(
        locale,
        "\n".join(segment_line(ref, german[name]) for ref, name in refs.items()),
    )
    try:
        result, _ = await builder.acall(prompt, TranslationBatch)
    except Exception as exc:  # noqa: BLE001
        return None, [f"model call failed: {exc}"]
    answers = {
        s.ref.strip().strip("[]").upper(): strip_refs(s.text, "S").strip()
        for s in result.segments
    }
    translated = {name: answers.get(ref, "") for ref, name in refs.items()}
    if problems := translation_problems(german, translated, locale):
        return None, problems
    return assemble(puzzle, translated), []


async def _translate_all(
    builder: FeedBuilder,
    pending: list[tuple[Puzzle, str]],
    report: StimmtsReport,
    save: Callable[[], None],
) -> None:
    """Up to the builder's concurrency at a time, each saved as it finishes:
    a slow model takes minutes per call, and a stopped run keeps what it did."""
    gate = asyncio.Semaphore(builder.concurrency)

    async def one(puzzle: Puzzle, locale: str) -> None:
        name = f"{puzzle['id']} ({locale})"
        async with gate:
            entry, problems = await translate_puzzle(builder, puzzle, locale)
        if entry is None:
            report.failed[name] = problems
        else:
            puzzle.setdefault("translations", {})[locale] = entry
            report.translated.append(name)
            save()
        done = len(report.translated) + len(report.failed)
        outcome = "ok" if entry is not None else "; ".join(problems)
        print(f"[{done}/{len(pending)}] {name}: {outcome}", flush=True)

    await asyncio.gather(*(one(puzzle, locale) for puzzle, locale in pending))


def run(
    puzzles_file: Path,
    *,
    builder: Optional[FeedBuilder],
    dry_run: bool = False,
    locales: tuple[str, ...] = LOCALES,
) -> StimmtsReport:
    puzzles: list[Puzzle] = json.loads(puzzles_file.read_text())
    pending = [
        (puzzle, locale)
        for puzzle in puzzles
        for locale in locales
        if needs_translation(puzzle, locale)
    ]
    report = StimmtsReport(
        pending=[f"{puzzle['id']} ({locale})" for puzzle, locale in pending]
    )
    if dry_run or not pending:
        return report
    assert builder is not None

    def save() -> None:
        puzzles_file.write_text(
            json.dumps(puzzles, ensure_ascii=False, indent=2) + "\n"
        )

    builder.run(_translate_all(builder, pending, report, save))
    return report


def main(argv: Optional[list[str]] = None) -> int:
    import argparse

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

    parser = argparse.ArgumentParser(
        description="Translate the Stimmt's? puzzles whose translation is missing or stale."
    )
    parser.add_argument(
        "--file", type=Path, default=DEFAULT_PUZZLES_FILE, help="puzzles.json to update"
    )
    parser.add_argument(
        "--dry-run", action="store_true", help="List pending puzzles, call no model"
    )
    args = parser.parse_args(argv)
    if not args.file.exists():
        print(f"{args.file} not found: nothing to translate.", file=sys.stderr)
        return 1

    builder = None if args.dry_run else FeedBuilder()
    try:
        report = run(args.file, builder=builder, dry_run=args.dry_run)
    finally:
        if builder is not None:
            builder.close()

    if args.dry_run:
        print(f"{len(report.pending)} puzzle translations pending")
        for name in report.pending:
            print(f"  {name}")
        return 0
    print(f"translated={len(report.translated)} failed={len(report.failed)}")
    for name, problems in report.failed.items():
        print(f"  {name}: {', '.join(problems)}")
    return 1 if report.failed else 0


if __name__ == "__main__":
    exit_code = main()
    logging.shutdown()
    sys.stdout.flush()
    sys.stderr.flush()
    # Same native-extension teardown crash as the feed builder after Gemini calls.
    os._exit(exit_code)
