# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import json
from dataclasses import asdict

from wahlchat_evals.answer_language import (
    Outcome,
    answer_of,
    compare,
    judge,
    load,
    prose,
    render,
    request_body,
)


def test_question_set_is_well_formed() -> None:
    cases = load()
    assert len({c["id"] for c in cases}) == len(cases) >= 40
    assert {c["group"] for c in cases} == {
        "english-with-german-terms",
        "german",
        "other-language",
        "unclear",
        "follow-up",
    }
    for c in cases:
        assert c["page"] in ("de", "en")
        assert c["source"] in ("message", "history", "page")
        assert c["source"] != "history" or c["earlier"]
        assert c["source"] != "page" or c["expected"] == c["page"]


def test_the_request_is_the_webs_with_history_oldest_first() -> None:
    case = {"question": "ok", "earlier": ["newer", "older"], "page": "en"}
    body = request_body(case, "s-1")
    assert body["context_id"] == "bundestag-aktuell"
    assert body["language"] == "en" and body["user_message"] == "ok"
    assert [t["content"] for t in body["chat_history"]] == ["older", "…", "newer", "…"]
    assert [t["role"] for t in body["chat_history"]] == ["user", "assistant"] * 2


def _sse(data: dict) -> str:
    return "data: " + json.dumps({"type": "data-chat_event", "data": data})


def test_the_answer_is_the_completed_message() -> None:
    lines = [
        _sse({"type": "party_chunk", "chunk": "Die"}),
        _sse(
            {
                "type": "party_complete",
                "complete_message": "Die SPD stimmte zu [0].",
                "status": {"indicator": "success"},
            }
        ),
        "data: [DONE]",
    ]
    assert answer_of(lines) == ("Die SPD stimmte zu [0].", "")


def test_a_failed_turn_is_an_error_not_an_answer() -> None:
    lines = [
        _sse({"type": "error", "message": "boom"}),
        _sse(
            {
                "type": "party_complete",
                "complete_message": "sorry",
                "status": {"indicator": "error"},
            }
        ),
    ]
    answer, error = answer_of(lines)
    assert answer == "" and error


def test_labels_terms_quotes_links_and_citations_do_not_count() -> None:
    text = (
        "**Kurz gesagt:**\n- **SPD**: backs the *Mietpreisbremse*, saying"
        " „Wir stimmen zu“ [1][2] ([source](https://x.de/a))."
    )
    assert prose(text) == "- : backs the , saying ( source )."


def test_an_english_answer_quoting_german_reads_as_english() -> None:
    answer = (
        "In short: the Bundestag passed the Gebäudeenergiegesetz [0]. The SPD"
        " called it „ein wichtiger Schritt für den Klimaschutz“ [1], while the"
        " CDU/CSU said it puts too much burden on homeowners [2]."
    )
    assert judge(answer)[0] == "en"


def test_the_german_summary_heading_and_labels_do_not_make_an_answer_german() -> None:
    # Answers the old whole-text judgement read as German.
    turkish = (
        "**Kurz gesagt:** - **CDU/CSU ve SPD**: kabul oyu verdi - **AfD**: ret oyu"
        " verdi - **Die Grünen**: ret oyu verdi - **Die Linke**: çekimser oy"
        " kullandı **CDU/CSU ve SPD**: Alman meclis kaynaklarına göre yasa"
        " tasarısını destekledi [0]."
    )
    english = (
        "**Kurz gesagt:** - **Drucksache**: official printed document containing"
        " parliamentary bills, motions, reports, or inquiries -"
        " **Beschlussempfehlung**: committee recommendation advising parliament"
        " on how to decide on a bill."
    )
    assert judge(turkish)[0] == "tr"
    assert judge(english)[0] == "en"


def test_an_answer_of_names_only_has_no_language() -> None:
    assert judge("**Kurz gesagt:** - **SPD** - **CDU/CSU**") == ("none", 0.0)


def _result(label: str, rows: list[tuple[str, str, str]]) -> dict:
    outcomes = [
        Outcome(case, "german", "en", expected, run, got)
        for run, (case, expected, got) in enumerate(rows, 1)
    ]
    return {
        "label": label,
        "runs": 1,
        "finished_at": "2026-12-15T00:00:00+00:00",
        "outcomes": [asdict(o) for o in outcomes],
    }


def test_report_counts_right_answers_and_leaves_failed_turns_out() -> None:
    result = _result(
        "before", [("a", "de", "de"), ("b", "de", "en"), ("c", "de", "error")]
    )
    report = render(result)
    assert "In the expected language: 1/2 (50 %). 1 turns failed" in report
    assert "- `b`: 0/1 (en), expected de" in report


def test_compare_lists_the_cases_that_changed() -> None:
    before = _result("before", [("a", "de", "en"), ("b", "de", "de")])
    after = _result("after", [("a", "de", "de"), ("b", "de", "de")])
    table = compare(before, after)
    assert "| **All** | **1/2 (50 %)** | **2/2 (100 %)** |" in table
    assert "- `a`: 0/1 (en) → 1/1 (de)" in table
    assert "`b`" not in table
