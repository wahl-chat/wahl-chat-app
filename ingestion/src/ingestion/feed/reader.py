# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Date-window reads over the corpus, and speech chunks rebuilt into sitting days.

Everything here is a filtered ``scroll`` — no vector search, since a digest
wants "everything on day X", not "the closest matches". ``source_type``,
``region`` and ``publish_date`` are all payload-indexed.
"""

from __future__ import annotations

import re
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Callable, Optional

from qdrant_client import QdrantClient, models

from wahlchat_common.speech_dedup import dedup_prefer_op

VOTE_SOURCE_TYPE = "vote_record"
SPEECH_SOURCE_TYPE = "parliamentary_speech"

_SCROLL_PAGE = 1000

# de-{ep}-{session}-{speaker_slug}-{agenda_slug}; the agenda slug is empty for
# speeches outside any agenda item, so the key may end in a bare "-".
_SPEECH_KEY_RE = re.compile(r"^de-(\d+)-(\d+)-.*-((?:top|zp)\d+)?$")


def _day_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=timezone.utc)


def window_filter(
    source_type: str, region: str, start: date, end: date
) -> models.Filter:
    """``source_type`` + ``region`` + inclusive ``[start, end]`` day window."""
    return models.Filter(
        must=[
            models.FieldCondition(
                key="source_type", match=models.MatchValue(value=source_type)
            ),
            models.FieldCondition(key="region", match=models.MatchValue(value=region)),
            models.FieldCondition(
                key="publish_date",
                range=models.DatetimeRange(
                    gte=_day_start(start), lt=_day_start(end + timedelta(days=1))
                ),
            ),
        ]
    )


def scroll_payloads(
    client: QdrantClient, collection: str, scroll_filter: models.Filter
) -> list[dict]:
    payloads: list[dict] = []
    offset = None
    while True:
        points, offset = client.scroll(
            collection_name=collection,
            scroll_filter=scroll_filter,
            limit=_SCROLL_PAGE,
            offset=offset,
            with_payload=True,
            with_vectors=False,
        )
        payloads.extend(p.payload or {} for p in points)
        if offset is None:
            return payloads


def latest_publish_date(
    client: QdrantClient, collection: str, source_types: list[str], region: str
) -> Optional[date]:
    """Most recent ``publish_date`` across ``source_types`` in ``region``."""
    latest: Optional[date] = None
    for source_type in source_types:
        points, _ = client.scroll(
            collection_name=collection,
            scroll_filter=models.Filter(
                must=[
                    models.FieldCondition(
                        key="source_type", match=models.MatchValue(value=source_type)
                    ),
                    models.FieldCondition(
                        key="region", match=models.MatchValue(value=region)
                    ),
                ]
            ),
            limit=1,
            order_by=models.OrderBy(
                key="publish_date", direction=models.Direction.DESC
            ),
            with_payload=["publish_date"],
            with_vectors=False,
        )
        for point in points:
            found = parse_day((point.payload or {}).get("publish_date"))
            if found and (latest is None or found > latest):
                latest = found
    return latest


def compute_window(latest: date, days: int) -> tuple[date, date]:
    """The ``days``-long inclusive window that ends on ``latest``."""
    if days < 1:
        raise ValueError("days must be >= 1")
    return latest - timedelta(days=days - 1), latest


def parse_day(value: Any) -> Optional[date]:
    if isinstance(value, date):
        return value
    if not isinstance(value, str) or len(value) < 10:
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


# ---------------------------------------------------------------------------
# Speeches → sitting days
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class SpokenSentence:
    text: str
    # Seconds into the speech's own video file.
    ts_start: float


@dataclass
class Speech:
    source_item_id: str
    source: Optional[str]
    day: date
    speaker: str
    party_id: str
    text: str
    citation_title: Optional[str]
    citation_url: Optional[str]
    agenda_slug: str
    agenda_title: Optional[str]
    agenda_official: Optional[str]
    video_uri: Optional[str]
    protocol_id: Optional[str]
    pdf_url: Optional[str]
    session_key: Optional[tuple[int, int]]
    speech_key: Optional[str] = None
    # The protocol PDF opened at this speech's page, set by
    # ``protocol_pages.apply_protocols``.
    protocol_page_url: Optional[str] = None
    content_hashes: list[str] = field(default_factory=list)
    # The transcript sentence by sentence, timed against the video; only
    # openparliament.tv aligns speeches, so DIP speeches have none.
    sentences: list[SpokenSentence] = field(default_factory=list)
    # The protocol PDF page a sentence of this speech stands on; set once the
    # protocol has placed the speech (see protocol_pages.apply_protocols).
    page_of: Optional[Callable[[str], Optional[int]]] = field(
        default=None, repr=False, compare=False
    )
    # The speaker's ID in the MdB-Stammdaten: the protocol's ``<redner id>``
    # once ``protocol_pages.apply_protocols`` has matched the speech, else the
    # DIP chunk's own. op.tv speeches name their speaker by Wikidata id only.
    mdb_id: Optional[str] = None
    # Seconds of the speech's own video; None without aligned sentences.
    duration: Optional[float] = None
    # The office a member of the government speaks in, and the Fraktion the
    # protocol names: both from the protocol's ``<redner>``.
    role: Optional[str] = None
    protocol_fraktion: Optional[str] = None
    # The chunk's party when the feed filed the speech under another one
    # (see ``speaker_parties``); the debate is rebuilt when it is set.
    reattributed_from: Optional[str] = None
    # Procedures the speech is linked to (see ingestion.procedures).
    vorgang_ids: list[str] = field(default_factory=list)
    # The Bundestag's media id, which openparliament.tv lists its speeches
    # by (see ``op_links``); None on DIP speeches.
    origin_media_id: Optional[str] = None


@dataclass
class AgendaItem:
    key: str
    label: str
    speeches: list[Speech]
    # ``(ep, session)``; None for speeches whose key carries no session.
    session: Optional[tuple[int, int]] = None
    # "top20" / "zp5"; empty for speeches outside any agenda item.
    slug: str = ""
    # True once the speeches are in the order of the protocol and placed on
    # its PDF pages (see ``protocol_pages.apply_protocols``). The corpus has no
    # order of its own: a scroll returns points by id, and op.tv speeches carry
    # no time of day.
    ordered: bool = False
    # See ``DebateFacts`` in ``models.py``; None until a protocol is read.
    drucksachen: Optional[list[str]] = None
    interjections: Optional[int] = None
    # The debate's page on openparliament.tv; None until looked up (see
    # ``op_links.apply_video_sources``).
    video_source_url: Optional[str] = None

    @property
    def video_url(self) -> Optional[str]:
        return next((s.video_uri for s in self.speeches if s.video_uri), None)


@dataclass
class SittingDay:
    day: date
    protocols: list[tuple[str, Optional[str]]]
    agenda_items: list[AgendaItem]


def parse_speech_key(key: Optional[str]) -> tuple[Optional[tuple[int, int]], str]:
    """``(ep, session)`` and the agenda slug from a speech_key."""
    if not key:
        return None, ""
    match = _SPEECH_KEY_RE.match(key)
    if not match:
        return None, ""
    return (int(match.group(1)), int(match.group(2))), match.group(3) or ""


def _strip_fragment(url: Optional[str]) -> Optional[str]:
    return url.split("#", 1)[0] if url else None


def _spoken_sentences(chunks: list[dict]) -> list[SpokenSentence]:
    """The timed sentences of every chunk, in order. A sentence a chunk
    boundary repeats is kept once."""
    found: dict[float, SpokenSentence] = {}
    for chunk in chunks:
        entries = (chunk.get("meta") or {}).get("sentence_map")
        for entry in entries if isinstance(entries, list) else []:
            if not isinstance(entry, dict):
                continue
            text = " ".join(str(entry.get("text") or "").split())
            ts_start = entry.get("ts_start")
            if text and isinstance(ts_start, (int, float)):
                found.setdefault(float(ts_start), SpokenSentence(text, float(ts_start)))
    return sorted(found.values(), key=lambda s: s.ts_start)


def _spoken_duration(chunks: list[dict]) -> Optional[float]:
    """Where the last aligned sentence ends in the speech's own video."""
    ends = [
        float(entry["ts_end"])
        for chunk in chunks
        for entry in (chunk.get("meta") or {}).get("sentence_map") or []
        if isinstance(entry, dict) and isinstance(entry.get("ts_end"), (int, float))
    ]
    return max(ends) if ends else None


def _speech_from_chunks(chunks: list[dict]) -> Optional[Speech]:
    chunks = sorted(chunks, key=lambda c: c.get("chunk_index") or 0)
    head = chunks[0]
    day = parse_day(head.get("publish_date"))
    if day is None:
        return None
    meta = head.get("meta") or {}
    session_key, agenda_slug = parse_speech_key(head.get("speech_key"))
    is_dip = head.get("source") == "dip"
    # DIP cites the protocol PDF at the speech's page. An op speech carries
    # its DIP twin's citation as ``transcript_pdf_url``, page and all.
    pdf_link = head.get("citation_url") if is_dip else meta.get("transcript_pdf_url")
    return Speech(
        source_item_id=str(head.get("source_item_id")),
        source=head.get("source"),
        day=day,
        speaker=str(meta.get("speaker_name") or ""),
        party_id=str(head.get("party_id") or "unbekannt"),
        text=" ".join(str(c.get("text") or "") for c in chunks).strip(),
        citation_title=head.get("citation_title"),
        citation_url=head.get("citation_url"),
        agenda_slug=agenda_slug,
        agenda_title=meta.get("agenda_item_title"),
        agenda_official=meta.get("agenda_item_official"),
        video_uri=meta.get("video_uri"),
        protocol_id=meta.get("protocol_id"),
        pdf_url=_strip_fragment(pdf_link),
        session_key=session_key,
        speech_key=head.get("speech_key"),
        protocol_page_url=pdf_link if "#page=" in str(pdf_link or "") else None,
        content_hashes=[str(c.get("content_hash") or "") for c in chunks],
        sentences=_spoken_sentences(chunks),
        mdb_id=str(meta["person_id"]) if is_dip and meta.get("person_id") else None,
        duration=_spoken_duration(chunks),
        vorgang_ids=list(head.get("vorgang_ids") or []),
        origin_media_id=(
            str(meta["origin_media_id"])
            if not is_dip and meta.get("origin_media_id")
            else None
        ),
    )


def assemble_speeches(payloads: list[dict]) -> list[Speech]:
    """Rejoin chunked speeches and drop DIP twins of openparliament.tv speeches."""
    by_item: "OrderedDict[str, list[dict]]" = OrderedDict()
    for payload in dedup_prefer_op(payloads):
        by_item.setdefault(str(payload.get("source_item_id")), []).append(payload)
    speeches = [_speech_from_chunks(chunks) for chunks in by_item.values()]
    return [s for s in speeches if s is not None and s.text]


def _agenda_label(slug: str, speeches: list[Speech]) -> str:
    title = next((s.agenda_title for s in speeches if s.agenda_title), None)
    if title:
        return title
    official = next((s.agenda_official for s in speeches if s.agenda_official), None)
    if official:
        return official
    return numbered_label(slug)


def numbered_label(slug: str) -> str:
    """The label of an item no source has titled; the protocol may still
    title it (``protocol_pages``)."""
    match = re.match(r"(top|zp)(\d+)$", slug)
    if match:
        kind = "Tagesordnungspunkt" if match.group(1) == "top" else "Zusatzpunkt"
        return f"{kind} {match.group(2)}"
    return "Sonstige Wortbeiträge"


def _agenda_sort_key(slug: str) -> tuple[int, int]:
    match = re.match(r"(top|zp)(\d+)$", slug)
    if not match:
        return (2, 0)
    return (0 if match.group(1) == "top" else 1, int(match.group(2)))


def _protocols(speeches: list[Speech]) -> list[tuple[str, Optional[str]]]:
    found: "OrderedDict[str, Optional[str]]" = OrderedDict()
    for s in speeches:
        protocol_id = s.protocol_id or (
            f"{s.session_key[0]}/{s.session_key[1]}" if s.session_key else None
        )
        if protocol_id is None:
            continue
        if found.get(protocol_id) is None:
            found[protocol_id] = s.pdf_url
    return list(found.items())


def session_days(speeches: list[Speech]) -> dict[tuple[int, int], date]:
    """The day each session sat: its earliest speech's date.

    op.tv dates every speech by its own start, so a sitting that runs past
    midnight would otherwise spill its last speeches into the next day. A
    sitting never starts after midnight, so its first speech has the date.
    """
    days: dict[tuple[int, int], date] = {}
    for speech in speeches:
        if speech.session_key is None:
            continue
        known = days.get(speech.session_key)
        if known is None or speech.day < known:
            days[speech.session_key] = speech.day
    return days


def group_sitting_days(speeches: list[Speech]) -> dict[date, SittingDay]:
    """Speeches by their session's day, then by agenda item in agenda order."""
    sessions = session_days(speeches)
    by_day: dict[date, list[Speech]] = {}
    for speech in speeches:
        day = (
            sessions.get(speech.session_key, speech.day)
            if speech.session_key
            else speech.day
        )
        by_day.setdefault(day, []).append(speech)

    days: dict[date, SittingDay] = {}
    for day, day_speeches in sorted(by_day.items()):
        by_slug: "OrderedDict[tuple[Optional[tuple[int, int]], str], list[Speech]]" = (
            OrderedDict()
        )
        for speech in day_speeches:
            by_slug.setdefault((speech.session_key, speech.agenda_slug), []).append(
                speech
            )
        items = [
            AgendaItem(
                key=f"{session[1] if session else 0}:{slug}",
                label=_agenda_label(slug, group),
                # Until the protocol orders them: a stable order, so a rerun
                # sees the same input.
                speeches=sorted(group, key=lambda s: s.source_item_id),
                session=session,
                slug=slug,
            )
            for (session, slug), group in sorted(
                by_slug.items(),
                key=lambda kv: (
                    kv[0][0][1] if kv[0][0] else 0,
                    _agenda_sort_key(kv[0][1]),
                ),
            )
        ]
        days[day] = SittingDay(
            day=day, protocols=_protocols(day_speeches), agenda_items=items
        )
    return days
