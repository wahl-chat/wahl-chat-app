# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""The answer language: the question's when clear, else an earlier
message's, else the page's."""

from __future__ import annotations

from typing import Any, Optional

import pytest
from src.generic_chat import language
from src.generic_chat.schemas import Language
from src.models.chat import Role


@pytest.fixture(autouse=True)
def _on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(language.ENV, "on")


def _clear(n: int, code: str) -> dict[str, Any]:
    return {"message": n, "clear": True, "code": code}


def _unclear(n: int) -> dict[str, Any]:
    return {"message": n, "clear": False, "code": None}


class _Roster:
    """Stands in for the small-model roster: returns ``labels``, or raises."""

    def __init__(
        self, monkeypatch: pytest.MonkeyPatch, *labels: dict[str, Any]
    ) -> None:
        self.labels = list(labels)
        self.calls: list[list[Any]] = []
        monkeypatch.setattr(language, "get_structured_output_from_llms", self)

    async def __call__(self, llms: Any, messages: list[Any], schema: Any) -> Any:
        self.calls.append(messages)
        if isinstance(self.labels, Exception):
            raise self.labels
        return {"labels": self.labels}


async def _detect(earlier: Optional[list[str]] = None, page: str = "en") -> Language:
    return await language.detect("question", earlier or [], page)  # type: ignore[arg-type]


async def test_a_clear_question_decides_even_against_the_page(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _Roster(monkeypatch, _clear(0, "de"))
    got = await _detect(page="en")
    assert got == Language("de", "German", "message")


async def test_a_third_language_is_answered_in_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _Roster(monkeypatch, _clear(0, "tr"))
    got = await _detect()
    assert got == Language("tr", "Turkish", "message")


async def test_an_unclear_question_takes_the_newest_clear_earlier_message(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _Roster(
        monkeypatch,
        _unclear(0),
        _unclear(1),
        _clear(2, "ar"),
        _clear(3, "en"),
    )
    got = await _detect(earlier=["ok", "كيف صوت الحزب؟", "How did they vote?"])
    # The site's own languages keep the names its prompts use.
    assert got == Language("ar", "Modern Standard Arabic", "history")


async def test_nothing_clear_leaves_the_page_language(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _Roster(monkeypatch, _unclear(0), _unclear(1))
    got = await _detect(earlier=["Merz"], page="de")
    assert got == Language("de", "German", "page")


async def test_nothing_clear_on_a_polish_page_is_answered_in_polish(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _Roster(monkeypatch, _unclear(0))
    got = await _detect(page="pl")
    assert got == Language("pl", "Polish", "page")


async def test_a_german_question_on_the_einfache_sprache_site_gets_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _Roster(monkeypatch, _clear(0, "de"))
    got = await _detect(page="de-simple")
    assert got == Language("de-simple", "plain German (Einfache Sprache)", "message")


async def test_another_language_on_the_einfache_sprache_site_is_answered_in_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _Roster(monkeypatch, _clear(0, "en"))
    got = await _detect(page="de-simple")
    assert got == Language("en", "English", "message")


@pytest.mark.parametrize(
    "label",
    [
        _clear(0, "Turkish"),  # not a code
        _clear(0, "qx"),  # a code no table knows
        {"message": 0, "clear": True, "code": None},
    ],
)
async def test_a_malformed_label_counts_as_unclear(
    monkeypatch: pytest.MonkeyPatch, label: dict[str, Any]
) -> None:
    _Roster(monkeypatch, label, _clear(1, "es"))
    got = await _detect(earlier=["¿Y la SPD?"])
    assert got == Language("es", "Spanish", "history")


async def test_two_labels_for_one_message_count_as_unclear(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _Roster(monkeypatch, _clear(0, "fr"), _clear(0, "de"))
    assert (await _detect()).source == "page"


async def test_the_sites_languages_keep_their_prompt_names(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _Roster(monkeypatch, _clear(0, "de"))
    assert (await _detect()).name == "German"


async def test_other_names_come_from_the_table_not_the_model(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _Roster(monkeypatch, _clear(0, "ht"))
    assert (await _detect()).name == "Haitian Creole"


async def test_a_failed_roster_leaves_the_page_language(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    roster = _Roster(monkeypatch)
    roster.labels = RuntimeError("All LLMs failed.")  # type: ignore[assignment]
    assert await _detect(page="de") == Language.of_page("de")


async def test_switched_off_no_model_is_asked(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(language.ENV, "off")
    roster = _Roster(monkeypatch, _clear(0, "tr"))
    assert await language.detect("Merhaba", [], "en") == Language.of_page("en")
    assert roster.calls == []


async def test_the_roster_gets_the_instructions_and_numbered_messages(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    roster = _Roster(monkeypatch, _unclear(0), _clear(1, "en"))
    await language.detect(
        "ok", ["How did they vote?", "older", "oldest", "dropped"], "de"
    )

    system, human = roster.calls[0]
    assert system.content == language.INSTRUCTIONS
    assert human.content.splitlines() == [
        "<message n=0> ok </message>",
        "<message n=1> How did they vote? </message>",
        "<message n=2> older </message>",
        "<message n=3> oldest </message>",
    ]


def test_the_prompt_numbers_messages_and_frames_them() -> None:
    text = language._prompt(["Explain <b>it</b>", "ok"])
    assert text.splitlines() == [
        "<message n=0> Explain ‹b›it‹/b› </message>",
        "<message n=1> ok </message>",
    ]


def test_the_instructions_define_unclear_and_german_names() -> None:
    assert '"Explain Gebäudeenergiegesetz" is English' in language.INSTRUCTIONS
    for case in ('"SPD?"', '"ok"', "mixes languages"):
        assert case in language.INSTRUCTIONS


class _Turn:
    def __init__(self, role: Role, content: str) -> None:
        self.role, self.content = role, content


class _Body:
    def __init__(self, question: str, turns: list[tuple[Role, str]]) -> None:
        self.user_message = question
        self.chat_history = [_Turn(r, c) for r, c in turns]


def test_earlier_messages_are_the_users_newest_first_without_the_question() -> None:
    body = _Body(
        "und die AfD?",
        [
            (Role.USER, "one"),
            (Role.ASSISTANT, "answer"),
            (Role.USER, "two"),
            (Role.USER, "three"),
            (Role.USER, "four"),
            (Role.USER, "und die AfD?"),
        ],
    )
    assert language.earlier_messages(body) == ["four", "three", "two"]
