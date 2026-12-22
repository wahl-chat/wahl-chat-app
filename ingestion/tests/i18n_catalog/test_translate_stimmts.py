# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import asyncio
import json
import re
from pathlib import Path
from typing import Any, Callable, Optional

import pytest

from ingestion.feed.builder import FeedBuilder
from ingestion.feed.prompts import TranslatedSegment, TranslationBatch
from ingestion.i18n_catalog.translate_stimmts import (
    LOCALES,
    needs_translation,
    puzzle_source_hash,
    run,
)

PUZZLE = {
    "id": "tankrabatt",
    "pollId": 4214,
    "title": "Tankrabatt für Benzin und Diesel",
    "shortName": "Der Tankrabatt",
    "briefing": "Die Bundesregierung will die Energiesteuer für 3 Monate senken.",
    "keyPoints": [
        {
            "text": "Benzin wird um 30 Cent billiger.",
            "source": {"document": "20/1741", "page": 1},
        },
        {
            "text": "Diesel wird um 14 Cent billiger.",
            "source": {"document": "20/1741", "page": 1},
        },
        {
            "text": "Der Bund trägt die Kosten.",
            "source": {"document": "20/1741", "page": 2},
        },
    ],
    "yesMeans": "Ja bedeutet: dem Gesetzentwurf zustimmen.",
}
ENGLISH = {
    "Tankrabatt für Benzin und Diesel": "Fuel discount for petrol and diesel",
    "Der Tankrabatt": "The fuel discount",
    "Die Bundesregierung will die Energiesteuer für 3 Monate senken.": "The Federal Government wants to cut energy tax for 3 months.",
    "Benzin wird um 30 Cent billiger.": "Petrol becomes 30 cents cheaper.",
    "Diesel wird um 14 Cent billiger.": "Diesel becomes 14 cents cheaper.",
    "Der Bund trägt die Kosten.": "The federal government bears the costs.",
    "Ja bedeutet: dem Gesetzentwurf zustimmen.": "Yes means: approving the bill.",
}
# puzzleSourceHash of the vector below, computed by the web's implementation.
WEB_VECTOR_HASH = "f95e4c30e9a9aeeab3f84bea3d39fd6656ec4bfd8392bfe6eb9a5f2a307080dd"
_SEGMENT_RE = re.compile(r"^\[(S\d+)\] (.*)$", re.MULTILINE)


class FakeModel:
    def __init__(self, edit: Optional[Callable[[str], str]] = None) -> None:
        self.edit, self.calls = edit, 0

    async def __call__(self, messages: list, schema: type) -> tuple[Any, str]:
        assert schema is TranslationBatch
        self.calls += 1
        segments = [
            TranslatedSegment(
                ref=ref, text=self.edit(ENGLISH[de]) if self.edit else ENGLISH[de]
            )
            for ref, de in _SEGMENT_RE.findall(messages[0].content)
        ]
        return TranslationBatch(segments=segments), "fake"


def _file(tmp_path: Path, *puzzles: dict) -> Path:
    path = tmp_path / "puzzles.json"
    path.write_text(json.dumps(list(puzzles), ensure_ascii=False))
    return path


def _run(
    path: Path, model: Any, locales: tuple[str, ...] = ("en",), concurrency: int = 4
) -> Any:
    builder = FeedBuilder(model, concurrency=concurrency)
    try:
        return run(path, builder=builder, locales=locales)
    finally:
        builder.close()


class TaggingModel:
    """Answers each segment with ``<tag> <German>`` and records what it got."""

    def __init__(self, tag: str) -> None:
        self.tag, self.sent = tag, []

    async def __call__(self, messages: list, schema: type) -> tuple[Any, str]:
        found = _SEGMENT_RE.findall(messages[0].content)
        self.sent += [de for _, de in found]
        segments = [
            TranslatedSegment(ref=ref, text=f"{self.tag} {de}") for ref, de in found
        ]
        return TranslationBatch(segments=segments), "fake"


def test_the_hash_matches_the_web() -> None:
    # The same vector as puzzleSourceHash's test in web/lib/stimmts: a
    # mismatch would make the validator refuse every translation.
    vector = {
        "title": "Der Tankrabatt",
        "shortName": "Der Tankrabatt",
        "briefing": "Ä",
        "keyPoints": [],
        "yesMeans": "Ja",
    }
    assert puzzle_source_hash(vector) == WEB_VECTOR_HASH


def test_a_puzzle_gets_its_english_prose_with_the_german_hash(tmp_path: Path) -> None:
    path = _file(tmp_path, PUZZLE)
    report = _run(path, FakeModel())
    assert report.translated == ["tankrabatt (en)"] and not report.failed
    english = json.loads(path.read_text())[0]["translations"]["en"]
    assert english == {
        "title": "Fuel discount for petrol and diesel",
        "shortName": "The fuel discount",
        "briefing": "The Federal Government wants to cut energy tax for 3 months.",
        "keyPoints": [
            "Petrol becomes 30 cents cheaper.",
            "Diesel becomes 14 cents cheaper.",
            "The federal government bears the costs.",
        ],
        "yesMeans": "Yes means: approving the bill.",
        "sourceHash": puzzle_source_hash(PUZZLE),
    }


def test_a_current_translation_is_left_alone(tmp_path: Path) -> None:
    path = _file(tmp_path, PUZZLE)
    _run(path, FakeModel())
    model = FakeModel()
    report = _run(path, model)
    assert model.calls == 0 and report.pending == []


def test_changed_german_makes_it_stale(tmp_path: Path) -> None:
    path = _file(tmp_path, PUZZLE)
    _run(path, FakeModel())
    stored = json.loads(path.read_text())[0]
    assert not needs_translation(stored, "en")
    stored["briefing"] = (
        "Die Bundesregierung will die Energiesteuer für 4 Monate senken."
    )
    assert needs_translation(stored, "en")


def test_a_lost_number_or_a_german_article_is_not_written(tmp_path: Path) -> None:
    for edit, problem in [
        (lambda t: t.replace("30", "thirty"), "numbers lost"),
        (lambda t: t.replace("The fuel", "Fuel"), "shortName"),
    ]:
        path = _file(tmp_path, PUZZLE)
        report = _run(path, FakeModel(edit))
        assert any(problem in p for p in report.failed["tankrabatt (en)"])
        assert "translations" not in json.loads(path.read_text())[0]


def test_a_dry_run_lists_and_calls_nothing(tmp_path: Path) -> None:
    path = _file(tmp_path, PUZZLE)
    report = run(path, builder=None, dry_run=True)
    assert report.pending == [f"tankrabatt ({locale})" for locale in LOCALES]
    assert "translations" not in json.loads(path.read_text())[0]


def test_other_languages_get_the_meaning_without_the_lead_in(tmp_path: Path) -> None:
    # The screens strip only the German and English lead-in, and say it
    # themselves.
    path = _file(tmp_path, PUZZLE)
    model = TaggingModel("PL")
    report = _run(path, model, ("pl",))
    assert report.translated == ["tankrabatt (pl)"]
    assert "dem Gesetzentwurf zustimmen." in model.sent
    assert not any("Ja bedeutet" in de for de in model.sent)
    polish = json.loads(path.read_text())[0]["translations"]["pl"]
    assert polish["yesMeans"] == "PL dem Gesetzentwurf zustimmen."
    assert polish["sourceHash"] == puzzle_source_hash(PUZZLE)


def test_einfache_sprache_keeps_the_lead_in(tmp_path: Path) -> None:
    path = _file(tmp_path, PUZZLE)
    model = TaggingModel("Einfach:")
    _run(path, model, ("de-simple",))
    assert "Ja bedeutet: dem Gesetzentwurf zustimmen." in model.sent


class Stopped(BaseException):
    """What a run stopped by hand raises: not an Exception, so no call
    swallows it as a failed translation."""


def test_a_stopped_run_keeps_what_it_finished(tmp_path: Path) -> None:
    path = _file(tmp_path, PUZZLE)
    english = FakeModel()

    async def stop_after_english(messages: list, schema: type) -> tuple[Any, str]:
        if english.calls:
            raise Stopped
        return await english(messages, schema)

    with pytest.raises(Stopped):
        _run(path, stop_after_english, ("en", "pl"), concurrency=1)
    assert list(json.loads(path.read_text())[0]["translations"]) == ["en"]


def test_translations_run_side_by_side(tmp_path: Path) -> None:
    path = _file(tmp_path, PUZZLE)
    running, most = 0, 0

    async def slow(messages: list, schema: type) -> tuple[Any, str]:
        nonlocal running, most
        running += 1
        most = max(most, running)
        await asyncio.sleep(0.01)
        running -= 1
        return await TaggingModel("X")(messages, schema)

    report = _run(path, slow, ("pl", "tr", "uk"), concurrency=2)
    assert most == 2 and len(report.translated) == 3
