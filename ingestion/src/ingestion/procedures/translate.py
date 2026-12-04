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
    record: ProcedureRecord, call: Call
) -> Optional[ProcedureTexts]:
    """The procedure's texts in English, or None when its title does not pass
    the checks. Raises when the model call fails."""
    summaries = german_summaries(record)
    german = {"S1": record.titel} | {
        f"S{n}": text for n, text in enumerate(summaries.values(), start=2)
    }
    prompt = format_procedure_translation_prompt(
        _PARLIAMENT, "\n".join(segment_line(ref, text) for ref, text in german.items())
    )
    result, model = await call([HumanMessage(content=prompt)], TranslationBatch)
    answers = {
        s.ref.strip().strip("[]").upper(): strip_refs(s.text, "S").strip()
        for s in result.segments
    }

    def checked(ref: str, name: str) -> Optional[str]:
        text = answers.get(ref, "")
        if problems := text_problems(name, german[ref], text):
            logger.warning(
                "Not publishing %s of %s: %s", name, record.vorgang_id, problems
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
) -> ProcedureTranslationReport:
    """Translate the procedures whose texts are new or changed; ``write``
    stores a procedure's full translation map."""
    report = ProcedureTranslationReport()
    gate = asyncio.Semaphore(_CONCURRENCY)

    async def one(record: ProcedureRecord) -> None:
        stale = [loc for loc in TRANSLATED_LOCALES if needs_translation(record, loc)]
        if not stale:
            return
        current = dict(record.translations)
        for locale in stale:
            try:
                async with gate:
                    texts = await translate_procedure(record, call)
            except Exception:  # noqa: BLE001 (one procedure never stops the run)
                logger.exception("Translating %s failed", record.vorgang_id)
                report.failed.append(record.vorgang_id)
                return
            if texts is None:
                # A stale translation must not outlive its German.
                current.pop(locale, None)
                report.rejected.append(record.vorgang_id)
            else:
                current[locale] = texts
                report.translated.append(record.vorgang_id)
        write(record.vorgang_id, current)

    await asyncio.gather(*(one(r) for r in procedures.values()))
    return report
