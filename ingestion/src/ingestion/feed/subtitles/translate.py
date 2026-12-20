# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Translate a speech's subtitle sentences with the feed's own checks.

A track is all or nothing. A sentence the translation lost, doubled or
altered (a dropped number) would leave either a gap in the subtitles or a line
that says something the speaker did not, so one bad sentence refuses the whole
file and the caller counts a failed attempt. Each batch gets one retry, since
a model call fails for reasons that have nothing to do with the text.
"""

from __future__ import annotations

import logging
from typing import Any, Awaitable, Callable, Optional

from langchain_core.messages import BaseMessage, HumanMessage

from ingestion.feed.builder import strip_refs
from ingestion.feed.prompts import TranslationBatch, format_subtitle_translation_prompt
from ingestion.feed.publication_llms import structured_output_from_publication_llms
from ingestion.feed.translate import segment_line, text_problems

logger = logging.getLogger(__name__)

# Subtitles come from the Bundestag's own speeches; the roster needs no more.
_PARLIAMENT = "Deutschen Bundestag"
_ATTEMPTS = 2

Call = Callable[[list[BaseMessage], type], Awaitable[tuple[Any, str]]]


async def translate_sentences(
    sentences: list[str],
    *,
    call: Call = structured_output_from_publication_llms,
    batch: int = 40,
) -> Optional[list[str]]:
    """One English string per German sentence, in order, or ``None`` when any
    sentence cannot be translated and checked."""
    translated: list[str] = []
    for start in range(0, len(sentences), batch):
        chunk = sentences[start : start + batch]
        result = await _translate_batch(chunk, call, offset=start)
        if result is None:
            return None
        translated += result
    return translated


async def _translate_batch(
    chunk: list[str], call: Call, *, offset: int
) -> Optional[list[str]]:
    refs = [f"S{n}" for n in range(1, len(chunk) + 1)]
    block = "\n".join(segment_line(ref, text) for ref, text in zip(refs, chunk))
    messages: list[BaseMessage] = [
        HumanMessage(content=format_subtitle_translation_prompt(_PARLIAMENT, block))
    ]
    for _ in range(_ATTEMPTS):
        try:
            result, _model = await call(messages, TranslationBatch)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Subtitle translation call failed: %s", exc)
            continue
        problems = _batch_problems(chunk, refs, result)
        if not problems:
            return _ordered(refs, result)
        logger.warning(
            "Subtitle translation of sentences %d-%d rejected: %s",
            offset,
            offset + len(chunk) - 1,
            problems,
        )
    return None


def _by_ref(result: TranslationBatch) -> dict[str, list[str]]:
    found: dict[str, list[str]] = {}
    for segment in result.segments:
        ref = segment.ref.strip().strip("[]").upper()
        found.setdefault(ref, []).append(strip_refs(segment.text, "S").strip())
    return found


def _ordered(refs: list[str], result: TranslationBatch) -> list[str]:
    found = _by_ref(result)
    return [found[ref][0] for ref in refs]


def _batch_problems(
    chunk: list[str], refs: list[str], result: TranslationBatch
) -> list[str]:
    found = _by_ref(result)
    if set(found) != set(refs) or any(len(texts) != 1 for texts in found.values()):
        return [f"segments {sorted(found)} do not match {refs}"]
    problems: list[str] = []
    for ref, german in zip(refs, chunk):
        problems += text_problems(ref, german, found[ref][0])
    return problems
