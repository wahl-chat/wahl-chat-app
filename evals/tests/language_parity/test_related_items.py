# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from wahlchat_evals.language_parity.related_items import compare, overlap, rank_of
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
