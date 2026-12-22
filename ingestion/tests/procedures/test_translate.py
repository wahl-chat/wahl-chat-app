# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import asyncio
import re
from datetime import date
from typing import Any

from ingestion.feed.models import TRANSLATED_LOCALES
from ingestion.feed.prompts import (
    PROCEDURE_TRANSLATION_PROMPT_VERSION,
    TranslatedSegment,
    TranslationBatch,
)
from ingestion.procedures.translate import (
    needs_translation,
    procedure_texts_hash,
    translate_procedures,
)
from wahlchat_common.procedures import ProcedureRecord, ProcedureTexts, StepSummary

TITLE = "Entwurf eines Gesetzes zur Reform des Nachrichtendienstrechts"
DRAFT = "Die Bundesregierung will die Befugnisse von 3 Diensten neu ordnen."
REPORT = "Der Innenausschuss empfiehlt, die Frist auf 12 Monate zu verkürzen."
ENGLISH = {
    TITLE: "Draft Act on the Reform of Intelligence Service Law",
    DRAFT: "The Federal Government wants to reorganise the powers of 3 services.",
    REPORT: "The Committee on Internal Affairs recommends shortening the period to 12 months.",
}


class Model:
    """Translates each segment by ``ENGLISH``; ``broken`` texts lose their digits."""

    def __init__(self, broken: set[str] = frozenset(), fail: bool = False) -> None:
        self.broken, self.fail, self.calls = broken, fail, 0

    async def __call__(self, messages: list[Any], schema: type) -> tuple[Any, str]:
        assert schema is TranslationBatch
        self.calls += 1
        if self.fail:
            raise RuntimeError("model down")
        segments = []
        for ref, text in re.findall(r"^\[(S\d+)\] (.*)$", messages[0].content, re.M):
            english = ENGLISH[text]
            if text in self.broken:
                english = re.sub(r"\d+", "", english)
            segments.append(TranslatedSegment(ref=ref, text=english))
        return TranslationBatch(segments=segments), "gemini-test"


def summary(number: str, text: str | None) -> StepSummary:
    return StepSummary(
        text=text,
        document_number=number,
        source_hash="h",
        model="gemini-test",
        written_on=date(2026, 11, 17),
    )


def law(**update: Any) -> ProcedureRecord:
    record = ProcedureRecord(
        vorgang_id="338341",
        wahlperiode=21,
        vorgangstyp="Gesetzgebung",
        kind="legislation",
        titel=TITLE,
        step_summaries={
            "21/7868": summary("21/7868", DRAFT),
            "21/9161": summary("21/9161", REPORT),
            "21/9999": summary("21/9999", None),
        },
        dip_url="https://dip.bundestag.de/vorgang/x/338341",
        dip_updated_at="",
        content_hash="",
    )
    return record.model_copy(update=update)


def run(
    record: ProcedureRecord, model: Model
) -> tuple[Any, dict[str, dict[str, ProcedureTexts]]]:
    written: dict[str, dict[str, ProcedureTexts]] = {}
    report = asyncio.run(
        translate_procedures(
            {record.vorgang_id: record},
            call=model,
            write=lambda vid, t: written.__setitem__(vid, t),
        )
    )
    return report, written


def test_the_title_and_each_summary_are_translated() -> None:
    report, written = run(law(), Model())
    english = written["338341"]["en"]
    assert english.titel == ENGLISH[TITLE]
    # A rejected summary (no text) has nothing to translate.
    assert english.summaries == {"21/7868": ENGLISH[DRAFT], "21/9161": ENGLISH[REPORT]}
    assert english.source_hash == procedure_texts_hash(law())
    assert report.translated == ["338341"]


def test_a_current_translation_costs_no_call() -> None:
    _, written = run(law(), Model())
    model = Model()
    report, again = run(law(translations=written["338341"]), model)
    assert model.calls == 0 and again == {} and report.translated == []


def test_changed_german_or_a_new_prompt_translates_again() -> None:
    _, written = run(law(), Model())
    stored = law(translations=written["338341"])
    assert not needs_translation(stored, "en")
    changed = stored.model_copy(update={"titel": TITLE + " (Neufassung)"})
    assert needs_translation(changed, "en")
    old_prompt = stored.translations["en"].model_copy(update={"prompt_version": "0"})
    assert PROCEDURE_TRANSLATION_PROMPT_VERSION != "0"
    assert needs_translation(
        stored.model_copy(update={"translations": {"en": old_prompt}}), "en"
    )


def test_a_summary_that_loses_a_number_is_left_out_alone() -> None:
    _, written = run(law(), Model(broken={REPORT}))
    assert written["338341"]["en"].summaries == {"21/7868": ENGLISH[DRAFT]}


def test_a_title_that_fails_the_checks_drops_the_stale_translation() -> None:
    _, first = run(law(), Model())
    stale = law(titel="Gesetz zu 2 Fragen", translations=first["338341"])
    ENGLISH["Gesetz zu 2 Fragen"] = "Act on 2 questions"
    try:
        report, written = run(stale, Model(broken={"Gesetz zu 2 Fragen"}))
    finally:
        del ENGLISH["Gesetz zu 2 Fragen"]
    assert written["338341"] == {} and report.rejected == ["338341"]


def test_a_failed_call_writes_nothing_and_is_reported() -> None:
    report, written = run(law(), Model(fail=True))
    assert written == {} and report.failed == ["338341"]


def test_a_failed_call_drops_a_translation_of_older_german() -> None:
    _, first = run(law(), Model())
    changed = law(titel=TITLE + " (Neufassung)", translations=first["338341"])
    report, written = run(changed, Model(fail=True))
    # Better German than an English title of the previous draft.
    assert written["338341"] == {} and report.failed == ["338341"]


def test_a_failed_call_keeps_a_translation_of_the_same_german() -> None:
    # Due again under a new prompt, but its German has not changed.
    _, first = run(law(), Model())
    english = first["338341"]["en"].model_copy(update={"prompt_version": "0"})
    report, written = run(law(translations={"en": english}), Model(fail=True))
    assert written == {} and report.failed == ["338341"]


def test_the_summary_carries_the_translations_to_the_feed() -> None:
    _, written = run(law(), Model())
    shown = law(translations=written["338341"]).summary()
    assert shown.translations["en"].titel == ENGLISH[TITLE]
    assert shown.translations["en"].summaries["21/9161"] == ENGLISH[REPORT]


def test_every_language_is_written_and_one_failure_keeps_the_others() -> None:
    class OneLanguageDown(Model):
        async def __call__(self, messages: list[Any], schema: type) -> tuple[Any, str]:
            if "ins Türkische" in messages[0].content:
                raise RuntimeError("model down")
            return await super().__call__(messages, schema)

    report, written = run(law(), OneLanguageDown())
    assert set(written["338341"]) == set(TRANSLATED_LOCALES) - {"tr"}
    assert report.translated == ["338341"] and report.failed == ["338341"]
    # The next run asks only for what is missing.
    stored = law(translations=written["338341"])
    assert [loc for loc in TRANSLATED_LOCALES if needs_translation(stored, loc)] == [
        "tr"
    ]


def test_out_of_time_no_procedure_starts_and_nothing_is_lost() -> None:
    model = Model()
    written: dict[str, dict[str, ProcedureTexts]] = {}
    report = asyncio.run(
        translate_procedures(
            {"338341": law(), "338342": law(vorgang_id="338342")},
            call=model,
            write=lambda vid, t: written.__setitem__(vid, t),
            out_of_time=lambda: True,
        )
    )
    assert model.calls == 0 and written == {}
    assert sorted(report.deferred) == ["338341", "338342"]
