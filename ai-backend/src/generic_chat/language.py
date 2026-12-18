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
# Letters only Polish or only Turkish writes; one is a clear sign in a
# question, where a German or English one would not carry them.
_POLISH_LETTERS = re.compile(r"[ąćęłńśźż]")
_TURKISH_LETTERS = re.compile(r"[ğış]")
_POLISH = frozenset(
    "i w nie się na że do jest są jak czy dlaczego co kto kiedy gdzie ile o".split()
)
_TURKISH = frozenset(
    "ve bir bu için ile ne neden nasıl kim hangi mi mı mu mü değil oy parti".split()
)
_WORD = re.compile(r"[^\W\d_]+")
_GERMAN_LETTERS = re.compile(r"[äöüß]")
# Ukrainian is the one Cyrillic language the chat answers in, Arabic the one in
# Arabic script; a share of the letters, so a quoted name does not decide.
_CYRILLIC = re.compile(r"[\u0400-\u04ff]")
_ARABIC = re.compile(r"[\u0600-\u06ff\u0750-\u077f]")


def _script(text: str) -> Optional[AnswerLanguage]:
    letters = sum(c.isalpha() for c in text)
    if not letters:
        return None
    if len(_ARABIC.findall(text)) / letters > 0.3:
        return "ar"
    if len(_CYRILLIC.findall(text)) / letters > 0.3:
        return "uk"
    return None


def detect(text: str) -> Optional[AnswerLanguage]:
    """The language a question is written in, or None when the text gives no
    clear sign. Never "de-simple": that is how German is answered, not
    written."""
    script = _script(text)
    if script is not None:
        return script
    lowered = text.lower()
    words = _WORD.findall(lowered)
    scores: dict[AnswerLanguage, int] = {
        "de": sum(w in _GERMAN for w in words) + len(_GERMAN_LETTERS.findall(lowered)),
        "en": sum(w in _ENGLISH for w in words),
        "pl": sum(w in _POLISH for w in words) + len(_POLISH_LETTERS.findall(lowered)),
        "tr": sum(w in _TURKISH for w in words)
        + len(_TURKISH_LETTERS.findall(lowered)),
    }
    best = max(scores.values())
    leaders = [language for language, score in scores.items() if score == best]
    return leaders[0] if best > 0 and len(leaders) == 1 else None


def answer_language(
    question: str, earlier: Iterable[str], fallback: AnswerLanguage
) -> tuple[AnswerLanguage, bool]:
    """The question's language, else the latest earlier question's ("ok",
    "und die SPD?"), else ``fallback``; with whether it was detected. A German
    question asked on the Einfache Sprache site is answered in it."""
    for text in (question, *earlier):
        found = detect(text)
        if found is not None:
            if found == "de" and fallback == "de-simple":
                return "de-simple", True
            return found, True
    return fallback, False
