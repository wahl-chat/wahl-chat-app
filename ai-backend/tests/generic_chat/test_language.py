# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from __future__ import annotations

import pytest

from src.generic_chat.language import answer_language, detect


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Why did the CDU vote against it?", "en"),
        ("How did the SPD vote on the Bürgergeld?", "en"),
        ("Warum hat die CDU dagegen gestimmt?", "de"),
        ("Und die Grünen?", "de"),
        ("Was ist eine Drucksache?", "de"),
        ("Jak głosowała CDU w sprawie budżetu?", "pl"),
        ("CDU bu yasaya neden karşı oy verdi?", "tr"),
        ("Як голосувала CDU?", "uk"),
        ("كيف صوّت حزب CDU؟", "ar"),
        ("Mietpreisbremse", None),
        ("ok", None),
        ("", None),
    ],
)
def test_detect(text: str, expected: str | None) -> None:
    assert detect(text) == expected


def test_a_bare_follow_up_keeps_the_earlier_questions_language() -> None:
    assert answer_language("ok", ["What is the rent cap?"], "de") == ("en", True)


def test_nothing_to_go_by_falls_back_to_the_request() -> None:
    assert answer_language("ok", ["Mietpreisbremse"], "en") == ("en", False)


def test_a_german_question_on_the_einfache_sprache_site_gets_it() -> None:
    assert answer_language("Warum ist die SPD dagegen?", [], "de-simple") == (
        "de-simple",
        True,
    )


def test_another_language_on_the_einfache_sprache_site_is_answered_in_it() -> None:
    assert answer_language("Why is the SPD against it?", [], "de-simple") == (
        "en",
        True,
    )
