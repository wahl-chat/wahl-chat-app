# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Everything a run measures, as one JSON document.

The report is rendered from this alone, so a run can be read, compared or
re-rendered later and on another machine. Bump ``FORMAT_VERSION`` when a
change would make an older file read wrong.
"""

from __future__ import annotations

from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel, Field

FORMAT_VERSION = 1

Language = Literal["de", "en"]
LANGUAGES: tuple[Language, Language] = ("de", "en")

# (feed item id, score, ISO date), as the chat's related-items search scores it.
Hit = tuple[str, float, str]


class RelatedSearch(BaseModel):
    """One language's related-items search."""

    hits: list[Hit] = Field(default_factory=list)
    shown: list[str] = Field(default_factory=list)
    # The chat would not have searched for this question.
    skipped: bool = False
    error: Optional[str] = None

    def status(self) -> Optional[str]:
        if self.error:
            return f"error: {self.error}"
        return "not searched" if self.skipped else None


class RelatedComparison(BaseModel):
    shown_overlap: float
    top_overlap: float
    only_de: list[str]
    only_en: list[str]


class SourceText(BaseModel):
    """A source as the model read it; ``id`` is its citation number."""

    id: int
    title: str
    text: str


class CitedSource(BaseModel):
    # Stable across languages: the same document gets the same key.
    key: str
    title: str


class Answer(BaseModel):
    """One language's chat turn."""

    text: str = ""
    # The chat's source list, as the web receives it.
    sources: list[dict] = Field(default_factory=list)
    source_texts: list[SourceText] = Field(default_factory=list)
    cited: list[CitedSource] = Field(default_factory=list)
    error: Optional[str] = None


class Facts(BaseModel):
    reason: str
    differences: list[str]
    verdict: Literal["same", "minor_difference", "contradiction"]


class Grounding(BaseModel):
    reason: str
    unsupported_claims: list[str]
    verdict: Literal["grounded", "partly", "ungrounded"]


class Judgement(BaseModel):
    facts: Optional[Facts] = None
    grounding: dict[Language, Grounding] = Field(default_factory=dict)
    # The order the judge saw the answers in.
    order: list[Language] = Field(default_factory=list)
    error: Optional[str] = None


class PairResult(BaseModel):
    id: str
    question: dict[Language, str]
    related: dict[Language, RelatedSearch] = Field(default_factory=dict)
    related_comparison: Optional[RelatedComparison] = None
    answers: dict[Language, Answer] = Field(default_factory=dict)
    cited_overlap: Optional[float] = None
    judgement: Optional[Judgement] = None


class RunResults(BaseModel):
    format_version: int = FORMAT_VERSION
    started_at: str
    git_commit: Optional[str] = None
    feed_collection: Optional[str] = None
    chat_model: Optional[str] = None
    judge_model: Optional[str] = None
    seed: int = 0
    top_k: int
    pairs: list[PairResult] = Field(default_factory=list)


def write(results: RunResults, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(results.model_dump_json(indent=2) + "\n")


def read(path: Path) -> RunResults:
    results = RunResults.model_validate_json(path.read_text())
    if results.format_version != FORMAT_VERSION:
        raise SystemExit(
            f"{path} has format {results.format_version}, this code reads "
            f"{FORMAT_VERSION}: run the eval again"
        )
    return results
