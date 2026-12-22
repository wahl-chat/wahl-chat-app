# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import asyncio
from typing import Any

import pytest
from pydantic import BaseModel

from ingestion import llm_clients
from ingestion.feed import builder as builder_module
from ingestion.feed import publication_llms


class Answer(BaseModel):
    text: str


def test_feed_texts_go_to_the_publication_roster_without_chat_side_effects(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: dict[str, Any] = {}

    async def fake(
        roster: list, messages: list, schema: type, **kwargs: Any
    ) -> tuple[Any, str]:
        seen.update(roster=roster, kwargs=kwargs)
        return Answer(text="ok"), "entry"

    monkeypatch.setattr(publication_llms, "structured_output_with_failover", fake)
    result, model = asyncio.run(builder_module._default_structured_output([], Answer))
    assert (result.text, model) == ("ok", "entry")
    assert seen["roster"] is publication_llms.publication_llms()
    assert seen["kwargs"] == {}


def test_the_publication_roster_reasons_at_length_on_gemini() -> None:
    roster = publication_llms.publication_llms()
    assert roster
    for entry in roster:
        assert "lite" not in entry.name
        if entry.name.startswith("openai-"):
            # The fallback runs at minimal reasoning.
            assert getattr(entry.model, "reasoning_effort", None) == "minimal"
        else:
            assert (
                getattr(entry.model, "thinking_level", None)
                == publication_llms.PUBLICATION_THINKING
                == "high"
            )


class _Failing:
    def with_structured_output(self, schema: type) -> "_Failing":
        return self

    async def ainvoke(self, messages: list) -> Any:
        raise RuntimeError("quota")


def test_an_exhausted_batch_roster_does_not_flag_the_chat(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    roster = [llm_clients.RosterLLM(name="x", model=_Failing(), priority=1)]  # type: ignore[arg-type]
    monkeypatch.setattr(publication_llms, "publication_llms", lambda: roster)
    flagged: list[bool] = []

    with pytest.raises(Exception, match="All LLMs failed"):
        asyncio.run(
            publication_llms.structured_output_from_publication_llms([], Answer)
        )
    assert flagged == []
    with pytest.raises(Exception, match="All LLMs failed"):
        asyncio.run(
            llm_clients.structured_output_with_failover(
                roster, [], Answer, on_primaries_exhausted=lambda: flagged.append(True)
            )
        )
    assert flagged == [True]


def _roster_names(monkeypatch: pytest.MonkeyPatch, *, vertex: bool) -> set[str]:
    real = publication_llms.gemini

    def gemini(model: str, *, vertex: bool = False, **kwargs: Any) -> Any:
        # Only the Vertex client is faked (it needs real credentials); an AI
        # Studio client is built for real, so building one without a key fails.
        return object() if vertex else real(model, vertex=vertex, **kwargs)

    monkeypatch.setattr(publication_llms, "vertex_enabled", lambda: vertex)
    monkeypatch.setattr(publication_llms, "vertex_project", lambda: "project")
    monkeypatch.setattr(publication_llms, "gemini", gemini)
    return {entry.name for entry in publication_llms._build_publication_llms()}


def test_an_ai_studio_client_cannot_be_built_without_a_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    assert not llm_clients.ai_studio_enabled()
    with pytest.raises(Exception, match="API key"):
        llm_clients.gemini("gemini-3.6-flash")


def test_the_roster_runs_on_vertex_without_an_ai_studio_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    assert _roster_names(monkeypatch, vertex=True) == {
        "vertex-gemini-3.6-flash-high",
        "vertex-gemini-3.7-flash-high",
        "openai-gpt-6.1-terra-minimal",
    }


def test_ai_studio_joins_the_roster_behind_vertex_when_a_key_is_set(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GOOGLE_API_KEY", "key")
    assert _roster_names(monkeypatch, vertex=True) == {
        "vertex-gemini-3.6-flash-high",
        "vertex-gemini-3.7-flash-high",
        "openai-gpt-6.1-terra-minimal",
        "google-gemini-3.6-flash-high",
        "google-gemini-3.7-flash-high",
    }


def test_without_vertex_or_a_key_the_roster_is_openai_alone(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    assert _roster_names(monkeypatch, vertex=False) == {"openai-gpt-6.1-terra-minimal"}


def test_gemini_3_7_leads_each_tier_and_openai_comes_last(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GOOGLE_API_KEY", "key")
    monkeypatch.setattr(publication_llms, "vertex_enabled", lambda: True)
    monkeypatch.setattr(publication_llms, "vertex_project", lambda: "project")
    monkeypatch.setattr(publication_llms, "gemini", lambda *a, **k: object())
    roster = publication_llms._build_publication_llms()
    ordered = [e.name for e in sorted(roster, key=lambda e: -e.priority)]
    assert ordered == [
        "vertex-gemini-3.7-flash-high",
        "vertex-gemini-3.6-flash-high",
        "google-gemini-3.7-flash-high",
        "google-gemini-3.6-flash-high",
        "openai-gpt-6.1-terra-minimal",
    ]


def _google_error(code: int, status: str) -> Exception:
    from langchain_google_genai.chat_models import GoogleAPIError

    return GoogleAPIError(
        code=code,
        response_json={"error": {"code": code, "message": "x", "status": status}},
    )


class _Flaky:
    """Fails with ``errors`` in turn, then answers; records each try's timeout."""

    def __init__(self, *errors: Exception, timeout: float = 120) -> None:
        self.errors, self.timeout, self.tries = list(errors), timeout, []

    def model_copy(self, update: dict) -> "_Flaky":
        copy = _Flaky(timeout=update["timeout"])
        copy.errors, copy.tries = self.errors, self.tries
        return copy

    def with_structured_output(self, schema: type) -> "_Flaky":
        return self

    async def ainvoke(self, messages: list) -> Any:
        self.tries.append(self.timeout)
        if self.errors:
            raise self.errors.pop(0)
        return Answer(text="ok")


def _first(*entries: llm_clients.RosterLLM) -> str:
    return asyncio.run(
        llm_clients.structured_output_with_failover(list(entries), [], Answer)
    )[1]


def _entry(name: str, model: Any, priority: int, retries: int = 0) -> Any:
    return llm_clients.RosterLLM(name, model, priority, retries=retries)


def test_a_deadline_is_tried_again_with_twice_the_time() -> None:
    vertex = _Flaky(_google_error(504, "DEADLINE_EXCEEDED"))
    assert _first(_entry("vertex", vertex, 2, 1), _entry("next", _Flaky(), 1)) == (
        "vertex"
    )
    assert vertex.tries == [120, 240]


def test_a_server_error_is_tried_again_after_a_pause(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    pauses: list[float] = []

    async def pause(seconds: float) -> None:
        pauses.append(seconds)

    monkeypatch.setattr(llm_clients.asyncio, "sleep", pause)
    vertex = _Flaky(_google_error(503, "UNAVAILABLE"))
    assert _first(_entry("vertex", vertex, 2, 1)) == "vertex"
    assert vertex.tries == [120, 120] and pauses == [llm_clients.RETRY_PAUSE_S]


def test_the_roster_moves_on_once_the_retries_are_spent() -> None:
    errors = [_google_error(504, "DEADLINE_EXCEEDED") for _ in range(2)]
    vertex = _Flaky(*errors)
    assert _first(_entry("vertex", vertex, 2, 1), _entry("next", _Flaky(), 1)) == (
        "next"
    )
    assert vertex.tries == [120, 240]


def test_an_error_that_cannot_pass_is_not_tried_again() -> None:
    vertex = _Flaky(ValueError("does not fit the schema"))
    assert _first(_entry("vertex", vertex, 2, 1), _entry("next", _Flaky(), 1)) == (
        "next"
    )
    assert vertex.tries == [120]


def test_only_the_vertex_models_are_tried_again(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GOOGLE_API_KEY", "key")
    monkeypatch.setattr(publication_llms, "vertex_enabled", lambda: True)
    monkeypatch.setattr(publication_llms, "vertex_project", lambda: "project")
    monkeypatch.setattr(publication_llms, "gemini", lambda *a, **k: object())
    retried = {e.name for e in publication_llms._build_publication_llms() if e.retries}
    assert retried == {"vertex-gemini-3.7-flash-high", "vertex-gemini-3.6-flash-high"}
