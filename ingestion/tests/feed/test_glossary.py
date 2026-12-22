# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import re
from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any, Optional

from ingestion.feed.builder import FeedBuilder
from ingestion.feed.glossary import (
    annotate_terms,
    entry_source_hash,
    MAX_DEFINITION_ATTEMPTS,
    needs_entry_translation,
    needs_terms,
    needs_translated_terms,
    read_glossary,
    term_id,
    GlossaryEntry,
    GlossaryTranslation,
)
from ingestion.feed.glossary_sources import GlossarySource, Research
from ingestion.feed.models import (
    TRANSLATED_LOCALES,
    FeedItem,
    LocalizedContent,
    LocalizedPosition,
)
from ingestion.feed.prompts import (
    GLOSSARY_PROMPT_VERSION,
    GLOSSARY_TRANSLATION_PROMPT_VERSION,
    DefinitionCheck,
    DefinitionCheckBatch,
    FormCheck,
    FormCheckBatch,
    ItemTerms,
    TermDefinition,
    TermDefinitionBatch,
    TermDraft,
    TermExtractionBatch,
    TermSurface,
    TermSurfaceBatch,
    TranslatedSegment,
    TranslationBatch,
)
from tests.feed.samples import sample_items

NOW = datetime(2026, 11, 12, 8, tzinfo=timezone.utc)
_REF_RE = re.compile(r"^\[([TB]\d+)\]", re.MULTILINE)
_SEGMENT_RE = re.compile(r"^\[(S\d+)\] (.*)$", re.MULTILINE)
_MAPPING_RE = re.compile(r"^\[(M\d+)\] „(.+?)“", re.MULTILINE)
_PAGE = "https://www.bundestag.de/services/glossar/{slug}"


def _page_url(term: str) -> str:
    return _PAGE.format(slug=term_id(term))


class GlossaryLLM:
    """Names the terms it is given for every text, accepts every form but
    those it is told to reject, defines each term citing its first source,
    and passes every definition but those it is told to reject. ``omit``
    leaves a term out of an answer, as a model sometimes does. Translates
    each segment as ``EN <German>`` unless ``translations`` says otherwise,
    and renders each German term in a translation as ``surfaces`` says."""

    def __init__(
        self,
        terms: list[tuple[str, str]],
        *,
        reject: tuple[str, ...] = (),
        reject_forms: tuple[str, ...] = (),
        cite_nothing: tuple[str, ...] = (),
        omit: tuple[tuple[type, str], ...] = (),
        fail: tuple[type, ...] = (),
        translations: Optional[dict[str, str]] = None,
        surfaces: Optional[dict[str, str]] = None,
    ) -> None:
        self.terms = terms
        self.translations = translations or {}
        self.surfaces = surfaces or {}
        self.reject = reject
        self.reject_forms = reject_forms
        self.cite_nothing = cite_nothing
        self.omit = omit
        self.fail = fail
        self.calls: list[type] = []
        self.prompts: dict[type, list[str]] = {}

    def _omitted(self, schema: type, name: str) -> bool:
        return (schema, name) in self.omit

    async def __call__(self, messages: list, schema: type) -> tuple[Any, str]:
        self.calls.append(schema)
        prompt = messages[0].content
        self.prompts.setdefault(schema, []).append(prompt)
        if schema in self.fail:
            raise RuntimeError("quota")
        if schema is TermExtractionBatch:
            return TermExtractionBatch(
                items=[
                    ItemTerms(
                        ref=ref,
                        terms=[TermDraft(surface=s, term=t) for s, t in self.terms],
                    )
                    for ref in _REF_RE.findall(prompt)
                ]
            ), "fake-model"
        if schema is FormCheckBatch:
            rows = re.findall(r"^\[(F\d+)\] „(.+?)“ → „(.+?)“", prompt, re.MULTILINE)
            return FormCheckBatch(
                checks=[
                    FormCheck(ref=ref, reason="-", ok=surface not in self.reject_forms)
                    for ref, surface, _ in rows
                    if not self._omitted(schema, surface)
                ]
            ), "fake-model"
        if schema is TermDefinitionBatch:
            terms = re.findall(r"^\[(B\d+)\] (.+)$", prompt, re.MULTILINE)
            return TermDefinitionBatch(
                definitions=[
                    TermDefinition(
                        ref=ref,
                        definition=f"{term} erklärt.",
                        sources=[] if term in self.cite_nothing else [f"{ref}-Q1"],
                    )
                    for ref, term in terms
                    if not self._omitted(schema, term)
                ]
            ), "fake-model"
        if schema is DefinitionCheckBatch:
            lines = re.findall(r"^\[([BH]\d+)\] (.+?):", prompt, re.MULTILINE)
            return DefinitionCheckBatch(
                checks=[
                    DefinitionCheck(ref=ref, reason="-", ok=term not in self.reject)
                    for ref, term in lines
                    if not self._omitted(schema, term)
                ]
            ), "fake-model"
        if schema is TranslationBatch:
            return TranslationBatch(
                segments=[
                    TranslatedSegment(
                        ref=ref, text=self.translations.get(german, f"EN {german}")
                    )
                    for ref, german in _SEGMENT_RE.findall(prompt)
                ]
            ), "fake-translator"
        if schema is TermSurfaceBatch:
            return TermSurfaceBatch(
                surfaces=[
                    TermSurface(ref=ref, surface=self.surfaces.get(german, ""))
                    for ref, german in _MAPPING_RE.findall(prompt)
                    if not self._omitted(schema, german)
                ]
            ), "fake-model"
        raise AssertionError(f"unexpected schema {schema}")


class Search:
    """Finds one Bundestag glossary page per term, or none for the terms it
    is told about."""

    def __init__(
        self, *, nothing_for: tuple[str, ...] = (), fail: bool = False
    ) -> None:
        self.nothing_for = nothing_for
        self.fail = fail
        self.searched: list[str] = []

    async def __call__(self, parliament: str, term: str, context: str) -> Research:
        self.searched.append(term)
        if self.fail:
            raise RuntimeError("search unavailable")
        if term in self.nothing_for:
            return Research(notes="", sources=[])
        return Research(
            notes=f"{term}: siehe Glossar.",
            sources=[GlossarySource(url=_page_url(term), title="bundestag.de")],
        )


def _fetch(url: str) -> str:
    return (
        "<html><head><title>Glossar - Deutscher Bundestag</title></head>"
        f"<body><nav>Menü</nav><p>Erklärung zu {url}.</p></body></html>"
    )


def _unreachable(url: str) -> str:
    raise OSError("bundestag.de unreachable")


def _debate(teaser: str) -> FeedItem:
    item = next(i for i in sample_items() if i.debate is not None)
    item.content["de"].teaser = teaser
    return item


def _run(
    llm: GlossaryLLM,
    items: list[FeedItem],
    glossary: Optional[dict[str, GlossaryEntry]] = None,
    *,
    search: Optional[Search] = None,
    fetch: Any = _fetch,
) -> tuple[list[FeedItem], list[GlossaryEntry], dict[str, GlossaryEntry]]:
    glossary = {} if glossary is None else glossary
    builder = FeedBuilder(llm)
    try:
        changed, entries, _ = annotate_terms(
            items,
            builder,
            glossary,
            now=NOW,
            research=search or Search(),
            fetch=fetch,
        )
    finally:
        builder.close()
    return changed, entries, glossary


def _entry(term: str, **fields: Any) -> GlossaryEntry:
    values: dict[str, Any] = {
        "term_id": term_id(term),
        "term": term,
        "definition": f"{term} erklärt.",
        "forms": [term],
        "sources": [GlossarySource(url=_page_url(term), title="Glossar")],
        "status": "verified",
        "attempts": 1,
        "generated_by": "fake-model",
        "prompt_version": GLOSSARY_PROMPT_VERSION,
        "updated_at": NOW,
    }
    values.update(fields)
    entry = GlossaryEntry(**values)
    if "translations" not in fields and entry.definition:
        entry.translations = {
            locale: _translation(entry) for locale in TRANSLATED_LOCALES
        }
    return entry


def _translation(entry: GlossaryEntry, **fields: Any) -> GlossaryTranslation:
    values: dict[str, Any] = {
        "term": f"EN {entry.term}",
        "definition": f"EN {entry.definition}",
        "source_hash": entry_source_hash(entry),
        "prompt_version": GLOSSARY_TRANSLATION_PROMPT_VERSION,
        "generated_by": "fake-translator",
        "generated_at": NOW,
    }
    values.update(fields)
    return GlossaryTranslation(**values)


# --- find -------------------------------------------------------------------


def test_terms_are_found_defined_from_their_sources_checked_and_stored() -> None:
    item = _debate("In einer Aktuellen Stunde ging es um die Bahn.")
    llm = GlossaryLLM([("Aktuellen Stunde", "Aktuelle Stunde")])
    changed, entries, glossary = _run(llm, [item])
    assert changed == [item]
    [ref] = item.content["de"].terms
    assert (ref.term_id, ref.surface) == ("aktuelle-stunde", "Aktuellen Stunde")
    assert not needs_terms(item)
    [entry] = entries
    assert entry.status == "verified"
    assert entry.definition == "Aktuelle Stunde erklärt."
    assert entry.forms == ["Aktuelle Stunde", "Aktuellen Stunde"]
    # Titled as the page titles itself, not as the search named it.
    assert entry.sources == [
        GlossarySource(
            url=_page_url("Aktuelle Stunde"), title="Glossar - Deutscher Bundestag"
        )
    ]
    assert entry.prompt_version == GLOSSARY_PROMPT_VERSION
    assert glossary["aktuelle-stunde"] is entry
    # The definition is written from the page's text, and checked against it.
    for schema in (TermDefinitionBatch, DefinitionCheckBatch):
        [prompt] = llm.prompts[schema]
        assert f"Erklärung zu {_page_url('Aktuelle Stunde')}" in prompt
        assert "Menü" not in prompt


def test_a_term_not_in_the_text_is_dropped() -> None:
    item = _debate("Der Bundestag beriet über die Bahn.")
    llm = GlossaryLLM([("Aktuellen Stunde", "Aktuelle Stunde")])
    _, entries, _ = _run(llm, [item])
    assert item.content["de"].terms == []
    assert entries == []
    # Looked at, so not asked about again until the text changes.
    assert not needs_terms(item)


def test_a_term_inside_another_word_is_dropped() -> None:
    item = _debate("Der Stundenlohn steigt.")
    llm = GlossaryLLM([("Stunde", "Stunde")])
    _, entries, _ = _run(llm, [item])
    assert item.content["de"].terms == []
    assert entries == []


def test_a_form_that_is_another_term_is_never_stored() -> None:
    item = _debate("Der Ausschuss hat beraten.")
    llm = GlossaryLLM(
        [("Ausschuss", "Petitionsausschuss")], reject_forms=("Ausschuss",)
    )
    known = _entry("Petitionsausschuss")
    _, _, glossary = _run(llm, [item], {"petitionsausschuss": known})
    assert item.content["de"].terms == []
    assert glossary["petitionsausschuss"].forms == ["Petitionsausschuss"]
    # Checked once: the item is settled until its text changes.
    assert not needs_terms(item)
    # The check saw the sentence the form stood in.
    [prompt] = llm.prompts[FormCheckBatch]
    assert "Satz: „Der Ausschuss hat beraten.“" in prompt


def test_a_form_the_check_leaves_unanswered_keeps_the_item_for_the_next_run() -> None:
    item = _debate("In einer Aktuellen Stunde ging es um die Bahn.")
    llm = GlossaryLLM(
        [("Aktuellen Stunde", "Aktuelle Stunde")],
        omit=((FormCheckBatch, "Aktuellen Stunde"),),
    )
    changed, _, glossary = _run(llm, [item])
    assert changed == []
    assert needs_terms(item)
    assert "aktuelle-stunde" not in glossary


def test_a_checked_form_is_not_checked_again() -> None:
    item = _debate("In einer Aktuellen Stunde ging es um die Bahn.")
    known = _entry("Aktuelle Stunde", forms=["Aktuelle Stunde", "Aktuellen Stunde"])
    llm = GlossaryLLM([("Aktuellen Stunde", "Aktuelle Stunde")])
    _, entries, _ = _run(llm, [item], {"aktuelle-stunde": known})
    assert FormCheckBatch not in llm.calls
    assert [r.surface for r in item.content["de"].terms] == ["Aktuellen Stunde"]
    assert entries == []


def test_a_failed_call_leaves_the_item_for_the_next_run() -> None:
    item = _debate("In einer Aktuellen Stunde ging es um die Bahn.")
    llm = GlossaryLLM(
        [("Aktuellen Stunde", "Aktuelle Stunde")], fail=(TermExtractionBatch,)
    )
    changed, entries, _ = _run(llm, [item])
    assert (changed, entries) == ([], [])
    assert needs_terms(item)


def test_an_office_gets_its_term_explained_without_a_ref_on_the_item() -> None:
    item = _debate("Die Bahn soll pünktlicher werden.")
    assert item.debate is not None
    speaker = item.debate.parties[0].speakers[0]
    item.debate.parties[0].speakers[0] = speaker.model_copy(
        update={
            "role": "Parlamentarische Staatssekretärin beim Bundesminister für Verkehr"
        }
    )
    llm = GlossaryLLM(
        [("Parlamentarische Staatssekretärin", "Parlamentarischer Staatssekretär")]
    )
    _, _, glossary = _run(llm, [item])
    assert item.content["de"].terms == []
    entry = glossary["parlamentarischer-staatssekretaer"]
    assert "Parlamentarische Staatssekretärin" in entry.forms
    assert entry.status == "verified"


# --- explain ----------------------------------------------------------------


def test_a_known_term_is_never_defined_again() -> None:
    item = _debate("Eine Aktuelle Stunde zur Bahn.")
    search = Search()
    llm = GlossaryLLM([("Aktuelle Stunde", "Aktuelle Stunde")])
    known = _entry("Aktuelle Stunde", definition="Geprüft.")
    _, entries, glossary = _run(llm, [item], {"aktuelle-stunde": known}, search=search)
    assert search.searched == []
    assert TermDefinitionBatch not in llm.calls
    assert glossary["aktuelle-stunde"].definition == "Geprüft."
    assert entries == []


def test_a_rejected_definition_is_not_shown_and_retried_a_few_times() -> None:
    item = _debate("Die Beschlussempfehlung des Ausschusses.")
    llm = GlossaryLLM(
        [("Beschlussempfehlung", "Beschlussempfehlung")],
        reject=("Beschlussempfehlung",),
    )
    _, _, glossary = _run(llm, [item])
    entry = glossary["beschlussempfehlung"]
    assert (entry.status, entry.definition, entry.attempts) == ("failed", None, 1)
    assert entry.sources == []
    # The ref stays on the item; the web shows only verified entries.
    assert [r.term_id for r in item.content["de"].terms] == ["beschlussempfehlung"]
    for _ in range(MAX_DEFINITION_ATTEMPTS):
        _run(llm, [], glossary)
    assert glossary["beschlussempfehlung"].attempts == MAX_DEFINITION_ATTEMPTS


def test_a_term_no_official_page_explains_is_not_shown() -> None:
    item = _debate("Die Beschlussempfehlung des Ausschusses.")
    llm = GlossaryLLM([("Beschlussempfehlung", "Beschlussempfehlung")])
    search = Search(nothing_for=("Beschlussempfehlung",))
    _, _, glossary = _run(llm, [item], search=search)
    entry = glossary["beschlussempfehlung"]
    assert (entry.status, entry.attempts) == ("failed", 1)
    assert TermDefinitionBatch not in llm.calls


def test_a_definition_citing_no_source_is_rejected() -> None:
    item = _debate("Die Beschlussempfehlung des Ausschusses.")
    llm = GlossaryLLM(
        [("Beschlussempfehlung", "Beschlussempfehlung")],
        cite_nothing=("Beschlussempfehlung",),
    )
    _, _, glossary = _run(llm, [item])
    entry = glossary["beschlussempfehlung"]
    assert (entry.status, entry.definition) == ("failed", None)


def test_a_definition_the_check_leaves_out_stays_pending() -> None:
    item = _debate("Die Beschlussempfehlung des Ausschusses.")
    llm = GlossaryLLM(
        [("Beschlussempfehlung", "Beschlussempfehlung")],
        omit=((DefinitionCheckBatch, "Beschlussempfehlung"),),
    )
    _, _, glossary = _run(llm, [item])
    entry = glossary["beschlussempfehlung"]
    assert (entry.status, entry.attempts, entry.definition) == ("pending", 0, None)


def test_a_definition_the_draft_leaves_out_stays_pending() -> None:
    item = _debate("Die Beschlussempfehlung des Ausschusses.")
    llm = GlossaryLLM(
        [("Beschlussempfehlung", "Beschlussempfehlung")],
        omit=((TermDefinitionBatch, "Beschlussempfehlung"),),
    )
    _, _, glossary = _run(llm, [item])
    assert (
        glossary["beschlussempfehlung"].status,
        glossary["beschlussempfehlung"].attempts,
    ) == (
        "pending",
        0,
    )


def test_a_failed_definition_call_keeps_the_term_pending() -> None:
    item = _debate("In einer Aktuellen Stunde ging es um die Bahn.")
    llm = GlossaryLLM(
        [("Aktuellen Stunde", "Aktuelle Stunde")], fail=(TermDefinitionBatch,)
    )
    _, _, glossary = _run(llm, [item])
    entry = glossary["aktuelle-stunde"]
    assert (entry.status, entry.attempts) == ("pending", 0)


def test_a_failed_search_or_an_unreadable_source_keeps_the_term_pending() -> None:
    for search, fetch in ((Search(fail=True), _fetch), (Search(), _unreachable)):
        item = _debate("In einer Aktuellen Stunde ging es um die Bahn.")
        llm = GlossaryLLM([("Aktuellen Stunde", "Aktuelle Stunde")])
        _, _, glossary = _run(llm, [item], search=search, fetch=fetch)
        entry = glossary["aktuelle-stunde"]
        assert (entry.status, entry.attempts) == ("pending", 0)
        assert TermDefinitionBatch not in llm.calls


def test_a_hand_written_entry_is_checked_against_its_sources_never_rewritten() -> None:
    hand = _entry(
        "Aktuelle Stunde",
        definition="Von Hand.",
        status="pending",
        generated_by="hand",
        prompt_version=None,
        attempts=0,
    )
    search = Search()
    llm = GlossaryLLM([])
    _, entries, glossary = _run(llm, [], {"aktuelle-stunde": hand}, search=search)
    assert search.searched == []
    assert TermDefinitionBatch not in llm.calls
    entry = glossary["aktuelle-stunde"]
    assert (entry.status, entry.definition) == ("verified", "Von Hand.")
    assert entries == [entry]


def test_a_hand_written_entry_its_sources_do_not_bear_out_is_hidden() -> None:
    for fields in (
        {"definition": "Von Hand."},
        {"definition": "Von Hand.", "sources": []},
    ):
        hand = _entry(
            "Aktuelle Stunde",
            status="pending",
            generated_by="hand",
            prompt_version=None,
            **fields,
        )
        llm = GlossaryLLM([], reject=("Aktuelle Stunde",))
        _, _, glossary = _run(llm, [], {"aktuelle-stunde": hand})
        entry = glossary["aktuelle-stunde"]
        assert (entry.status, entry.definition) == ("failed", "Von Hand.")


def test_a_new_prompt_version_checks_stored_entries_and_forms_again() -> None:
    stale = _entry(
        "Petitionsausschuss",
        forms=["Petitionsausschuss", "Petitionsausschusses", "Ausschuss"],
        prompt_version="1",
    )
    gave_up = _entry(
        "Beschlussempfehlung",
        definition=None,
        sources=[],
        status="failed",
        attempts=MAX_DEFINITION_ATTEMPTS,
        prompt_version="1",
    )
    search = Search()
    llm = GlossaryLLM([], reject_forms=("Ausschuss",))
    _, _, glossary = _run(
        llm,
        [],
        {"petitionsausschuss": stale, "beschlussempfehlung": gave_up},
        search=search,
    )
    assert glossary["petitionsausschuss"].forms == [
        "Petitionsausschuss",
        "Petitionsausschusses",
    ]
    assert sorted(search.searched) == ["Beschlussempfehlung", "Petitionsausschuss"]
    assert glossary["petitionsausschuss"].prompt_version == GLOSSARY_PROMPT_VERSION
    # A new version gives a term given up on its attempts back.
    assert glossary["beschlussempfehlung"].status == "verified"
    assert glossary["beschlussempfehlung"].attempts == 1


# --- ids and seed -----------------------------------------------------------


def test_term_ids_spell_out_umlauts() -> None:
    assert (
        term_id("Parlamentarischer Staatssekretär")
        == "parlamentarischer-staatssekretaer"
    )
    assert term_id("Ältestenrat") == "aeltestenrat"


def test_the_hand_written_seed_matches_what_the_job_reads() -> None:
    import json
    from pathlib import Path

    from ingestion.feed.glossary_sources import is_allowed

    seed = Path(__file__).resolve().parents[3] / "firebase" / "firestore_data"
    source = (seed.parent / "scripts" / "seed_firestore.py").read_text()
    start, end = source.index("def glossary_term_id"), source.index("def seed_glossary")
    namespace: dict[str, Any] = {}
    exec(source[start:end], namespace)  # noqa: S102 — our own seed script
    for row in json.loads((seed / "glossary.json").read_text(encoding="utf-8")):
        assert namespace["glossary_term_id"](row["term"]) == term_id(row["term"])
        assert row["term"] in row["forms"]
        assert len(row["definition"].split()) <= 35, row["term"]
        # Shown only with a source the job can check it against.
        sources = [GlossarySource.model_validate(s) for s in row["sources"]]
        assert sources and all(is_allowed(s.url) for s in sources), row["term"]


# --- translate --------------------------------------------------------------


def test_a_verified_entry_is_translated_in_the_pass_that_verifies_it() -> None:
    item = _debate("In einer Aktuellen Stunde ging es um die Bahn.")
    llm = GlossaryLLM([("Aktuellen Stunde", "Aktuelle Stunde")])
    _, entries, _ = _run(llm, [item])
    [entry] = entries
    assert entry.status == "verified"
    en = entry.translations["en"]
    assert (en.term, en.definition) == (
        "EN Aktuelle Stunde",
        "EN Aktuelle Stunde erklärt.",
    )
    assert en.source_hash == entry_source_hash(entry)
    assert en.prompt_version == GLOSSARY_TRANSLATION_PROMPT_VERSION
    assert en.generated_by == "fake-translator"
    assert not needs_entry_translation(entry, "en")


def test_an_entry_that_is_not_verified_is_not_translated() -> None:
    item = _debate("Die Beschlussempfehlung des Ausschusses.")
    llm = GlossaryLLM(
        [("Beschlussempfehlung", "Beschlussempfehlung")],
        reject=("Beschlussempfehlung",),
    )
    _, _, glossary = _run(llm, [item])
    assert glossary["beschlussempfehlung"].translations == {}
    assert TranslationBatch not in llm.calls


def test_a_current_translation_costs_no_call() -> None:
    known = _entry("Aktuelle Stunde")
    llm = GlossaryLLM([])
    _, entries, _ = _run(llm, [], {"aktuelle-stunde": known})
    assert TranslationBatch not in llm.calls
    assert entries == []


def test_a_stored_entry_without_a_translation_gets_one_on_a_later_run() -> None:
    known = _entry("Aktuelle Stunde", translations={})
    _, entries, _ = _run(GlossaryLLM([]), [], {"aktuelle-stunde": known})
    assert [e.translations["en"].term for e in entries] == ["EN Aktuelle Stunde"]


def test_a_changed_definition_is_translated_again() -> None:
    known = _entry("Aktuelle Stunde")
    known.definition = "Neu geprüft."
    assert needs_entry_translation(known, "en")
    _, entries, _ = _run(GlossaryLLM([]), [], {"aktuelle-stunde": known})
    [entry] = entries
    assert entry.translations["en"].definition == "EN Neu geprüft."
    assert not needs_entry_translation(entry, "en")


def test_a_translation_that_loses_a_number_is_not_stored() -> None:
    definition = "Abgeordnete reden höchstens 5 Minuten."
    known = _entry("Aktuelle Stunde", definition=definition, translations={})
    llm = GlossaryLLM([], translations={definition: "Members speak briefly."})
    _, entries, glossary = _run(llm, [], {"aktuelle-stunde": known})
    assert glossary["aktuelle-stunde"].translations == {}
    assert entries == []


def test_a_failed_translation_drops_one_of_an_older_definition() -> None:
    known = _entry("Aktuelle Stunde")
    known.definition = "Abgeordnete reden höchstens 5 Minuten."
    llm = GlossaryLLM([], translations={known.definition: "EN no number"})
    _, entries, _ = _run(llm, [], {"aktuelle-stunde": known})
    # The English of the old definition is not shown next to the new one.
    assert [e.translations for e in entries] == [{}]


def test_a_failed_translation_call_keeps_a_current_translation() -> None:
    known = _entry("Aktuelle Stunde")
    known.translations["en"] = _translation(known, prompt_version="0")
    llm = GlossaryLLM([], fail=(TranslationBatch,))
    _, entries, glossary = _run(llm, [], {"aktuelle-stunde": known})
    assert entries == []
    assert glossary["aktuelle-stunde"].translations["en"].prompt_version == "0"


# --- map --------------------------------------------------------------------


_EN_TEASER = "A topical hour was held on the railway."


def _translated_debate(teaser: str = _EN_TEASER) -> FeedItem:
    item = _debate("In einer Aktuellen Stunde ging es um die Bahn.")
    de = item.content["de"]
    item.content["en"] = LocalizedContent(
        headline="EN",
        teaser=teaser,
        key_points=[f"EN {p}" for p in de.key_points],
        positions=[
            LocalizedPosition(party_id=p.party_id, text=f"EN {p.text}")
            for p in de.positions
        ],
        origin="translated",
        source_hash=de.source_hash,
        prompt_version="1",
        generated_at=NOW,
    )
    return item


def test_terms_are_found_in_the_translation_and_checked_against_it() -> None:
    item = _translated_debate()
    llm = GlossaryLLM(
        [("Aktuellen Stunde", "Aktuelle Stunde")],
        surfaces={"Aktuellen Stunde": "topical hour"},
    )
    changed, _, _ = _run(llm, [item])
    assert changed == [item]
    [ref] = item.content["en"].terms
    assert (ref.term_id, ref.surface) == ("aktuelle-stunde", "topical hour")
    assert not needs_translated_terms(item, "en")
    # The model saw the German form and its base form next to the English.
    [prompt] = llm.prompts[TermSurfaceBatch]
    assert "„Aktuellen Stunde“ (Grundform: Aktuelle Stunde)" in prompt
    assert _EN_TEASER in prompt


def test_words_the_translation_does_not_contain_are_dropped() -> None:
    for surface in ("current hour", "topical", ""):
        item = _translated_debate("A topicality debate was held.")
        llm = GlossaryLLM(
            [("Aktuellen Stunde", "Aktuelle Stunde")],
            surfaces={"Aktuellen Stunde": surface},
        )
        _run(llm, [item])
        assert item.content["en"].terms == []
        # Looked at, so not asked about again until the text changes.
        assert not needs_translated_terms(item, "en")


def test_a_translation_without_german_terms_costs_no_call() -> None:
    item = _translated_debate()
    llm = GlossaryLLM([])
    changed, _, _ = _run(llm, [item])
    assert changed == [item]
    assert TermSurfaceBatch not in llm.calls
    assert item.content["en"].terms == []
    assert not needs_translated_terms(item, "en")


def test_a_term_the_answer_leaves_out_keeps_the_item_for_the_next_run() -> None:
    item = _translated_debate()
    llm = GlossaryLLM(
        [("Aktuellen Stunde", "Aktuelle Stunde")],
        surfaces={"Aktuellen Stunde": "topical hour"},
        omit=((TermSurfaceBatch, "Aktuellen Stunde"),),
    )
    _run(llm, [item])
    assert item.content["en"].terms_hash is None
    assert needs_translated_terms(item, "en")


def test_a_failed_mapping_call_keeps_the_item_for_the_next_run() -> None:
    item = _translated_debate()
    llm = GlossaryLLM(
        [("Aktuellen Stunde", "Aktuelle Stunde")], fail=(TermSurfaceBatch,)
    )
    _run(llm, [item])
    assert needs_translated_terms(item, "en")


def test_a_new_translation_is_mapped_again() -> None:
    item = _translated_debate()
    llm = GlossaryLLM(
        [("Aktuellen Stunde", "Aktuelle Stunde")],
        surfaces={"Aktuellen Stunde": "topical hour"},
    )
    _run(llm, [item])
    item.content["en"].teaser = "The topical hour dealt with the railway."
    assert needs_translated_terms(item, "en")
    _run(llm, [item], {})
    assert [r.surface for r in item.content["en"].terms] == ["topical hour"]


def test_an_entry_with_a_language_this_code_does_not_know_is_read() -> None:
    entry = _entry("Aktuelle Stunde")
    doc = entry.model_dump(mode="json")
    doc["translations"]["xx"] = doc["translations"]["en"]
    db = SimpleNamespace(
        collection=lambda _name: SimpleNamespace(
            stream=lambda: [SimpleNamespace(id=entry.term_id, to_dict=lambda: doc)]
        )
    )
    read = read_glossary(db)[entry.term_id]
    assert "xx" in read.translations
    assert "xx" in read.model_dump(mode="json")["translations"]
