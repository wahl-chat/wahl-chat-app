# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from wahlchat_evals.language_parity.judge import (
    _Facts,
    _Grounding,
    _Judgement,
    answer_order,
    format_prompt,
    skipped_reason,
    to_judgement,
)
from wahlchat_evals.language_parity.results import Answer, Language, SourceText

QUESTION: dict[Language, str] = {
    "de": "Was ist das Mercosur-Abkommen?",
    "en": "What is the Mercosur agreement?",
}
ANSWERS: dict[Language, Answer] = {
    "de": Answer(
        text="Deutsche Antwort [0].",
        source_texts=[SourceText(id=0, title="Debatte", text="Quelltext DE")],
    ),
    "en": Answer(text="English answer.", source_texts=[]),
}


def _grounding(verdict: str) -> _Grounding:
    return _Grounding(reason="r", unsupported_claims=[], verdict=verdict)  # type: ignore[arg-type]


def test_the_order_is_fixed_per_pair_and_seed() -> None:
    assert answer_order("mercosur", 0) == answer_order("mercosur", 0)
    orders = {tuple(answer_order(f"pair-{i}", 0)) for i in range(20)}
    assert orders == {("de", "en"), ("en", "de")}


def test_the_prompt_holds_both_questions_answers_and_their_own_sources() -> None:
    prompt = format_prompt(QUESTION, ANSWERS, ["en", "de"])
    assert QUESTION["de"] in prompt and QUESTION["en"] in prompt
    assert prompt.index("English answer.") < prompt.index("Deutsche Antwort [0].")
    assert "### Sources of answer 1\n\n(none)" in prompt
    assert "[0] Debatte\nQuelltext DE" in prompt


def test_the_reply_maps_back_to_the_languages_it_was_about() -> None:
    raw = _Judgement(
        facts=_Facts(reason="r", differences=["x"], verdict="minor_difference"),
        answer_1=_grounding("partly"),
        answer_2=_grounding("grounded"),
    )
    judgement = to_judgement(raw, ["en", "de"])
    assert judgement.grounding["en"].verdict == "partly"
    assert judgement.grounding["de"].verdict == "grounded"
    assert judgement.facts is not None and judgement.facts.differences == ["x"]
    assert judgement.order == ["en", "de"]


def test_a_pair_without_both_answers_is_not_judged() -> None:
    assert skipped_reason(ANSWERS) is None
    failed: dict[Language, Answer] = {**ANSWERS, "en": Answer(error="RuntimeError")}
    assert skipped_reason(failed) == "no answer in en"
