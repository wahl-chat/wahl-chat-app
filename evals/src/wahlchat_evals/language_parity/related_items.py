# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""The related-items row in both languages.

The chat searches the feed index with the reader's own words
(``src.generic_chat.related``). This runs that search through the chat's own
functions and compares the two languages two ways:

    shown     the items a reader would see, as ``related.select`` picks them
    ranking   the ``top_k`` closest items, which stays comparable when the
              threshold shows nothing
"""

from __future__ import annotations

from typing import Any, Optional, Sequence

from wahlchat_evals.language_parity.results import (
    Hit,
    RelatedComparison,
    RelatedSearch,
)


def overlap(a: Sequence[str], b: Sequence[str]) -> float:
    """Shared items over all items; two empty lists agree."""
    union = set(a) | set(b)
    return len(set(a) & set(b)) / len(union) if union else 1.0


def compare(de: RelatedSearch, en: RelatedSearch, top_k: int) -> RelatedComparison:
    top_de = [item_id for item_id, _score, _day in de.hits[:top_k]]
    top_en = [item_id for item_id, _score, _day in en.hits[:top_k]]
    return RelatedComparison(
        shown_overlap=overlap(de.shown, en.shown),
        top_overlap=overlap(top_de, top_en),
        only_de=[item_id for item_id in de.shown if item_id not in en.shown],
        only_en=[item_id for item_id in en.shown if item_id not in de.shown],
    )


def rank_of(hits: Sequence[Hit], item_id: str) -> str:
    """'rank 3 (0.712)', or a note when the item is not among the hits."""
    for rank, (hit_id, score, _day) in enumerate(hits, start=1):
        if hit_id == item_id:
            return f"rank {rank} ({score:.3f})"
    return f"not in the top {len(hits)}"


def parliament_for(context: Any) -> Optional[str]:
    """The parliament whose feed the chat searches for this context."""
    from src.generic_chat import tools
    from src.generic_chat.schemas import GenericChatDeps

    deps = GenericChatDeps(
        context=context, parties=[], language="de", session_id="eval-language-parity"
    )
    return tools.parliament_for(deps)


async def search(query: str, parliament: str) -> RelatedSearch:
    """The chat's own decision and search for an opening question."""
    from src.generic_chat import related

    # The chat stops searching a parliament for a while after one failure
    # (or a too small index). Every pair runs in this one process, so that
    # pause would skip the following pairs' searches: each search starts
    # without it, and a failure is recorded on its own pair.
    related._unavailable_until.pop(parliament, None)
    if not related.wanted(parliament, query, has_history=False):
        return RelatedSearch(skipped=True)
    try:
        hits = await related.scored_hits(query, parliament)
    except Exception as exc:  # noqa: BLE001 (one failed search stays in the results)
        return RelatedSearch(error=f"{type(exc).__name__}: {exc}")
    return RelatedSearch(hits=hits, shown=related.select(hits))
