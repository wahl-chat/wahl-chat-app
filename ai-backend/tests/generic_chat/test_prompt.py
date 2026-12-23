# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""The rendered system prompt carries the shared rules and the language
(AC-13, AC-14)."""

from __future__ import annotations

from datetime import date

import pytest

from src.generic_chat.prompt import FORMAT_RULES, SUMMARY_MARKER, build_system_prompt
from src.generic_chat.schemas import AnchorContext, NumberedDocument, ToolResult
from tests.generic_chat.conftest import make_deps
from wahlchat_common.answer_rules import (
    CITATION_RULES,
    VOICE_RULES,
    fixed_language_rule,
)


@pytest.mark.parametrize("language,name", [("de", "German"), ("en", "English")])
def test_prompt_carries_rules_and_language(language: str, name: str) -> None:
    prompt = build_system_prompt(make_deps(language), today=date(2026, 11, 14))

    assert VOICE_RULES in prompt
    assert CITATION_RULES in prompt
    assert fixed_language_rule(name) in prompt
    assert "2026-11-14 (Europe/Berlin)" in prompt


def test_a_detected_language_replaces_the_pages_in_the_prompt() -> None:
    from src.generic_chat.schemas import Language

    deps = make_deps("en")
    deps.answer_language = Language("tr", "Turkish", "message")
    prompt = build_system_prompt(deps, today=date(2026, 11, 14))

    assert fixed_language_rule("Turkish") in prompt
    assert "in English" not in prompt


def test_prompt_rules_present() -> None:
    prompt = build_system_prompt(make_deps(), today=date(2026, 11, 14))

    assert "Never speak as a party" in prompt
    assert "wrong premise" in prompt
    assert "(nicht im Bundestag)" in prompt
    assert (
        "preferred_outlet=false" in prompt
        and "add no note about preferred outlets" in prompt
    )
    assert "Never cite the wahl.chat feed summaries" in prompt
    assert "query it in German" in prompt
    assert "Ids start at 0" in prompt
    assert "- Volt (Volt long), id volt: not in the Bundestag" in prompt
    assert "- SPD (SPD long), id spd: in the Bundestag" in prompt
    assert "## Bezug" not in prompt


def test_prompt_carries_the_answer_layout() -> None:
    prompt = build_system_prompt(make_deps("en"), today=date(2026, 11, 14))

    assert FORMAT_RULES in prompt
    assert (
        prompt.index("## Format")
        < prompt.index("## Citations")
        < prompt.index("## Tools")
    )
    assert SUMMARY_MARKER == "**Kurz gesagt:**"
    assert "one short section" not in prompt


def test_prompt_names_the_anchor_and_lists_its_sources() -> None:
    deps = make_deps()
    deps.anchor = AnchorContext(
        label='vote "Mietpreisbremse" (2026-11-13)',
        result=ToolResult(
            documents=[
                NumberedDocument(id=0, source_type="vote_record", text="SPD: yes 120")
            ]
        ),
    )
    prompt = build_system_prompt(deps, today=date(2026, 11, 14))
    assert '## Bezug\nThe user opened this chat from vote "Mietpreisbremse"' in prompt
    assert "not a source" in prompt
    assert '"id":0' in prompt


def test_prompt_names_the_focus_parties() -> None:
    deps = make_deps()
    deps.set_focus(["volt", "spd"])
    prompt = build_system_prompt(deps, today=date(2026, 11, 14))

    assert "## Fokus\n" in prompt
    assert "- Volt, id volt\n- SPD, id spd\n" in prompt
    assert "one labelled paragraph per party" in prompt


def test_prompt_without_focus_has_no_focus_block() -> None:
    assert "## Fokus" not in build_system_prompt(make_deps(), today=date(2026, 11, 14))


def test_follow_ups_name_only_parties_in_the_bundestag() -> None:
    from src.generic_chat.prompt import quick_reply_guidelines
    from tests.generic_chat.conftest import parties

    text = quick_reply_guidelines(parties())
    assert "SPD, CDU/CSU" in text
    assert "Volt" not in text
    assert "auf Deutsch formuliert" in text
    assert "auf Turkish formuliert" in quick_reply_guidelines(parties(), "Turkish")


def test_reply_language_names_the_sites_languages_in_german() -> None:
    from src.generic_chat.prompt import reply_language
    from src.generic_chat.schemas import Language

    assert reply_language(Language.of_page("en")) == "Englisch"
    assert reply_language(Language("tr", "Turkish", "message")) == "Türkisch"
    assert reply_language(Language.of_page("de-simple")) == (
        "Deutsch in Einfacher Sprache"
    )
    # Any other language keeps its English name.
    assert reply_language(Language("fr", "French", "message")) == "French"


def test_the_federal_parties_carry_government_or_opposition() -> None:
    deps = make_deps()
    deps.context = deps.context.model_copy(update={"context_id": "bundestag-aktuell"})
    prompt = build_system_prompt(deps, today=date(2026, 11, 14))

    assert "id spd: in the Bundestag, government" in prompt
    assert "id cdu: in the Bundestag, government" in prompt
    assert "id volt: not in the Bundestag\n" in prompt
    assert "never the coalition's reasons" in prompt and "liegt uns nicht vor" in prompt
