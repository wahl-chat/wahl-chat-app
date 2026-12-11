# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""``report.md`` from a run's results, and nothing else: a report can be
rendered again from an older ``results.json`` without calling a model."""

from __future__ import annotations

from collections import Counter
from typing import Optional, Sequence

from wahlchat_evals.language_parity.judge import LANGUAGE_NAMES
from wahlchat_evals.language_parity.related_items import rank_of
from wahlchat_evals.language_parity.results import (
    LANGUAGES,
    Answer,
    Language,
    PairResult,
    RunResults,
)


def _mean(values: Sequence[float]) -> str:
    return f"{sum(values) / len(values):.2f}" if values else "–"


def _number(value: Optional[float]) -> str:
    return "–" if value is None else f"{value:.2f}"


def _related_cell(pair: PairResult, value: Optional[float]) -> str:
    if any(search.error for search in pair.related.values()):
        return "error"
    return _number(value)


def _counts(verdicts: Sequence[str]) -> str:
    counted = Counter(verdicts)
    return ", ".join(f"{verdict} {n}" for verdict, n in counted.most_common()) or "–"


def _header(results: RunResults) -> list[str]:
    meta = [
        ("Run", results.started_at),
        ("Commit", results.git_commit),
        ("Feed collection", results.feed_collection),
        ("Chat model", results.chat_model),
        ("Judge model", results.judge_model),
        ("Seed", str(results.seed)),
    ]
    return [
        "# The general chat in German and English",
        "",
        *[f"- {label}: {value}" for label, value in meta if value],
        "",
    ]


def _how_to_read(top_k: int) -> list[str]:
    return [
        "## How to read this report",
        "",
        "Each question was asked twice, in German (DE) and in English (EN), as "
        "the first message of a new general chat, through the same code the app "
        "runs. Then the two were compared:",
        "",
        "- **Shown**: the related feed items the chat shows under its answer. "
        "1.00 means both languages show exactly the same items, 0.00 none in "
        "common. A question that shows nothing in either language scores 1.00.",
        f"- **Top {top_k}**: the {top_k} feed items closest to the question, "
        "shown or not, on the same scale. Lower than Shown is normal: below the "
        "clear matches the items are nearly tied and reorder easily.",
        "- **Cited**: the sources each final answer cites, on the same scale. Low "
        "values are common, because both answers can say the same thing from "
        "different speeches or manifesto pages; read it together with Facts.",
        "- **Facts** (judge): a model compares the two answers. `same`: the same "
        "facts, whatever the wording. `minor_difference`: one answer has a point "
        "the other lacks, without contradicting it. `contradiction`: different "
        "outcomes, positions, dates or numbers for the same thing.",
        "- **Grounded DE / EN** (judge): the model checks each answer against its "
        "own sources. `grounded`: every claim is in them. `partly`: some claims "
        "are not (listed in the pair's section). `ungrounded`: the main claims "
        "are not.",
        "",
        "An overlap is the number of items both languages found, divided by the "
        'number of items either found. "–" means a step did not run for that '
        'pair; "error" means it failed, with the reason in the pair\'s section.',
        "",
        "The judge is a model reading the answers and the texts of their sources, "
        "not a check against the world. It sees a source's title and text but not "
        "its other details, so a party the chat took from those details (such as "
        '"(CDU/CSU)" after a speaker) can be listed as unsupported. It does not '
        "know which answer is German: each pair's section says in which order it "
        "read them.",
        "",
        "Look first at any `contradiction`, any `ungrounded`, and any pair whose "
        "Shown is below 1.00.",
        "",
    ]


def _summary(results: RunResults) -> list[str]:
    pairs = results.pairs
    related = [p.related_comparison for p in pairs if p.related_comparison]
    cited = [p.cited_overlap for p in pairs if p.cited_overlap is not None]
    judged = [p.judgement for p in pairs if p.judgement and not p.judgement.error]
    facts = [j.facts.verdict for j in judged if j.facts]
    lines = [
        "## Summary",
        "",
        f"- Pairs: {len(pairs)}",
        f"- Related items compared: {len(related)}; same items shown: "
        f"{sum(not c.only_de and not c.only_en for c in related)}; "
        f"mean overlap shown {_mean([c.shown_overlap for c in related])}, "
        f"top {results.top_k} {_mean([c.top_overlap for c in related])}",
        f"- Cited sources compared: {len(cited)}; mean overlap {_mean(cited)}",
        f"- Facts ({len(facts)} judged): {_counts(facts)}",
    ]
    for language in LANGUAGES:
        grounding = [
            j.grounding[language].verdict for j in judged if language in j.grounding
        ]
        lines.append(f"- Grounding {language.upper()}: {_counts(grounding)}")
    return [*lines, ""]


def _facts_verdict(pair: PairResult) -> str:
    judgement = pair.judgement
    if judgement is None:
        return "–"
    if judgement.error:
        return "error"
    return judgement.facts.verdict if judgement.facts else "–"


def _grounding_verdict(pair: PairResult, language: Language) -> str:
    judgement = pair.judgement
    if judgement is None:
        return "–"
    if judgement.error:
        return "error"
    grounding = judgement.grounding.get(language)
    return grounding.verdict if grounding else "–"


def _table(results: RunResults) -> list[str]:
    lines = [
        f"| Pair | Shown | Top {results.top_k} | Cited | Facts | Grounded DE | Grounded EN |",
        "|---|---|---|---|---|---|---|",
    ]
    for pair in results.pairs:
        comparison = pair.related_comparison
        lines.append(
            f"| {pair.id} "
            f"| {_related_cell(pair, comparison.shown_overlap if comparison else None)} "
            f"| {_related_cell(pair, comparison.top_overlap if comparison else None)} "
            f"| {_number(pair.cited_overlap)} "
            f"| {_facts_verdict(pair)} | {_grounding_verdict(pair, 'de')} "
            f"| {_grounding_verdict(pair, 'en')} |"
        )
    return [*lines, ""]


def _related_differences(results: RunResults) -> list[str]:
    lines: list[str] = []
    for pair in results.pairs:
        comparison = pair.related_comparison
        if comparison is None or not (comparison.only_de or comparison.only_en):
            continue
        de, en = pair.related["de"], pair.related["en"]
        lines.append(f"### {pair.id}")
        lines.append("")
        for item_id in comparison.only_de:
            lines.append(
                f"- `{item_id}` shown only in DE: DE {rank_of(de.hits, item_id)}, "
                f"EN {rank_of(en.hits, item_id)}"
            )
        for item_id in comparison.only_en:
            lines.append(
                f"- `{item_id}` shown only in EN: EN {rank_of(en.hits, item_id)}, "
                f"DE {rank_of(de.hits, item_id)}"
            )
        lines.append("")
    intro = (
        "Items shown in one language only, with their rank and similarity score "
        "in each language's search. Scores do not compare across languages: an "
        "item is shown when it stands far enough ahead of the 50th closest item "
        "in its own search."
    )
    return ["## Related items: differences", "", intro, "", *lines] if lines else []


def _answer(language: Language, answer: Answer) -> list[str]:
    lines = [f"#### Answer {language.upper()}", ""]
    if answer.error:
        return [*lines, f"Error: {answer.error}", ""]
    lines += [f"> {line}" if line else ">" for line in answer.text.splitlines()]
    cited = ", ".join(source.title for source in answer.cited) or "none"
    return [*lines, "", f"Cited: {cited}", ""]


def _judgement(pair: PairResult) -> list[str]:
    judgement = pair.judgement
    if judgement is None:
        return []
    if judgement.error:
        return [f"Judge error: {judgement.error}", ""]
    first, second = (LANGUAGE_NAMES[language] for language in judgement.order)
    lines = [
        f"The judge read the {first} answer as Answer 1 and the {second} answer "
        "as Answer 2.",
        "",
    ]
    if judgement.facts:
        lines += [f"**Facts: {judgement.facts.verdict}.** {judgement.facts.reason}", ""]
        lines += [f"- {difference}" for difference in judgement.facts.differences]
        lines += [""] if judgement.facts.differences else []
    for language in LANGUAGES:
        grounding = judgement.grounding.get(language)
        if grounding is None:
            continue
        lines += [
            f"**Grounding {language.upper()}: {grounding.verdict}.** {grounding.reason}",
            "",
        ]
        if grounding.unsupported_claims:
            lines += ["Unsupported claims:", ""]
            lines += [f"- {claim}" for claim in grounding.unsupported_claims]
            lines += [""]
    return lines


def _related_status(pair: PairResult) -> list[str]:
    """Why a pair has no related-items numbers, per language."""
    lines = [
        f"- Related items {language.upper()}: {status}"
        for language in LANGUAGES
        if language in pair.related and (status := pair.related[language].status())
    ]
    return [*lines, ""] if lines else []


def _pair_details(pair: PairResult) -> list[str]:
    lines = [
        f"### {pair.id}",
        "",
        f"- DE: {pair.question['de']}",
        f"- EN: {pair.question['en']}",
        "",
        *_related_status(pair),
        *_judgement(pair),
    ]
    for language in LANGUAGES:
        if language in pair.answers:
            lines += _answer(language, pair.answers[language])
    return lines


def render(results: RunResults) -> str:
    lines = [
        *_header(results),
        *_how_to_read(results.top_k),
        *_summary(results),
        *_table(results),
        *_related_differences(results),
        "## Answers and judgements",
        "",
        "Per pair: both questions, the judge's verdicts with its reasons, then "
        "both final answers as a reader gets them (after the chat's citation "
        "check), with the sources they cite.",
        "",
    ]
    for pair in results.pairs:
        lines += _pair_details(pair)
    return "\n".join(lines).rstrip() + "\n"
