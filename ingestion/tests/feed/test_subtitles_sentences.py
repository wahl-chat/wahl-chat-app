# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from __future__ import annotations

import random

from ingestion.feed.subtitles.sentences import (
    TimedSentence,
    cues_to_sentences,
    sentences_to_cues,
)
from ingestion.feed.subtitles.vtt import Cue

_MIN = 0.7


def test_joins_cues_into_sentences_with_their_span():
    cues = [
        Cue(
            11.54,
            14.51,
            "Ich glaube, Frau Lang, Sie haben\neindeutig das Thema verfehlt oder die",
        ),
        Cue(
            14.511,
            17.91,
            "falsche Rede gegriffen.\nIch muss ehrlich sagen: Ich habe von",
        ),
    ]
    sentences = cues_to_sentences(cues)
    first = sentences[0]
    assert (
        first.text
        == "Ich glaube, Frau Lang, Sie haben eindeutig das Thema verfehlt oder die falsche Rede gegriffen."
    )
    assert first.start == 11.54 and 14.511 < first.end < 17.91
    # The next sentence starts where the first one stops, never before.
    assert sentences[1].text.startswith("Ich muss ehrlich")
    assert sentences[1].start >= first.end
    assert sentences[1].end == 17.91


def test_sentences_never_overlap_and_keep_cue_edges():
    cues = [Cue(0, 2, "Eins. Zwei."), Cue(2, 4, "Drei! Vier?")]
    sentences = cues_to_sentences(cues)
    assert [s.text for s in sentences] == ["Eins.", "Zwei.", "Drei!", "Vier?"]
    assert sentences[0].start == 0 and sentences[-1].end == 4
    assert sentences[1].end == 2 and sentences[2].start == 2
    assert all(a.end <= b.start for a, b in zip(sentences, sentences[1:]))


def _texts(text: str) -> list[str]:
    return [s.text for s in cues_to_sentences([Cue(0, 10, text)])]


def test_abbreviations_ordinals_and_dates_do_not_split():
    text = "Dr. Merz sagte z. B. in der 3. Lesung am 1. Januar, dass Art. 5 Nr. 2 gilt, bzw. galt."
    assert _texts(text) == [text]


def test_a_title_before_a_name_does_not_split():
    assert _texts("Herr Abg. Müller kam.") == ["Herr Abg. Müller kam."]


def test_an_initial_does_not_split():
    assert _texts("Das sagte A. Merkel gestern. Danach ging es weiter.") == [
        "Das sagte A. Merkel gestern.",
        "Danach ging es weiter.",
    ]


def test_a_year_before_a_capitalised_word_ends_the_sentence():
    assert _texts("Das war im Jahr 2023. Danach kam es anders.") == [
        "Das war im Jahr 2023.",
        "Danach kam es anders.",
    ]


def test_a_number_at_the_very_end_ends_the_sentence():
    assert _texts("Wir stimmen ab in der Sitzung 3.") == [
        "Wir stimmen ab in der Sitzung 3."
    ]
    assert _texts("Es waren 12. Sie kamen.") == ["Es waren 12.", "Sie kamen."]


def test_question_and_exclamation_marks_always_end_after_an_abbreviation():
    assert _texts("Was sagt Dr.? Nichts!") == ["Was sagt Dr.?", "Nichts!"]


def test_cue_lines_fit():
    cues = sentences_to_cues(
        [
            TimedSentence(
                0,
                6,
                "I believe, Ms Lang, you have clearly missed the topic or picked up the wrong speech.",
            )
        ]
    )
    assert all(len(line) <= 42 for c in cues for line in c.text.split("\n"))
    assert all(len(c.text.split("\n")) <= 2 for c in cues)


def test_cues_cover_the_sentence_and_never_overrun_it():
    cues = sentences_to_cues([TimedSentence(10, 14, "x " * 80)])
    assert cues[0].start == 10 and cues[-1].end == 14
    assert all(a.end <= b.start for a, b in zip(cues, cues[1:]))


def test_no_cue_flashes_by():
    sentence = TimedSentence(
        0,
        1.2,
        "A long English sentence that needs more than one subtitle to be shown, " * 3,
    )
    cues = sentences_to_cues([sentence])
    assert all(c.end - c.start >= _MIN for c in cues)
    assert cues[0].start == 0 and cues[-1].end == 1.2


def test_a_sentence_shorter_than_the_minimum_is_one_cue():
    cues = sentences_to_cues([TimedSentence(5, 5.4, "Word " * 30)])
    assert len(cues) == 1 and (cues[0].start, cues[0].end) == (5, 5.4)


def test_cues_of_separate_sentences_do_not_overlap():
    cues = sentences_to_cues(
        [
            TimedSentence(0, 3, "First sentence here."),
            TimedSentence(3.5, 6, "Second one follows."),
        ]
    )
    assert [(c.start, c.end) for c in cues] == [(0, 3), (3.5, 6)]


def test_prefers_breaking_at_punctuation():
    cues = sentences_to_cues(
        [
            TimedSentence(
                0,
                8,
                "When we look at the budget, the numbers show a clear gap between promises and results.",
            )
        ]
    )
    assert cues[0].text.split("\n")[0].endswith("budget,")


def test_a_short_last_line_is_rebalanced_not_folded_into_a_third_line():
    cues = sentences_to_cues(
        [
            TimedSentence(
                127.001,
                132.227,
                "Liebe Kolleginnen und Kollegen, Schweden ist uns bei den Strukturen weit voraus.",
            )
        ]
    )
    assert len(cues) == 2
    assert all(len(c.text.split("\n")) <= 2 for c in cues)
    assert all(len(line) <= 42 for c in cues for line in c.text.split("\n"))
    assert all(c.end - c.start >= _MIN for c in cues)
    assert cues[0].start == 127.001 and cues[-1].end == 132.227


def test_random_sentences_keep_every_guarantee():
    rng = random.Random(7)
    vocabulary = [
        "a",
        "der",
        "Haushalt",
        "government",
        "budget,",
        "Strukturen",
        "und",
        "Kolleginnen",
        "voraus.",
    ]
    checked = 0
    for _ in range(400):
        words: list[str] = []
        target = rng.randint(10, 300)
        while len(" ".join(words)) < target:
            words.append(rng.choice(vocabulary))
        text = " ".join(words)
        span = rng.uniform(0.5, 20)
        start = rng.uniform(0, 100)
        cues = sentences_to_cues([TimedSentence(start, start + span, text)])
        assert cues[0].start == start and cues[-1].end == start + span
        assert all(a.end <= b.start for a, b in zip(cues, cues[1:]))
        # Float sums may land a few ulps under; timestamps are whole milliseconds.
        assert all(c.end - c.start >= _MIN - 1e-6 for c in cues) or len(cues) == 1
        lines_needed = -(-len(_wrap_for_test(text)) // 2)
        if span >= lines_needed * _MIN:
            checked += 1
            assert all(len(c.text.split("\n")) <= 2 for c in cues), text
            assert all(len(line) <= 42 for c in cues for line in c.text.split("\n"))
    assert checked > 100


def _wrap_for_test(text: str) -> list[str]:
    from ingestion.feed.subtitles.sentences import _wrap

    return _wrap(text, 42)
