# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Run the German/English comparison and write its results.

Imports the backend as ``src``, so it runs from ai-backend (make
eval-language-parity):

    PYTHONPATH=.:../evals/src python -m wahlchat_evals.language_parity --report

Output goes to ``evals/results/language_parity/`` unless ``--out-dir`` names
another folder. ``results.json`` is written after every pair, so a stopped run
keeps what it measured. ``--from-results --report`` renders the report again
from it without running anything.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict

from wahlchat_evals.language_parity import answers, judge, related_items
from wahlchat_evals.language_parity.report import render
from wahlchat_evals.language_parity.results import (
    LANGUAGES,
    Judgement,
    PairResult,
    RelatedSearch,
    RunResults,
    read,
    write,
)

_EVALS = Path(__file__).resolve().parents[3]
QUESTIONS = _EVALS / "data" / "language_parity" / "questions.json"
# Inputs live under data/, what a run produces under results/.
OUT_DIR = _EVALS / "results" / "language_parity"
# --from-results without a path: the results.json in --out-dir.
_LAST_RUN = Path("results.json")
TOP_K = 10


class Question(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    de: str
    en: str


def load_questions(path: Path, ids: Optional[list[str]] = None) -> list[Question]:
    questions = [Question.model_validate(q) for q in json.loads(path.read_text())]
    known = [q.id for q in questions]
    if len(known) != len(set(known)):
        raise SystemExit(f"{path}: question ids must be unique")
    if not ids:
        return questions
    unknown = sorted(set(ids) - set(known))
    if unknown:
        raise SystemExit(f"unknown question ids: {', '.join(unknown)}")
    return [q for q in questions if q.id in ids]


def git_commit() -> Optional[str]:
    """The checkout's commit, marked when tracked files differ from it."""
    here = Path(__file__).resolve().parent
    try:
        commit = subprocess.run(
            ["git", "-C", str(here), "rev-parse", "--short", "HEAD"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
        dirty = subprocess.run(
            ["git", "-C", str(here), "status", "--porcelain", "--untracked-files=no"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return None
    return f"{commit}+changes" if dirty else commit


async def run_pair(
    question: Question,
    context: Any,
    parliament: Optional[str],
    roster: Optional[list[Any]],
    top_k: int,
    seed: int,
) -> PairResult:
    pair = PairResult(id=question.id, question={"de": question.de, "en": question.en})
    for language in LANGUAGES:
        text = pair.question[language]
        pair.related[language] = (
            await related_items.search(text, parliament)
            if parliament
            else RelatedSearch(skipped=True)
        )
    if not any(search.status() for search in pair.related.values()):
        pair.related_comparison = related_items.compare(
            pair.related["de"], pair.related["en"], top_k
        )
    for language in LANGUAGES:
        pair.answers[language] = await answers.ask(
            pair.question[language],
            language,
            context,
            session_id=f"eval-language-parity-{question.id}-{language}",
        )
    if not any(answer.error for answer in pair.answers.values()):
        pair.cited_overlap = related_items.overlap(
            [source.key for source in pair.answers["de"].cited],
            [source.key for source in pair.answers["en"].cited],
        )
    if roster is not None:
        reason = judge.skipped_reason(pair.answers)
        pair.judgement = (
            Judgement(error=reason)
            if reason
            else await judge.judge(pair.id, pair.question, pair.answers, roster, seed)
        )
    return pair


def _progress(pair: PairResult) -> str:
    shown = " ".join(
        f"{language.upper()} {len(pair.related[language].shown)}"
        for language in LANGUAGES
    )
    failed = [
        language.upper() for language in LANGUAGES if pair.answers[language].error
    ]
    judged = pair.judgement
    facts = (
        "–"
        if judged is None
        else "error"
        if judged.error
        else (judged.facts.verdict if judged.facts else "–")
    )
    answered = f"failed {', '.join(failed)}" if failed else "ok"
    return f"{pair.id}: related {shown}; answers {answered}; facts {facts}"


def _no_tracing() -> None:
    """Questions, answers and sources stay local."""
    os.environ["LANGCHAIN_TRACING_V2"] = "false"
    os.environ["LANGSMITH_TRACING"] = "false"


async def run(
    questions: list[Question], args: argparse.Namespace, path: Path
) -> RunResults:
    context = await answers.load_context()
    # Loading the context loads ai-backend/.env over the environment, tracing
    # settings included.
    _no_tracing()
    answers.require_citation_check()
    roster = None if args.skip_judge else judge.build_roster(args.judge_model)
    from wahlchat_common.corpus import FEED_COLLECTION_NAME

    results = RunResults(
        started_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        git_commit=git_commit(),
        feed_collection=FEED_COLLECTION_NAME,
        chat_model=answers.chat_model_name(),
        judge_model=None if args.skip_judge else args.judge_model,
        seed=args.seed,
        top_k=args.top_k,
    )
    parliament = related_items.parliament_for(context)
    for question in questions:
        pair = await run_pair(
            question, context, parliament, roster, args.top_k, args.seed
        )
        results.pairs.append(pair)
        write(results, path)
        print(_progress(pair), flush=True)
    return results


def parse_args(argv: Optional[list[str]]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m wahlchat_evals.language_parity",
        description="The general chat in German and English: related items, "
        "cited sources, and a judge on facts and grounding.",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=OUT_DIR,
        help="where results.json and report.md go (default: %(default)s)",
    )
    parser.add_argument("--report", action="store_true", help="also write report.md")
    parser.add_argument(
        "--from-results",
        type=Path,
        nargs="?",
        const=_LAST_RUN,
        help="render the report from this results.json, running nothing; "
        "without a path, the one in --out-dir",
    )
    parser.add_argument(
        "--questions", type=Path, default=QUESTIONS, help="question pairs (JSON)"
    )
    parser.add_argument("--ids", help="comma-separated question ids; default: all")
    parser.add_argument("--skip-judge", action="store_true", help="no judge model call")
    parser.add_argument("--judge-model", default=judge.JUDGE_MODEL)
    parser.add_argument(
        "--seed", type=int, default=0, help="the order the judge sees the answers in"
    )
    parser.add_argument(
        "--top-k",
        type=int,
        default=TOP_K,
        help="closest feed items compared per question",
    )
    args = parser.parse_args(argv)
    if args.from_results and not args.report:
        parser.error("--from-results only renders a report: add --report")
    if args.from_results == _LAST_RUN:
        args.from_results = args.out_dir / "results.json"
    return args


def main(argv: Optional[list[str]] = None) -> int:
    args = parse_args(argv)
    if args.from_results:
        results = read(args.from_results)
    else:
        _no_tracing()
        ids = (
            [i.strip() for i in args.ids.split(",") if i.strip()] if args.ids else None
        )
        questions = load_questions(args.questions, ids)
        path = args.out_dir / "results.json"
        results = asyncio.run(run(questions, args, path))
        print(f"results: {path}")
    if args.report:
        report = args.out_dir / "report.md"
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(render(results))
        print(f"report: {report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
