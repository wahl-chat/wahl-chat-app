# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Each debate is linked to its page on openparliament.tv."""

from typing import Optional

import requests

from ingestion.feed.builder import plan_days
from ingestion.feed.bulk import attach_source_facts
from ingestion.feed.op_links import (
    apply_video_sources,
    fetch_agenda_ids,
    session_id,
)
from ingestion.feed.parliaments import PARLIAMENTS

from .samples import default_speeches, sample_items, sittings, vote

_SEARCH = "https://de.openparliament.tv/api/v1/search/media"


def _media(origin: str, agenda: str) -> dict:
    return {
        "attributes": {"originMediaID": origin},
        "relationships": {"agendaItem": {"data": {"id": agenda}}},
    }


# s1-s3 debate top1, s4 debates top2 (see ``samples.default_speeches``).
_PAGES = {
    1: {
        "data": [_media("701", "9001"), _media("702", "9001")],
        "links": {"next": f"{_SEARCH}?sessionID=DE-0210045&page=2"},
    },
    2: {
        "data": [_media("703", "9001"), _media("704", "9002")],
        "links": {"next": None},
    },
}


def _fake_fetch(calls: list[tuple[str, Optional[dict]]]):  # noqa: ANN202
    def fetch(url: str, params: Optional[dict]) -> dict:
        calls.append((url, params))
        return _PAGES[2 if url.endswith("page=2") else 1]

    return fetch


def _with_media_ids() -> list[dict]:
    payloads = default_speeches()
    for n, payload in enumerate(payloads, start=1):
        payload["meta"]["origin_media_id"] = f"70{n}"
    return payloads


def test_session_id_pads_period_and_number() -> None:
    assert session_id((21, 113)) == "DE-0210113"
    assert session_id((20, 7)) == "DE-0200007"


def test_fetch_follows_pages() -> None:
    calls: list[tuple[str, Optional[dict]]] = []
    ids = fetch_agenda_ids((21, 45), _fake_fetch(calls))
    assert ids == {"701": "9001", "702": "9001", "703": "9001", "704": "9002"}
    assert calls[0] == (_SEARCH, {"sessionID": "DE-0210045"})
    assert len(calls) == 2


def test_fetch_ignores_next_links_off_the_host() -> None:
    def fetch(url: str, params: Optional[dict]) -> dict:
        return {"data": [], "links": {"next": "https://example.com/?page=2"}}

    calls = 0

    def counting(url: str, params: Optional[dict]) -> dict:
        nonlocal calls
        calls += 1
        return fetch(url, params)

    assert fetch_agenda_ids((21, 45), counting) == {}
    assert calls == 1


def test_each_debate_gets_its_agenda_item_page() -> None:
    [sitting] = sittings(_with_media_ids()).values()
    assert apply_video_sources(sitting, _fake_fetch([])) == 2
    urls = {a.slug: a.video_source_url for a in sitting.agenda_items}
    assert urls == {
        "top1": "https://de.openparliament.tv/agendaItem/DE-9001",
        "top2": "https://de.openparliament.tv/agendaItem/DE-9002",
    }


def test_the_majority_of_speeches_decides() -> None:
    [sitting] = sittings(_with_media_ids()).values()

    def fetch(url: str, params: Optional[dict]) -> dict:
        # One speech of top1 listed under a neighbouring item.
        return {
            "data": [
                _media("701", "9001"),
                _media("702", "9001"),
                _media("703", "9002"),
            ]
        }

    apply_video_sources(sitting, fetch)
    top1 = next(a for a in sitting.agenda_items if a.slug == "top1")
    assert top1.video_source_url == "https://de.openparliament.tv/agendaItem/DE-9001"


def test_a_failed_lookup_links_nothing() -> None:
    [sitting] = sittings(_with_media_ids()).values()

    def fail(url: str, params: Optional[dict]) -> dict:
        raise requests.ConnectionError("down")

    assert apply_video_sources(sitting, fail) == 0
    assert all(a.video_source_url is None for a in sitting.agenda_items)


def test_speeches_without_media_ids_are_not_looked_up() -> None:
    [sitting] = sittings().values()
    calls: list[tuple[str, Optional[dict]]] = []
    assert apply_video_sources(sitting, _fake_fetch(calls)) == 0
    assert calls == []


def _plan(days):  # noqa: ANN001, ANN202
    [plan, *_] = plan_days(PARLIAMENTS["bundestag"], [vote(1)], days)
    return plan


def test_stored_debates_get_the_link_and_keep_it() -> None:
    days = sittings(_with_media_ids())
    for sitting in days.values():
        apply_video_sources(sitting, _fake_fetch([]))
    items, changed = attach_source_facts(sample_items(), _plan(days), None)
    debates = [i for i in items if i.debate is not None]
    assert {i.debate.video_source_url for i in debates} == {
        "https://de.openparliament.tv/agendaItem/DE-9001",
        "https://de.openparliament.tv/agendaItem/DE-9002",
    }
    assert {i.id for i in debates} <= changed

    # A later run whose lookup failed leaves the stored link alone.
    _, changed_again = attach_source_facts(items, _plan(sittings()), None)
    assert all(
        i.debate.video_source_url is not None for i in items if i.debate is not None
    )
    assert not ({i.id for i in debates} & changed_again)
