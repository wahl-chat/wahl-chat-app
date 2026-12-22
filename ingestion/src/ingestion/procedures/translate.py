# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Procedure titles and step summaries in the feed's other languages.

The rest of a procedure the web shows is DIP's fixed vocabulary (stage names,
Vorgangstypen, decisions), which the web's catalogs translate. What is prose
here is the official title and the checked step summaries; they are
translated once per language, through the feed's publication models and its
checks, and kept until the German changes.

A translation is current while its ``source_hash`` matches the German texts
and its prompt version the current one, so nothing needs marking as pending:
a run that stops or fails leaves the procedure stale, and the next run finds
it again. A title that fails the checks leaves the procedure without that
language (the web shows German); a summary that fails is left out on its own.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from dataclasses import dataclass, field
from typing import Callable, Optional

from langchain_core.messages import HumanMessage

from ingestion.feed.builder import strip_refs
from ingestion.feed.models import TRANSLATED_LOCALES, Locale
from ingestion.feed.prompts import (
    PROCEDURE_TRANSLATION_PROMPT_VERSION,
    TranslationBatch,
    format_procedure_translation_prompt,
)
from ingestion.feed.translate import segment_line, text_problems
from ingestion.procedures.step_summaries import Call
from wahlchat_common.procedures import ProcedureRecord, ProcedureTexts

logger = logging.getLogger(__name__)

_PARLIAMENT = "Bundestag"
_CONCURRENCY = 4


@dataclass
class ProcedureTranslationReport:
    translated: list[str] = field(default_factory=list)
    rejected: list[str] = field(default_factory=list)
    failed: list[str] = field(default_factory=list)
    # Not started: the run was out of time. The next run picks them up.
    deferred: list[str] = field(default_factory=list)


def german_summaries(record: ProcedureRecord) -> dict[str, str]:
    """The step summaries the web shows, by Drucksache number."""
    return {
        number: summary.text
        for number, summary in sorted(record.step_summaries.items())
        if summary.text
    }


def procedure_texts_hash(record: ProcedureRecord) -> str:
    texts = [record.titel, sorted(german_summaries(record).items())]
    return hashlib.sha256(
        json.dumps(texts, ensure_ascii=False).encode("utf-8")
    ).hexdigest()


def needs_translation(record: ProcedureRecord, locale: Locale) -> bool:
    current = record.translations.get(locale)
    return (
        current is None
        or current.source_hash != procedure_texts_hash(record)
        or current.prompt_version != PROCEDURE_TRANSLATION_PROMPT_VERSION
    )


async def translate_procedure(
    record: ProcedureRecord, call: Call, locale: Locale
) -> Optional[ProcedureTexts]:
    """The procedure's texts in ``locale``, or None when its title does not
    pass the checks. Raises when the model call fails."""
    summaries = german_summaries(record)
    german = {"S1": record.titel} | {
        f"S{n}": text for n, text in enumerate(summaries.values(), start=2)
    }
    prompt = format_procedure_translation_prompt(
        _PARLIAMENT,
        "\n".join(segment_line(ref, text) for ref, text in german.items()),
        locale,
    )
    result, model = await call([HumanMessage(content=prompt)], TranslationBatch)
    answers = {
        s.ref.strip().strip("[]").upper(): strip_refs(s.text, "S").strip()
        for s in result.segments
    }

    def checked(ref: str, name: str) -> Optional[str]:
        text = answers.get(ref, "")
        if problems := text_problems(name, german[ref], text, locale):
            logger.warning(
                "Not publishing %s %s of %s: %s",
                locale,
                name,
                record.vorgang_id,
                problems,
            )
            return None
        return text

    titel = checked("S1", "titel")
    if titel is None:
        return None
    translated = {
        number: text
        for n, number in enumerate(summaries, start=2)
        if (text := checked(f"S{n}", f"summary {number}")) is not None
    }
    return ProcedureTexts(
        titel=titel,
        summaries=translated,
        source_hash=procedure_texts_hash(record),
        prompt_version=PROCEDURE_TRANSLATION_PROMPT_VERSION,
        model=model,
    )


async def translate_procedures(
    procedures: dict[str, ProcedureRecord],
    *,
    call: Call,
    write: Callable[[str, dict[str, ProcedureTexts]], None],
    out_of_time: Callable[[], bool] = lambda: False,
) -> ProcedureTranslationReport:
    """Translate the procedures whose texts are new or changed; ``write``
    stores a procedure's full translation map. No procedure starts once
    ``out_of_time()`` says so; each is written as it finishes, so the next
    run continues where this one stopped."""
    report = ProcedureTranslationReport()
    gate = asyncio.Semaphore(_CONCURRENCY)
    # Procedures start a few at a time, so the time is checked as each one
    # starts, not once for all of them when the run begins.
    turn = asyncio.Semaphore(_CONCURRENCY)

    async def translated(
        record: ProcedureRecord, locale: Locale
    ) -> Optional[ProcedureTexts]:
        async with gate:
            return await translate_procedure(record, call, locale)

    async def one(record: ProcedureRecord) -> None:
        stale = [loc for loc in TRANSLATED_LOCALES if needs_translation(record, loc)]
        if not stale:
            return
        async with turn:
            if out_of_time():
                report.deferred.append(record.vorgang_id)
                return
            results = await asyncio.gather(
                *(translated(record, locale) for locale in stale),
                return_exceptions=True,
            )
        current = dict(record.translations)
        outcomes: set[str] = set()
        for locale, texts in zip(stale, results):
            # One language never stops the others, nor one procedure the run.
            if isinstance(texts, BaseException):
                logger.error(
                    "Translating %s into %s failed",
                    record.vorgang_id,
                    locale,
                    exc_info=texts,
                )
                # Kept only while its German is: the web never checks, and
                # an older summary must not stand in for the current one.
                stored = current.get(locale)
                if stored and stored.source_hash != procedure_texts_hash(record):
                    current.pop(locale)
                outcomes.add("failed")
            elif texts is None:
                # A stale translation must not outlive its German.
                current.pop(locale, None)
                outcomes.add("rejected")
            else:
                current[locale] = texts
                outcomes.add("translated")
        # Each procedure once per outcome, however many languages had it.
        for outcome in sorted(outcomes):
            getattr(report, outcome).append(record.vorgang_id)
        if current != record.translations:
            write(record.vorgang_id, current)

    await asyncio.gather(*(one(r) for r in procedures.values()))
    return report
