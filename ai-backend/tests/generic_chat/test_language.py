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
