# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import re
import time
from datetime import date
from typing import Any, Optional

import pytest

from ingestion.feed import bulk
from ingestion.feed.builder import FeedBuilder, plan_days
from ingestion.feed.items import MAX_POSITION_ATTEMPTS
from ingestion.feed.glossary import (
    GlossaryEntry,
    needs_translated_terms,
    terms_hash,
    translated_terms_hash,
)
from ingestion.feed.models import (
    FEED_FORMAT_VERSION,
    CardSubtitles,
    CardVideo,
    FeedItem,
    TranslatedText,
)
from ingestion.feed.parliaments import FEED_PARLIAMENTS
from ingestion.feed.politicians import RefreshReport
from ingestion.feed.posters import MAX_FAILURES_IN_A_ROW, PosterReport, add_posters
from ingestion.feed.subtitles.step import SubtitleReport
from ingestion.feed.prompts import (
    GLOSSARY_PROMPT_VERSION,
    DebateDraft,
    PositionCheckBatch,
    PositionsDraft,
    TranslatedSegment,
    TranslationBatch,
    VoteEnrichmentBatch,
)
from ingestion.feed.translate import needs_translation
from tests.feed.samples import (
    BUNDESTAG,
    DISPLAY,
    NOW,
    FakeLLM,
    default_speeches,
    sittings,
    speech,
    vote,
)


def _plan(payloads: Optional[list[dict]] = None, ordered: bool = True) -> Any:
    [plan] = plan_days(BUNDESTAG, [vote(1)], sittings(payloads, ordered=ordered))
    return plan


def _day(
    llm: FakeLLM,
    plan: Any,
    stored: dict[str, FeedItem],
    stored_edition_ids: Optional[list[str]] = None,
    out_of_time: Any = lambda: False,
    lookup_poll: Any = None,
    force: bool = False,
) -> tuple[Optional[bulk.DayBuild], bulk.ParliamentRun]:
    run = bulk.ParliamentRun(BUNDESTAG, None)
    builder = FeedBuilder(llm)
    try:
        day = bulk.plan_day(
            builder,
            BUNDESTAG,
            plan,
            DISPLAY,
            stored=stored,
            stored_edition_ids=stored_edition_ids,
            force=force,
            run=run,
            out_of_time=out_of_time,
            now=NOW,
            lookup_poll=lookup_poll,
        )
    finally:
        builder.close()
    return day, run


def _translated(items: list[FeedItem]) -> dict[str, FeedItem]:
    """Stored as a finished run leaves them: translated, terms looked for."""
    from tests.feed.test_store import _with_english

    stored = {i.id: _with_english(i) for i in items}
    for item in stored.values():
        item.content["de"].terms_hash = terms_hash(item)
        item.content["en"].terms_hash = translated_terms_hash(item, "en")
    return stored


def _stored_day(llm: Optional[FakeLLM] = None) -> tuple[dict[str, FeedItem], list[str]]:
    day, _ = _day(llm or FakeLLM(), _plan(), {})
    assert day is not None
    return _translated(day.items), day.edition.item_ids


TOP1 = "bundestag_2026-09-24_d45-top1"


def _stored_without_cdu() -> tuple[dict[str, FeedItem], list[str]]:
    """The day stored with the CDU's position on TOP 1 still missing."""
    stored, edition_ids = _stored_day(FakeLLM(omit=("cdu",), retry_omit=("cdu",)))
    assert stored[TOP1].pending_positions == ["cdu"]
    return stored, edition_ids


def test_a_new_day_builds_every_item() -> None:
    day, run = _day(FakeLLM(), _plan(), {})
    assert day is not None
    assert day.edition.item_ids == [
        "bundestag_2026-09-24_d45-top1",
        "bundestag_2026-09-24_d45-top2",
        "bundestag_2026-09-24_v1",
    ]
    assert day.changed == set(day.edition.item_ids)
    assert run.items_built == 3


def test_an_unchanged_day_costs_no_call() -> None:
    stored, edition_ids = _stored_day()
    llm = FakeLLM()
    day, _ = _day(llm, _plan(), stored, edition_ids)
    assert day is None
    assert llm.calls == []


def test_a_day_stored_under_the_old_hash_costs_no_call() -> None:
    stored, edition_ids = _stored_day()
    plan = _plan()
    legacy = {u.item_id: u.legacy_input_hash for u in [*plan.debates, *plan.votes]}
    old = {
        item_id: item.model_copy(update={"input_hash": legacy[item_id]})
        for item_id, item in stored.items()
    }
    llm = FakeLLM()
    day, _ = _day(llm, plan, old, edition_ids)
    assert day is None
    assert llm.calls == []


def test_a_late_speech_rebuilds_only_its_own_debate() -> None:
    stored, edition_ids = _stored_day()
    late = default_speeches() + [
        speech("s5", speaker="Emil", party="spd", text="Nachtrag.", agenda="top2")
    ]
    llm = FakeLLM()
    day, run = _day(llm, _plan(late), stored, edition_ids)
    assert day is not None
    assert day.built == {"bundestag_2026-09-24_d45-top2"}
    assert llm.calls.count(DebateDraft) == 1
    assert VoteEnrichmentBatch not in llm.calls
    assert day.retracted_ids == []
    assert run.items_built == 1


def test_an_item_whose_source_unit_vanished_is_retracted() -> None:
    stored, edition_ids = _stored_day()
    day, _ = _day(FakeLLM(), _plan(default_speeches()[:3]), stored, edition_ids)
    assert day is not None
    assert day.retracted_ids == ["bundestag_2026-09-24_d45-top2"]
    assert "bundestag_2026-09-24_d45-top2" not in day.edition.item_ids


def test_a_debate_without_its_protocol_keeps_the_stored_version() -> None:
    stored, edition_ids = _stored_day()
    late = default_speeches() + [
        speech("s5", speaker="Emil", party="spd", text="Nachtrag.", agenda="top2")
    ]
    llm = FakeLLM()
    day, run = _day(llm, _plan(late, ordered=False), stored, edition_ids)
    assert run.deferred == 1
    assert llm.calls == []
    # Nothing changed for the reader, so nothing is written.
    assert day is None


def test_a_debate_never_built_waits_for_its_protocol() -> None:
    day, run = _day(FakeLLM(), _plan(ordered=False), {})
    assert day is not None
    assert day.edition.item_ids == ["bundestag_2026-09-24_v1"]
    assert run.deferred == 2


def test_an_older_shape_listed_by_the_stored_edition_is_retracted() -> None:
    stored, edition_ids = _stored_day()
    day, _ = _day(
        FakeLLM(), _plan(), stored, edition_ids + ["bundestag_2026-09-24_da36c6deb"]
    )
    assert day is not None
    assert day.retracted_ids == ["bundestag_2026-09-24_da36c6deb"]


def test_a_spent_budget_stops_between_days(monkeypatch: pytest.MonkeyPatch) -> None:
    payloads = default_speeches() + [
        speech(
            "x", speaker="Xaver", party="spd", text="x", day="2026-09-25", session=46
        )
    ]
    monkeypatch.setattr(
        bulk,
        "load_sources",
        lambda *_, **__: bulk.WindowSources(
            (date(2026, 9, 24), date(2026, 9, 25)), [], sittings(payloads)
        ),
    )
    monkeypatch.setattr(bulk, "load_party_display", lambda *_: DISPLAY)
    published: list[Any] = []
    calls = iter([False, False, True, True])
    builder = FeedBuilder(FakeLLM())
    try:
        run = bulk.build_for_parliament(
            None,  # type: ignore[arg-type]
            BUNDESTAG,
            builder,
            days=14,
            env="dev",
            db=None,
            force=False,
            publish_day=lambda day, _stored: published.append(day.edition.id),
            out_of_time=lambda: next(calls, True),
            now=NOW,
        )
    finally:
        builder.close()
    assert published == ["bundestag_2026-09-25"]
    assert run.out_of_time


def _newest_day_final(
    monkeypatch: pytest.MonkeyPatch,
    ordered: bool = True,
    out_of_time: Any = lambda: False,
) -> bool:
    monkeypatch.setattr(
        bulk,
        "load_sources",
        lambda *_, **__: bulk.WindowSources(
            (date(2026, 9, 24), date(2026, 9, 24)),
            [],
            sittings(default_speeches(), ordered=ordered),
        ),
    )
    monkeypatch.setattr(bulk, "load_party_display", lambda *_: DISPLAY)
    builder = FeedBuilder(FakeLLM())
    try:
        run = bulk.build_for_parliament(
            None,  # type: ignore[arg-type]
            BUNDESTAG,
            builder,
            days=14,
            env="dev",
            db=None,
            force=False,
            publish_day=lambda *_: None,
            out_of_time=out_of_time,
            now=NOW,
        )
    finally:
        builder.close()
    return run.newest_day_final


def test_a_fully_built_newest_day_is_final(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _newest_day_final(monkeypatch)


def test_a_newest_day_waiting_for_its_protocol_is_not_final(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert not _newest_day_final(monkeypatch, ordered=False)


def test_a_newest_day_cut_short_by_the_budget_is_not_final(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls = iter([False])
    assert not _newest_day_final(monkeypatch, out_of_time=lambda: next(calls, True))


def test_only_the_bundestag_is_built_by_default() -> None:
    assert FEED_PARLIAMENTS == ["bundestag"]


def test_a_missing_position_is_retried_alone_and_the_rest_stays_as_written() -> None:
    stored, edition_ids = _stored_without_cdu()
    llm = FakeLLM(retry_omit=("cdu",))
    day, run = _day(llm, _plan(), stored, edition_ids)
    assert day is not None
    assert llm.calls == [PositionsDraft]
    item = next(i for i in day.items if i.id == TOP1)
    assert item.content["de"] == stored[TOP1].content["de"]
    # The German text is unchanged, so the translation stands.
    assert not needs_translation(item, "en")
    assert (item.pending_positions, item.position_attempts) == (["cdu"], 2)
    assert day.changed == {TOP1}
    assert run.incomplete == 1


def test_a_position_verified_later_joins_in_party_order() -> None:
    stored, edition_ids = _stored_without_cdu()
    llm = FakeLLM()
    day, run = _day(llm, _plan(), stored, edition_ids)
    assert day is not None
    assert DebateDraft not in llm.calls
    assert llm.calls == [PositionsDraft, PositionCheckBatch]
    item = next(i for i in day.items if i.id == TOP1)
    assert item.content["de"].headline == stored[TOP1].content["de"].headline
    assert [p.party_id for p in item.content["de"].positions] == ["spd", "cdu"]
    assert item.pending_positions == []
    assert needs_translation(item, "en")
    assert run.incomplete == 0
    assert item.debate is not None
    sources = {p.party_id: p.position_sources for p in item.debate.parties}
    # The retried position keeps where it comes from: the Union's first speech.
    assert [s.speaker for s in sources["cdu"]] == ["Bernd"]


def test_a_position_that_never_verifies_stops_being_retried() -> None:
    stored, edition_ids = _stored_without_cdu()
    stored[TOP1] = stored[TOP1].model_copy(
        update={"position_attempts": MAX_POSITION_ATTEMPTS}
    )
    llm = FakeLLM()
    day, run = _day(llm, _plan(), stored, edition_ids)
    assert day is None
    assert llm.calls == []
    assert run.incomplete == 0


def test_a_failed_retry_keeps_the_stored_debate_and_its_attempts() -> None:
    stored, edition_ids = _stored_without_cdu()
    day, _ = _day(FakeLLM(fail=(PositionsDraft,)), _plan(), stored, edition_ids)
    assert day is None


def test_new_sources_rebuild_the_whole_debate_and_reset_the_attempts() -> None:
    stored, edition_ids = _stored_without_cdu()
    stored[TOP1] = stored[TOP1].model_copy(
        update={"position_attempts": MAX_POSITION_ATTEMPTS}
    )
    late = default_speeches() + [
        speech("s5", speaker="Emil", party="spd", text="Nachtrag.", agenda="top1")
    ]
    llm = FakeLLM()
    day, _ = _day(llm, _plan(late), stored, edition_ids)
    assert day is not None
    assert llm.calls.count(DebateDraft) == 1
    item = next(i for i in day.items if i.id == TOP1)
    assert (item.pending_positions, item.position_attempts) == ([], 1)


def test_a_failed_check_keeps_the_stored_debate() -> None:
    stored, edition_ids = _stored_day()
    late = default_speeches() + [
        speech("s5", speaker="Emil", party="spd", text="Nachtrag.", agenda="top2")
    ]
    llm = FakeLLM(fail=(PositionCheckBatch,))
    day, _ = _day(llm, _plan(late), stored, edition_ids)
    assert DebateDraft in llm.calls
    # Nothing was built, so the stored debate stays listed and nothing is written.
    assert day is None


def test_a_failed_vote_enrichment_keeps_the_stored_texts() -> None:
    stored, edition_ids = _stored_day()
    changed = vote(1)
    changed["content_hash"] = "vote-1-corrected"
    [plan] = plan_days(BUNDESTAG, [changed], sittings())
    day, run = _day(FakeLLM(fail=(VoteEnrichmentBatch,)), plan, stored, edition_ids)
    assert day is None
    assert run.incomplete == 1


def test_a_failed_vote_enrichment_still_shows_a_new_vote() -> None:
    day, run = _day(FakeLLM(fail=(VoteEnrichmentBatch,)), _plan(), {})
    assert day is not None
    v1 = next(i for i in day.items if i.kind == "vote")
    assert v1.content["de"].headline == "Antrag 1"
    assert run.incomplete == 1


def _plan_with_documents(
    top1: Optional[list[str]], interjections: Optional[int] = None
) -> Any:
    plan = _plan()
    plan.debates[0].agenda.drucksachen = top1
    plan.debates[0].agenda.interjections = interjections
    return plan


def test_stored_items_get_their_drucksachen_without_a_rebuild() -> None:
    stored, edition_ids = _stored_day()
    llm = FakeLLM()
    lookups: list[int] = []

    def lookup(poll_id: int) -> list[str]:
        lookups.append(poll_id)
        return ["21/6130"]

    day, _ = _day(
        llm, _plan_with_documents(["21/6130"]), stored, edition_ids, lookup_poll=lookup
    )
    assert day is not None
    assert llm.calls == []
    assert day.built == set()
    items = {i.id: i for i in day.items}
    assert items[TOP1].debate is not None
    assert items[TOP1].debate.drucksachen == ["21/6130"]
    vote_id = "bundestag_2026-09-24_v1"
    assert items[vote_id].vote is not None
    assert items[vote_id].vote.drucksachen == ["21/6130"]
    # Written, with texts and translation as they were.
    assert day.changed == {TOP1, vote_id}
    assert not needs_translation(items[TOP1], "en")
    assert lookups == [1]


def test_drucksachen_are_looked_up_once_and_retried_after_a_failure() -> None:
    stored, edition_ids = _stored_day()
    day, _ = _day(
        FakeLLM(),
        _plan_with_documents(None),
        stored,
        edition_ids,
        lookup_poll=lambda poll_id: None,
    )
    # Nothing learned: the day stays as stored, and the next run asks again.
    assert day is None

    vote_id = "bundestag_2026-09-24_v1"
    vote = stored[vote_id].vote
    assert vote is not None
    stored[vote_id] = stored[vote_id].model_copy(
        update={"vote": vote.model_copy(update={"drucksachen": []})}
    )

    def never(poll_id: int) -> list[str]:
        raise AssertionError("a poll with an answer is not looked up again")

    assert _day(FakeLLM(), _plan(), stored, edition_ids, lookup_poll=never)[0] is None


def test_stored_debates_get_their_interjections_without_a_rebuild() -> None:
    stored, edition_ids = _stored_day()
    llm = FakeLLM()
    day, _ = _day(
        llm, _plan_with_documents(None, interjections=42), stored, edition_ids
    )
    assert day is not None
    assert llm.calls == []
    item = next(i for i in day.items if i.id == TOP1)
    assert item.debate is not None
    assert item.debate.interjections == 42
    assert day.changed == {TOP1}


DEBATES = {TOP1, "bundestag_2026-09-24_d45-top2"}


class _Posters:
    def __init__(self, url: Optional[str] = "https://posters/p.webp") -> None:
        self.url = url
        self.cuts: list[tuple[str, float]] = []

    def __call__(self, video_url: str, start: float) -> Optional[str]:
        self.cuts.append((video_url, start))
        return self.url


def _without_card_videos(stored: dict[str, FeedItem]) -> dict[str, FeedItem]:
    """As stored before items carried a card video."""
    return {
        i.id: i.model_copy(
            update={
                "debate": i.debate.model_copy(update={"card_video": None}),
                "format_version": "4",
            }
        )
        if i.debate is not None
        else i
        for i in stored.values()
    }


def _with_card_video(item: FeedItem, **update: Any) -> FeedItem:
    assert item.debate is not None and item.debate.card_video is not None
    card_video = item.debate.card_video.model_copy(update=update)
    debate = item.debate.model_copy(update={"card_video": card_video})
    return item.model_copy(update={"debate": debate})


def _card_videos(day: Optional[bulk.DayBuild]) -> dict[str, Any]:
    assert day is not None
    return {i.id: i.debate.card_video for i in day.items if i.debate is not None}


def test_stored_debates_get_a_card_video_without_a_rebuild() -> None:
    stored, edition_ids = _stored_day()
    llm = FakeLLM()
    day, _ = _day(llm, _plan(), _without_card_videos(stored), edition_ids)
    assert day is not None
    assert llm.calls == []
    assert day.built == set()
    assert day.changed == DEBATES
    top1 = _card_videos(day)[TOP1]
    # The poster is cut after the run has published, not while it builds.
    assert (top1.video_url, top1.start, top1.poster_url) == (
        "https://video/s1.mp4",
        3.0,
        None,
    )
    item = next(i for i in day.items if i.id == TOP1)
    assert item.format_version == FEED_FORMAT_VERSION
    assert not needs_translation(item, "en")


def test_a_stored_card_video_causes_no_churn() -> None:
    stored, edition_ids = _stored_day()
    assert _day(FakeLLM(), _plan(), stored, edition_ids)[0] is None


def test_a_poster_is_kept_while_it_shows_where_playback_starts() -> None:
    stored, edition_ids = _stored_day()
    stored[TOP1] = _with_card_video(stored[TOP1], poster_url="https://posters/p.webp")
    assert _day(FakeLLM(), _plan(), stored, edition_ids)[0] is None


def test_a_poster_of_another_second_is_dropped() -> None:
    stored, edition_ids = _stored_day()
    stored[TOP1] = _with_card_video(
        stored[TOP1], start=9.0, poster_url="https://posters/old.webp"
    )
    day, _ = _day(FakeLLM(), _plan(), stored, edition_ids)
    video = _card_videos(day)[TOP1]
    assert (video.start, video.poster_url) == (3.0, None)


SUBTITLES = CardSubtitles(
    shift=2.0, tracks={"de": "1/k.de.vtt", "en": "1/k.en.vtt"}, source_hash="k"
)


def test_card_switch_drops_subtitles_but_same_video_new_start_keeps_them() -> None:
    # The poster is the frame at ``start``; the subtitles belong to the video.
    stored, edition_ids = _stored_day()
    stored[TOP1] = _with_card_video(
        stored[TOP1],
        start=9.0,
        poster_url="https://posters/old.webp",
        subtitles=SUBTITLES,
    )
    video = _card_videos(_day(FakeLLM(), _plan(), stored, edition_ids)[0])[TOP1]
    assert (video.start, video.poster_url, video.subtitles) == (3.0, None, SUBTITLES)

    stored[TOP1] = _with_card_video(
        stored[TOP1], video_url="https://video/other.mp4", subtitles=SUBTITLES
    )
    video = _card_videos(_day(FakeLLM(), _plan(), stored, edition_ids)[0])[TOP1]
    assert (video.video_url, video.subtitles) == ("https://video/s1.mp4", None)


def test_a_rebuilt_debate_keeps_the_subtitles_and_poster_of_its_video() -> None:
    # A rebuilt item arrives without a card video; the stored one is what the
    # poster and subtitles were made for.
    stored, edition_ids = _stored_day()
    stored[TOP1] = _with_card_video(
        stored[TOP1], poster_url="https://posters/p.webp", subtitles=SUBTITLES
    )
    day, _ = _day(FakeLLM(), _plan(), stored, edition_ids, force=True)
    assert day is not None and TOP1 in day.built
    video = _card_videos(day)[TOP1]
    assert (video.poster_url, video.subtitles) == ("https://posters/p.webp", SUBTITLES)


def test_a_rebuilt_debate_on_another_video_drops_its_subtitles() -> None:
    stored, edition_ids = _stored_day()
    stored[TOP1] = _with_card_video(
        stored[TOP1],
        video_url="https://video/other.mp4",
        poster_url="https://posters/old.webp",
        subtitles=SUBTITLES,
    )
    day, _ = _day(FakeLLM(), _plan(), stored, edition_ids, force=True)
    assert day is not None and TOP1 in day.built
    video = _card_videos(day)[TOP1]
    assert (video.video_url, video.poster_url, video.subtitles) == (
        "https://video/s1.mp4",
        None,
        None,
    )


def test_a_topped_up_debate_keeps_its_subtitles() -> None:
    stored, edition_ids = _stored_without_cdu()
    stored[TOP1] = _with_card_video(
        stored[TOP1], poster_url="https://posters/p.webp", subtitles=SUBTITLES
    )
    day, _ = _day(FakeLLM(), _plan(), stored, edition_ids)
    assert day is not None and TOP1 in day.built
    video = _card_videos(day)[TOP1]
    assert (video.poster_url, video.subtitles) == ("https://posters/p.webp", SUBTITLES)


def test_stored_subtitles_cause_no_churn() -> None:
    stored, edition_ids = _stored_day()
    stored[TOP1] = _with_card_video(stored[TOP1], subtitles=SUBTITLES)
    assert _day(FakeLLM(), _plan(), stored, edition_ids)[0] is None


def test_refresh_subtitles_never_raises(monkeypatch: pytest.MonkeyPatch) -> None:
    def unreadable(*_: Any) -> list[FeedItem]:
        raise RuntimeError("Firestore unavailable")

    def make(card: CardVideo) -> Any:
        raise AssertionError("nothing was read")

    monkeypatch.setattr(bulk, "read_items_since", unreadable)
    report = bulk.refresh_subtitles(object(), [("bundestag", date(2026, 9, 24))], make)
    assert report.written == {}


def test_refresh_subtitles_stores_tracks_and_attempts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    stored, _ = _stored_day()
    monkeypatch.setattr(bulk, "read_items_since", lambda *_: _published(stored))
    stores: list[dict[str, CardVideo]] = []
    monkeypatch.setattr(
        bulk, "write_card_videos", lambda db, cards: stores.append(cards)
    )
    outcomes = iter([("written", SUBTITLES), ("no_shift", None)])
    report = bulk.refresh_subtitles(
        object(), [("bundestag", date(2026, 9, 24))], lambda card: next(outcomes)
    )
    assert len(report.written) == 1 and len(report.attempted) == 1
    # One write per card, as soon as it is made: a killed task keeps them.
    assert [len(s) for s in stores] == [1, 1]
    assert {i for s in stores for i in s} == DEBATES


def test_card_subtitles_are_off_against_the_emulator_and_without_a_recogniser(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    builder = FeedBuilder(FakeLLM())
    try:
        monkeypatch.setattr(bulk, "subtitles_maker", lambda *_, **__: "maker")
        monkeypatch.setattr(bulk, "default_transcriber", lambda: lambda *_: "")
        monkeypatch.setattr(bulk.shutil, "which", lambda name: f"/bin/{name}")
        monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "localhost:8081")
        assert bulk.card_subtitles("dev", builder) is None
        monkeypatch.delenv("FIRESTORE_EMULATOR_HOST")
        assert bulk.card_subtitles("dev", builder, skip=True) is None
        assert bulk.card_subtitles("dev", builder) == "maker"
        monkeypatch.setattr(bulk.shutil, "which", lambda name: None)
        assert bulk.card_subtitles("dev", builder) is None
        monkeypatch.setattr(bulk.shutil, "which", lambda name: f"/bin/{name}")
        monkeypatch.setattr(bulk, "default_transcriber", lambda: None)
        assert bulk.card_subtitles("dev", builder) is None
    finally:
        builder.close()


def test_card_subtitles_without_a_bucket_skip_the_step(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def no_credentials(*_: Any, **__: Any) -> Any:
        raise RuntimeError("no default credentials")

    builder = FeedBuilder(FakeLLM())
    try:
        monkeypatch.setattr(bulk, "subtitles_maker", no_credentials)
        monkeypatch.setattr(bulk, "default_transcriber", lambda: lambda *_: "")
        monkeypatch.setattr(bulk.shutil, "which", lambda name: f"/bin/{name}")
        monkeypatch.delenv("FIRESTORE_EMULATOR_HOST", raising=False)
        assert bulk.card_subtitles("dev", builder) is None
    finally:
        builder.close()


def test_card_subtitles_end_with_the_grace(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}

    def maker(*_: Any, **kwargs: Any) -> str:
        seen.update(kwargs)
        return "maker"

    builder = FeedBuilder(FakeLLM())
    try:
        monkeypatch.setattr(bulk, "subtitles_maker", maker)
        monkeypatch.setattr(bulk, "default_transcriber", lambda: lambda *_: "")
        monkeypatch.setattr(bulk.shutil, "which", lambda name: f"/bin/{name}")
        monkeypatch.delenv("FIRESTORE_EMULATOR_HOST", raising=False)
        assert bulk.card_subtitles("dev", builder, grace_end=123.0) == "maker"
        assert seen["deadline"] == 123.0
    finally:
        builder.close()


def _published(stored: dict[str, FeedItem]) -> list[FeedItem]:
    return sorted(stored.values(), key=lambda i: i.id)


def test_posters_are_cut_for_debates_without_one() -> None:
    stored, _ = _stored_day()
    posters = _Posters()
    report = add_posters(_published(stored), posters)
    assert set(report.written) == DEBATES
    assert report.written[TOP1].poster_url == "https://posters/p.webp"
    assert ("https://video/s1.mp4", 3.0) in posters.cuts


def test_a_poster_is_cut_once() -> None:
    stored, _ = _stored_day()
    items = [
        _with_card_video(i, poster_url="https://posters/p.webp")
        if i.debate is not None
        else i
        for i in _published(stored)
    ]
    never = _Posters()
    assert add_posters(items, never).written == {}
    assert never.cuts == []


def test_a_failed_poster_is_retried_next_run() -> None:
    stored, _ = _stored_day()
    failed = add_posters(_published(stored), _Posters(url=None))
    assert failed.written == {}
    assert sorted(failed.failed) == sorted(DEBATES)
    assert set(add_posters(_published(stored), _Posters()).written) == DEBATES


def test_no_poster_is_cut_once_the_time_budget_is_spent() -> None:
    stored, _ = _stored_day()
    posters = _Posters()
    report = add_posters(_published(stored), posters, out_of_time=lambda: True)
    assert report.out_of_time
    assert posters.cuts == []


def test_cutting_stops_while_the_video_host_fails() -> None:
    stored, _ = _stored_day()
    debate = next(i for i in stored.values() if i.id == TOP1)
    items = [debate.model_copy(update={"id": f"d{n}"}) for n in range(10)]
    failing = _Posters(url=None)
    report = add_posters(items, failing)
    assert report.gave_up
    assert len(failing.cuts) == MAX_FAILURES_IN_A_ROW


def test_card_posters_are_off_against_the_emulator(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(bulk, "poster_maker", lambda env: _Posters())
    monkeypatch.setattr(bulk, "writes_webp", lambda: True)
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "localhost:8081")
    assert bulk.card_posters("dev") is None
    monkeypatch.delenv("FIRESTORE_EMULATOR_HOST")
    assert bulk.card_posters("dev", skip=True) is None
    assert bulk.card_posters("dev") is not None


def test_no_card_posters_without_an_ffmpeg_that_writes_webp(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(bulk, "poster_maker", lambda env: _Posters())
    monkeypatch.setattr(bulk, "writes_webp", lambda: False)
    monkeypatch.delenv("FIRESTORE_EMULATOR_HOST", raising=False)
    assert bulk.card_posters("dev") is None


def test_a_failing_poster_pass_never_fails_the_run(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def unreadable(*_: Any) -> list[FeedItem]:
        raise RuntimeError("Firestore unavailable")

    monkeypatch.setattr(bulk, "read_items_since", unreadable)
    report = bulk.refresh_posters(
        object(), [("bundestag", date(2026, 9, 24))], _Posters()
    )
    assert report.written == {}


def test_stored_debates_learn_who_their_speakers_are_without_a_rebuild() -> None:
    stored, edition_ids = _stored_day()
    plan = _plan()
    for spoken in plan.debates[0].agenda.speeches:
        spoken.mdb_id = f"mdb-{spoken.speaker}"
        spoken.duration = 125.4
    llm = FakeLLM()
    day, _ = _day(llm, plan, stored, edition_ids)
    assert day is not None
    assert llm.calls == []
    assert day.changed == {TOP1}
    item = next(i for i in day.items if i.id == TOP1)
    assert item.debate is not None
    speakers = [s for p in item.debate.parties for s in p.speakers]
    assert {(s.name, s.mdb_id, s.duration) for s in speakers} == {
        ("Anna", "mdb-Anna", 125),
        ("Bernd", "mdb-Bernd", 125),
        ("Clara", "mdb-Clara", 125),
    }
    # Texts and translation stay as they were.
    assert item.content == stored[TOP1].content
    assert not needs_translation(item, "en")


def test_stored_debates_learn_the_office_a_minister_spoke_in() -> None:
    stored, edition_ids = _stored_day()
    plan = _plan()
    for spoken in plan.debates[0].agenda.speeches:
        if spoken.speaker == "Anna":
            spoken.role = "Bundesministerin der Finanzen"
    llm = FakeLLM()
    day, _ = _day(llm, plan, stored, edition_ids)
    assert day is not None
    assert llm.calls == []
    item = next(i for i in day.items if i.id == TOP1)
    assert item.debate is not None
    roles = {s.name: s.role for p in item.debate.parties for s in p.speakers}
    assert roles == {
        "Anna": "Bundesministerin der Finanzen",
        "Bernd": None,
        "Clara": None,
    }


def test_a_run_without_speaker_ids_never_clears_stored_ones() -> None:
    stored, edition_ids = _stored_day()
    plan = _plan()
    for spoken in plan.debates[0].agenda.speeches:
        spoken.mdb_id = f"mdb-{spoken.speaker}"
    day, _ = _day(FakeLLM(), plan, stored, edition_ids)
    assert day is not None
    stored = {i.id: i for i in day.items}
    # A run whose protocol could not be read knows no ids.
    assert _day(FakeLLM(), _plan(), stored, edition_ids)[0] is None


TOP2 = "bundestag_2026-09-24_d45-top2"


def _failed(
    llm: Any,
    plan: Any,
    stored: Optional[dict[str, FeedItem]] = None,
    stored_edition_ids: Optional[list[str]] = None,
    deadline: Optional[float] = None,
) -> list[str]:
    builder = FeedBuilder(llm, deadline=deadline)
    try:
        bulk.plan_day(
            builder,
            BUNDESTAG,
            plan,
            DISPLAY,
            stored=stored or {},
            stored_edition_ids=stored_edition_ids,
            force=False,
            run=bulk.ParliamentRun(BUNDESTAG, None),
            out_of_time=lambda: False,
            now=NOW,
        )
    finally:
        builder.close()
    return builder.failed


def test_a_debate_whose_call_raised_is_recorded_as_failed() -> None:
    assert sorted(_failed(FakeLLM(fail=(DebateDraft,)), _plan())) == [TOP1, TOP2]


def test_a_failed_position_retry_is_recorded_as_failed() -> None:
    stored, edition_ids = _stored_without_cdu()
    llm = FakeLLM(fail=(PositionsDraft,))
    assert _failed(llm, _plan(), stored, edition_ids) == [TOP1]


def test_a_failed_vote_enrichment_is_recorded_as_failed() -> None:
    assert _failed(FakeLLM(fail=(VoteEnrichmentBatch,)), _plan()) == ["poll 1"]


def test_a_call_the_time_budget_cut_is_not_a_failure() -> None:
    assert _failed(FakeLLM(), _plan(), deadline=time.monotonic() - 1) == []


def _main(
    monkeypatch: pytest.MonkeyPatch,
    runs: list[Any],
    written: Optional[list[str]] = None,
    calls: Optional[list[str]] = None,
    posters: Optional[list[str]] = None,
    subtitles: Optional[list[str]] = None,
    argv: Optional[list[str]] = None,
    stubs: Optional[dict[str, Any]] = None,
) -> tuple[int, list[str]]:
    """Runs the job's main; ``calls`` records the order of the cache busts,
    the poster pass and the speaker refresh."""
    written = written or []
    calls = [] if calls is None else calls
    revalidated: list[str] = []

    def refresh_speakers(*_: Any, **__: Any) -> RefreshReport:
        calls.append("speakers")
        return RefreshReport(written=written)

    def refresh_posters(*_: Any, **__: Any) -> PosterReport:
        calls.append("posters")
        card_video = CardVideo(video_url="https://video/s1.mp4", start=3.0)
        return PosterReport(written={i: card_video for i in posters or []})

    def refresh_subtitles(*_: Any, **__: Any) -> SubtitleReport:
        calls.append("subtitles")
        card_video = CardVideo(video_url="https://video/s1.mp4", start=3.0)
        return SubtitleReport(written={i: card_video for i in subtitles or []})

    def post_revalidate(env: str) -> None:
        calls.append("revalidate")
        revalidated.append(env)

    monkeypatch.setenv("ENV", "dev")
    monkeypatch.setattr(bulk, "guard_firestore_target", lambda *_, **__: None)
    monkeypatch.setattr(bulk, "_firestore_client", lambda: object())
    monkeypatch.setattr(bulk, "check_fingerprint", lambda *_: None)
    monkeypatch.setattr(bulk, "refresh_calendar", lambda *_: None)
    monkeypatch.setattr(bulk, "refresh_speakers", refresh_speakers)
    monkeypatch.setattr(bulk, "refresh_posters", refresh_posters)
    monkeypatch.setattr(bulk, "card_posters", lambda *_, **__: None)
    monkeypatch.setattr(bulk, "refresh_subtitles", refresh_subtitles)
    monkeypatch.setattr(bulk, "card_subtitles", lambda *_, **__: None)
    monkeypatch.setattr(bulk, "build_and_publish", lambda *_, **__: runs)
    monkeypatch.setattr(bulk, "post_revalidate", post_revalidate)
    monkeypatch.setattr(
        bulk, "post_hot_topic_push", lambda env: calls.append(f"push {env}")
    )
    for name, stub in (stubs or {}).items():
        monkeypatch.setattr(bulk, name, stub)
    return bulk.main(["--revalidate", "--allow-remote", *(argv or [])]), revalidated


WINDOW = (date(2026, 9, 24), date(2026, 9, 24))


def test_a_run_that_wrote_busts_the_web_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    runs = [(bulk.ParliamentRun(BUNDESTAG, WINDOW), bulk.Published(retracted=1))]
    assert _main(monkeypatch, runs) == (0, ["dev"])


def test_a_run_that_wrote_nothing_leaves_the_cache(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    runs = [(bulk.ParliamentRun(BUNDESTAG, WINDOW), bulk.Published())]
    assert _main(monkeypatch, runs) == (0, [])


def test_a_run_that_only_stored_politicians_busts_the_web_cache(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    runs = [(bulk.ParliamentRun(BUNDESTAG, WINDOW), bulk.Published())]
    assert _main(monkeypatch, runs, written=["11005000"]) == (0, ["dev"])


def test_a_run_that_only_cut_posters_busts_the_web_cache(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    runs = [(bulk.ParliamentRun(BUNDESTAG, WINDOW), bulk.Published())]
    assert _main(monkeypatch, runs, posters=[TOP1]) == (0, ["dev"])


def test_the_feed_is_shown_before_posters_and_speakers_are_refreshed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Neither a slow video host nor a slow bundestag.de may hold back what the
    # run published; their own writes share one second bust.
    run = bulk.ParliamentRun(BUNDESTAG, WINDOW, newest_day_final=True)
    runs = [(run, bulk.Published(retracted=1))]
    calls: list[str] = []
    _main(monkeypatch, runs, written=["11005000"], calls=calls, posters=[TOP1])
    # Subtitles last: a slow speech must not starve the speakers' records.
    assert calls == [
        "revalidate",
        "posters",
        "speakers",
        "subtitles",
        "revalidate",
        "push dev",
    ]
    calls.clear()
    _main(monkeypatch, runs, calls=calls)
    assert calls == ["revalidate", "posters", "speakers", "subtitles", "push dev"]


def test_a_run_that_only_wrote_subtitles_busts_the_web_cache(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    runs = [(bulk.ParliamentRun(BUNDESTAG, WINDOW), bulk.Published())]
    assert _main(monkeypatch, runs, subtitles=[TOP1]) == (0, ["dev"])


def test_the_subtitle_flags_reach_the_step(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}
    runs = [(bulk.ParliamentRun(BUNDESTAG, WINDOW), bulk.Published())]

    def card_subtitles(env: str, builder: Any, *, skip: bool = False, **_: Any) -> Any:
        seen["skip"] = skip
        return None

    def refresh_subtitles(*_: Any, force: bool = False, **__: Any) -> SubtitleReport:
        seen["force"] = force
        return SubtitleReport()

    stubs = {"card_subtitles": card_subtitles, "refresh_subtitles": refresh_subtitles}
    _main(monkeypatch, runs, stubs=stubs)
    assert seen == {"skip": False, "force": False}
    _main(
        monkeypatch, runs, stubs=stubs, argv=["--skip-subtitles", "--force-subtitles"]
    )
    assert seen == {"skip": True, "force": True}


def test_a_run_that_wrote_nothing_pushes_nothing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    run = bulk.ParliamentRun(BUNDESTAG, WINDOW, newest_day_final=True)
    calls: list[str] = []
    _main(monkeypatch, [(run, bulk.Published())], calls=calls)
    assert "push dev" not in calls


def test_a_day_still_being_built_pushes_nothing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # A later run may still add a hotter debate; the route sends a day once.
    runs = [(bulk.ParliamentRun(BUNDESTAG, WINDOW), bulk.Published(retracted=1))]
    calls: list[str] = []
    _main(monkeypatch, runs, calls=calls)
    assert "push dev" not in calls


def test_a_failed_item_fails_the_run_after_publishing_the_rest(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    run = bulk.ParliamentRun(BUNDESTAG, WINDOW, failed=[TOP1])
    runs = [(run, bulk.Published(retracted=1))]
    assert _main(monkeypatch, runs) == (1, ["dev"])
    assert TOP1 in capsys.readouterr().err


class _Response:
    def raise_for_status(self) -> None:
        pass

    def json(self) -> dict[str, Any]:
        return {}


def _revalidate_headers(monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    sent: dict[str, str] = {}

    def post(url: str, **kwargs: Any) -> _Response:
        sent.update(kwargs["headers"])
        return _Response()

    monkeypatch.setenv("REVALIDATE_SECRET", "secret")
    monkeypatch.setattr(bulk.httpx, "post", post)
    bulk.post_revalidate("dev")
    return sent


def test_revalidation_passes_vercel_protection_with_the_bypass_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("VERCEL_AUTOMATION_BYPASS_SECRET", "bypass")
    headers = _revalidate_headers(monkeypatch)
    assert headers["x-vercel-protection-bypass"] == "bypass"
    assert headers["Authorization"] == "Bearer secret"


def test_a_failed_hot_topic_push_does_not_fail_the_run(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def post(url: str, **kwargs: Any) -> _Response:
        raise bulk.httpx.ConnectError("down")

    monkeypatch.setenv("PUSH_SECRET", "push")
    monkeypatch.setattr(bulk.httpx, "post", post)
    bulk.post_hot_topic_push("dev")


def test_the_hot_topic_push_is_skipped_without_its_own_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The cache-bust secret alone must not reach the push route.
    def post(url: str, **kwargs: Any) -> _Response:
        raise AssertionError("no call without PUSH_SECRET")

    monkeypatch.setenv("REVALIDATE_SECRET", "secret")
    monkeypatch.delenv("PUSH_SECRET", raising=False)
    monkeypatch.setattr(bulk.httpx, "post", post)
    bulk.post_hot_topic_push("dev")


def test_the_hot_topic_push_sends_the_push_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: dict[str, str] = {}

    def post(url: str, **kwargs: Any) -> _Response:
        sent.update(kwargs["headers"])
        return _Response()

    monkeypatch.setenv("REVALIDATE_SECRET", "secret")
    monkeypatch.setenv("PUSH_SECRET", "push")
    monkeypatch.setattr(bulk.httpx, "post", post)
    bulk.post_hot_topic_push("dev")
    assert sent["Authorization"] == "Bearer push"


def test_revalidation_sends_no_bypass_header_without_a_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("VERCEL_AUTOMATION_BYPASS_SECRET", raising=False)
    assert "x-vercel-protection-bypass" not in _revalidate_headers(monkeypatch)


def test_a_translation_whose_terms_are_stale_republishes_its_day() -> None:
    stored, edition_ids = _stored_day()
    stored[TOP1].content["en"].terms_hash = None
    llm = FakeLLM()
    day, _ = _day(llm, _plan(), stored, edition_ids)
    assert day is not None
    assert llm.calls == []


class _TranslatingLLM(FakeLLM):
    """The builder's fake, translating every segment as ``EN <German>``."""

    def _answer(self, prompt: str, schema: type) -> Any:
        if schema is TranslationBatch:
            return TranslationBatch(
                segments=[
                    TranslatedSegment(ref=ref, text=f"EN {german}")
                    for ref, german in re.findall(
                        r"^\[(S\d+)\] (.*)$", prompt, re.MULTILINE
                    )
                ]
            )
        return super()._answer(prompt, schema)


def test_the_backfill_brings_every_language_up_to_date(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    day, _ = _day(FakeLLM(), _plan(), {})
    assert day is not None
    items = day.items
    debate = next(i for i in items if i.debate is not None)
    assert debate.debate is not None
    speaker = debate.debate.parties[0].speakers[0]
    debate.debate.parties[0].speakers[0] = speaker.model_copy(
        update={"role": "Bundesministerin der Finanzen", "mdb_id": "11005000"}
    )
    hand = GlossaryEntry(
        term_id="aktuelle-stunde",
        term="Aktuelle Stunde",
        definition="Eine kurze Debatte.",
        forms=["Aktuelle Stunde"],
        status="verified",
        generated_by="hand",
        prompt_version=GLOSSARY_PROMPT_VERSION,
        updated_at=NOW,
    )
    written: dict[str, Any] = {}
    monkeypatch.setattr(bulk, "parliament_window", lambda *_: WINDOW)
    monkeypatch.setattr(bulk, "read_items_since", lambda *_: items)
    monkeypatch.setattr(bulk, "read_glossary", lambda _: {hand.term_id: hand})
    monkeypatch.setattr(
        bulk, "write_feed", lambda _db, _e, found: written.update(items=found)
    )
    monkeypatch.setattr(
        bulk, "write_glossary", lambda _db, found: written.update(glossary=found)
    )

    def translate_stored_politicians(_db: Any, ids: list[str], *_: Any, **__: Any):
        written["politicians"] = ids
        return ids

    monkeypatch.setattr(
        bulk, "translate_stored_politicians", translate_stored_politicians
    )
    builder = FeedBuilder(_TranslatingLLM())
    try:
        report = bulk.backfill_translations(object(), None, builder, [BUNDESTAG], 14)  # type: ignore[arg-type]
    finally:
        builder.close()
    assert report.translation.translated == len(items)
    for item in written["items"]:
        assert not needs_translation(item, "en")
        assert not needs_translated_terms(item, "en")
    assert debate.content["en"].speaker_roles == [
        TranslatedText(
            source="Bundesministerin der Finanzen",
            text="EN Bundesministerin der Finanzen",
        )
    ]
    [entry] = written["glossary"]
    assert entry.translations["en"].term == "EN Aktuelle Stunde"
    assert written["politicians"] == ["11005000"]
    assert report.politicians == ["11005000"]
