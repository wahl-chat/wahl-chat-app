# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""LLM client builders and failover shared by the ingestion rosters.

Ingestion cannot import the chat service, so each runner that needs an LLM
keeps its own roster (PledgeTracker headlines, the parliament feed). The way a
client is built and the way a roster fails over live here once, so the
rosters cannot drift apart on Vertex pinning or deprecated parameters.
"""

from __future__ import annotations

import asyncio
import logging
import os
from collections.abc import Callable
from typing import Any, NamedTuple, Optional

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import BaseMessage
from pydantic import SecretStr

from wahlchat_common.gemini_params import without_deprecated_generation_params
from wahlchat_common.vertex_credentials import (
    get_vertex_credentials,
    vertex_location,
    vertex_project,
)

logger = logging.getLogger(__name__)


class RosterLLM(NamedTuple):
    name: str
    model: BaseChatModel
    priority: int
    back_up_only: bool = False
    # Further tries of this model after an error that can pass (rate limit,
    # server error, deadline) before the roster moves on to the next one.
    retries: int = 0


# A short pause before retrying a rate limit or a server error. A deadline is
# retried at once, with twice the time.
RETRY_PAUSE_S = 5.0
_DEADLINE_EXCEEDED = 504


def api_key(name: str) -> Optional[SecretStr]:
    key = os.getenv(name)
    if not key:
        return None
    return SecretStr(key)


def ai_studio_enabled() -> bool:
    """Whether the AI Studio Gemini clients can be built at all.

    They are the fallback behind Vertex, and a client built without
    ``GOOGLE_API_KEY`` raises on construction. A job deployed with Vertex
    alone has no such key, so a roster that builds them unconditionally
    fails before Vertex is ever tried.
    """
    return api_key("GOOGLE_API_KEY") is not None


def gemini(model: str, *, vertex: bool = False, **kwargs: Any) -> Any:
    """Same pin as the chat roster: ``vertexai`` is explicit on both paths.

    An unpinned client follows ``GOOGLE_GENAI_USE_VERTEXAI``, which would
    send the AI Studio fallback at Vertex (no credentials) or drop the Vertex
    tier onto AI Studio (no API key).
    """
    from langchain_google_genai import ChatGoogleGenerativeAI

    # The API rejects these fields on Gemini 3.6 and later.
    # LangChain does not remove them for every affected model.
    kwargs = without_deprecated_generation_params(model, kwargs)

    if vertex:
        return ChatGoogleGenerativeAI(
            model=model,
            max_retries=0,
            vertexai=True,
            credentials=get_vertex_credentials(),
            project=vertex_project(),
            location=vertex_location(),
            labels={"app": "wahl-chat", "tier": "vertex"},
            **kwargs,
        )
    return ChatGoogleGenerativeAI(
        model=model,
        max_retries=0,
        api_key=api_key("GOOGLE_API_KEY"),
        vertexai=False,
        **kwargs,
    )


def openai(model: str, **kwargs: Any) -> Any:
    from langchain_openai import ChatOpenAI

    return ChatOpenAI(
        model=model,
        api_key=api_key("OPENAI_API_KEY"),
        max_retries=0,
        **kwargs,
    )


def _can_pass(exc: Exception) -> bool:
    """Whether another try of the same model could succeed. LangChain marks
    rate limits, server errors and timeouts ``is_retryable``; a refused
    request or an answer that does not fit the schema would fail the same way
    again."""
    return bool(getattr(exc, "is_retryable", False))


async def _invoke(llm: RosterLLM, messages: list[BaseMessage], schema: type) -> Any:
    model: Any = llm.model
    for attempt in range(llm.retries + 1):
        try:
            logger.debug("Invoking LLM %s...", llm.name)
            return await model.with_structured_output(schema).ainvoke(messages)
        except Exception as exc:
            if attempt == llm.retries or not _can_pass(exc):
                raise
            logger.warning("Retrying LLM %s after: %s", llm.name, exc)
            # The client sends its timeout as the server's deadline, so a 504
            # means the answer took longer than we allowed, not an outage: the
            # same deadline would most likely run out again.
            timeout = getattr(model, "timeout", None)
            if getattr(exc, "code", None) == _DEADLINE_EXCEEDED and timeout:
                model = model.model_copy(update={"timeout": timeout * 2})
            else:
                await asyncio.sleep(RETRY_PAUSE_S)
    raise AssertionError("unreachable")


async def structured_output_with_failover(
    roster: list[RosterLLM],
    messages: list[BaseMessage],
    schema: type,
    *,
    on_primaries_exhausted: Optional[Callable[[], None]] = None,
) -> tuple[Any, str]:
    """Run ``schema`` against ``roster``, highest priority first.

    Returns the parsed output and the name of the entry that produced it.
    Each entry is tried ``1 + retries`` times on an error that can pass.
    ``on_primaries_exhausted`` runs once every primary model has failed,
    before the backup-only models are tried. Raises when nothing succeeded.
    """
    llms = sorted(roster, key=lambda item: item.priority, reverse=True)
    backups = [llm for llm in llms if llm.back_up_only]
    primaries = [llm for llm in llms if not llm.back_up_only]
    for llm in primaries:
        try:
            return await _invoke(llm, messages, schema), llm.name
        except Exception as exc:
            logger.warning("Error invoking LLM %s: %s", llm.name, exc)
            continue

    if on_primaries_exhausted is not None:
        on_primaries_exhausted()

    for llm in backups:
        try:
            return await _invoke(llm, messages, schema), llm.name
        except Exception as exc:
            logger.warning("Error invoking LLM %s: %s", llm.name, exc)
    raise Exception("All LLMs failed.")
