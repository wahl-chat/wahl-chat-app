# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Each question through the chat's own turn, as a reader asks it.

``stream_generic_chat`` runs unchanged: language detection, the agent, the
citation check, related items, quick replies. From its events this keeps the
final answer (after the citation check) and the source list. The texts of
those sources never leave the turn; the one call that receives them all is
``citation_check.check``, so it is observed for the turn and called through
unchanged.
"""

from __future__ import annotations

import json
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any, Iterable, Iterator, Optional, Sequence

from wahlchat_evals.language_parity.results import (
    Answer,
    CitedSource,
    Language,
    SourceText,
)

CONTEXT_ID = "bundestag-aktuell"


@dataclass
class Turn:
    """What a turn's events carry."""

    text: str = ""
    sources: list[dict] = field(default_factory=list)
    error: Optional[str] = None
    completed: bool = False


def read_events(payloads: Iterable[str]) -> Turn:
    """The final answer, the last source list and any error, from the
    stream's payloads (bare JSON, app events inside ``data-chat_event``)."""
    turn = Turn()
    for payload in payloads:
        try:
            part = json.loads(payload)
        except ValueError:
            continue
        if not isinstance(part, dict) or part.get("type") != "data-chat_event":
            continue
        data = part.get("data") or {}
        kind = data.get("type")
        if kind == "sources_ready":
            turn.sources = list(data.get("sources") or [])
        elif kind == "party_complete":
            turn.completed = True
            turn.text = str(data.get("complete_message") or "")
            status = data.get("status") or {}
            if status.get("indicator") == "error" and turn.error is None:
                turn.error = str(status.get("message") or "the turn failed")
        elif kind == "error":
            turn.error = str(data.get("message") or "the turn failed")
    if not turn.completed and turn.error is None:
        turn.error = "the stream ended without party_complete"
    elif turn.error is None and not turn.text.strip():
        # Named here: the chat skips its citation check for an empty answer,
        # so ``ask`` would otherwise report its source texts as not captured.
        turn.error = "the chat returned an empty answer"
    return turn


def source_key(entry: dict) -> str:
    """The same document under the same key in both languages; the chat's
    source registry tells sources apart the same way."""
    return f"{entry.get('url')}|{entry.get('source')}|{entry.get('page')}"


def cited_sources(numbers: Sequence[int], sources: Sequence[dict]) -> list[CitedSource]:
    """The sources behind citation numbers, once each, in citation order."""
    cited: dict[str, CitedSource] = {}
    for number in numbers:
        if 0 <= number < len(sources):
            entry = sources[number]
            key = source_key(entry)
            cited.setdefault(
                key, CitedSource(key=key, title=str(entry.get("source") or key))
            )
    return list(cited.values())


async def load_context() -> Any:
    """The general chat's context, read the way the backend reads it."""
    # Importing the Firebase service loads ai-backend/.env, before anything
    # else reads the environment.
    from src.services.firebase_service import aget_context_by_id

    context = await aget_context_by_id(CONTEXT_ID)
    if context is None:
        raise SystemExit(f"context {CONTEXT_ID} missing: seed the Firestore emulator")
    return context


def chat_model_name() -> Optional[str]:
    from src.generic_chat.stream import resolve_model

    return getattr(resolve_model(), "model_name", None)


def require_citation_check() -> None:
    """The source texts are read off the citation check, so it must run."""
    from src.generic_chat import citation_check

    if not citation_check.enabled():
        raise SystemExit(
            f"{citation_check.ENV}=off: the answers' source texts cannot be read; "
            "unset it for this run"
        )


@contextmanager
def _source_texts_seen() -> Iterator[list[SourceText]]:
    from src.generic_chat import citation_check

    seen: list[SourceText] = []
    original = citation_check.check

    async def observed(answer: str, sources: Any, *args: Any, **kwargs: Any) -> Any:
        seen[:] = [SourceText(id=s.id, title=s.title, text=s.text) for s in sources]
        return await original(answer, sources, *args, **kwargs)

    citation_check.check = observed  # type: ignore[assignment]
    try:
        yield seen
    finally:
        citation_check.check = original  # type: ignore[assignment]


async def ask(
    question: str, language: Language, context: Any, session_id: str
) -> Answer:
    """One opening question through the chat's own turn."""
    from src.generic_chat import citation_check
    from src.generic_chat.stream import stream_generic_chat
    from src.routes.chat import ChatRequestDto

    body = ChatRequestDto(
        session_id=session_id,
        context_id=context.context_id,
        user_message=question,
        language=language,
    )
    payloads: list[str] = []
    try:
        with _source_texts_seen() as seen:
            async for payload in stream_generic_chat(body, None, context):
                payloads.append(payload)
    except Exception as exc:  # noqa: BLE001 (one failed turn stays in the results)
        return Answer(error=f"{type(exc).__name__}: {exc}")
    turn = read_events(payloads)
    answer = Answer(
        text=turn.text, sources=turn.sources, source_texts=list(seen), error=turn.error
    )
    if answer.error:
        return answer
    if answer.sources and not answer.source_texts:
        # Sources were registered but none reached the citation check: the
        # stream no longer hands them over where this eval reads them.
        answer.error = "source texts not captured from citation_check.check"
        return answer
    numbers = [n for s in citation_check.cited_sentences(answer.text) for n in s.cited]
    answer.cited = cited_sources(numbers, answer.sources)
    return answer
