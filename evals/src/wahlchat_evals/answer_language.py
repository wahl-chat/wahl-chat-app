# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Which language the general chat answers in, on a gold set of questions.

Asks a running backend each question of ``data/answer_language/questions.json``
over ``POST /api/v1/chat``, as the web does (page language, earlier messages),
and reads the language of the answer it streams back. It imports nothing from
the backend, so the same eval runs against any version of it: run it before
and after a change and compare the two result files.

Each case names the page language, the user's earlier messages (newest first)
and the language the answer should be in. ``source`` says why: the question
itself is clear (message), only an earlier message is (history), or none is
and the page's language applies (page).

The answer's language is read off its text by fastText's language ID (the
offline "lite" model). The chat's own words count, sentence by sentence: the
summary heading, bold labels, italic terms, quotes, links and citation numbers
are taken out first, since an English answer names German parties, laws and
terms and may quote German. Each case runs ``--runs`` times, since the chat's
model does not answer the same way twice. Results keep the full answers, so
``--rejudge`` can judge them again without asking the chat.

    make eval-answer-language ARGS="--url http://localhost:8090 --label before --out before.json"
    make eval-answer-language ARGS="--compare before.json after.json"
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
import uuid
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

QUESTIONS = (
    Path(__file__).resolve().parents[2] / "data" / "answer_language" / "questions.json"
)
CONTEXT_ID = "bundestag-aktuell"
_PARALLEL = 4
# A turn is cut off by the backend well before this.
_TIMEOUT_S = 240.0
# Stands in for the assistant's earlier answers: only the user's words count.
_PLACEHOLDER_ANSWER = "…"

# "**Kurz gesagt:**" opens answers in every language.
_HEADING = re.compile(
    r"\*\*\s*(?:Kurz gesagt|In short)\s*:?\s*\*\*\s*:?", re.IGNORECASE
)
# Labels and terms: mostly party names and German words, whatever the answer's
# language.
_BOLD = re.compile(r"\*\*[^*]+\*\*")
_ITALIC = re.compile(r"(?<![*\w])\*[^*\n]+\*(?![*\w])|(?<!\w)_[^_\n]+_(?!\w)")
_QUOTED = re.compile(r"„[^“”]*[“”]|“[^”]*”|\"[^\"]*\"|«[^»]*»|‚[^‘’]*[‘’]")
_LINK = re.compile(r"\]\([^)]*\)|https?://\S+")
_CITATION = re.compile(r"\[\d+(?:\s*,\s*\d+)*\]")
_MARKUP = re.compile(r"[*_#>`|\[\]]")
_SENTENCE = re.compile(r"(?<=[.!?؟。])\s+|\s+-\s+|\n")
_WORD = re.compile(r"[^\W\d_]+")
# Shorter pieces are mostly names and lists.
_MIN_WORDS = 4


@dataclass
class Outcome:
    id: str
    group: str
    page: str
    expected: str
    run: int
    language: str  # "error" when the turn failed
    score: float = 0.0
    error: str = ""
    # Kept to check a judgement by hand, or to judge it again.
    answer: str = ""

    @property
    def right(self) -> bool:
        return self.language == self.expected


def load(path: Path = QUESTIONS) -> list[dict[str, Any]]:
    return list(json.loads(path.read_text(encoding="utf-8")))


def request_body(case: dict[str, Any], session_id: str) -> dict[str, Any]:
    """The chat request the web would send for ``case``."""
    history: list[dict[str, Any]] = []
    for text in reversed(case["earlier"]):
        history += [
            {"role": "user", "content": text},
            {
                "role": "assistant",
                "content": _PLACEHOLDER_ANSWER,
                "party_id": "wahl-chat",
            },
        ]
    return {
        "session_id": session_id,
        "context_id": CONTEXT_ID,
        "user_message": case["question"],
        "party_ids": [],
        "chat_history": history,
        "language": case["page"],
    }


def answer_of(lines: list[str]) -> tuple[str, str]:
    """(answer, error) from the SSE lines of one turn."""
    error = ""
    for line in lines:
        if not line.startswith("data: ") or line == "data: [DONE]":
            continue
        try:
            part = json.loads(line[len("data: ") :])
        except json.JSONDecodeError:
            continue
        data = part.get("data") if isinstance(part, dict) else None
        if not isinstance(data, dict):
            continue
        if data.get("type") == "party_complete":
            status = (data.get("status") or {}).get("indicator")
            if status == "error":
                error = "the turn ended with an error"
            else:
                return str(data.get("complete_message") or ""), ""
        elif data.get("type") == "error":
            error = str(data.get("message") or "error event")
    return "", error or "no answer in the stream"


def prose(answer: str) -> str:
    """The answer's own words: no heading, labels, terms, quotes, links,
    citation numbers or markup. Line breaks stay, to split sentences on."""
    text = _HEADING.sub(" ", answer)
    for pattern in (_BOLD, _ITALIC, _QUOTED, _LINK, _CITATION, _MARKUP):
        text = pattern.sub(" ", text)
    return "\n".join(" ".join(line.split()) for line in text.splitlines())


def judge(answer: str) -> tuple[str, float]:
    """The answer's language as an ISO code, and the share of its words in
    sentences of that language."""
    from fast_langdetect import detect

    votes: Counter[str] = Counter()
    for piece in _SENTENCE.split(prose(answer)):
        words = _WORD.findall(piece)
        if len(words) < _MIN_WORDS:
            continue
        votes[str(detect(" ".join(piece.split()), model="lite", k=1)[0]["lang"])] += (
            len(words)
        )
    if not votes:
        return "none", 0.0
    language, count = votes.most_common(1)[0]
    return language, count / sum(votes.values())


async def ask(client: Any, url: str, case: dict[str, Any], run: int) -> Outcome:
    session_id = f"eval-answer-language-{case['id']}-{run}-{uuid.uuid4().hex[:8]}"
    outcome = Outcome(
        case["id"], case["group"], case["page"], case["expected"], run, "error"
    )
    try:
        async with client.stream(
            "POST",
            f"{url.rstrip('/')}/api/v1/chat",
            json=request_body(case, session_id),
            headers={"Accept": "text/event-stream"},
            timeout=_TIMEOUT_S,
        ) as response:
            if response.status_code != 200:
                outcome.error = f"HTTP {response.status_code}"
                return outcome
            lines = [line async for line in response.aiter_lines()]
    except Exception as exc:  # noqa: BLE001 (one failed turn stays in the report)
        outcome.error = type(exc).__name__
        return outcome
    answer, error = answer_of(lines)
    if error or not answer:
        outcome.error = error or "empty answer"
        return outcome
    outcome.answer = answer
    outcome.language, outcome.score = judge(answer)
    return outcome


async def run_all(url: str, cases: list[dict[str, Any]], runs: int) -> list[Outcome]:
    import httpx

    gate = asyncio.Semaphore(_PARALLEL)

    async def one(case: dict[str, Any], run: int) -> Outcome:
        async with gate:
            return await ask(client, url, case, run)

    async with httpx.AsyncClient() as client:
        return list(
            await asyncio.gather(
                *(one(c, r) for c in cases for r in range(1, runs + 1))
            )
        )


# --- Report -----------------------------------------------------------------


def _share(outcomes: list[Outcome]) -> str:
    done = [o for o in outcomes if o.language != "error"]
    if not done:
        return "–"
    right = sum(o.right for o in done)
    return f"{right}/{len(done)} ({100 * right / len(done):.0f} %)"


def _by(outcomes: list[Outcome], key: str) -> dict[str, list[Outcome]]:
    grouped: dict[str, list[Outcome]] = defaultdict(list)
    for o in outcomes:
        grouped[getattr(o, key)].append(o)
    return grouped


def _errors(outcomes: list[Outcome]) -> int:
    return sum(o.language == "error" for o in outcomes)


def _case_line(rows: list[Outcome]) -> str:
    got = ", ".join(o.language for o in sorted(rows, key=lambda o: o.run))
    return f"{sum(o.right for o in rows)}/{len(rows)} ({got})"


def render(result: dict[str, Any]) -> str:
    outcomes = [Outcome(**o) for o in result["outcomes"]]
    lines = [
        f"# Answer language: {result['label']}",
        "",
        f"{result['runs']} runs per case, {result['finished_at']}.",
        "",
        f"In the expected language: {_share(outcomes)}."
        + (
            f" {_errors(outcomes)} turns failed and are left out."
            if _errors(outcomes)
            else ""
        ),
        "",
        "| Group | In the expected language |",
        "|---|---|",
    ]
    lines += [f"| {g} | {_share(rows)} |" for g, rows in _by(outcomes, "group").items()]
    misses = {
        case: rows
        for case, rows in _by(outcomes, "id").items()
        if not all(o.right for o in rows)
    }
    lines += ["", "## Cases not always right", ""]
    lines += [
        f"- `{case}`: {_case_line(rows)}, expected {rows[0].expected}"
        for case, rows in misses.items()
    ] or ["None."]
    return "\n".join(lines) + "\n"


def compare(before: dict[str, Any], after: dict[str, Any]) -> str:
    """A before/after table and the cases whose result changed."""
    old = [Outcome(**o) for o in before["outcomes"]]
    new = [Outcome(**o) for o in after["outcomes"]]
    old_groups, new_groups = _by(old, "group"), _by(new, "group")
    lines = [
        f"| Group | {before['label']} | {after['label']} |",
        "|---|---|---|",
    ]
    for group in dict.fromkeys([*old_groups, *new_groups]):
        lines.append(
            f"| {group} | {_share(old_groups.get(group, []))}"
            f" | {_share(new_groups.get(group, []))} |"
        )
    lines.append(f"| **All** | **{_share(old)}** | **{_share(new)}** |")
    errors = (_errors(old), _errors(new))
    if any(errors):
        lines += ["", f"Failed turns, left out: {errors[0]} before, {errors[1]} after."]
    old_cases, new_cases = _by(old, "id"), _by(new, "id")
    changed = [
        case
        for case in dict.fromkeys([*old_cases, *new_cases])
        if sum(o.right for o in old_cases.get(case, []))
        != sum(o.right for o in new_cases.get(case, []))
    ]
    lines += ["", "Cases whose result changed:", ""]
    lines += [
        f"- `{case}`: {_case_line(old_cases.get(case, []))}"
        f" → {_case_line(new_cases.get(case, []))}"
        for case in changed
    ] or ["None."]
    return "\n".join(lines) + "\n"


def main(argv: Optional[list[str]] = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--url", default="http://localhost:8080")
    parser.add_argument("--questions", type=Path, default=QUESTIONS)
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--label", default="run", help="names the run in reports")
    parser.add_argument("--out", type=Path, help="write the results as JSON here")
    parser.add_argument(
        "--rejudge",
        type=Path,
        metavar="RESULTS",
        help="judge the stored answers of a result file again, asking nothing",
    )
    parser.add_argument(
        "--compare",
        nargs=2,
        type=Path,
        metavar=("BEFORE", "AFTER"),
        help="print a before/after table of two result files, asking nothing",
    )
    args = parser.parse_args(argv)

    if args.compare:
        before, after = (
            json.loads(p.read_text(encoding="utf-8")) for p in args.compare
        )
        print(compare(before, after))
        return
    if args.rejudge:
        result = json.loads(args.rejudge.read_text(encoding="utf-8"))
        for row in result["outcomes"]:
            if row["language"] != "error":
                row["language"], row["score"] = judge(row["answer"])
        args.rejudge.write_text(
            json.dumps(result, indent=1, ensure_ascii=False), encoding="utf-8"
        )
        print(render(result))
        return
    cases = load(args.questions)
    outcomes = asyncio.run(run_all(args.url, cases, args.runs))
    result = {
        "label": args.label,
        "runs": args.runs,
        "finished_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "outcomes": [asdict(o) for o in outcomes],
    }
    if args.out:
        args.out.write_text(
            json.dumps(result, indent=1, ensure_ascii=False), encoding="utf-8"
        )
        print(f"wrote {args.out}")
    print(render(result))


if __name__ == "__main__":
    main()
