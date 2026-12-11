# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import asyncio
import sys
import time
from types import ModuleType, SimpleNamespace

import pytest

from wahlchat_evals.language_parity.related_items import (
    compare,
    overlap,
    rank_of,
    search,
)
from wahlchat_evals.language_parity.results import RelatedSearch


def _hits(*ids: str) -> list[tuple[str, float, str]]:
    return [(item_id, 0.9 - i / 100, "") for i, item_id in enumerate(ids)]


def test_two_empty_lists_agree() -> None:
    assert overlap([], []) == 1.0
    assert overlap(["a"], []) == 0.0
    assert overlap(["a", "b"], ["b", "c"]) == 1 / 3


def test_compare_measures_shown_items_and_the_ranking() -> None:
    de = RelatedSearch(hits=_hits("a", "b", "c", "d"), shown=["a", "b"])
    en = RelatedSearch(hits=_hits("a", "c", "b", "e"), shown=["a"])

    result = compare(de, en, top_k=3)

    assert result.shown_overlap == 0.5
    assert result.top_overlap == 1.0
    assert result.only_de == ["b"] and result.only_en == []


def test_nothing_shown_in_either_language_still_compares_the_ranking() -> None:
    de = RelatedSearch(hits=_hits("a", "b"))
    en = RelatedSearch(hits=_hits("c", "d"))
    result = compare(de, en, top_k=10)
    assert result.shown_overlap == 1.0
    assert result.top_overlap == 0.0


def test_rank_of_names_the_position_or_its_absence() -> None:
    hits = _hits("a", "b")
    assert rank_of(hits, "b") == "rank 2 (0.890)"
    assert rank_of(hits, "z") == "not in the top 2"


def test_a_search_that_did_not_run_says_why() -> None:
    assert RelatedSearch(skipped=True).status() == "not searched"
    assert (
        RelatedSearch(error="RuntimeError: down").status()
        == "error: RuntimeError: down"
    )
    assert RelatedSearch().status() is None


def _fake_related(monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    """The chat's ``related`` module, reduced to its pause: ``wanted`` says no
    while the parliament is marked unavailable, as the real one does."""
    unavailable: dict[str, float] = {}
    hits = _hits(*"ab")

    async def scored_hits(query: str, parliament: str) -> list:
        if query == "fails":
            unavailable[parliament] = time.monotonic() + 300
            raise RuntimeError("qdrant down")
        return hits

    related = SimpleNamespace(
        _unavailable_until=unavailable,
        wanted=lambda parliament, query, has_history: (
            unavailable.get(parliament, 0.0) <= time.monotonic()
        ),
        scored_hits=scored_hits,
        select=lambda found: [found[0][0]],
    )
    generic_chat = ModuleType("src.generic_chat")
    generic_chat.related = related  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "src", ModuleType("src"))
    monkeypatch.setitem(sys.modules, "src.generic_chat", generic_chat)
    return related


def test_one_failed_search_does_not_skip_the_next(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _fake_related(monkeypatch)

    failed = asyncio.run(search("fails", "bundestag"))
    after = asyncio.run(search("Mindestlohn", "bundestag"))

    assert failed.error == "RuntimeError: qdrant down"
    assert after.status() is None
    assert after.shown == ["a"]
