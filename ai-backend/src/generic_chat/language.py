# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Which answer language a question is written in, told to the model as a
fact: left to guess, it drifts into the German of its sources."""

from __future__ import annotations

import re
from typing import Iterable, Optional

from wahlchat_common.answer_rules import AnswerLanguage

# Common words only one of the two languages uses; "die", "was", "will",
# "war", "an" and the like are left out because both do.
_GERMAN = frozenset(
    """
    der das den dem des ein eine einen einem einer und oder aber nicht kein keine
    ist sind wird werden wurde wurden hat haben hatte gibt gab mit von zu zum zur
    auf aus bei nach über unter für gegen ohne um wie warum wieso weshalb wer wen
    wem welche welcher welches wann wo woher wohin ich du er sie wir ihr mich mir
    dich dir uns euch sich mein dein sein unser euer auch noch schon nur sehr
    mehr dass ob weil wenn denn doch jetzt heute gestern morgen hier dort ja nein
    bitte danke kannst könnt können soll sollen muss müssen darf dürfen
    """.split()
)
_ENGLISH = frozenset(
    """
    the a and or but not no is are were been being has have had does did do
    with of to from at by for against without about why what who whom which when
    where how i you he she we they me my your his her our their it its this
    that these those there here also only very more than if because yes please
    thanks can could should would must may might shall just now today
    yesterday tomorrow vote voted law party parties
    """.split()
)
_WORD = re.compile(r"[a-zäöüß]+")
_GERMAN_LETTERS = re.compile(r"[äöüß]")


def detect(text: str) -> Optional[AnswerLanguage]:
    """German or English, or None when the text gives no clear sign."""
    lowered = text.lower()
    words = _WORD.findall(lowered)
    german = sum(w in _GERMAN for w in words) + len(_GERMAN_LETTERS.findall(lowered))
    english = sum(w in _ENGLISH for w in words)
    if german > english:
        return "de"
    if english > german:
        return "en"
    return None


def answer_language(
    question: str, earlier: Iterable[str], fallback: AnswerLanguage
) -> tuple[AnswerLanguage, bool]:
    """The question's language, else the latest earlier question's ("ok",
    "und die SPD?"), else ``fallback``; with whether it was detected."""
    for text in (question, *earlier):
        found = detect(text)
        if found is not None:
            return found, True
    return fallback, False
