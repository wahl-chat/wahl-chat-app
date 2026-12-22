# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from types import SimpleNamespace
from typing import Any

import pytest

from ingestion.feed.models import CardVideo, FeedItem, Locale, LocalizedContent
from ingestion.feed.prompts import TRANSLATION_PROMPT_VERSION
from ingestion.feed import store
from ingestion.feed.store import (
    carry_over_translations,
    commit_writes,
    read_edition_item_ids,
    read_items,
    vanished_item_ids,
    write_card_videos,
    write_feed,
)
from tests.feed.samples import sample_items


def _with_english(item: FeedItem, locales: tuple[Locale, ...] = ("en",)) -> FeedItem:
    de = item.content["de"]
    for locale in locales:
        item.content[locale] = LocalizedContent(
            headline=locale.upper(),
            origin="translated",
            source_hash=de.source_hash,
            prompt_version=TRANSLATION_PROMPT_VERSION,
            generated_at=de.generated_at,
        )
    return item


class FakeDoc:
    def __init__(self, store: dict, doc_id: str) -> None:
        self.store, self.id = store, doc_id


class FakeDb:
    def __init__(self, docs: dict[str, dict]) -> None:
        self.docs = docs
        self.updates: list[tuple[str, dict]] = []
        self.sets: list[str] = []

    def collection(self, _name: str) -> Any:
        return SimpleNamespace(document=lambda doc_id: FakeDoc(self.docs, doc_id))

    def get_all(self, refs: list[FakeDoc]) -> list[Any]:
        return [
            SimpleNamespace(
                id=r.id,
                exists=r.id in self.docs,
                to_dict=lambda r=r: self.docs[r.id],
            )
            for r in refs
        ]

    def batch(self) -> Any:
        db = self
        return SimpleNamespace(
            update=lambda ref, data: db.updates.append((ref.id, data)),
            set=lambda ref, data: db.sets.append(ref.id),
            commit=lambda: None,
        )


def test_an_item_whose_unit_vanished_is_retracted() -> None:
    assert vanished_item_ids(["a", "b", "c"], ["c", "a"]) == ["b"]


def test_retraction_touches_only_the_status() -> None:
    db = FakeDb({})
    write_feed(db, [], [], ["old"])
    assert db.updates == [("old", {"status": "retracted"})]


def test_a_poster_writes_only_the_card_video() -> None:
    db = FakeDb({})
    card_video = CardVideo(
        video_url="https://video/a.mp4", start=3.0, poster_url="https://p.webp"
    )
    write_card_videos(db, {"item": card_video})
    assert db.updates == [
        ("item", {"debate.card_video": card_video.model_dump(mode="json")})
    ]
    assert db.sets == []


def test_a_doc_in_an_older_shape_is_read_as_not_built() -> None:
    [item, *_] = sample_items()
    db = FakeDb(
        {
            item.id: item.model_dump(mode="json"),
            "old": {"id": "old", "legacy_keys": ["x~s0"]},
            "edition": {"item_ids": ["old"], "other_topics": []},
        }
    )
    assert list(read_items(db, [item.id, "old"])) == [item.id]
    assert read_edition_item_ids(db, ["edition", "missing"]) == {"edition": ["old"]}


def test_unchanged_texts_keep_their_translation_across_a_rebuild() -> None:
    stored = {i.id: _with_english(i) for i in sample_items()}
    items = sample_items()
    items[0].content["de"].source_hash = "regenerated differently"

    kept = carry_over_translations(items, stored)
    assert kept == len(items) - 1
    assert "en" not in items[0].content
    assert all("en" in i.content for i in items[1:])


def test_large_writes_are_split_into_batches_firestore_accepts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(store, "_BATCH_BYTES", 1000)
    commits: list[int] = []

    class CountingDb(FakeDb):
        def batch(self) -> Any:
            writes: list[str] = []
            return SimpleNamespace(
                set=lambda ref, data: writes.append(ref.id),
                commit=lambda: commits.append(len(writes)),
            )

    db = CountingDb({})
    docs = [(FakeDoc({}, f"d{i}"), {"text": "ü" * 300}) for i in range(5)]
    commit_writes(db, docs)
    # 600 bytes each: one per batch, and none is dropped.
    assert commits == [1, 1, 1, 1, 1]


def test_a_language_this_code_does_not_know_is_kept() -> None:
    # Written by a newer deployment: it must neither read as an older shape
    # (and so be rebuilt without it) nor be dropped by a rebuild.
    [item, *_] = sample_items()
    stored = _with_english(item)
    doc = stored.model_dump(mode="json")
    doc["content"]["xx"] = doc["content"]["en"]
    db = FakeDb({item.id: doc})
    [read] = read_items(db, [item.id]).values()
    assert "xx" in read.content
    [rebuilt, *_] = sample_items()
    carry_over_translations([rebuilt], {read.id: read})
    assert "xx" in rebuilt.content


def test_each_item_s_languages_are_merged_onto_its_edition() -> None:
    sets: list[tuple[str, dict, bool]] = []

    class RecordingDb(FakeDb):
        def batch(self) -> Any:
            return SimpleNamespace(
                set=lambda ref, data, merge=False: sets.append((ref.id, data, merge)),
                update=lambda ref, data: None,
                commit=lambda: None,
            )

    [item, *_] = sample_items()
    write_feed(RecordingDb({}), [], [_with_english(item, ("en", "pl"))])
    assert (
        item.edition_id,
        {"item_locales": {item.id: ["de", "en", "pl"]}},
        True,
    ) in sets
