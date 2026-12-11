# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import json
from pathlib import Path

import pytest

from wahlchat_evals.language_parity.__main__ import (
    OUT_DIR,
    QUESTIONS,
    load_questions,
    parse_args,
)
from wahlchat_evals.language_parity.report import render
from wahlchat_evals.language_parity.results import (
    Answer,
    CitedSource,
    Facts,
    Grounding,
    Judgement,
    PairResult,
    RelatedComparison,
    RelatedSearch,
    RunResults,
    read,
    write,
)


def _results() -> RunResults:
    hits = [("a", 0.8, ""), ("b", 0.7, "")]
    judged = PairResult(
        id="judged",
        question={"de": "Frage", "en": "Question"},
        related={
            "de": RelatedSearch(hits=hits, shown=["a", "b"]),
            "en": RelatedSearch(hits=hits[:1], shown=["a"]),
        },
        related_comparison=RelatedComparison(
            shown_overlap=0.5, top_overlap=0.5, only_de=["b"], only_en=[]
        ),
        answers={
            "de": Answer(
                text="Antwort [0].", cited=[CitedSource(key="k", title="Rede")]
            ),
            "en": Answer(text="Answer [0]."),
        },
        cited_overlap=0.0,
        judgement=Judgement(
            facts=Facts(reason="Same.", differences=[], verdict="same"),
            grounding={
                "de": Grounding(reason="ok", unsupported_claims=[], verdict="grounded"),
                "en": Grounding(
                    reason="one claim", unsupported_claims=["Answer"], verdict="partly"
                ),
            },
            order=["de", "en"],
        ),
    )
    failed = PairResult(
        id="failed",
        question={"de": "Frage zwei", "en": "Question two"},
        answers={"de": Answer(error="RuntimeError: down"), "en": Answer(text="ok")},
        judgement=Judgement(error="no answer in de"),
    )
    return RunResults(
        started_at="2026-12-04T12:00:00+00:00", top_k=10, pairs=[judged, failed]
    )


def test_the_report_summarises_and_details_every_pair() -> None:
    report = render(_results())
    assert "- Pairs: 2" in report
    assert "- Facts (1 judged): same 1" in report
    assert "- Grounding EN: partly 1" in report
    assert "| judged | 0.50 | 0.50 | 0.00 | same | grounded | partly |" in report
    assert "| failed | – | – | – | error | error | error |" in report
    assert "`b` shown only in DE: DE rank 2 (0.700), EN not in the top 1" in report
    assert "Error: RuntimeError: down" in report
    assert "Cited: Rede" in report


def test_a_failed_related_search_shows_as_an_error_with_its_reason() -> None:
    pair = PairResult(
        id="related-failed",
        question={"de": "Frage", "en": "Question"},
        related={
            "de": RelatedSearch(error="ResponseHandlingException: timed out"),
            "en": RelatedSearch(skipped=True),
        },
    )
    report = render(
        RunResults(started_at="2026-12-04T12:00:00+00:00", top_k=10, pairs=[pair])
    )
    assert "| related-failed | error | error | – |" in report
    assert "- Related items DE: error: ResponseHandlingException: timed out" in report
    assert "- Related items EN: not searched" in report


def test_a_skipped_related_search_stays_a_dash() -> None:
    pair = PairResult(
        id="related-skipped",
        question={"de": "Frage", "en": "Question"},
        related={"de": RelatedSearch(skipped=True), "en": RelatedSearch(skipped=True)},
    )
    report = render(
        RunResults(started_at="2026-12-04T12:00:00+00:00", top_k=10, pairs=[pair])
    )
    assert "| related-skipped | – | – | – |" in report


def test_the_report_explains_itself() -> None:
    report = render(_results())
    assert "## How to read this report" in report
    assert "- **Top 10**:" in report
    assert "read the German answer as Answer 1 and the English answer" in report
    assert "Unsupported claims:\n\n- Answer" in report


def test_results_survive_a_round_trip(tmp_path: Path) -> None:
    path = tmp_path / "out" / "results.json"
    write(_results(), path)
    assert render(read(path)) == render(_results())


def test_an_older_format_is_refused(tmp_path: Path) -> None:
    path = tmp_path / "results.json"
    data = json.loads(_results().model_dump_json())
    path.write_text(json.dumps({**data, "format_version": 0}))
    with pytest.raises(SystemExit):
        read(path)


def test_the_question_pairs_load_and_unknown_ids_are_refused() -> None:
    questions = load_questions(QUESTIONS)
    assert len({q.id for q in questions}) == len(questions)
    assert all(q.de.strip() and q.en.strip() for q in questions)
    assert [q.id for q in load_questions(QUESTIONS, ["mercosur"])] == ["mercosur"]
    with pytest.raises(SystemExit):
        load_questions(QUESTIONS, ["nope"])


def test_output_goes_to_the_results_folder_unless_named() -> None:
    assert parse_args([]).out_dir == OUT_DIR
    assert OUT_DIR.parts[-2:] == ("results", "language_parity")
    assert parse_args(["--out-dir", "/tmp/lp"]).out_dir == Path("/tmp/lp")


def test_a_report_from_results_reads_the_output_folder_by_default() -> None:
    args = parse_args(["--out-dir", "/tmp/lp", "--from-results", "--report"])
    assert args.from_results == Path("/tmp/lp/results.json")
    args = parse_args(["--from-results", "/tmp/x.json", "--report"])
    assert args.from_results == Path("/tmp/x.json")
    with pytest.raises(SystemExit):
        parse_args(["--from-results"])
