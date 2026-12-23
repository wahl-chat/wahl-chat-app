# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from datetime import datetime, timezone
from typing import Any

import pytest

from ingestion.feed.prompts import PROCEDURE_TRANSLATION_PROMPT_VERSION
from ingestion.i18n_catalog import copy_translations as c
from ingestion.procedures.translate import procedure_texts_hash
from tests.procedures.test_translate import law
from wahlchat_common.procedures import ProcedureRecord, ProcedureTexts

PROCEDURES = next(k for k in c.KINDS if k.collection == "procedures")
NOW = datetime(2026, 12, 22, tzinfo=timezone.utc)


def _texts(record: ProcedureRecord, **update: Any) -> ProcedureTexts:
    return ProcedureTexts(
        titel=f"translated {record.titel}",
        summaries={},
        source_hash=procedure_texts_hash(record),
        prompt_version=PROCEDURE_TRANSLATION_PROMPT_VERSION,
        model="fake",
    ).model_copy(update=update)


def _doc(record: ProcedureRecord) -> dict[str, Any]:
    return record.model_dump(mode="json")


def test_a_translation_of_the_same_german_is_copied() -> None:
    record = law()
    source = _doc(law(translations={"pl": _texts(record)}))
    found = c.copies(PROCEDURES, source, _doc(record))
    assert found == {"pl": _texts(record).model_dump(mode="json")}


def test_a_translation_of_other_german_is_not() -> None:
    source_record = law(titel="Ein anderer Titel")
    source = _doc(
        source_record.model_copy(update={"translations": {"pl": _texts(source_record)}})
    )
    assert c.copies(PROCEDURES, source, _doc(law())) == {}


def test_an_outdated_prompt_is_not_copied() -> None:
    record = law()
    source = _doc(law(translations={"pl": _texts(record, prompt_version="0")}))
    assert c.copies(PROCEDURES, source, _doc(record)) == {}


def test_a_target_already_current_is_left_alone() -> None:
    record = law()
    current = _doc(law(translations={"pl": _texts(record, model="target")}))
    source = _doc(law(translations={"pl": _texts(record)}))
    assert c.copies(PROCEDURES, source, current) == {}


def test_the_plan_writes_only_the_language_fields() -> None:
    record = law()
    source = {"338341": _doc(law(translations={"pl": _texts(record)}))}
    target = {"338341": _doc(record), "999": _doc(law(vorgang_id="999"))}
    result = c.plan([PROCEDURES], lambda _c: source, lambda _c: target)
    assert result.counts == {("procedures", "pl"): 1}
    [(collection, doc_id, fields)] = result.writes
    assert (collection, doc_id) == ("procedures", "338341")
    assert list(fields) == ["translations.pl"]


def test_a_hyphenated_language_is_quoted_in_its_field_path() -> None:
    record = law()
    source = {"338341": _doc(law(translations={"de-simple": _texts(record)}))}
    result = c.plan(
        [PROCEDURES], lambda _c: source, lambda _c: {"338341": _doc(record)}
    )
    [(_, _, fields)] = result.writes
    assert list(fields) == ["translations.`de-simple`"]


def test_writing_prod_needs_the_project_named() -> None:
    with pytest.raises(SystemExit):
        c.main(["--from", "dev", "--to", "prod", "--write"])
