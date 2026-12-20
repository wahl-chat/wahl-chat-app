# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Build the parliament feed from the corpus and publish it.

Per parliament, the window ends on the latest day the corpus has data for (not
today — ingestion lags) and spans ``--days``. The source defines the items: one
per agenda item with speeches, one per poll. Each carries the hash of its own
inputs, so a rerun regenerates only the items whose sources changed; an
unchanged day costs no LLM call. The scheduled job runs weekly after the
speech and vote jobs, several times in a row: ``--time-budget`` stops it
starting new items before the job's time cap, and the next run picks up what
is still missing.

Each built day is published before the next one starts: translated, its
terms explained (in every language), indexed in the feed collection in
Qdrant, then written to Firestore ``feed_items`` and ``feed_editions``. Qdrant goes first, so a crash leaves at worst an indexed item
Firestore does not have yet; the next run rewrites both.

Usage (local):
    FIRESTORE_EMULATOR_HOST=localhost:8081 \
        uv run python -m ingestion.feed.bulk --days 14 --dry-run --out /tmp/feed.json
"""

from __future__ import annotations

# Load the env file before the imports below: COLLECTION_NAME and the
# embedding settings are read at import time. override=False keeps exported
# variables (make, CI, the job spec) in force; Cloud Run has no .env.
if __name__ == "__main__":
    from ingestion.env_file import load_env_file

    load_env_file()

import json
import logging
import os
import shutil
import sys
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional
from zoneinfo import ZoneInfo

import httpx
from qdrant_client import QdrantClient

from ingestion.connectors.abgeordnetenwatch.client import AWClient
from ingestion.feed.answers import needs_answers
from ingestion.feed.builder import (
    DayPlan,
    DebateUnit,
    FeedBuilder,
    VoteUnit,
    build_day,
    plan_days,
    speech_ids,
    with_speaker_facts,
)
from ingestion.feed.calendar import FRESH_FOR, build_calendar
from ingestion.feed.card_video import choose_card_video
from ingestion.feed.documents import PollDocuments, poll_documents
from ingestion.procedures.feed_links import ProcedureFacts, procedure_facts
from ingestion.feed.index import FEED_COLLECTION_NAME, IndexReport, index_items
from ingestion.feed.items import BuildNeed, assemble_edition, build_needed
from ingestion.feed.models import (
    FEED_FORMAT_VERSION,
    CardVideo,
    FeedEdition,
    FeedItem,
)
from ingestion.feed.parliaments import (
    FEED_PARLIAMENTS,
    PARLIAMENTS,
    Parliament,
    load_party_display,
)
from ingestion.feed.politicians import (
    RefreshReport,
    refresh_politicians,
    speaker_ids,
    speaker_names,
    speakers_without_id,
    translate_stored_politicians,
)
from ingestion.feed.posters import (
    PosterMaker,
    PosterReport,
    add_posters,
    poster_maker,
    writes_webp,
)
from ingestion.feed.subtitles.step import (
    SubtitleMaker,
    SubtitleReport,
    add_subtitles,
    no_speech_after,
    subtitles_maker,
)
from ingestion.feed.subtitles.transcribe import default_transcriber
from ingestion.feed.subtitles.translate import translate_sentences
from ingestion.feed.glossary import (
    GlossaryEntry,
    GlossaryReport,
    annotate_terms,
    needs_terms,
    needs_translated_terms,
    read_glossary,
    write_glossary,
)
from ingestion.feed.op_links import apply_video_sources
from ingestion.feed.protocol_pages import apply_protocols
from ingestion.feed.speaker_parties import PartyResolver
from ingestion.feed.reader import (
    SPEECH_SOURCE_TYPE,
    VOTE_SOURCE_TYPE,
    SittingDay,
    assemble_speeches,
    compute_window,
    group_sitting_days,
    latest_publish_date,
    scroll_payloads,
    window_filter,
)
from ingestion.feed.store import (
    carry_over_translations,
    read_calendar,
    read_edition_item_ids,
    read_items_since,
    vanished_item_ids,
    write_calendar,
    write_card_videos,
    write_feed,
)
from ingestion.feed.translate import (
    TranslationReport,
    needs_translation,
    translate_items,
)
from ingestion.firestore_guard import guard_firestore_target
from ingestion.setup_collection import COLLECTION_NAME, check_fingerprint

logger = logging.getLogger(__name__)

# Must match CacheTags.FEED in web/lib/cache-tags.ts.
FEED_CACHE_TAG = "feed"
_DEFAULT_SITE_URLS = {"prod": "https://wahl.chat", "dev": "https://dev.wahl.chat"}
# No new item starts once --time-budget is spent; calls already running get
# this long to finish before they are cut, leaving the rest of the job's cap
# for translation fallbacks and the writes.
_CALL_GRACE_S = 75


@dataclass
class ParliamentRun:
    parliament: Parliament
    window: Optional[tuple[date, date]]
    days_built: int = 0
    unchanged: int = 0
    items_built: int = 0
    # Built, but retried next run: a vote fallback, or a Fraktion without a
    # position that has attempts left.
    incomplete: int = 0
    # Debates whose protocol could not be read yet, so their order is unknown.
    deferred: int = 0
    out_of_time: bool = False
    # What a model call failed to generate (see ``FeedBuilder.record_failure``).
    failed: list[str] = field(default_factory=list)
    # The newest day's edition lists every debate it will: none waits for its
    # protocol, none failed and the time budget did not cut the day short. Its
    # Hot Topic is final then; before, a later run can crown another debate.
    newest_day_final: bool = False


@dataclass
class DayBuild:
    """One day ready to publish: its edition, every item the edition lists
    (``changed`` marks which need writing), and the ids to retract."""

    edition: FeedEdition
    items: list[FeedItem]
    changed: set[str]
    built: set[str]
    retracted_ids: list[str] = field(default_factory=list)


@dataclass
class Published:
    editions: list[FeedEdition] = field(default_factory=list)
    items: list[FeedItem] = field(default_factory=list)
    retracted: int = 0
    translation: TranslationReport = field(default_factory=TranslationReport)
    index: IndexReport = field(default_factory=IndexReport)
    translations_kept: int = 0
    glossary: GlossaryReport = field(default_factory=GlossaryReport)

    @property
    def wrote(self) -> bool:
        return bool(self.editions or self.items or self.retracted)

    def add(self, other: Published) -> None:
        self.editions.extend(other.editions)
        self.items.extend(other.items)
        self.retracted += other.retracted
        self.translation.translated += other.translation.translated
        self.translation.failed += other.translation.failed
        self.translation.dropped_stale += other.translation.dropped_stale
        self.index.upserted += other.index.upserted
        self.index.unchanged += other.index.unchanged
        self.index.deleted += other.index.deleted
        self.translations_kept += other.translations_kept
        self.glossary.add(other.glossary)


def parliament_window(
    qdrant: QdrantClient,
    parliament: Parliament,
    days: int,
    since: Optional[date] = None,
) -> Optional[tuple[date, date]]:
    """``days`` ending on the latest corpus day, or ``since`` up to it."""
    source_types = [VOTE_SOURCE_TYPE] + (
        [SPEECH_SOURCE_TYPE] if parliament.has_speeches else []
    )
    latest = latest_publish_date(
        qdrant, COLLECTION_NAME, source_types, parliament.region
    )
    if latest is None:
        logger.warning("No corpus data for %s (%s)", parliament.id, parliament.region)
        return None
    if since is not None:
        return since, max(since, latest)
    return compute_window(latest, days)


@dataclass
class WindowSources:
    window: tuple[date, date]
    votes: list[dict]
    sitting_days: dict[date, SittingDay]


def load_sources(
    qdrant: QdrantClient,
    parliament: Parliament,
    days: int,
    *,
    since: Optional[date] = None,
) -> Optional[WindowSources]:
    """The window's vote payloads and sitting days, or None without corpus data.

    Sitting days come with the Bundestag's protocol applied (see
    ``protocol_pages``): speeches in order, twins from the other source
    dropped. Only that state is ever built or hashed.
    """
    window = parliament_window(qdrant, parliament, days, since)
    if window is None:
        return None
    start, end = window
    votes = scroll_payloads(
        qdrant,
        COLLECTION_NAME,
        window_filter(VOTE_SOURCE_TYPE, parliament.region, start, end),
    )
    sitting_days: dict[date, SittingDay] = {}
    if parliament.has_speeches:
        # A day earlier, so a sitting that began the day before the window
        # and ran past midnight is still dated by its first speech.
        speech_payloads = scroll_payloads(
            qdrant,
            COLLECTION_NAME,
            window_filter(
                SPEECH_SOURCE_TYPE,
                parliament.region,
                start - timedelta(days=1),
                end,
            ),
        )
        sitting_days = {
            day: sitting
            for day, sitting in group_sitting_days(
                assemble_speeches(speech_payloads)
            ).items()
            if day >= start
        }
        resolve_party = PartyResolver()
        for sitting in sitting_days.values():
            ordered = apply_protocols(sitting, resolve_party=resolve_party)
            logger.info(
                "%s: %d of %d agenda items in protocol order",
                sitting.day,
                ordered,
                len(sitting.agenda_items),
            )
            linked = apply_video_sources(sitting)
            logger.info(
                "%s: %d of %d agenda items linked to openparliament.tv",
                sitting.day,
                linked,
                len(sitting.agenda_items),
            )
    return WindowSources(window, votes, sitting_days)


def _replaces(built: FeedItem, stored: Optional[FeedItem]) -> bool:
    """A vote whose texts fell back to its title does not replace a stored
    version the model wrote; its hash still differs, so the next run tries
    again. A vote never published before is shown with the fallback."""
    return (
        built.input_hash is not None
        or stored is None
        or stored.status != "published"
        or stored.input_hash is None
    )


def attach_source_facts(
    items: list[FeedItem],
    plan: DayPlan,
    lookup_poll: Optional[PollDocuments],
    procedures: Optional[ProcedureFacts] = None,
) -> tuple[list[FeedItem], set[str]]:
    """Give each item the facts read from its source: a debate its
    Drucksachen, interjections, speech ids, who its speakers are and its page
    on openparliament.tv, a vote
    its Drucksachen. Returns the items
    and the ids that changed. Facts from the source, not the model: a stored
    item gets them without being rebuilt, and its texts and translation stay
    as they are. A debate follows this run's protocol, corrections included;
    a vote is looked up until a lookup answers. Procedures follow the
    Drucksachen (or the vote's own link) on every run, so a moved procedure
    shows its new stage.
    """
    units = {u.item_id: u for u in plan.debates}
    out: list[FeedItem] = []
    changed: set[str] = set()
    for item in items:
        if item.debate is not None and item.id in units:
            unit = units[item.id]
            agenda = unit.agenda
            # Speech ids only for the speeches the stored texts were built from.
            current = item.input_hash in (unit.input_hash, unit.legacy_input_hash)
            update: dict[str, Any] = {
                field: found
                for field, found in (
                    ("drucksachen", agenda.drucksachen),
                    ("interjections", agenda.interjections),
                    ("speech_ids", speech_ids(agenda) if current else None),
                    ("video_source_url", agenda.video_source_url),
                )
                if found is not None and found != getattr(item.debate, field)
            }
            parties = with_speaker_facts(item.debate.parties, agenda.speeches)
            if parties is not None:
                update["parties"] = parties
            if update:
                debate = item.debate.model_copy(update=update)
                item_update: dict[str, Any] = {"debate": debate}
                if "speech_ids" in update:
                    item_update["format_version"] = FEED_FORMAT_VERSION
                item = item.model_copy(update=item_update)
                changed.add(item.id)
        elif (
            item.vote is not None
            and item.vote.drucksachen is None
            and lookup_poll is not None
        ):
            found = lookup_poll(item.vote.poll_id)
            if found is not None:
                vote = item.vote.model_copy(update={"drucksachen": found})
                item = item.model_copy(update={"vote": vote})
                changed.add(item.id)
        if procedures is not None:
            speeches = units[item.id].agenda.speeches if item.id in units else []
            speech_links = [s.vorgang_ids for s in speeches]
            ids, summaries = procedures(item, speech_links)
            if ids != item.procedure_ids or summaries != item.procedures:
                item = item.model_copy(
                    update={"procedure_ids": ids, "procedures": summaries}
                )
                changed.add(item.id)
        out.append(item)
    return out, changed


def attach_card_videos(
    items: list[FeedItem], stored: dict[str, FeedItem]
) -> tuple[list[FeedItem], set[str]]:
    """Give each debate the video its card plays. Like ``attach_source_facts``,
    a stored item gets it without being rebuilt. The poster is cut after the
    run has published (``refresh_posters``); a stored one is kept while it
    still shows the same video at the same second, since any other still would
    not be the frame playback starts on. Subtitles belong to the video alone:
    they stay when only the start moves, and go with the old speech.

    The stored item's card video is the reference, not the item's own: an item
    rebuilt this run arrives without one, and would otherwise lose the poster
    and subtitles made for the very same video.
    """
    out: list[FeedItem] = []
    changed: set[str] = set()
    for item in items:
        if item.debate is not None:
            current = item.debate.card_video
            previous = stored.get(item.id)
            kept = (
                previous.debate.card_video
                if previous is not None and previous.debate is not None
                else None
            ) or current
            chosen = choose_card_video(item.debate)
            if (
                chosen is not None
                and kept is not None
                and (kept.video_url, kept.start) == (chosen.video_url, chosen.start)
            ):
                chosen = chosen.model_copy(update={"poster_url": kept.poster_url})
            if (
                chosen is not None
                and kept is not None
                and kept.video_url == chosen.video_url
            ):
                chosen = chosen.model_copy(update={"subtitles": kept.subtitles})
            if chosen != current:
                debate = item.debate.model_copy(update={"card_video": chosen})
                item = item.model_copy(
                    update={"debate": debate, "format_version": FEED_FORMAT_VERSION}
                )
                changed.add(item.id)
        out.append(item)
    return out, changed


def plan_day(
    builder: FeedBuilder,
    parliament: Parliament,
    plan: DayPlan,
    display: dict[str, Any],
    *,
    stored: dict[str, FeedItem],
    stored_edition_ids: Optional[list[str]],
    force: bool,
    run: ParliamentRun,
    out_of_time: Callable[[], bool],
    now: datetime,
    lookup_poll: Optional[PollDocuments] = None,
    procedures: Optional[ProcedureFacts] = None,
) -> Optional[DayBuild]:
    """Generate what changed in one day and assemble its edition; None when
    the day is unchanged and fully translated."""
    units: list[DebateUnit | VoteUnit] = [*plan.debates, *plan.votes]
    hashes = {u.item_id: u.input_hash for u in units}
    need: dict[str, Optional[BuildNeed]] = {
        u.item_id: "full"
        if force
        else build_needed(stored.get(u.item_id), u.input_hash, u.legacy_input_hash)
        for u in units
    }
    debates = [u for u in plan.debates if need[u.item_id] == "full"]
    top_ups = [
        (u, stored[u.item_id]) for u in plan.debates if need[u.item_id] == "positions"
    ]
    votes = [u for u in plan.votes if need[u.item_id] == "full"]
    # Stored items that only lack answers; a debate needs its speeches for
    # them, which only an ordered unit holds.
    answerable = [u.item_id for u in plan.debates if u.buildable]
    answerable += [u.item_id for u in plan.votes]
    answer_only = [
        stored[i] for i in answerable if need[i] is None and needs_answers(stored[i])
    ]
    run.deferred += sum(1 for u in debates if not u.buildable)
    built_items = (
        build_day(
            builder,
            parliament,
            plan,
            debates,
            votes,
            display,
            now=now,
            out_of_time=out_of_time,
            top_ups=top_ups,
            answer_only=answer_only,
        )
        if any(u.buildable for u in [*debates, *(u for u, _ in top_ups)])
        or votes
        or answer_only
        else []
    )
    answer_ids = {i.id for i in answer_only}
    # Stored items with new answers: written, not rebuilt or re-indexed.
    answered = {
        i.id: i for i in built_items if i.id in answer_ids and i is not stored[i.id]
    }
    built_items = [i for i in built_items if i.id not in answer_ids]
    # Counted before the early return: a vote kept back below leaves the day
    # unchanged, and is still retried next run.
    run.incomplete += sum(1 for i in built_items if build_needed(i, hashes[i.id]))
    built = {i.id: i for i in built_items if _replaces(i, stored.get(i.id))}

    listed: list[FeedItem] = []
    for item_id in plan.item_ids:
        # A unit that could not be rebuilt keeps its stored version; one never
        # built yet stays out until a run builds it.
        item = built.get(item_id) or answered.get(item_id) or stored.get(item_id)
        if item is not None and item.status == "published":
            listed.append(item)
    listed, documented = attach_source_facts(listed, plan, lookup_poll, procedures)
    listed, filmed = attach_card_videos(listed, stored)
    edition, ranked = assemble_edition(
        parliament, plan.edition_id, plan.day, plan.protocols, listed, now
    )
    retracted = vanished_item_ids(stored_edition_ids or [], edition.item_ids)
    changed = (
        documented
        | filmed
        | set(answered)
        | {
            i.id
            for i in ranked
            if i.id in built or stored.get(i.id) is None or stored[i.id].rank != i.rank
        }
    )
    untranslated = any(
        needs_translation(i, "en") or needs_terms(i) or needs_translated_terms(i, "en")
        for i in ranked
    )
    if (
        not changed
        and not retracted
        and stored_edition_ids == edition.item_ids
        and not untranslated
    ):
        return None
    run.items_built += len(built)
    return DayBuild(
        edition=edition,
        items=ranked,
        changed=changed,
        built=set(built),
        retracted_ids=retracted,
    )


def build_for_parliament(
    qdrant: QdrantClient,
    parliament: Parliament,
    builder: FeedBuilder,
    *,
    days: int,
    env: str,
    db: Any,
    force: bool,
    publish_day: Callable[[DayBuild, dict[str, FeedItem]], None],
    since: Optional[date] = None,
    out_of_time: Callable[[], bool] = lambda: False,
    now: Optional[datetime] = None,
    lookup_poll: Optional[PollDocuments] = None,
    procedures: Optional[ProcedureFacts] = None,
) -> ParliamentRun:
    """Build the window's days newest first, publishing each one as it is built.

    Stops between items once ``out_of_time()`` says so; whatever is published
    is stored, so the next run skips it.
    """
    sources = load_sources(qdrant, parliament, days, since=since)
    if sources is None:
        return ParliamentRun(parliament, None)
    run = ParliamentRun(parliament, sources.window)
    plans = plan_days(parliament, sources.votes, sources.sitting_days)
    stored = (
        {i.id: i for i in read_items_since(db, parliament.id, sources.window[0])}
        if db is not None
        else {}
    )
    stored_editions = (
        read_edition_item_ids(db, [p.edition_id for p in plans]) if db else {}
    )
    display = load_party_display(parliament, env)
    for index, plan in enumerate(plans):
        if out_of_time():
            run.out_of_time = True
            break
        deferred, failed = run.deferred, len(builder.failed)
        day = plan_day(
            builder,
            parliament,
            plan,
            display,
            stored=stored,
            stored_edition_ids=stored_editions.get(plan.edition_id),
            force=force,
            run=run,
            out_of_time=out_of_time,
            now=now or datetime.now(timezone.utc),
            lookup_poll=lookup_poll,
            procedures=procedures if parliament.id == "bundestag" else None,
        )
        if index == 0:
            # A debate deferred, failed or left for lack of time is not
            # listed yet; positions still pending do not change the ranking.
            run.newest_day_final = (
                run.deferred == deferred
                and len(builder.failed) == failed
                and not out_of_time()
            )
        if day is None:
            run.unchanged += 1
            continue
        run.days_built += 1
        publish_day(day, stored)
    if out_of_time():
        run.out_of_time = True
    return run


def publish(
    day: DayBuild,
    stored: dict[str, FeedItem],
    *,
    db: Any,
    builder: FeedBuilder,
    qdrant: Optional[QdrantClient],
    embed: Any,
    translate: bool,
    glossary: Optional[dict[str, GlossaryEntry]] = None,
) -> Published:
    """Translate, index and store one built day, and explain its terms.

    ``db=None`` is a dry run: nothing is written. ``qdrant=None`` skips the
    index.
    """
    out = Published(editions=[day.edition], retracted=len(day.retracted_ids))
    built = [i for i in day.items if i.id in day.built]
    out.translations_kept = carry_over_translations(built, stored)
    to_write = {i.id for i in day.items if i.id in day.changed}
    if translate:
        pending = [i for i in day.items if needs_translation(i, "en")]
        out.translation = translate_items(pending, builder)
        to_write |= {i.id for i in pending}
    if glossary is not None:
        annotated, entries, out.glossary = annotate_terms(day.items, builder, glossary)
        to_write |= {i.id for i in annotated}
        # Before the items, so an item never refers to an entry not there yet.
        if db is not None and entries:
            write_glossary(db, entries)
    out.items = [i for i in day.items if i.id in to_write]
    if qdrant is not None:
        out.index = index_items(qdrant, embed, built, retracted_ids=day.retracted_ids)
    if db is not None:
        write_feed(db, [day.edition], out.items, day.retracted_ids)
    return out


@dataclass
class BackfillReport:
    translation: TranslationReport = field(default_factory=TranslationReport)
    glossary: GlossaryReport = field(default_factory=GlossaryReport)
    politicians: list[str] = field(default_factory=list)


def backfill_translations(
    db: Any,
    qdrant: QdrantClient,
    builder: FeedBuilder,
    parliaments: list[Parliament],
    days: int,
    *,
    out_of_time: Callable[[], bool] = lambda: False,
) -> BackfillReport:
    """Bring every stored text in the window up to what a run writes in each
    language: item translations (speakers' offices included), the glossary
    and its translations, the terms of each translation, and the records of
    the window's Bundestag speakers."""
    total = BackfillReport()
    glossary = read_glossary(db)
    for parliament in parliaments:
        window = parliament_window(qdrant, parliament, days)
        if window is None:
            continue
        items = read_items_since(db, parliament.id, window[0])
        report = translate_items(items, builder)
        total.translation.translated += report.translated
        total.translation.failed += report.failed
        total.translation.dropped_stale += report.dropped_stale
        changed = report.translated or report.dropped_stale
        annotated, entries, terms = annotate_terms(
            [i for i in items if i.status == "published"], builder, glossary
        )
        total.glossary.add(terms)
        # Before the items, so an item never refers to an entry not there yet.
        if entries:
            write_glossary(db, entries)
        if changed or annotated:
            write_feed(db, [], items)
        if parliament.id == "bundestag":
            total.politicians += translate_stored_politicians(
                db, speaker_ids(items), builder, out_of_time=out_of_time
            )
    return total


def backfill_speech_ids(
    db: Any, qdrant: QdrantClient, parliaments: list[Parliament], days: int
) -> int:
    """Give the stored items in the window the facts ``attach_source_facts``
    reads from their source, speech ids among them; no LLM call. Returns how
    many items it wrote."""
    written = 0
    for parliament in parliaments:
        sources = load_sources(qdrant, parliament, days)
        if sources is None:
            continue
        stored = {
            i.id: i for i in read_items_since(db, parliament.id, sources.window[0])
        }
        for plan in plan_days(parliament, sources.votes, sources.sitting_days):
            listed = [stored[i] for i in plan.item_ids if i in stored]
            items, changed = attach_source_facts(listed, plan, None)
            if changed:
                write_feed(db, [], [i for i in items if i.id in changed])
                written += len(changed)
    return written


def _firestore_client() -> Any:
    """The Firestore the feed goes to. Call only after the target guard.

    Against the emulator this is an anonymous client for the project the web
    reads (``GOOGLE_CLOUD_PROJECT``, default ``demo-wahl-chat`` like the
    Makefile's EMULATOR_PROJECT). The shared client would instead take the
    project from whichever admin-SDK key file sits in the working directory,
    and the emulator keeps every project apart, so the page would read an empty
    collection.
    """
    if os.getenv("FIRESTORE_EMULATOR_HOST"):
        from google.auth.credentials import AnonymousCredentials  # noqa: PLC0415
        from google.cloud import firestore  # noqa: PLC0415

        return firestore.Client(
            project=os.getenv("GOOGLE_CLOUD_PROJECT") or "demo-wahl-chat",
            credentials=AnonymousCredentials(),
        )
    from ingestion.firestore_client import firestore_client  # noqa: PLC0415

    return firestore_client()


def _web_target(env: str, secret_name: str) -> Optional[tuple[str, dict[str, str]]]:
    """The web deployment's base URL and the headers a job route accepts with
    the secret ``secret_name``, or None when this run has no such secret or
    does not know the deployment.

    A deployment behind Vercel's Deployment Protection (dev) turns a POST
    away before it reaches the route; ``VERCEL_AUTOMATION_BYPASS_SECRET`` is
    Vercel's token for letting automation through.
    """
    secret = os.getenv(secret_name)
    base = (
        os.getenv("REVALIDATE_URL")
        or os.getenv("SITE_URL")
        or _DEFAULT_SITE_URLS.get(env)
    )
    if not secret or not base:
        return None
    headers = {"Authorization": f"Bearer {secret}"}
    bypass = os.getenv("VERCEL_AUTOMATION_BYPASS_SECRET")
    if bypass:
        headers["x-vercel-protection-bypass"] = bypass
    return base.rstrip("/"), headers


def post_revalidate(env: str) -> None:
    """Bust the web's feed cache tag, so what a run wrote shows at once."""
    target = _web_target(env, "REVALIDATE_SECRET")
    if target is None:
        logger.warning(
            "Skipping cache revalidation: set REVALIDATE_SECRET (and SITE_URL "
            "outside dev/prod). The web cache refreshes within 24h on its own."
        )
        return
    base, headers = target
    response = httpx.post(
        f"{base}/api/revalidate",
        json={"tags": [FEED_CACHE_TAG]},
        headers=headers,
        timeout=30,
    )
    response.raise_for_status()
    print(f"revalidated {FEED_CACHE_TAG} on {base}")


def post_hot_topic_push(env: str) -> None:
    """Ask the web to push the newest sitting day's Hot Topic to subscribers.

    The route sends each sitting day once, so every run that published may
    ask. A failure is logged and never fails the job: the feed is published
    either way, and a missed push is not worth a red run. The route takes
    ``PUSH_SECRET``, not the cache-bust secret developers seed with.
    """
    target = _web_target(env, "PUSH_SECRET")
    if target is None:
        logger.info("Skipping the Hot Topic push: PUSH_SECRET is not set.")
        return
    base, headers = target
    try:
        response = httpx.post(
            f"{base}/api/push/hot-topic", headers=headers, timeout=120
        )
        response.raise_for_status()
        print(f"hot topic push: {response.json()}")
    except (httpx.HTTPError, ValueError) as error:
        logger.warning("Hot Topic push failed: %s", error)


def refresh_calendar(db: Any, now: Optional[datetime] = None) -> None:
    """Store the Bundestag's sitting weeks, or print them on a dry run; a
    copy checked within ``FRESH_FOR`` is left as it is.

    Never fails the run: when bundestag.de does not answer, the stored copy
    stays, and the web picks what is next by date, so it keeps working.
    """
    now = now or datetime.now(timezone.utc)
    today = now.astimezone(ZoneInfo("Europe/Berlin")).date()
    try:
        stored = read_calendar(db, "bundestag") if db is not None else None
        if stored is not None and now - stored.checked_at < FRESH_FOR:
            print(f"calendar: checked at {stored.checked_at}, not refreshed")
            return
        calendar = build_calendar(today, stored=stored)
    except Exception as exc:  # noqa: BLE001 — a stale calendar beats no feed
        logger.warning("Sitting calendar not refreshed: %s", exc)
        return
    if db is None:
        print(calendar.model_dump_json(indent=2))
        return
    write_calendar(db, calendar)
    upcoming = next((w for w in calendar.weeks if w.end >= today), None)
    print(
        f"calendar: {len(calendar.weeks)} sitting week(s) since {calendar.since}"
        + (f", next {upcoming.start}..{upcoming.end}" if upcoming else "")
    )


def refresh_speakers(
    db: Any,
    since: date,
    out_of_time: Callable[[], bool] = lambda: False,
    builder: Optional[FeedBuilder] = None,
) -> RefreshReport:
    """Store the record of everyone who spoke in the Bundestag debates stored
    since ``since`` (see ``politicians``), translated with ``builder``.

    Never fails the run: a speaker whose profile could not be read is tried
    again next run, and the web shows the speech instead until then.
    """
    try:
        items = read_items_since(db, "bundestag", since)
        report = refresh_politicians(
            db,
            speaker_ids(items),
            out_of_time=out_of_time,
            names=speaker_names(items),
            builder=builder,
        )
    except Exception as exc:  # noqa: BLE001 — the feed stands without them
        logger.warning("Politicians not refreshed: %s", exc)
        return RefreshReport()
    print(
        f"politicians: {len(report.written)} written, "
        f"{len(report.not_members)} not in the Stammdaten, "
        f"{len(report.failed)} failed, "
        f"{speakers_without_id(items)} speaker(s) without an ID"
        + ("  stopped: time budget spent" if report.out_of_time else "")
    )
    return report


def refresh_posters(
    db: Any,
    windows: Sequence[tuple[str, date]],
    make_poster: Optional[PosterMaker],
    out_of_time: Callable[[], bool] = lambda: False,
) -> PosterReport:
    """Cut the posters the debates stored in ``windows`` (parliament, first
    day) do not have yet (see ``posters``).

    Never fails the run: until its poster is there, a card shows a dark frame
    and still plays.
    """
    if make_poster is None:
        return PosterReport()
    report = PosterReport()
    try:
        for parliament_id, since in windows:
            found = add_posters(
                read_items_since(db, parliament_id, since), make_poster, out_of_time
            )
            write_card_videos(db, found.written)
            report.written.update(found.written)
            report.failed += found.failed
            report.out_of_time |= found.out_of_time
            report.gave_up |= found.gave_up
    except Exception as exc:  # noqa: BLE001 — the feed stands without them
        logger.warning("Posters not cut: %s", exc)
    print(
        f"posters: {len(report.written)} written, {len(report.failed)} failed"
        + ("  stopped: time budget spent" if report.out_of_time else "")
        + ("  stopped: video host failing" if report.gave_up else "")
    )
    return report


def refresh_subtitles(
    db: Any,
    windows: Sequence[tuple[str, date]],
    make: Optional[SubtitleMaker],
    out_of_time: Callable[[], bool] = lambda: False,
    *,
    force: bool = False,
) -> SubtitleReport:
    """Make the subtitles the debate cards stored in ``windows`` (parliament,
    first day) do not have yet (see ``subtitles.step``).

    Never fails the run: until its subtitles are there, a card plays without.
    Each card is written as soon as it is made, so a task stopped at its cap
    keeps every card before the one in hand.
    """
    if make is None:
        return SubtitleReport()
    report = SubtitleReport()

    def store(item_id: str, card_video: CardVideo) -> None:
        write_card_videos(db, {item_id: card_video})

    try:
        for parliament_id, since in windows:
            found = add_subtitles(
                read_items_since(db, parliament_id, since),
                make,
                out_of_time,
                force=force,
                store=store,
            )
            report.written.update(found.written)
            report.attempted.update(found.attempted)
            report.failed += found.failed
            report.out_of_time |= found.out_of_time
            report.gave_up |= found.gave_up
            if found.out_of_time or found.gave_up:
                break
    except Exception as exc:  # noqa: BLE001 — the feed stands without them
        logger.warning("Subtitles not made: %s", exc)
    logger.info(
        "subtitles: %d written, %d failed%s%s",
        len(report.written),
        len(report.failed),
        "  stopped: time budget spent" if report.out_of_time else "",
        "  stopped: a host failing" if report.gave_up else "",
    )
    return report


def _summary_line(run: ParliamentRun, published: Published) -> str:
    window = f"{run.window[0]}..{run.window[1]}" if run.window else "no data"
    t = published.translation
    return (
        f"{run.parliament.id:>10}  window={window}  days_built={run.days_built} "
        f"unchanged={run.unchanged} items_built={run.items_built} "
        f"items_written={len(published.items)} retracted={published.retracted} "
        f"incomplete={run.incomplete} deferred={run.deferred} "
        f"failed={len(run.failed)} "
        f"translated={t.translated} translation_failed={t.failed} "
        f"translations_kept={published.translations_kept} "
        f"indexed={published.index.upserted} "
        f"terms_annotated={published.glossary.items_annotated} "
        f"terms_defined={published.glossary.defined} "
        f"terms_rejected={published.glossary.rejected} "
        f"term_forms_rejected={published.glossary.forms_rejected} "
        f"terms_translated={published.glossary.entries_translated} "
        f"term_translations_failed={published.glossary.entries_translation_failed} "
        f"translated_terms_mapped={published.glossary.items_mapped} "
        f"translated_terms_failed={published.glossary.items_map_failed}"
        + ("  stopped: time budget spent" if run.out_of_time else "")
    )


def build_and_publish(
    qdrant: QdrantClient,
    db: Any,
    builder: FeedBuilder,
    parliaments: list[Parliament],
    *,
    days: int,
    env: str,
    since: Optional[date] = None,
    force: bool = False,
    translate: bool = True,
    index: bool = True,
    out_of_time: Callable[[], bool] = lambda: False,
) -> list[tuple[ParliamentRun, Published]]:
    """Every parliament's window, day by day; prints one summary line each.

    ``db=None`` is a dry run (nothing read back or written).
    """
    index_to = qdrant if index and db is not None else None
    embed = _embeddings() if index_to is not None else None
    lookup_poll = poll_documents(AWClient())
    procedures = (
        procedure_facts(db, qdrant, COLLECTION_NAME) if db is not None else None
    )
    glossary = read_glossary(db)
    runs: list[tuple[ParliamentRun, Published]] = []
    for parliament in parliaments:
        if out_of_time():
            print(f"{parliament.id:>10}  skipped: time budget spent")
            continue
        published = Published()

        def publish_day(
            day: DayBuild, stored: dict[str, FeedItem], into: Published = published
        ) -> None:
            into.add(
                publish(
                    day,
                    stored,
                    db=db,
                    builder=builder,
                    qdrant=index_to,
                    embed=embed,
                    translate=translate,
                    glossary=glossary,
                )
            )

        failed_before = len(builder.failed)
        run = build_for_parliament(
            qdrant,
            parliament,
            builder,
            days=days,
            env=env,
            db=db,
            since=since,
            force=force,
            publish_day=publish_day,
            out_of_time=out_of_time,
            lookup_poll=lookup_poll,
            procedures=procedures,
        )
        run.failed = builder.failed[failed_before:]
        runs.append((run, published))
        print(_summary_line(run, published))
    return runs


def card_posters(env: str, *, skip: bool = False) -> Optional[PosterMaker]:
    """The poster maker for a run that writes ``env``. None against the
    emulator: there is no Storage emulator, and a local run must not write
    into a deployed bucket. ``--allow-remote`` has dropped the emulator host
    by the time this is asked. None too without an ffmpeg that writes WebP,
    such as Homebrew's: a run that has one cuts the posters."""
    if skip or os.getenv("FIRESTORE_EMULATOR_HOST"):
        return None
    if not writes_webp():
        logger.warning("ffmpeg cannot write WebP; debate cards get no poster this run")
        return None
    return poster_maker(env)


def card_subtitles(
    env: str,
    builder: FeedBuilder,
    *,
    skip: bool = False,
    grace_end: Optional[float] = None,
) -> Optional[SubtitleMaker]:
    """The subtitle maker for a run that writes ``env``, translating on
    ``builder``'s event loop and listening no later than ``grace_end`` (a
    ``time.monotonic()`` reading). None against the emulator (no Storage
    emulator, and a local run must not write into a deployed bucket), and None
    without ffmpeg or a speech recogniser: no shift can be measured without
    them. Never raises: a bucket that cannot be opened skips the step."""
    if skip or os.getenv("FIRESTORE_EMULATOR_HOST"):
        return None
    if shutil.which("ffmpeg") is None:
        logger.warning("No ffmpeg; debate cards get no subtitles this run")
        return None
    transcribe = default_transcriber()
    if transcribe is None:
        logger.warning("No speech recogniser; debate cards get no subtitles this run")
        return None

    def translate(sentences: list[str]) -> Optional[list[str]]:
        return builder.run(builder.bounded(translate_sentences(sentences)))

    try:
        return subtitles_maker(
            env, transcribe=transcribe, translate=translate, deadline=grace_end
        )
    except Exception as exc:  # noqa: BLE001 — the feed stands without them
        logger.warning("No subtitles this run: %s", exc)
        return None


def _embeddings() -> Any:
    from wahlchat_common.embeddings import get_embeddings  # noqa: PLC0415

    return get_embeddings(task_type="RETRIEVAL_DOCUMENT")


def main(argv: Optional[list[str]] = None) -> int:
    import argparse

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

    parser = argparse.ArgumentParser(
        description="Build and publish the parliament feed."
    )
    parser.add_argument(
        "--days", type=int, default=14, help="Window length in days (default: 14)"
    )
    parser.add_argument(
        "--parliament",
        action="append",
        choices=sorted(PARLIAMENTS),
        help="Limit to one parliament (repeatable; default: those in the feed)",
    )
    parser.add_argument(
        "--force", action="store_true", help="Rebuild unchanged days too"
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Build (incl. LLM calls) but write neither Firestore nor Qdrant; combine with --out",
    )
    parser.add_argument(
        "--out",
        type=Path,
        help="Also write the editions and items as JSON to this file",
    )
    parser.add_argument(
        "--skip-translate", action="store_true", help="Publish German only"
    )
    parser.add_argument(
        "--skip-index",
        action="store_true",
        help=f"Do not write the semantic index ({FEED_COLLECTION_NAME})",
    )
    parser.add_argument(
        "--translate-backfill",
        action="store_true",
        help=(
            "Only bring stored texts in the window up to date in every language: "
            "item translations, glossary entries, the terms of each translation "
            "and the speakers' records"
        ),
    )
    parser.add_argument(
        "--backfill-speech-ids",
        action="store_true",
        help="Only give stored debates in the window their speech ids (no LLM calls)",
    )
    parser.add_argument(
        "--allow-remote",
        action="store_true",
        help="Permit writes to non-emulator Firestore when ENV != prod",
    )
    parser.add_argument(
        "--time-budget",
        type=float,
        default=None,
        metavar="SECONDS",
        help="Wall-clock budget; no new item starts once it is spent",
    )
    parser.add_argument(
        "--revalidate",
        action="store_true",
        help="Bust the web cache tag afterwards (needs REVALIDATE_SECRET)",
    )
    parser.add_argument(
        "--skip-posters",
        action="store_true",
        help="Do not cut or upload debate card posters (needs ffmpeg otherwise)",
    )
    parser.add_argument(
        "--skip-subtitles",
        action="store_true",
        help=(
            "Do not make debate card subtitles (needs ffmpeg and a speech "
            "recogniser otherwise)"
        ),
    )
    parser.add_argument(
        "--force-subtitles",
        action="store_true",
        help="Make the subtitles of every debate card in the window again",
    )
    args = parser.parse_args(argv)

    started = time.monotonic()

    def out_of_time() -> bool:
        return (
            args.time_budget is not None
            and time.monotonic() - started >= args.time_budget
        )

    env = os.getenv("ENV", "dev")
    parliaments = [PARLIAMENTS[p] for p in (args.parliament or FEED_PARLIAMENTS)]

    db = None
    if not args.dry_run:
        guard_firestore_target("the feed builder", allow_remote=args.allow_remote)
        db = _firestore_client()

    qdrant = QdrantClient(
        url=os.getenv("QDRANT_URL", "http://localhost:6333"),
        api_key=os.getenv("QDRANT_API_KEY") or None,
    )
    check_fingerprint(qdrant, COLLECTION_NAME)

    builder = FeedBuilder(
        deadline=started + args.time_budget + _CALL_GRACE_S
        if args.time_budget is not None
        else None
    )
    try:
        if args.backfill_speech_ids:
            if db is None:
                print(
                    "--backfill-speech-ids needs Firestore; drop --dry-run.",
                    file=sys.stderr,
                )
                return 2
            written = backfill_speech_ids(db, qdrant, parliaments, args.days)
            print(f"items_written={written}")
            return 0
        if args.translate_backfill:
            if db is None:
                print(
                    "--translate-backfill needs Firestore; drop --dry-run.",
                    file=sys.stderr,
                )
                return 2
            report = backfill_translations(
                db, qdrant, builder, parliaments, args.days, out_of_time=out_of_time
            )
            t, g = report.translation, report.glossary
            print(
                f"translated={t.translated} failed={t.failed} "
                f"dropped_stale={t.dropped_stale} "
                f"terms_translated={g.entries_translated} "
                f"term_translations_failed={g.entries_translation_failed} "
                f"translated_terms_mapped={g.items_mapped} "
                f"translated_terms_failed={g.items_map_failed} "
                f"politicians_translated={len(report.politicians)}"
            )
            return 0

        runs = build_and_publish(
            qdrant,
            db,
            builder,
            parliaments,
            days=args.days,
            env=env,
            force=args.force,
            translate=not args.skip_translate,
            index=not (args.dry_run or args.skip_index),
            out_of_time=out_of_time,
        )

        in_bundestag = "bundestag" in {p.id for p in parliaments}
        if in_bundestag:
            refresh_calendar(db)

        if args.out:
            args.out.write_text(
                json.dumps(
                    {
                        "editions": [
                            e.model_dump(mode="json")
                            for _, p in runs
                            for e in p.editions
                        ],
                        "items": [
                            i.model_dump(mode="json") for _, p in runs for i in p.items
                        ],
                    },
                    ensure_ascii=False,
                    indent=2,
                )
                + "\n",
                encoding="utf-8",
            )
            print(f"wrote {args.out}")

        # Only a run that wrote something has anything to show; the later runs of
        # a morning usually find every day unchanged.
        wrote = any(p.wrote for _, p in runs)
        if db is not None and args.revalidate and wrote:
            post_revalidate(env)

        # After the feed's own cache bust, so neither a slow video host nor a slow
        # bundestag.de holds back what this run published. Posters are cut and
        # profiles fetched one by one; they get what is left of the grace the
        # model calls had, never the whole job's cap.
        def out_of_grace() -> bool:
            return (
                args.time_budget is not None
                and time.monotonic() - started >= args.time_budget + _CALL_GRACE_S
            )

        wrote_late = False
        if db is not None:
            windows = [
                (run.parliament.id, run.window[0])
                for run, _ in runs
                if run.window is not None
            ]
            posters = refresh_posters(
                db, windows, card_posters(env, skip=args.skip_posters), out_of_grace
            )
            wrote_late = bool(posters.written)
        window = next(
            (run.window for run, _ in runs if run.parliament.id == "bundestag"), None
        )
        if db is not None and in_bundestag and window is not None:
            speakers = refresh_speakers(db, window[0], out_of_grace, builder)
            wrote_late = wrote_late or bool(speakers.written)
        # Last of the late steps: one speech can take minutes, and the
        # speakers' records are quick and wanted on every card.
        if db is not None:
            grace_end = (
                started + args.time_budget + _CALL_GRACE_S
                if args.time_budget is not None
                else None
            )
            subtitles = refresh_subtitles(
                db,
                windows,
                card_subtitles(
                    env,
                    builder,
                    skip=args.skip_subtitles or args.dry_run,
                    grace_end=grace_end,
                ),
                no_speech_after(grace_end),
                force=args.force_subtitles,
            )
            wrote_late |= bool(subtitles.written)
        if args.revalidate and wrote_late:
            post_revalidate(env)
        # Last, so the push carries the poster cut above and a tap on it lands
        # on a feed that already shows the day. Only once the day is final: the
        # route sends each day once, so an early call would push a debate a
        # later run may no longer crown.
        bundestag_run = next(
            (run for run, _ in runs if run.parliament.id == "bundestag"), None
        )
        if (
            db is not None
            and args.revalidate
            and bundestag_run is not None
            and bundestag_run.newest_day_final
            and (wrote or wrote_late)
        ):
            post_hot_topic_push(env)

        if runs and all(run.window is None for run, _ in runs):
            print("No corpus data in any selected parliament.", file=sys.stderr)
            return 1
        failed = [what for run, _ in runs for what in run.failed]
        if failed:
            # Everything else is published by now; a non-zero exit is what makes a
            # failing model or roster visible in the job's history.
            print(
                f"{len(failed)} item(s) not generated: {', '.join(failed)}",
                file=sys.stderr,
            )
            return 1
        return 0

    finally:
        # Open until the speakers are refreshed: their records are
        # translated with it.
        builder.close()


if __name__ == "__main__":
    exit_code = main()
    logging.shutdown()
    sys.stdout.flush()
    sys.stderr.flush()
    # Skip interpreter teardown: after any Gemini call a native extension
    # segfaults while being finalized, turning a successful run into exit 139
    # (fatal for a scheduled job). Everything is written and flushed by now.
    os._exit(exit_code)
