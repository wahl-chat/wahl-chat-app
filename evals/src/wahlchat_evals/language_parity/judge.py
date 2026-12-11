# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""A model compares the German and the English answer to one question.

Two checks in one call, each with its reason before its verdict, so the
model reasons before it decides:

    facts       do both answers state the same outcomes, positions, dates
                and numbers?
    grounding   for each answer: which of its claims do its own sources not
                support?

The judge sees the answers as "Answer 1" and "Answer 2" in an order drawn
from the seed and the pair id, so the same pair keeps its order however many
pairs a run holds, and neither language always comes first.
"""

from __future__ import annotations

import random
from typing import Any, Literal, Optional, Sequence

from pydantic import BaseModel, Field

from wahlchat_evals.language_parity.results import (
    LANGUAGES,
    Answer,
    Facts,
    Grounding,
    Judgement,
    Language,
)

# The strongest Gemini Pro, as the feed eval uses for its gold set; never the
# model that writes the answers.
JUDGE_MODEL = "gemini-3.1-pro-preview"
_TIMEOUT_S = 600
LANGUAGE_NAMES: dict[Language, str] = {"de": "German", "en": "English"}


class _Facts(BaseModel):
    reason: str = Field(
        description=(
            "First, briefly: which facts do the two answers share, and where do "
            "they differ?"
        )
    )
    differences: list[str] = Field(
        description=(
            "Each fact one answer states and the other leaves out or states "
            "differently, one sentence each; empty when there is none."
        )
    )
    verdict: Literal["same", "minor_difference", "contradiction"] = Field(
        description=(
            "'same': the same facts, whatever the wording, order or length. "
            "'minor_difference': one answer has a point the other lacks, "
            "without contradicting it. 'contradiction': the answers state "
            "different outcomes, positions, dates or numbers for the same thing."
        )
    )


class _Grounding(BaseModel):
    reason: str = Field(
        description="First, briefly: how well do this answer's sources carry it?"
    )
    unsupported_claims: list[str] = Field(
        description=(
            "Each claim of this answer that none of its own sources supports, "
            "quoted from the answer; empty when there is none."
        )
    )
    verdict: Literal["grounded", "partly", "ungrounded"] = Field(
        description=(
            "'grounded': every claim is in its sources. 'partly': some claims "
            "are not. 'ungrounded': the main claims are not."
        )
    )


class _Judgement(BaseModel):
    facts: _Facts
    answer_1: _Grounding
    answer_2: _Grounding


PROMPT = """\
You compare two answers a political information chatbot gave to the same \
question, once asked in German and once in English. Each answer came with \
its own retrieved sources; a number in brackets, such as [3], cites the \
source with that id.

1. Facts: do the two answers state the same facts: outcomes of votes, party \
positions, dates, numbers, who did what? Language, wording, order and length \
do not matter.
2. Grounding, for each answer on its own: which of its claims do its own \
sources not support? Judge only against that answer's sources, never against \
your own knowledge.

Question in German: {question_de}
Question in English: {question_en}

{answers}"""


def answer_order(pair_id: str, seed: int) -> list[Language]:
    """The order the judge sees the two answers in."""
    order = list(LANGUAGES)
    random.Random(f"{seed}:{pair_id}").shuffle(order)
    return order


def _answer_block(number: int, answer: Answer) -> str:
    sources = "\n\n".join(
        f"[{source.id}] {source.title}\n{source.text}" for source in answer.source_texts
    )
    return (
        f"## Answer {number}\n\n{answer.text}\n\n"
        f"### Sources of answer {number}\n\n{sources or '(none)'}"
    )


def format_prompt(
    question: dict[Language, str],
    answers: dict[Language, Answer],
    order: Sequence[Language],
) -> str:
    blocks = "\n\n".join(
        _answer_block(number, answers[language])
        for number, language in enumerate(order, start=1)
    )
    return PROMPT.format(
        question_de=question["de"], question_en=question["en"], answers=blocks
    )


def to_judgement(raw: _Judgement, order: Sequence[Language]) -> Judgement:
    """The judge's reply under the languages it was about."""
    return Judgement(
        facts=Facts.model_validate(raw.facts.model_dump()),
        grounding={
            order[0]: Grounding.model_validate(raw.answer_1.model_dump()),
            order[1]: Grounding.model_validate(raw.answer_2.model_dump()),
        },
        order=list(order),
    )


def build_roster(model: str) -> list[Any]:
    """The judge model through the ingestion LLM clients, as the feed eval
    builds its own: Vertex when configured, else AI Studio."""
    from ingestion.llm_clients import RosterLLM, ai_studio_enabled, gemini
    from wahlchat_common.vertex_credentials import vertex_enabled

    vertex = vertex_enabled()
    if not vertex and not ai_studio_enabled():
        raise SystemExit(
            "no judge credentials: configure Vertex or GOOGLE_API_KEY, "
            "or pass --skip-judge"
        )
    return [
        RosterLLM(
            model,
            gemini(model, vertex=vertex, thinking_level="high", timeout=_TIMEOUT_S),
            100,
        )
    ]


async def judge(
    pair_id: str,
    question: dict[Language, str],
    answers: dict[Language, Answer],
    roster: list[Any],
    seed: int,
) -> Judgement:
    from ingestion.llm_clients import structured_output_with_failover
    from langchain_core.messages import HumanMessage

    order = answer_order(pair_id, seed)
    prompt = format_prompt(question, answers, order)
    try:
        raw, _model = await structured_output_with_failover(
            roster, [HumanMessage(content=prompt)], _Judgement
        )
        return to_judgement(raw, order)
    except Exception as exc:  # noqa: BLE001 (one failed judgement stays in the results)
        return Judgement(order=order, error=f"{type(exc).__name__}: {exc}")


def skipped_reason(answers: dict[Language, Answer]) -> Optional[str]:
    """Why a pair cannot be judged, if it cannot."""
    failed = [language for language in LANGUAGES if answers[language].error]
    return f"no answer in {', '.join(failed)}" if failed else None
