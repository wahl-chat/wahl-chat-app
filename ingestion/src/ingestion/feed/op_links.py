# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Each debate's page on openparliament.tv, where its videos and aligned
transcripts come from.

The bulk files the corpus is ingested from name no agenda item id, so the
link is looked up once per sitting in openparliament.tv's media search: it
lists the session's speeches with the Bundestag's media id (stored on each
speech as ``origin_media_id``) and the agenda item each belongs to.
"""

from __future__ import annotations

import logging
from collections import Counter
from typing import Callable, Optional

import requests

from ingestion.feed.reader import AgendaItem, SittingDay

logger = logging.getLogger(__name__)

# Pinned host; the next-page links the API returns are followed only on it.
OP_BASE = "https://de.openparliament.tv"
_SEARCH_URL = f"{OP_BASE}/api/v1/search/media"
# 40 speeches a page; a long sitting has about 200.
_MAX_PAGES = 20

# Bundestag media id -> openparliament.tv agenda item id.
AgendaIds = dict[str, str]
FetchJson = Callable[[str, Optional[dict]], dict]


def _get_json(url: str, params: Optional[dict]) -> dict:
    response = requests.get(url, params=params, timeout=30)
    response.raise_for_status()
    return response.json()


def session_id(session: tuple[int, int]) -> str:
    """``DE-0210113`` for sitting 113 of the 21st Wahlperiode."""
    ep, number = session
    return f"DE-{ep:03d}{number:04d}"


def agenda_item_url(agenda_id: str) -> str:
    return f"{OP_BASE}/agendaItem/DE-{agenda_id}"


def fetch_agenda_ids(
    session: tuple[int, int], fetch: FetchJson = _get_json
) -> AgendaIds:
    """Every speech of the sitting by Bundestag media id. Raises on a failed
    request, so a partial answer is never taken for the whole sitting."""
    found: AgendaIds = {}
    url: Optional[str] = _SEARCH_URL
    params: Optional[dict] = {"sessionID": session_id(session)}
    for _ in range(_MAX_PAGES):
        if url is None:
            break
        page = fetch(url, params)
        for media in page.get("data") or []:
            origin = (media.get("attributes") or {}).get("originMediaID")
            agenda = (
                ((media.get("relationships") or {}).get("agendaItem") or {}).get("data")
                or {}
            ).get("id")
            if origin and agenda:
                found[str(origin)] = str(agenda)
        next_url = (page.get("links") or {}).get("next")
        # The next link carries the query itself.
        url = (
            next_url
            if isinstance(next_url, str) and next_url.startswith(OP_BASE)
            else None
        )
        params = None
    return found


def video_source_url(agenda: AgendaItem, ids: AgendaIds) -> Optional[str]:
    """The agenda item most of the debate's speeches belong to. An agenda
    label the protocol splits differently can put a speech or two under a
    neighbouring item; the majority is the debate."""
    votes = Counter(
        ids[s.origin_media_id]
        for s in agenda.speeches
        if s.origin_media_id and s.origin_media_id in ids
    )
    if not votes:
        return None
    return agenda_item_url(votes.most_common(1)[0][0])


def apply_video_sources(sitting: SittingDay, fetch: FetchJson = _get_json) -> int:
    """Sets ``video_source_url`` on the day's agenda items; returns how many
    got one. A failed lookup leaves them unset, and the stored link stays."""
    sessions = {
        agenda.session
        for agenda in sitting.agenda_items
        if agenda.session is not None
        and any(s.origin_media_id for s in agenda.speeches)
    }
    ids: AgendaIds = {}
    for session in sorted(sessions):
        try:
            ids.update(fetch_agenda_ids(session, fetch))
        except (requests.RequestException, ValueError) as exc:
            logger.warning(
                "openparliament.tv lookup for %s failed: %s", session_id(session), exc
            )
    linked = 0
    for agenda in sitting.agenda_items:
        agenda.video_source_url = video_source_url(agenda, ids)
        linked += agenda.video_source_url is not None
    return linked
