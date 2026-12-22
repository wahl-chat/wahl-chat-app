# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Copy translations from one environment's Firestore to another's.

Dev and prod generate their own German for feed items and glossary entries,
but politician records and procedures are German the Bundestag published,
so much of it is the same in both. A translation is copied only where it was
made from exactly the target's German (its ``source_hash``) under the
current prompt, and only where the target lacks a current one. Everything
else is left to the jobs, which translate what is still missing.

Only the one language field is written (``update``, never ``set``), so
nothing else on a document changes. A dry run by default; ``--write``
applies, and a prod target needs ``--confirm-project wahl-chat`` as well.

Run from ``ai-backend/``, where both admin-SDK keys live:
``make copy-translations FROM=dev TO=prod``.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Iterable, Optional

from google.cloud.firestore import Client
from google.cloud.firestore_v1.field_path import FieldPath
from pydantic import BaseModel, ValidationError

from ingestion.feed.glossary import (
    GLOSSARY_COLLECTION,
    GlossaryEntry,
    entry_source_hash,
    needs_entry_translation,
)
from ingestion.feed.items import translation_source_hash
from ingestion.feed.models import TRANSLATED_LOCALES, FeedItem
from ingestion.feed.politicians import (
    POLITICIAN_COLLECTION,
    POLITICIAN_LOCALES,
    Politician,
    needs_politician_translation,
    texts_hash,
)
from ingestion.feed.prompts import (
    GLOSSARY_TRANSLATION_PROMPT_VERSION,
    POLITICIAN_TRANSLATION_PROMPT_VERSION,
    PROCEDURE_TRANSLATION_PROMPT_VERSION,
    TRANSLATION_PROMPT_VERSION,
)
from ingestion.feed.store import ITEM_COLLECTION
from ingestion.feed.translate import needs_translation as needs_item_translation
from ingestion.procedures.translate import (
    needs_translation as needs_procedure_translation,
)
from ingestion.procedures.translate import procedure_texts_hash
from wahlchat_common.procedures import PROCEDURES_COLLECTION, ProcedureRecord

PROJECTS = {"dev": "wahl-chat-dev", "prod": "wahl-chat"}
KEY_FILES = {
    "dev": "wahl-chat-dev-firebase-adminsdk.json",
    "prod": "wahl-chat-firebase-adminsdk.json",
}
# Firestore takes at most 500 writes per batch.
_BATCH = 400


@dataclass(frozen=True)
class Kind:
    """One collection: where its translations sit and when one is current."""

    collection: str
    # The map of translations by language on the document.
    field: str
    model: type[BaseModel]
    locales: tuple[str, ...]
    german_hash: Callable[[Any], str]
    needs: Callable[[Any, Any], bool]
    prompt_version: str
    # Applied to a copied translation, e.g. to drop what depends on the
    # target's own data.
    adapt: Callable[[dict[str, Any]], dict[str, Any]] = lambda t: t


def _without_terms(translation: dict[str, Any]) -> dict[str, Any]:
    # A feed item's terms point into its environment's glossary; the next
    # feed run maps them again for the target.
    return {**translation, "terms": [], "terms_hash": None}


KINDS: tuple[Kind, ...] = (
    Kind(
        ITEM_COLLECTION,
        "content",
        FeedItem,
        TRANSLATED_LOCALES,
        translation_source_hash,
        needs_item_translation,
        TRANSLATION_PROMPT_VERSION,
        _without_terms,
    ),
    Kind(
        GLOSSARY_COLLECTION,
        "translations",
        GlossaryEntry,
        TRANSLATED_LOCALES,
        entry_source_hash,
        needs_entry_translation,
        GLOSSARY_TRANSLATION_PROMPT_VERSION,
    ),
    Kind(
        POLITICIAN_COLLECTION,
        "translations",
        Politician,
        POLITICIAN_LOCALES,
        texts_hash,
        needs_politician_translation,
        POLITICIAN_TRANSLATION_PROMPT_VERSION,
    ),
    Kind(
        PROCEDURES_COLLECTION,
        "translations",
        ProcedureRecord,
        TRANSLATED_LOCALES,
        procedure_texts_hash,
        needs_procedure_translation,
        PROCEDURE_TRANSLATION_PROMPT_VERSION,
    ),
)


def _parse(kind: Kind, data: dict[str, Any]) -> Optional[Any]:
    if kind.model is Politician:
        # As read_politicians does: a field the model no longer has is no
        # reason to skip the record.
        data = {k: v for k, v in data.items() if k in Politician.model_fields}
    try:
        return kind.model.model_validate(data)
    except ValidationError:
        return None


def copies(
    kind: Kind, source: dict[str, Any], target: dict[str, Any]
) -> dict[str, dict[str, Any]]:
    """The translations of ``source`` to write onto ``target``, by language:
    those made from the target's own German under the current prompt, in a
    language where the target has no current one."""
    parsed = _parse(kind, target)
    if parsed is None:
        return {}
    german = kind.german_hash(parsed)
    found: dict[str, dict[str, Any]] = {}
    for locale in kind.locales:
        translation = (source.get(kind.field) or {}).get(locale)
        if not isinstance(translation, dict):
            continue
        if (
            translation.get("source_hash") != german
            or translation.get("prompt_version") != kind.prompt_version
            or not kind.needs(parsed, locale)
        ):
            continue
        found[locale] = kind.adapt(translation)
    return found


@dataclass
class Plan:
    """What a run copies: per collection and language, and the writes."""

    counts: Counter[tuple[str, str]]
    writes: list[tuple[str, str, dict[str, Any]]]


def plan(
    kinds: Iterable[Kind],
    read_source: Callable[[str], dict[str, dict[str, Any]]],
    read_target: Callable[[str], dict[str, dict[str, Any]]],
) -> Plan:
    counts: Counter[tuple[str, str]] = Counter()
    writes: list[tuple[str, str, dict[str, Any]]] = []
    for kind in kinds:
        source = read_source(kind.collection)
        for doc_id, target in read_target(kind.collection).items():
            if doc_id not in source:
                continue
            found = copies(kind, source[doc_id], target)
            if not found:
                continue
            fields = {
                FieldPath(kind.field, locale).to_api_repr(): translation
                for locale, translation in found.items()
            }
            writes.append((kind.collection, doc_id, fields))
            counts.update((kind.collection, locale) for locale in found)
    return Plan(counts, writes)


def apply(db: Any, writes: list[tuple[str, str, dict[str, Any]]]) -> None:
    for start in range(0, len(writes), _BATCH):
        batch = db.batch()
        for collection, doc_id, fields in writes[start : start + _BATCH]:
            batch.update(db.collection(collection).document(doc_id), fields)
        batch.commit()


def client(env: str) -> Client:
    from google.oauth2 import service_account  # noqa: PLC0415

    path = Path(KEY_FILES[env])
    if not path.exists():
        raise SystemExit(f"{path} not found: run from ai-backend/, where the keys are")
    info = json.loads(path.read_text(encoding="utf-8"))
    if info.get("project_id") != PROJECTS[env]:
        raise SystemExit(f"{path} is for {info.get('project_id')}, not {PROJECTS[env]}")
    creds = service_account.Credentials.from_service_account_info(info)
    return Client(project=PROJECTS[env], credentials=creds)


def reader(db: Client) -> Callable[[str], dict[str, dict[str, Any]]]:
    def read(collection: str) -> dict[str, dict[str, Any]]:
        return {s.id: s.to_dict() or {} for s in db.collection(collection).stream()}

    return read


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--from", dest="source", choices=PROJECTS, required=True)
    parser.add_argument("--to", dest="target", choices=PROJECTS, required=True)
    parser.add_argument(
        "--write", action="store_true", help="apply the copies (default: count only)"
    )
    parser.add_argument(
        "--confirm-project",
        default=None,
        help="the target's project id; required to write prod",
    )
    args = parser.parse_args(argv)
    if args.source == args.target:
        parser.error("--from and --to must differ")
    if (
        args.write
        and args.target == "prod"
        and args.confirm_project != PROJECTS["prod"]
    ):
        parser.error("writing prod needs --confirm-project wahl-chat")

    target = client(args.target)
    result = plan(KINDS, reader(client(args.source)), reader(target))
    for (collection, locale), n in sorted(result.counts.items()):
        print(f"{collection} {locale}: {n}")
    print(f"documents to update: {len(result.writes)}")
    if args.write:
        apply(target, result.writes)
        print(f"written to {PROJECTS[args.target]}")
    else:
        print("dry run: nothing written (--write applies)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
