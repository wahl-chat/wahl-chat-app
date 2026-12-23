# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Firestore ``feed_editions/{edition_id}``, ``feed_items/{item_id}`` and
``feed_calendar/{parliament}``.

Items are never deleted: one whose source unit vanishes from a day is marked
``retracted``, so a shared link to it still resolves to something the web can
explain instead of a dead end. Retraction touches only ``status``, so it also
works on a doc stored in an older shape that no longer validates.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from datetime import date
from typing import Any, Iterable

from google.cloud.firestore_v1.base_query import FieldFilter
from pydantic import ValidationError

from ingestion.feed.items import translation_source_hash
from ingestion.feed.models import (
    CANONICAL_LOCALE,
    CardVideo,
    FeedEdition,
    FeedItem,
    SittingCalendar,
)

logger = logging.getLogger(__name__)

EDITION_COLLECTION = "feed_editions"
ITEM_COLLECTION = "feed_items"
CALENDAR_COLLECTION = "feed_calendar"
# Firestore caps a write batch at 500 operations and 10 MiB. The JSON size
# only estimates what a document takes in Firestore, hence the margin.
_BATCH_OPS = 450
_BATCH_BYTES = 5_000_000


def _valid_item(snapshot: Any) -> FeedItem | None:
    """The stored item, or None for a doc in an older shape: the caller then
    treats it as not built, which rebuilds it in the current one."""
    try:
        return FeedItem.model_validate(snapshot.to_dict())
    except ValidationError:
        logger.info("Stored item %s has an older shape; rebuilding it", snapshot.id)
        return None


def read_edition_item_ids(db: Any, edition_ids: Iterable[str]) -> dict[str, list[str]]:
    """The item ids each stored edition lists. Read raw, so an edition stored
    in an older shape still says which items to retract."""
    refs = [db.collection(EDITION_COLLECTION).document(i) for i in edition_ids]
    return {
        s.id: list((s.to_dict() or {}).get("item_ids") or [])
        for s in (db.get_all(refs) if refs else [])
        if s.exists
    }


def read_items(db: Any, item_ids: Iterable[str]) -> dict[str, FeedItem]:
    refs = [db.collection(ITEM_COLLECTION).document(i) for i in item_ids]
    found: dict[str, FeedItem] = {}
    for snapshot in db.get_all(refs) if refs else []:
        if snapshot.exists and (item := _valid_item(snapshot)) is not None:
            found[snapshot.id] = item
    return found


def read_items_since(db: Any, parliament_id: str, since: date) -> list[FeedItem]:
    query = (
        db.collection(ITEM_COLLECTION)
        .where(filter=FieldFilter("parliament", "==", parliament_id))
        .where(filter=FieldFilter("date", ">=", since.isoformat()))
        # Descending, so the query is served by the (parliament, date DESC)
        # index the web's feed read needs anyway.
        .order_by("date", direction="DESCENDING")
    )
    return [item for s in query.stream() if (item := _valid_item(s)) is not None]


def carry_over_translations(
    items: list[FeedItem], previous: dict[str, FeedItem]
) -> int:
    """Keep stored translations whose German source (and speakers' offices)
    is unchanged.

    A rebuilt item regenerates its text, but one that comes out identical (a
    vote whose enrichment fell back to its title again) need not be
    translated again.
    """
    kept = 0
    for item in items:
        old = previous.get(item.id)
        if old is None:
            continue
        source_hash = translation_source_hash(item)
        # Every stored language, not only those this code translates: one a
        # newer deployment added is still current while its German is.
        for locale, translation in old.content.items():
            if locale == CANONICAL_LOCALE or locale in item.content:
                continue
            if translation.source_hash == source_hash:
                item.content[locale] = translation
                kept += 1
    return kept


def vanished_item_ids(previous_ids: list[str], current_ids: list[str]) -> list[str]:
    """Items a stored edition listed whose source unit the day no longer has."""
    current = set(current_ids)
    return [item_id for item_id in previous_ids if item_id not in current]


def commit_writes(db: Any, writes: list[tuple[Any, dict]]) -> None:
    """Set each document, in batches Firestore accepts."""
    _commit(db, writes)


def _commit(db: Any, writes: list[tuple[Any, dict]]) -> None:
    for chunk in _batches(writes):
        batch = db.batch()
        for ref, data in chunk:
            batch.set(ref, data)
        batch.commit()


def _batches(writes: list[tuple[Any, dict]]) -> Iterator[list[tuple[Any, dict]]]:
    chunk: list[tuple[Any, dict]] = []
    size = 0
    for ref, data in writes:
        doc_size = len(json.dumps(data, ensure_ascii=False, default=str).encode())
        if chunk and (len(chunk) >= _BATCH_OPS or size + doc_size > _BATCH_BYTES):
            yield chunk
            chunk, size = [], 0
        chunk.append((ref, data))
        size += doc_size
    if chunk:
        yield chunk


def write_feed(
    db: Any,
    editions: list[FeedEdition],
    items: list[FeedItem],
    retracted_ids: Iterable[str] = (),
) -> None:
    """Items first, then their editions: an edition never lists an item that
    is not there yet. Retracted items get their status only."""
    retract = list(retracted_ids)
    for start in range(0, len(retract), _BATCH_OPS):
        batch = db.batch()
        for item_id in retract[start : start + _BATCH_OPS]:
            batch.update(
                db.collection(ITEM_COLLECTION).document(item_id),
                {"status": "retracted"},
            )
        batch.commit()
    _commit(
        db,
        [
            (
                db.collection(ITEM_COLLECTION).document(item.id),
                item.model_dump(mode="json"),
            )
            for item in items
        ],
    )
    _commit(
        db,
        [
            (
                db.collection(EDITION_COLLECTION).document(edition.id),
                edition.model_dump(mode="json"),
            )
            for edition in editions
        ],
    )
    # After the editions, whose full write would remove it.
    _write_item_locales(db, items)


def _write_item_locales(db: Any, items: list[FeedItem]) -> None:
    """Each item's languages on its edition, merged in: the web lists an
    item's page only in the languages it has, and reads the small editions
    for that, not every item. A translation run writes items alone, so this
    is written with every item, not only with an edition."""
    by_edition: dict[str, dict[str, list[str]]] = {}
    for item in items:
        by_edition.setdefault(item.edition_id, {})[item.id] = sorted(item.content)
    updates = list(by_edition.items())
    for start in range(0, len(updates), _BATCH_OPS):
        batch = db.batch()
        for edition_id, locales in updates[start : start + _BATCH_OPS]:
            batch.set(
                db.collection(EDITION_COLLECTION).document(edition_id),
                {"item_locales": locales},
                merge=True,
            )
        batch.commit()


def write_card_videos(db: Any, card_videos: dict[str, CardVideo]) -> None:
    """Only the card video of each item: the rest of the item was published
    before its poster was cut, and stays as written."""
    updates = list(card_videos.items())
    for start in range(0, len(updates), _BATCH_OPS):
        batch = db.batch()
        for item_id, card_video in updates[start : start + _BATCH_OPS]:
            batch.update(
                db.collection(ITEM_COLLECTION).document(item_id),
                {"debate.card_video": card_video.model_dump(mode="json")},
            )
        batch.commit()


def read_calendar(db: Any, parliament: str) -> SittingCalendar | None:
    """The stored calendar; None when there is none or it no longer
    validates, so the next one is built from the sources alone."""
    snapshot = db.collection(CALENDAR_COLLECTION).document(parliament).get()
    if not snapshot.exists:
        return None
    try:
        return SittingCalendar.model_validate(snapshot.to_dict())
    except ValidationError:
        logger.warning("Stored calendar for %s no longer validates", parliament)
        return None


def write_calendar(db: Any, calendar: SittingCalendar) -> None:
    db.collection(CALENDAR_COLLECTION).document(calendar.parliament).set(
        calendar.model_dump(mode="json")
    )
