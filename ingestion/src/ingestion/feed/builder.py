# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Turn one parliament's window of corpus payloads into feed items.

The source decides the structure: every agenda item with speeches is one
debate item, every poll one vote item (see ``items.py``). The model only
writes the texts of one item at a time, and sees that debate whole.

LLM failure policy: a failed step never aborts the run. A vote falls back to
its source title under the ``other`` topic and stores ``input_hash=None``, so
the next run retries it. A debate any of whose calls fails, or is cut by the
deadline, is not built this run, so a stored version stays as it is: positions
missing only because a call failed are never published. A Fraktion whose
position the check rejects, even after one retry, stays in the facts without a
sentence; later runs retry only that position (``top_up_positions``) and
leave the rest of the debate as written. Answers to the suggested questions
never hold an item back: a question without a valid answer after one retry
is shown plain, and later runs try only the missing answers
(``answers.needs_answers``).

Every text here is generated once and reused by every surface that shows it,
so all calls go to the publication roster (high reasoning) and each result
records which roster entry wrote it.
"""

from __future__ import annotations

import asyncio
import inspect
import logging
import re
import time
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import (
    Any,
    Awaitable,
    Callable,
    Coroutine,
    Optional,
    Sequence,
    TypeVar,
)

from langchain_core.messages import BaseMessage, HumanMessage
from pydantic import BaseModel

from ingestion.feed.items import (
    canonical_content,
    content_hash,
    debate_input_hash,
    debate_item_id,
    vote_input_hash,
    vote_item_id,
)
from ingestion.feed.models import (
    CANONICAL_LOCALE,
    DebateFacts,
    DebateParty,
    DigestCitation,
    DigestProtocol,
    DigestQuote,
    DigestSpeaker,
    DigestVoteParty,
    FeedItem,
    KeyPointSources,
    LocalizedPosition,
    SpeechSource,
    VoteFacts,
    edition_doc_id,
)
from ingestion.feed.parliaments import Parliament, PartyDisplay, party_display_for
from ingestion.feed.passages import best_speech, locate
from ingestion.feed.prompts import (
    DebateDraft,
    KeyPointDraft,
    OpeningQuoteDraft,
    PartyPositionDraft,
    PositionsDraft,
    VoteEnrichment,
    VoteEnrichmentBatch,
    format_debate_prompt,
    format_positions_prompt,
    format_vote_prompt,
)
from ingestion.feed.reader import AgendaItem, SittingDay, Speech, parse_day
from ingestion.feed.topics import DigestTopic
from ingestion.feed.verify import verify_positions

logger = logging.getLogger(__name__)

# Votes go to the model a few at a time rather than one call each: a batch
# needs fewer calls and sees a day's related polls side by side. The price is that one failed call falls back
# for the whole batch (source titles, retried next run). Small enough that
# each vote gets its share of the reasoning budget.
_VOTE_BATCH = 6
_VOTE_CONTEXT_CHARS = 1200
# A whole debate goes into the prompt. Only a debate longer than this (a
# budget week) has its speeches shortened, each by the same share, so every
# speech and every Fraktion is still in it.
_DEBATE_PROMPT_CHARS = 300_000
_MIN_SPEECH_CHARS = 1500
_CITATIONS_PER_DEBATE = 3
_DESCRIPTION_CHARS = 1500
# Typical Bundestag speaking pace; the debate length is an estimate from the
# protocol text, which carries no timestamps.
_WORDS_PER_MINUTE = 120
_SUGGESTED_QUESTIONS = 3
# A quote is shown whole on a card; longer sentences are dropped, not cut,
# because a cut quote is no longer verbatim.
_QUOTE_MAX_WORDS = 40
# The speeches in the prompt read "Name (party): …", and the model tends to
# copy the suffix into the speaker field.
_PARTY_SUFFIX_RE = re.compile(r"\s*\([^)]*\)\s*$")
_KEY_POINTS = 3
# Sources per bullet or position: the one or two speeches it draws on.
_SOURCES_PER_SENTENCE = 2
_SPEECH_REF = "R"
# The vote connector writes the embed text as "<label>\n\nThemen: …\n\nKontext: <intro>".
_CONTEXT_MARKER = "Kontext: "
# Speakers outside any Fraktion: listed with their speeches, but no position
# is required, since nobody speaks for them as a group.
NO_FRAKTION = frozenset({"fraktionslos", "fraktionslose", "parteilos", "unbekannt"})
# How many items are generated at once.
_CONCURRENCY = 4

# (messages, schema) -> (parsed schema instance, name of the model that wrote it).
StructuredOutputFn = Callable[
    [list[BaseMessage], type[BaseModel]], Coroutine[Any, Any, tuple[Any, str]]
]
T = TypeVar("T")


async def _default_structured_output(
    messages: list[BaseMessage], schema: type[BaseModel]
) -> tuple[Any, str]:
    from ingestion.feed.publication_llms import (  # noqa: PLC0415
        structured_output_from_publication_llms,
    )

    return await structured_output_from_publication_llms(messages, schema)


class FeedBuilder:
    """Runs the LLM steps on one process-wide event loop.

    The shared LLM clients cache connections bound to the loop they first ran
    on, so a per-call ``asyncio.run()`` would close that loop and break the
    next call on the same client.

    ``deadline`` (a ``time.monotonic()`` value) cuts every call still running
    when it passes, including the failover to further models, so a slow model
    cannot carry the run past the job's time cap.
    """

    def __init__(
        self,
        structured_output_fn: Optional[StructuredOutputFn] = None,
        *,
        deadline: Optional[float] = None,
        concurrency: int = _CONCURRENCY,
    ):
        self._fn = structured_output_fn or _default_structured_output
        self._runner = asyncio.Runner()
        self.deadline = deadline
        self.concurrency = concurrency
        # What a call failed to generate. The run still publishes the rest,
        # then exits non-zero, so a broken roster cannot pass as a quiet run.
        self.failed: list[str] = []

    def record_failure(self, what: str, exc: BaseException) -> None:
        """Note ``what`` as failed, unless the time budget cut it: that is the
        planned stop, and the next run picks it up."""
        if not isinstance(exc, TimeoutError):
            self.failed.append(what)

    def close(self) -> None:
        self._runner.close()

    def run(self, coroutine: Coroutine[Any, Any, T]) -> T:
        return self._runner.run(coroutine)

    def call(self, prompt: str, schema: type[BaseModel]) -> tuple[Any, str]:
        """One structured-output call: the parsed result and its model."""
        return self.run(self.acall(prompt, schema))

    async def acall(self, prompt: str, schema: type[BaseModel]) -> tuple[Any, str]:
        messages: list[BaseMessage] = [HumanMessage(content=prompt)]
        return await self.bounded(self._fn(messages, schema))

    async def bounded(self, awaitable: Awaitable[T]) -> T:
        """``awaitable``, cut when the deadline passes: every model call goes
        through here, not only the structured ones."""
        if self.deadline is None:
            return await awaitable
        remaining = self.deadline - time.monotonic()
        if remaining <= 0:
            if inspect.iscoroutine(awaitable):
                awaitable.close()
            raise TimeoutError("time budget spent")
        async with asyncio.timeout(remaining):
            return await awaitable


# ---------------------------------------------------------------------------
# Source units: what the source says a day consists of
# ---------------------------------------------------------------------------


@dataclass
class DebateUnit:
    item_id: str
    agenda: AgendaItem
    protocols: list[DigestProtocol]
    input_hash: str
    # The same sources under the old hash, see ``build_needed``.
    legacy_input_hash: Optional[str] = None

    @property
    def buildable(self) -> bool:
        return self.agenda.ordered


@dataclass
class VoteUnit:
    item_id: str
    payload: dict
    input_hash: str
    legacy_input_hash: Optional[str] = None


@dataclass
class DayPlan:
    day: date
    edition_id: str
    protocols: list[DigestProtocol]
    debates: list[DebateUnit]
    votes: list[VoteUnit]

    @property
    def item_ids(self) -> list[str]:
        return [u.item_id for u in self.debates] + [u.item_id for u in self.votes]


def votes_by_day(vote_payloads: list[dict]) -> dict[date, list[dict]]:
    by_day: dict[date, list[dict]] = {}
    for payload in vote_payloads:
        day = parse_day(payload.get("publish_date"))
        if day is None or payload.get("external_id") is None:
            continue
        by_day.setdefault(day, []).append(payload)
    for payloads in by_day.values():
        payloads.sort(key=lambda p: int(p["external_id"]))
    return by_day


def _item_protocols(item: AgendaItem, sitting: SittingDay) -> list[DigestProtocol]:
    if item.session is None:
        return []
    protocol_id = f"{item.session[0]}/{item.session[1]}"
    return [
        DigestProtocol(protocol_id=p, pdf_url=u)
        for p, u in sitting.protocols
        if p == protocol_id
    ]


def plan_days(
    parliament: Parliament,
    vote_payloads: list[dict],
    sitting_days: dict[date, SittingDay],
) -> list[DayPlan]:
    """Every day with votes or a sitting, newest first, as source units."""
    by_day = votes_by_day(vote_payloads)
    plans: list[DayPlan] = []
    for day in sorted(set(by_day) | set(sitting_days), reverse=True):
        edition_id = edition_doc_id(parliament.id, day)
        sitting = sitting_days.get(day)
        debates: list[DebateUnit] = []
        for item in sitting.agenda_items if sitting else []:
            if item.session is None or not item.slug:
                # Procedural remarks outside any agenda item are no debate.
                logger.info(
                    "%s: %d speech(es) outside any agenda item left out",
                    edition_id,
                    len(item.speeches),
                )
                continue
            assert sitting is not None
            debates.append(
                DebateUnit(
                    item_id=debate_item_id(edition_id, item.session[1], item.slug),
                    agenda=item,
                    protocols=_item_protocols(item, sitting),
                    input_hash=debate_input_hash(item),
                    legacy_input_hash=debate_input_hash(item, legacy=True),
                )
            )
        votes = [
            VoteUnit(
                item_id=vote_item_id(edition_id, int(p["external_id"])),
                payload=p,
                input_hash=vote_input_hash(p),
                legacy_input_hash=vote_input_hash(p, legacy=True),
            )
            for p in by_day.get(day, [])
        ]
        plans.append(
            DayPlan(
                day=day,
                edition_id=edition_id,
                protocols=[
                    DigestProtocol(protocol_id=p, pdf_url=u)
                    for p, u in (sitting.protocols if sitting else [])
                ],
                debates=debates,
                votes=votes,
            )
        )
    return plans


# ---------------------------------------------------------------------------
# Cleaning and grounding model output
# ---------------------------------------------------------------------------


_DEBATE_PREFIX = re.compile(
    r"^(?:Bundestags?-?)?Debatte\s+(?:über|um)\s+(?:(?:die|den|das|der|eine[nm]?)\s+)?",
    re.IGNORECASE,
)
# Below this the rest is no headline of its own ("Debatte über Kitas").
_MIN_HEADLINE_WORDS = 3


def without_debate_prefix(headline: str) -> str:
    """The headline without a leading "Debatte über …", which the prompt
    forbids but a model still writes now and then. "zu" stays: its dative
    leaves a rest that does not read as a headline ("Steigenden Mieten")."""
    match = _DEBATE_PREFIX.match(headline)
    if match is None:
        return headline
    rest = headline[match.end() :].strip()
    if len(rest.split()) < _MIN_HEADLINE_WORDS:
        return headline
    return rest[0].upper() + rest[1:]


def strip_refs(text: str, prefix: str) -> str:
    """Drop ids the model echoed from the prompt ("[S3]", "(S2, S4)") into a
    text; they mean nothing to a reader."""
    pattern = rf"\s*[\[(]?\b{prefix}\d+(?:\s*[,;/]\s*{prefix}\d+)*\b[\])]?"
    return re.sub(pattern, "", text).strip(" ,;:-")


def _normalize_name(name: str) -> str:
    return " ".join(name.casefold().split())


def clean_questions(questions: list[str]) -> list[str]:
    cleaned = [q.strip() for q in questions if q.strip()]
    return list(dict.fromkeys(cleaned))[:_SUGGESTED_QUESTIONS]


def clean_key_points(points: list[KeyPointDraft]) -> list[KeyPointDraft]:
    """The card layout has room for exactly three bullets; any other count is
    dropped rather than padded or cut, so a bullet never goes missing silently."""
    cleaned = [
        p.model_copy(update={"text": strip_refs(p.text, _SPEECH_REF)}) for p in points
    ]
    cleaned = [p for p in cleaned if p.text]
    return cleaned if len(cleaned) == _KEY_POINTS else []


def clean_topics(topics: list[DigestTopic]) -> list[DigestTopic]:
    """At most two distinct topics, primary first; ``other`` when none fit."""
    return list(dict.fromkeys(topics))[:2] or ["other"]


def debate_minutes(speeches: list[Speech]) -> Optional[int]:
    words = sum(len(s.text.split()) for s in speeches)
    return max(1, round(words / _WORDS_PER_MINUTE)) if words else None


def _normalize_text(text: str) -> str:
    return " ".join(text.split()).strip(" \"'„“”‚‘’»«").casefold()


class Fraktionen:
    """Party slugs mapped onto the Fraktion they sit in (CSU -> CDU)."""

    def __init__(self, aliases: dict[str, str]):
        self.aliases = aliases

    def of(self, party_id: str) -> str:
        party_id = party_id.strip().lower()
        return self.aliases.get(party_id, party_id)

    def speeches_by(self, speeches: list[Speech]) -> dict[str, list[Speech]]:
        """Each Fraktion's speeches, Fraktionen in order of their first speech."""
        found: dict[str, list[Speech]] = {}
        for speech in speeches:
            found.setdefault(self.of(speech.party_id), []).append(speech)
        return found


class SpeechRefs:
    """The ids ("R1", "R2", …) that let the model name a debate's speeches:
    their position in the debate, in the order they were given."""

    def __init__(self, speeches: list[Speech]):
        self._refs = {
            s.source_item_id: f"{_SPEECH_REF}{i + 1}" for i, s in enumerate(speeches)
        }
        self._speeches = {f"{_SPEECH_REF}{i + 1}": s for i, s in enumerate(speeches)}

    def ref(self, speech: Speech) -> Optional[str]:
        return self._refs.get(speech.source_item_id)

    def resolve(
        self, refs: list[str], admit: Callable[[Speech], bool] = lambda _: True
    ) -> list[Speech]:
        """The named speeches that exist and pass ``admit``, each once, at
        most ``_SOURCES_PER_SENTENCE``."""
        found: dict[str, Speech] = {}
        for ref in refs:
            speech = self._speeches.get(ref.strip().strip("[]").upper())
            if speech is not None and admit(speech):
                found.setdefault(speech.source_item_id, speech)
        return list(found.values())[:_SOURCES_PER_SENTENCE]


def debate_parties(
    speeches: list[Speech], display: dict[str, PartyDisplay], fraktionen: Fraktionen
) -> list[DebateParty]:
    """Every Fraktion that spoke, with each of its speakers once, linked to
    their first speech: straight from the source, never from the model."""
    parties: list[DebateParty] = []
    for party_id, party_speeches in fraktionen.speeches_by(speeches).items():
        first_by_name: dict[str, Speech] = {}
        for speech in party_speeches:
            if speech.speaker:
                first_by_name.setdefault(_normalize_name(speech.speaker), speech)
        party = party_display_for(party_id, display)
        parties.append(
            DebateParty(
                party_id=party_id,
                party_name=party.name,
                color=party.color,
                speakers=[
                    DigestSpeaker(
                        name=s.speaker,
                        url=s.protocol_page_url or s.pdf_url,
                        video_url=s.video_uri,
                        video_link=s.citation_url if s.video_uri else None,
                        **_speaker_facts(s),
                    )
                    for s in first_by_name.values()
                ],
            )
        )
    return parties


def _speaker_facts(speech: Speech) -> dict[str, Any]:
    return {
        "mdb_id": speech.mdb_id,
        "duration": round(speech.duration) if speech.duration else None,
        "role": speech.role,
    }


def with_speaker_facts(
    parties: list[DebateParty], speeches: list[Speech]
) -> Optional[list[DebateParty]]:
    """The stored speakers with who they are and how long they spoke, read
    from this run's speeches; None when nothing changed. A speaker is the
    first speech under their name, as in ``debate_parties``."""
    first_by_name: dict[str, Speech] = {}
    for speech in speeches:
        if speech.speaker:
            first_by_name.setdefault(_normalize_name(speech.speaker), speech)
    changed = False
    out: list[DebateParty] = []
    for party in parties:
        speakers: list[DigestSpeaker] = []
        for speaker in party.speakers:
            first = first_by_name.get(_normalize_name(speaker.name))
            facts = _speaker_facts(first) if first is not None else {}
            update = {
                key: value
                for key, value in facts.items()
                if value is not None and value != getattr(speaker, key)
            }
            if update:
                speaker = speaker.model_copy(update=update)
                changed = True
            speakers.append(speaker)
        out.append(party.model_copy(update={"speakers": speakers}))
    return out if changed else None


@dataclass
class GroundedPosition:
    text: str
    # The speech ids the model named for it, unchecked.
    sources: list[str]


def ground_positions(
    drafted: list[PartyPositionDraft], spoke: set[str], fraktionen: Fraktionen
) -> dict[str, GroundedPosition]:
    """Position per Fraktion, kept only for Fraktionen that spoke. A second
    entry for the same Fraktion (CSU next to CDU) is dropped: the first text
    stands."""
    positions: dict[str, GroundedPosition] = {}
    for position in drafted:
        party_id = fraktionen.of(position.party_id)
        text = strip_refs(position.position.strip(), _SPEECH_REF)
        if party_id in spoke and text and party_id not in positions:
            positions[party_id] = GroundedPosition(text, position.sources)
    return positions


def key_point_sources(
    points: list[KeyPointDraft],
    refs: SpeechRefs,
    display: dict[str, PartyDisplay],
) -> list[KeyPointSources]:
    """Each bullet's passages, from the speeches the model named for it. A
    bullet whose speeches cannot be resolved gets none rather than a guess."""
    return [
        KeyPointSources(
            sources=[
                locate(point.text, speech, display)
                for speech in refs.resolve(point.sources)
            ]
        )
        for point in points
    ]


def position_sources(
    party_id: str,
    position: GroundedPosition,
    refs: SpeechRefs,
    by_party: dict[str, list[Speech]],
    display: dict[str, PartyDisplay],
    fraktionen: Fraktionen,
) -> list[SpeechSource]:
    """The passages a Fraktion's position comes from, only ever from its own
    speeches. The sentence was checked against exactly those, so when the
    model names none of them, the closest one by wording stands in."""
    speeches = refs.resolve(
        position.sources, lambda s: fraktionen.of(s.party_id) == party_id
    )
    if not speeches:
        closest = best_speech(position.text, by_party.get(party_id, []))
        speeches = [closest] if closest else []
    return [locate(position.text, speech, display) for speech in speeches]


def with_position_sources(
    parties: list[DebateParty],
    positions: dict[str, GroundedPosition],
    refs: SpeechRefs,
    by_party: dict[str, list[Speech]],
    display: dict[str, PartyDisplay],
    fraktionen: Fraktionen,
) -> list[DebateParty]:
    return [
        party.model_copy(
            update={
                "position_sources": position_sources(
                    party.party_id,
                    positions[party.party_id],
                    refs,
                    by_party,
                    display,
                    fraktionen,
                )
            }
        )
        if party.party_id in positions
        else party
        for party in parties
    ]


def ground_quote(
    drafted: Optional[OpeningQuoteDraft],
    speeches: list[Speech],
    display: dict[str, PartyDisplay],
    fraktionen: Fraktionen,
) -> Optional[DigestQuote]:
    """Keep the quote only if it appears verbatim in that speaker's speech
    here, so a paraphrase is never presented as a citation."""
    if drafted is None:
        return None
    quote = _normalize_text(drafted.quote)
    speaker = _normalize_name(_PARTY_SUFFIX_RE.sub("", drafted.speaker))
    if not quote or len(quote.split()) > _QUOTE_MAX_WORDS:
        return None
    for speech in speeches:
        if _normalize_name(speech.speaker or "") != speaker:
            continue
        if quote not in _normalize_text(speech.text):
            continue
        party_id = fraktionen.of(speech.party_id)
        return DigestQuote(
            text=" ".join(drafted.quote.split()).strip(" \"'„“”‚‘’»«"),
            speaker=speech.speaker,
            party_id=party_id,
            party_name=party_display_for(party_id, display).name,
        )
    return None


def opening_party(speeches: list[Speech], fraktionen: Fraktionen) -> Optional[str]:
    """The Fraktion of the debate's first speaker, which is usually the one
    that brought the item onto the agenda."""
    if not speeches or not speeches[0].party_id:
        return None
    return fraktionen.of(speeches[0].party_id)


def citations(
    speeches: list[Speech], label: str, display: dict[str, PartyDisplay]
) -> list[DigestCitation]:
    """The debate's first speeches, each linked to its source: the video,
    else the protocol page it was placed on."""
    found: list[DigestCitation] = []
    seen: set[str] = set()
    for speech in speeches:
        url = (
            speech.citation_url
            if speech.video_uri
            else speech.protocol_page_url or speech.pdf_url
        )
        if not url or url in seen:
            continue
        seen.add(url)
        # The logo is the speaker's own party (CSU, not the Union).
        party = party_display_for(speech.party_id, display)
        found.append(
            DigestCitation(
                title=speech.citation_title or speech.speaker or label,
                url=url,
                speaker=speech.speaker or None,
                party_id=speech.party_id,
                party_name=party.name,
                color=party.color,
                video_url=speech.video_uri,
            )
        )
        if len(found) == _CITATIONS_PER_DEBATE:
            break
    return found


def speeches_block(
    speeches: list[Speech],
    limit: int = _DEBATE_PROMPT_CHARS,
    refs: Optional[SpeechRefs] = None,
) -> str:
    """The speeches as "- Name (party): text", in order, each led by its id
    when ``refs`` is given. Over ``limit``, each is shortened by the same
    share, never below a floor and never dropped."""
    total = sum(len(s.text) for s in speeches) or 1
    share = min(1.0, limit / total)
    lines = []
    for speech in speeches:
        keep = len(speech.text)
        if share < 1.0:
            keep = max(_MIN_SPEECH_CHARS, int(keep * share))
        text = " ".join(speech.text[:keep].split())
        ref = refs.ref(speech) if refs else None
        lead = f"[{ref}] " if ref else ""
        # A minister speaks for the government, not as one of the Fraktion.
        who = ", ".join(p for p in (speech.party_id, speech.role) if p)
        lines.append(f"- {lead}{speech.speaker or 'Unbekannt'} ({who}): {text}")
    return "\n".join(lines)


def speech_ids(agenda: AgendaItem) -> Optional[list[str]]:
    """The corpus ids of the debate's speeches in debate order; None until
    the protocol has put them in order and dropped the twins."""
    return [s.source_item_id for s in agenda.speeches] if agenda.ordered else None


def vote_description(text: str) -> Optional[str]:
    """The poll's intro from the vote chunk text, cut at a sentence end."""
    _, marker, context = text.partition(_CONTEXT_MARKER)
    context = context.strip()
    if not marker or not context:
        return None
    if len(context) <= _DESCRIPTION_CHARS:
        return context
    cut = context[:_DESCRIPTION_CHARS]
    sentence_end = cut.rfind(". ")
    return (cut[: sentence_end + 1] if sentence_end > 0 else cut.rstrip()) + " …"


# ---------------------------------------------------------------------------
# Generation
# ---------------------------------------------------------------------------


def _item_base(parliament: Parliament, edition_id: str, day: date) -> dict[str, Any]:
    return {
        "edition_id": edition_id,
        "parliament": parliament.id,
        "parliament_name": parliament.name,
        "region": parliament.region,
        "date": day,
        "rank": 0,
    }


async def _positions_for(
    builder: FeedBuilder,
    parliament: Parliament,
    agenda: AgendaItem,
    wanted: list[str],
    drafted: list[PartyPositionDraft],
    by_party: dict[str, list[Speech]],
    fraktionen: Fraktionen,
) -> dict[str, GroundedPosition]:
    """The drafted positions of ``wanted`` that the speeches support."""
    grounded = ground_positions(drafted, set(wanted), fraktionen)
    supported = await verify_positions(
        builder,
        parliament.name,
        agenda.label,
        {party_id: g.text for party_id, g in grounded.items()},
        by_party,
    )
    return {p: g for p, g in grounded.items() if p in supported}


async def build_debate(
    builder: FeedBuilder,
    parliament: Parliament,
    plan: DayPlan,
    unit: DebateUnit,
    display: dict[str, PartyDisplay],
    generated_at: datetime,
) -> Optional[FeedItem]:
    """One debate item, or None when a call failed or was cut."""
    agenda = unit.agenda
    speeches = agenda.speeches
    fraktionen = Fraktionen(dict(parliament.party_aliases))
    by_party = fraktionen.speeches_by(speeches)
    required = [p for p in by_party if p not in NO_FRAKTION]
    refs = SpeechRefs(speeches)
    try:
        draft, model = await builder.acall(
            format_debate_prompt(
                parliament.name,
                plan.day.strftime("%d.%m.%Y"),
                agenda.label,
                ", ".join(by_party),
                speeches_block(speeches, refs=refs),
            ),
            DebateDraft,
        )
        positions = await _positions_for(
            builder,
            parliament,
            agenda,
            list(by_party),
            draft.positions,
            by_party,
            fraktionen,
        )
        missing = [p for p in required if p not in positions]
        if missing:
            logger.info("%s: retrying positions for %s", unit.item_id, missing)
            positions.update(
                await _retry_positions(
                    builder, parliament, agenda, missing, by_party, fraktionen, refs
                )
            )
            missing = [p for p in required if p not in positions]
    except Exception as exc:  # noqa: BLE001
        logger.warning("Debate %s not built this run: %s", unit.item_id, exc)
        builder.record_failure(unit.item_id, exc)
        return None
    if missing:
        logger.warning(
            "%s: no verified position for %s; listed without one for now",
            unit.item_id,
            missing,
        )

    parties = with_position_sources(
        debate_parties(speeches, display, fraktionen),
        positions,
        refs,
        by_party,
        display,
        fraktionen,
    )
    key_points = clean_key_points(draft.key_points)
    return FeedItem(
        id=unit.item_id,
        kind="debate",
        **_item_base(parliament, plan.edition_id, plan.day),
        topics=clean_topics(draft.topics),
        debate=DebateFacts(
            protocols=unit.protocols,
            agenda_item=agenda.label,
            citations=citations(speeches, agenda.label, display),
            parties=parties,
            video_url=agenda.video_url,
            debate_minutes=debate_minutes(speeches),
            opened_by=opening_party(speeches, fraktionen),
            opening_quote=ground_quote(
                draft.opening_quote, speeches, display, fraktionen
            ),
            key_point_sources=key_point_sources(key_points, refs, display),
            speech_ids=speech_ids(agenda) or [],
            video_source_url=agenda.video_source_url,
        ),
        content=canonical_content(
            headline=without_debate_prefix(
                strip_refs(draft.headline.strip(), _SPEECH_REF)
            ),
            teaser=strip_refs(draft.summary.strip(), _SPEECH_REF),
            key_points=[p.text for p in key_points],
            positions=[
                LocalizedPosition(party_id=p.party_id, text=positions[p.party_id].text)
                for p in parties
                if p.party_id in positions
            ],
            suggested_questions=clean_questions(draft.suggested_questions),
            generated_by=model,
            generated_at=generated_at,
        ),
        input_hash=unit.input_hash,
        pending_positions=missing,
        position_attempts=1,
        generated_at=generated_at,
    )


async def top_up_positions(
    builder: FeedBuilder,
    parliament: Parliament,
    unit: DebateUnit,
    stored: FeedItem,
    display: dict[str, PartyDisplay],
) -> Optional[FeedItem]:
    """Another attempt at the positions a stored debate still lacks.

    Everything else stays as it was written, so a run that verifies nothing
    new leaves the German text, and with it the translation, untouched. None
    when a call failed or was cut: the stored version stands, and the failed
    call does not count as an attempt.
    """
    fraktionen = Fraktionen(dict(parliament.party_aliases))
    by_party = fraktionen.speeches_by(unit.agenda.speeches)
    pending = [p for p in stored.pending_positions if p in by_party]
    refs = SpeechRefs(unit.agenda.speeches)
    try:
        found = await _retry_positions(
            builder, parliament, unit.agenda, pending, by_party, fraktionen, refs
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("Positions of %s not retried this run: %s", unit.item_id, exc)
        builder.record_failure(unit.item_id, exc)
        return None
    canonical = stored.content[CANONICAL_LOCALE]
    texts = {p.party_id: p.text for p in canonical.positions} | {
        p: g.text for p, g in found.items()
    }
    order = [p.party_id for p in stored.debate.parties] if stored.debate else texts
    content = canonical.model_copy(
        update={
            "positions": [
                LocalizedPosition(party_id=p, text=texts[p])
                for p in order
                if p in texts
            ]
        }
    )
    content.source_hash = content_hash(content)
    debate = stored.debate
    if debate is not None:
        debate = debate.model_copy(
            update={
                "parties": with_position_sources(
                    debate.parties, found, refs, by_party, display, fraktionen
                )
            }
        )
    return stored.model_copy(
        update={
            "debate": debate,
            "content": {**stored.content, CANONICAL_LOCALE: content},
            "pending_positions": [p for p in pending if p not in found],
            "position_attempts": stored.position_attempts + 1,
        }
    )


async def _retry_positions(
    builder: FeedBuilder,
    parliament: Parliament,
    agenda: AgendaItem,
    missing: list[str],
    by_party: dict[str, list[Speech]],
    fraktionen: Fraktionen,
    refs: SpeechRefs,
) -> dict[str, GroundedPosition]:
    """One more attempt for the Fraktionen without a verified position, from
    their own speeches only. Raises when a call fails."""
    speeches = [s for p in missing for s in by_party[p]]
    retried, _ = await builder.acall(
        format_positions_prompt(
            parliament.name,
            agenda.label,
            ", ".join(missing),
            speeches_block(speeches, refs=refs),
        ),
        PositionsDraft,
    )
    return await _positions_for(
        builder, parliament, agenda, missing, retried.positions, by_party, fraktionen
    )


@dataclass
class VoteText:
    title: str
    short_title: str
    summary: Optional[str]
    topics: list[DigestTopic]
    suggested_questions: list[str]
    generated_by: Optional[str] = None


async def enrich_votes(
    builder: FeedBuilder, parliament: Parliament, payloads: list[dict]
) -> tuple[dict[int, Optional[VoteEnrichment]], Optional[str]]:
    """The model's texts per poll id (None where it gave none), and the model."""
    found: dict[int, Optional[VoteEnrichment]] = {}
    refs = {f"V{i + 1}": p for i, p in enumerate(payloads)}
    block = "\n\n".join(
        f"[{ref}] {str(p.get('text') or '')[:_VOTE_CONTEXT_CHARS]}"
        for ref, p in refs.items()
    )
    try:
        result, model = await builder.acall(
            format_vote_prompt(parliament.name, block), VoteEnrichmentBatch
        )
        enriched = {v.ref: v for v in result.votes if v.ref in refs}
    except Exception as exc:  # noqa: BLE001
        logger.warning("Vote enrichment failed for %s: %s", parliament.id, exc)
        for payload in payloads:
            builder.record_failure(f"poll {payload.get('external_id')}", exc)
        enriched, model = {}, None
    for ref, payload in refs.items():
        found[int(payload["external_id"])] = enriched.get(ref)
    return found, model


def vote_item(
    parliament: Parliament,
    plan: DayPlan,
    unit: VoteUnit,
    enrichment: Optional[VoteEnrichment],
    model: Optional[str],
    display: dict[str, PartyDisplay],
    generated_at: datetime,
) -> FeedItem:
    payload = unit.payload
    meta = payload.get("meta") or {}
    title = str(payload.get("citation_title") or "Abstimmung")
    parties = []
    for result in meta.get("vote_results") or []:
        party = party_display_for(str(result.get("party_id")), display)
        parties.append(
            DigestVoteParty(
                party_id=str(result.get("party_id")),
                name=party.name,
                color=party.color,
                yes=int(result.get("yes") or 0),
                no=int(result.get("no") or 0),
                abstain=int(result.get("abstain") or 0),
                no_show=int(result.get("no_show") or 0),
            )
        )
    if enrichment is None:
        text = VoteText(title, title, None, ["other"], [])
    else:
        text = VoteText(
            title=title,
            short_title=enrichment.short_title.strip() or title,
            summary=enrichment.summary.strip() or None,
            topics=clean_topics(enrichment.topics),
            suggested_questions=clean_questions(enrichment.suggested_questions),
            generated_by=model,
        )
    return FeedItem(
        id=unit.item_id,
        kind="vote",
        **_item_base(parliament, plan.edition_id, plan.day),
        topics=text.topics,
        vote=VoteFacts(
            poll_id=int(payload["external_id"]),
            official_title=title,
            outcome=meta.get("motion_outcome"),
            citation_url=payload.get("citation_url"),
            description=vote_description(str(payload.get("text") or "")),
            parties=parties,
        ),
        content=canonical_content(
            headline=text.short_title,
            teaser=text.summary,
            key_points=[],
            positions=[],
            suggested_questions=text.suggested_questions,
            generated_by=text.generated_by,
            generated_at=generated_at,
        ),
        input_hash=None if enrichment is None else unit.input_hash,
        generated_at=generated_at,
    )


async def _bounded(
    semaphore: asyncio.Semaphore,
    out_of_time: Callable[[], bool],
    make: Callable[[], Awaitable[T]],
) -> Optional[T]:
    """Start the work only while there is time left; an item never started
    is built by the next run."""
    async with semaphore:
        if out_of_time():
            return None
        return await make()


async def _build_day(
    builder: FeedBuilder,
    parliament: Parliament,
    plan: DayPlan,
    debates: list[DebateUnit],
    votes: list[VoteUnit],
    display: dict[str, PartyDisplay],
    generated_at: datetime,
    out_of_time: Callable[[], bool],
    top_ups: list[tuple[DebateUnit, FeedItem]],
    answer_only: list[FeedItem],
) -> list[FeedItem]:
    semaphore = asyncio.Semaphore(builder.concurrency)

    def debate_job(unit: DebateUnit) -> Callable[[], Awaitable[Optional[FeedItem]]]:
        return lambda: build_debate(
            builder, parliament, plan, unit, display, generated_at
        )

    def top_up_job(
        unit: DebateUnit, stored: FeedItem
    ) -> Callable[[], Awaitable[Optional[FeedItem]]]:
        return lambda: top_up_positions(builder, parliament, unit, stored, display)

    def vote_job(batch: list[VoteUnit]) -> Callable[[], Awaitable[list[FeedItem]]]:
        async def run() -> list[FeedItem]:
            enriched, model = await enrich_votes(
                builder, parliament, [u.payload for u in batch]
            )
            return [
                vote_item(
                    parliament,
                    plan,
                    unit,
                    enriched.get(int(unit.payload["external_id"])),
                    model,
                    display,
                    generated_at,
                )
                for unit in batch
            ]

        return run

    vote_batches = [
        votes[start : start + _VOTE_BATCH]
        for start in range(0, len(votes), _VOTE_BATCH)
    ]
    debate_results, top_up_results, vote_results = await asyncio.gather(
        asyncio.gather(
            *(_bounded(semaphore, out_of_time, debate_job(u)) for u in debates)
        ),
        asyncio.gather(
            *(
                _bounded(semaphore, out_of_time, top_up_job(u, stored))
                for u, stored in top_ups
            )
        ),
        asyncio.gather(
            *(_bounded(semaphore, out_of_time, vote_job(b)) for b in vote_batches)
        ),
    )
    # Speeches as the units hold them: a stored item reaches here only while
    # its input hash matches, so they are the ones its texts came from.
    speeches = {u.item_id: u.agenda.speeches for u in plan.debates if u.buildable}
    from ingestion.feed.answers import answer_item, needs_answers  # noqa: PLC0415 (imports this module)

    def answer_job(item: FeedItem) -> Callable[[], Awaitable[FeedItem]]:
        return lambda: answer_item(
            builder, parliament.name, item, speeches.get(item.id), display
        )

    built = [item for item in [*debate_results, *top_up_results] if item is not None]
    for batch in vote_results:
        built.extend(batch or [])
    todo = [i for i in [*built, *answer_only] if needs_answers(i)]
    answered = await asyncio.gather(
        *(_bounded(semaphore, out_of_time, answer_job(i)) for i in todo)
    )
    answers = {i.id: i for i in answered if i is not None}
    return [answers.get(item.id, item) for item in [*built, *answer_only]]


def build_day(
    builder: FeedBuilder,
    parliament: Parliament,
    plan: DayPlan,
    debates: list[DebateUnit],
    votes: list[VoteUnit],
    display: dict[str, PartyDisplay],
    *,
    now: Optional[datetime] = None,
    out_of_time: Callable[[], bool] = lambda: False,
    top_ups: Sequence[tuple[DebateUnit, FeedItem]] = (),
    answer_only: Sequence[FeedItem] = (),
) -> list[FeedItem]:
    """Generate the given units of one day, concurrently; returns what was
    built. ``top_ups`` are stored debates that get another attempt at their
    missing positions only, ``answer_only`` stored items at their missing
    answers only (returned as they were when not attempted). A unit missing
    from the result was not built (failed, or the time budget ran out before
    it started)."""
    return builder.run(
        _build_day(
            builder,
            parliament,
            plan,
            [u for u in debates if u.buildable],
            votes,
            display,
            now or datetime.now(timezone.utc),
            out_of_time,
            [(u, stored) for u, stored in top_ups if u.buildable],
            list(answer_only),
        )
    )
