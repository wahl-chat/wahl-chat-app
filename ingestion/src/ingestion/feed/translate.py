# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Translate feed items' German content into the other locales.

Translation never touches ``facts``: sources, speakers and vote counts are the
same object in every language, so a translation cannot alter or drop one.
Each text is sent as its own numbered segment and comes back by that number,
so the item is reassembled field by field on our side. A translation is
accepted only when it keeps the German text's structure and every number in
it; otherwise the locale stays empty and the reader sees the German text, and
the next run tries again. A translation whose German source has changed since
is dropped rather than shown. Answers to the suggested questions keep their
German sources and their index; an answer that fails the checks is left out
on its own (``None``), so it never holds back the rest of the translation.

The offices government speakers spoke in are German in ``facts`` too; they
travel as segments of their item and come back as ``speaker_roles`` pairs.
The segment machinery and the checks below also serve the glossary
(``glossary``) and the politicians' display texts (``politicians``).
"""

from __future__ import annotations

import asyncio
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Literal, Optional, Sequence

from ingestion.feed.builder import FeedBuilder, strip_refs
from ingestion.feed.items import item_roles, translation_source_hash
from ingestion.feed.models import (
    CANONICAL_LOCALE,
    SIMPLE_GERMAN,
    TRANSLATED_LOCALES,
    FeedItem,
    Locale,
    LocalizedContent,
    LocalizedPosition,
    SuggestedAnswer,
    TranslatedText,
)
from ingestion.feed.prompts import (
    TRANSLATION_PROMPT_VERSION,
    TranslationBatch,
    format_translation_prompt,
)

logger = logging.getLogger(__name__)

_BATCH = 6
# A German vote title allows 12 words (a debate headline 10); English runs a
# little longer.
_HEADLINE_MAX_WORDS = 16
_DIGITS_RE = re.compile(r"\d+")
_CITATION_RE = re.compile(r"\[\d+\]")
# What a translation that ran on past its text looks like: a translation
# tool's footer, or a run of empty lines.
_RUNAWAY_RE = re.compile(r"deepl|translated with|\n\s*\n\s*\n", re.IGNORECASE)
# How much longer than its German a text may run. Einfache Sprache splits
# sentences and may explain a word, so it gets more room than a translation.
_GROWTH = 2
_SIMPLE_GROWTH = 3
_QUOTE_MARKS = " \"'„“”‚‘’»«"

SegmentField = Literal[
    "headline",
    "teaser",
    "key_point",
    "position",
    "question",
    "answer",
    "quote",
    "role",
]


@dataclass(frozen=True)
class Segment:
    field: SegmentField
    # The party for a position, else unused.
    party_id: str
    text: str
    # The question's index for an answer, else unused.
    index: int = -1


@dataclass
class TranslationReport:
    translated: int = 0
    failed: int = 0
    dropped_stale: int = 0


def needs_translation(item: FeedItem, locale: Locale) -> bool:
    current = item.content.get(locale)
    return (
        current is None
        or current.source_hash != translation_source_hash(item)
        or current.prompt_version != TRANSLATION_PROMPT_VERSION
    )


def _quote(item: FeedItem, locale: Optional[Locale] = None) -> Optional[str]:
    # Einfache Sprache keeps the quote as it was said and the offices as they
    # are named: neither is sent, and the web shows the German for both.
    if locale == SIMPLE_GERMAN:
        return None
    quote = item.debate.opening_quote if item.debate else None
    return quote.text if quote else None


def _roles(item: FeedItem, locale: Optional[Locale] = None) -> list[str]:
    return [] if locale == SIMPLE_GERMAN else item_roles(item)


def item_segments(item: FeedItem, locale: Optional[Locale] = None) -> list[Segment]:
    source = item.content[CANONICAL_LOCALE]
    segments = [Segment("headline", "", source.headline)]
    if source.teaser:
        segments.append(Segment("teaser", "", source.teaser))
    segments += [Segment("key_point", "", p) for p in source.key_points]
    segments += [Segment("position", p.party_id, p.text) for p in source.positions]
    segments += [Segment("question", "", q) for q in source.suggested_questions]
    segments += [
        Segment("answer", "", a.text, n)
        for n, a in enumerate(source.suggested_answers)
        if a is not None
    ]
    if quote := _quote(item, locale):
        segments.append(Segment("quote", "", quote))
    segments += [Segment("role", "", r) for r in _roles(item, locale)]
    return segments


def segment_line(ref: str, text: str, *, quoted: bool = False) -> str:
    """One numbered segment as the prompts show it, on a single line."""
    text = " ".join(text.split())
    return f"[{ref}] „{text}“" if quoted else f"[{ref}] {text}"


def _segment_line(ref: str, segment: Segment) -> str:
    return segment_line(ref, segment.text, quoted=segment.field == "quote")


Answer = tuple[dict[str, str], Optional[str]]


async def _arequest_segments(builder: FeedBuilder, prompt: str, what: str) -> Answer:
    try:
        result, model = await builder.acall(prompt, TranslationBatch)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Translation failed for %s: %s", what, exc)
        return {}, None
    return {
        s.ref.strip().strip("[]").upper(): strip_refs(s.text, "S").strip()
        for s in result.segments
    }, model


def request_all_segments(
    builder: FeedBuilder, requests: Sequence[tuple[str, str]]
) -> list[Answer]:
    """Each (prompt, what) answered as ``request_segments`` answers it, in
    order. The calls run side by side, up to the builder's concurrency: with
    every language a run translates into, one after another would outlast
    the job's time cap."""

    async def run_all() -> list[Answer]:
        gate = asyncio.Semaphore(builder.concurrency)

        async def one(prompt: str, what: str) -> Answer:
            async with gate:
                return await _arequest_segments(builder, prompt, what)

        return await asyncio.gather(*(one(p, w) for p, w in requests))

    return builder.run(run_all()) if requests else []


def request_segments(builder: FeedBuilder, prompt: str, what: str) -> Answer:
    """Ref -> translated text, and the model that wrote them. A call that
    fails answers nothing, which every caller reads as "not translated yet",
    never as a rejection."""
    return request_all_segments(builder, [(prompt, what)])[0]


def text_problems(
    name: str, german: str, translated: str, locale: Optional[str] = None
) -> list[str]:
    """What makes one translated text unfit to publish next to its German."""
    if not translated.strip():
        return [f"empty {name}"]
    problems: list[str] = []
    growth = _SIMPLE_GROWTH if locale == SIMPLE_GERMAN else _GROWTH
    if _RUNAWAY_RE.search(translated) or len(translated) > growth * len(german) + 80:
        problems.append(f"runaway text in {name}")
    # Per text, so a number dropped from one text is not excused by the same
    # number appearing in another.
    if missing := set(_DIGITS_RE.findall(german)) - set(_DIGITS_RE.findall(translated)):
        problems.append(f"numbers lost in {name}: {sorted(missing)}")
    return problems


def assemble(
    item: FeedItem,
    translated: list[tuple[Segment, Optional[str]]],
    *,
    generated_by: Optional[str],
    now: datetime,
) -> LocalizedContent:
    """The item's content from its translated segments, in the German order.
    A segment that came back empty is left out, which the checks then catch."""

    def texts(field: SegmentField) -> list[tuple[Segment, str]]:
        return [
            (segment, strip_refs(text, "S"))
            for segment, text in translated
            if segment.field == field and text and text.strip()
        ]

    def first(field: SegmentField) -> Optional[str]:
        found = texts(field)
        return found[0][1] if found else None

    quote = first("quote")
    answers = {segment.index: text for segment, text in texts("answer")}
    return LocalizedContent(
        headline=first("headline") or "",
        teaser=first("teaser"),
        key_points=[text for _, text in texts("key_point")],
        positions=[
            LocalizedPosition(party_id=segment.party_id, text=text)
            for segment, text in texts("position")
        ],
        suggested_questions=[text for _, text in texts("question")],
        suggested_answers=_aligned(
            [
                SuggestedAnswer(text=answers[n], sources=de.sources)
                if de is not None and n in answers
                else None
                for n, de in enumerate(item.content[CANONICAL_LOCALE].suggested_answers)
            ]
        ),
        quote_translation=quote.strip(_QUOTE_MARKS) if quote else None,
        speaker_roles=[
            TranslatedText(source=segment.text, text=text)
            for segment, text in texts("role")
        ],
        origin="translated",
        source_hash=translation_source_hash(item),
        prompt_version=TRANSLATION_PROMPT_VERSION,
        generated_by=generated_by,
        generated_at=now,
    )


def _field_pairs(
    source: LocalizedContent,
    source_quote: Optional[str],
    translated: LocalizedContent,
) -> list[tuple[str, str, str]]:
    """(field, German, English) for every text the two share. Only called once
    the structure is known to match, so list fields pair up by position."""
    pairs = [
        ("headline", source.headline, translated.headline),
        ("teaser", source.teaser or "", translated.teaser or ""),
        ("quote", source_quote or "", translated.quote_translation or ""),
    ]
    pairs += [
        (f"key_points[{n}]", de, en)
        for n, (de, en) in enumerate(zip(source.key_points, translated.key_points))
    ]
    pairs += [
        (f"positions[{de.party_id}]", de.text, en.text)
        for de, en in zip(source.positions, translated.positions)
    ]
    pairs += [
        (f"suggested_questions[{n}]", de, en)
        for n, (de, en) in enumerate(
            zip(source.suggested_questions, translated.suggested_questions)
        )
    ]
    pairs += [
        (f"speaker_roles[{n}]", role.source, role.text)
        for n, role in enumerate(translated.speaker_roles)
    ]
    return pairs


def translation_problems(
    source: LocalizedContent,
    source_quote: Optional[str],
    translated: LocalizedContent,
    source_roles: Sequence[str] = (),
    locale: Optional[str] = None,
) -> list[str]:
    """What makes a translation unfit to publish; empty when it is fit."""
    problems: list[str] = []
    if not translated.headline:
        problems.append("empty headline")
    elif len(translated.headline.split()) > _HEADLINE_MAX_WORDS:
        problems.append("headline too long")
    if bool(source.teaser) != bool(translated.teaser):
        problems.append("teaser added or missing")
    if len(source.key_points) != len(translated.key_points):
        problems.append("key point count differs")
    if [p.party_id for p in source.positions] != [
        p.party_id for p in translated.positions
    ]:
        problems.append("positions differ in parties")
    if len(source.suggested_questions) != len(translated.suggested_questions):
        problems.append("question count differs")
    if bool(source_quote) != bool(translated.quote_translation):
        problems.append("quote added or missing")
    if [r.source for r in translated.speaker_roles] != list(source_roles):
        problems.append("speaker roles differ")
    if problems:
        return problems
    for name, de, en in _field_pairs(source, source_quote, translated):
        # An optional text both sides leave out is not a problem.
        if de or en:
            problems += text_problems(name, de, en, locale)
    return problems


def _aligned(
    answers: list[Optional[SuggestedAnswer]],
) -> list[Optional[SuggestedAnswer]]:
    """Empty, like the German, when no answer is left."""
    return answers if any(a is not None for a in answers) else []


def answer_problems(
    source: LocalizedContent,
    translated: LocalizedContent,
    locale: Optional[str] = None,
) -> dict[int, str]:
    """What makes each translated answer unfit to publish, by its index, by
    the same measures as the other texts. Its citations must survive as a
    set: a dropped [n] loses a source, an added one cites the wrong one.
    A German answer the translation lacks is a problem too."""
    problems: dict[int, str] = {}
    for n, de in enumerate(source.suggested_answers):
        if de is None:
            continue
        en = (
            translated.suggested_answers[n]
            if n < len(translated.suggested_answers)
            else None
        )
        if en is None:
            problems[n] = "missing"
            continue
        issues = text_problems(f"suggested_answers[{n}]", de.text, en.text, locale)
        if set(_CITATION_RE.findall(de.text)) != set(_CITATION_RE.findall(en.text)):
            issues.append(f"citations differ in suggested_answers[{n}]")
        if issues:
            problems[n] = "; ".join(issues)
    return problems


@dataclass
class _Request:
    locale: Locale
    items: list[FeedItem]
    refs: dict[str, tuple[int, Segment]]
    prompt: str


def _request(parliament_name: str, items: list[FeedItem], locale: Locale) -> _Request:
    refs: dict[str, tuple[int, Segment]] = {}
    lines: list[str] = []
    for n, item in enumerate(items):
        for segment in item_segments(item, locale):
            ref = f"S{len(refs) + 1}"
            refs[ref] = (n, segment)
            lines.append(_segment_line(ref, segment))
    prompt = format_translation_prompt(parliament_name, "\n".join(lines), locale)
    return _Request(locale, items, refs, prompt)


def _apply_batch(
    batch: _Request,
    answers: dict[str, str],
    model: Optional[str],
    now: datetime,
    report: TranslationReport,
) -> None:
    locale = batch.locale
    for n, item in enumerate(batch.items):
        translated = [
            (segment, answers.get(ref))
            for ref, (owner, segment) in batch.refs.items()
            if owner == n
        ]
        content = assemble(item, translated, generated_by=model, now=now)
        source = item.content[CANONICAL_LOCALE]
        problems = translation_problems(
            source, _quote(item, locale), content, _roles(item, locale), locale
        )
        if not problems:
            if answer_issues := answer_problems(source, content, locale):
                logger.warning(
                    "Not publishing %s answers of %s: %s",
                    locale,
                    item.id,
                    answer_issues,
                )
                content.suggested_answers = _aligned(
                    [
                        None if n in answer_issues else a
                        for n, a in enumerate(content.suggested_answers)
                    ]
                )
            item.content[locale] = content
            report.translated += 1
            continue
        logger.warning(
            "Not publishing %s translation of %s: %s", locale, item.id, problems
        )
        report.failed += 1
        if item.content.pop(locale, None) is not None:
            report.dropped_stale += 1


def needs_any_translation(item: FeedItem) -> bool:
    return any(needs_translation(item, locale) for locale in TRANSLATED_LOCALES)


def translate_items(
    items: list[FeedItem],
    builder: FeedBuilder,
    locales: Sequence[Locale] = TRANSLATED_LOCALES,
    *,
    now: Optional[datetime] = None,
) -> TranslationReport:
    """Translate, in place, every item whose translation into one of
    ``locales`` is missing or stale."""
    now = now or datetime.now(timezone.utc)
    report = TranslationReport()
    batches: list[_Request] = []
    for locale in locales:
        pending: dict[str, list[FeedItem]] = {}
        for item in items:
            if item.status == "published" and needs_translation(item, locale):
                pending.setdefault(item.parliament_name, []).append(item)
        for parliament_name, todo in pending.items():
            for start in range(0, len(todo), _BATCH):
                batches.append(
                    _request(parliament_name, todo[start : start + _BATCH], locale)
                )
    answers = request_all_segments(
        builder,
        [(b.prompt, f"{len(b.items)} items ({b.locale})") for b in batches],
    )
    for batch, (found, model) in zip(batches, answers):
        _apply_batch(batch, found, model, now, report)
    return report
