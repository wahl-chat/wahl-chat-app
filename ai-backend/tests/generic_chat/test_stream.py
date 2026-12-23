# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""One generic-chat turn end to end, with a scripted FunctionModel in place
of the LLM (AC-3, AC-4, AC-5, AC-6, AC-12, AC-13)."""

from __future__ import annotations

import asyncio
import json
import re
from typing import Any, AsyncIterator, Callable, Optional

import pytest

from src.generic_chat.schemas import GenericChatDeps
from pydantic_ai.messages import (
    ModelMessage,
    ModelRequest,
    ModelResponse,
    TextPart,
    ToolCallPart,
    UserPromptPart,
)
from pydantic_ai.models.function import (
    AgentInfo,
    DeltaToolCall,
    DeltaToolCalls,
    FunctionModel,
)

import src.generic_chat.stream as stream
from src.generic_chat import related
from src.generic_chat.prompt import ANSWER_NOW, with_language
from src.generic_chat.schemas import Language, ProcessChoice, ProcessResult
import src.services.chat.service as service
from src.models.structured_outputs import GroupChatTitleQuickReplyGenerator
from src.routes.chat import ChatRequestDto
from tests.generic_chat.conftest import (
    DEBATE_ID,
    POLL_ID,
    SPEECH_IDS,
    FakeIO,
    feed_item,
    general_context,
    manifesto_payload,
    parties,
    speech_chunk,
    vote_payload,
)

Step = Callable[[list[ModelMessage], AgentInfo], ModelResponse]


class Script:
    """A FunctionModel that plays ``steps`` in order and records each request."""

    def __init__(self, *steps: Step) -> None:
        self.steps = list(steps)
        self.requests: list[tuple[list[ModelMessage], AgentInfo]] = []
        self.model = FunctionModel(self._respond, stream_function=self._stream)

    def _respond(self, messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        self.requests.append((list(messages), info))
        step = self.steps[min(len(self.requests), len(self.steps)) - 1]
        return step(messages, info)

    async def _stream(
        self, messages: list[ModelMessage], info: AgentInfo
    ) -> AsyncIterator[str | DeltaToolCalls]:
        response = self._respond(messages, info)
        for index, part in enumerate(response.parts):
            if isinstance(part, TextPart):
                half = len(part.content) // 2
                yield part.content[:half]
                yield part.content[half:]
            elif isinstance(part, ToolCallPart):
                yield {
                    index: DeltaToolCall(
                        name=part.tool_name,
                        json_args=part.args_as_json_str(),
                        tool_call_id=part.tool_call_id,
                    )
                }


def call(*calls: tuple[str, dict]) -> Step:
    return lambda _m, _i: ModelResponse(
        parts=[
            ToolCallPart(name, args, tool_call_id=f"call-{name}-{n}")
            for n, (name, args) in enumerate(calls)
        ]
    )


def say(text: str) -> Step:
    return lambda _m, _i: ModelResponse(parts=[TextPart(text)])


@pytest.fixture()
def turn_io(fake_io: FakeIO, monkeypatch: pytest.MonkeyPatch) -> FakeIO:
    async def _parties(context_id: str) -> list:
        return parties()

    async def _quick_replies(**_kwargs: Any) -> GroupChatTitleQuickReplyGenerator:
        return GroupChatTitleQuickReplyGenerator(
            chat_title="Mietpreisbremse", quick_replies=["Wer war dagegen?"]
        )

    monkeypatch.setattr(stream, "aget_parties_for_context", _parties)
    monkeypatch.setattr(stream, "generate_chat_title_and_chick_replies", _quick_replies)
    fake_io.votes[POLL_ID] = [vote_payload()]
    fake_io.retrieve_results = {"party_manifesto": [(manifesto_payload("volt"), 0.7)]}
    # The scripted model names ids directly; the id guard has its own tests.
    monkeypatch.setattr(GenericChatDeps, "knows", lambda *_: True)
    return fake_io


def _body(**extra: Any) -> ChatRequestDto:
    return ChatRequestDto.model_validate(
        {
            "session_id": "s-1",
            "context_id": "bundestag-aktuell",
            "user_message": "Wie hat die SPD zur Mietpreisbremse abgestimmt?",
            **extra,
        }
    )


async def _run(
    script: Script, monkeypatch: pytest.MonkeyPatch, **extra: Any
) -> list[Any]:
    monkeypatch.setattr(stream, "resolve_model", lambda: script.model)
    parts = [
        part if part == "[DONE]" else json.loads(part)
        async for part in stream.stream_generic_chat(
            _body(**extra), None, general_context()
        )
    ]
    return parts


def _kinds(parts: list[Any]) -> list[str]:
    kinds = []
    for part in parts:
        if part == "[DONE]":
            kinds.append("[DONE]")
        elif part["type"] == "data-chat_event":
            kinds.append(part["data"]["type"])
        else:
            kinds.append(part["type"])
    return kinds


def _collapse(kinds: list[str]) -> list[str]:
    out: list[str] = []
    for kind in kinds:
        if kind == "party_chunk":
            continue
        if not out or out[-1] != kind or kind not in {"text-delta", "tool_status"}:
            out.append(kind)
    return out


def _events(parts: list[Any], kind: str) -> list[dict]:
    return [
        p["data"]
        for p in parts
        if p != "[DONE]"
        and p["type"] == "data-chat_event"
        and p["data"]["type"] == kind
    ]


async def test_event_order_and_sources(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    script = Script(
        call(
            ("get_vote", {"poll_id": POLL_ID}),
            (
                "search",
                {"query": "Mietpreisbremse", "source_types": ["party_manifesto"]},
            ),
        ),
        say(
            "Die SPD stimmte mit Ja [0]. Volt (nicht im Bundestag) will bezahlbare Mieten [1]."
        ),
    )

    parts = await _run(script, monkeypatch)
    kinds = _kinds(parts)

    assert _collapse(kinds) == [
        "start",
        "start-step",
        "responding_parties",
        "tool_status",
        "sources_ready",
        "text-start",
        "text-delta",
        "text-end",
        "party_complete",
        "quick_replies_title",
        "finish-step",
        "finish",
        "[DONE]",
    ]
    assert _events(parts, "responding_parties")[0]["party_ids"] == ["wahl-chat"]

    statuses = _events(parts, "tool_status")
    assert {(s["tool"], s["state"]) for s in statuses} == {
        ("get_vote", "running"),
        ("search", "running"),
        ("get_vote", "done"),
        ("search", "done"),
    }
    assert {s["label"] for s in statuses if s["tool"] == "get_vote"} == {
        "Suche Abstimmung …",
        "Abstimmung nachgeschlagen",
    }
    assert all(s["session_id"] == "s-1" and s["call_id"] for s in statuses)

    sources = _events(parts, "sources_ready")[0]
    assert sources["party_id"] == "wahl-chat"
    assert [s["source_type"] for s in sources["sources"]] == [
        "vote_record",
        "party_manifesto",
    ]

    complete = _events(parts, "party_complete")[0]
    assert (
        complete["party_id"] == "wahl-chat"
        and complete["status"]["indicator"] == "success"
    )
    text = "".join(
        p["delta"] for p in parts if p != "[DONE]" and p["type"] == "text-delta"
    )
    assert complete["complete_message"] == text
    assert _events(parts, "quick_replies_title")[0]["quick_replies"] == [
        "Wer war dagegen?"
    ]


async def test_citation_numbers_index_sources_ready(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The model cites the id a tool returned; that id is the source's
    0-based position in sources_ready (how the web resolves [n])."""
    seen_ids: dict[str, int] = {}

    def answer(messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        for message in messages:
            for part in getattr(message, "parts", []):
                if part.part_kind == "tool-return":
                    for doc in part.content.documents:
                        seen_ids[doc.source_type] = doc.id
        return ModelResponse(
            parts=[
                TextPart(
                    f"Stimme [{seen_ids['vote_record']}], Programm [{seen_ids['party_manifesto']}]."
                )
            ]
        )

    script = Script(
        call(
            (
                "search",
                {"query": "Mietpreisbremse", "source_types": ["party_manifesto"]},
            )
        ),
        call(("get_vote", {"poll_id": POLL_ID})),
        answer,
    )
    parts = await _run(script, monkeypatch)

    sources = _events(parts, "sources_ready")[-1]["sources"]
    answer_text = _events(parts, "party_complete")[0]["complete_message"]
    cited = [int(n) for n in re.findall(r"\[(\d+)\]", answer_text)]
    assert [sources[n]["source_type"] for n in cited] == [
        "vote_record",
        "party_manifesto",
    ]
    assert cited == [1, 0]


async def test_request_limit_forces_an_answer(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    hidden = 0

    # Like Gemini: still calls a tool from the history once the tools are
    # hidden, and answers on the retry.
    def greedy(_m: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        nonlocal hidden
        hidden += not info.function_tools
        if hidden < 2:
            return ModelResponse(
                parts=[ToolCallPart("search", {"query": "Mieten Berlin"})]
            )
        return ModelResponse(
            parts=[TextPart("Antwort aus den bisherigen Quellen [0].")]
        )

    script = Script(greedy)
    parts = await _run(script, monkeypatch)

    assert [bool(info.function_tools) for _m, info in script.requests] == [
        True,
        True,
        True,
        False,
        False,
    ]
    for messages, _info in script.requests[3:]:
        reminder = messages[-1].parts[-1]
        assert isinstance(reminder, UserPromptPart)
        assert ANSWER_NOW in str(reminder.content)
    complete = _events(parts, "party_complete")[0]
    assert complete["status"]["indicator"] == "success"
    assert complete["complete_message"].startswith("Antwort")


async def test_language_rule_follows_tool_results_without_piling_up(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    script = Script(
        call(("get_vote", {"poll_id": POLL_ID})),
        call(("search", {"query": "Mietpreisbremse"})),
        say("The SPD voted yes [0]."),
    )
    await _run(
        script,
        monkeypatch,
        user_message="How did the SPD vote on the rent cap?",
        language="en",
    )

    rule = "Write the whole answer in English"
    for messages, info in script.requests[1:]:
        last = messages[-1]
        assert isinstance(last, ModelRequest)
        assert isinstance(last.parts[-1], UserPromptPart)
        assert rule in str(last.parts[-1].content)
        assert "Kurz gesagt" in str(last.parts[-1].content)
        reminders = [
            p
            for m in messages
            if isinstance(m, ModelRequest)
            for p in m.parts
            if isinstance(p, UserPromptPart)
            and "Write the whole answer in" in str(p.content)
        ]
        assert len(reminders) == 1
    assert rule in (script.requests[0][1].instructions or "")


def _detected(
    monkeypatch: pytest.MonkeyPatch, found: Optional[Language]
) -> list[tuple[str, list[str], str]]:
    """Fakes the language call: ``found``, or the page's language for None;
    returns what it was asked."""
    asked: list[tuple[str, list[str], str]] = []

    async def detect(
        question: str, earlier: list[str], page: str, model: Any = None
    ) -> Language:
        asked.append((question, list(earlier), page))
        return found or Language.of_page(page)  # type: ignore[arg-type]

    monkeypatch.setattr(stream.answer_language, "detect", detect)
    return asked


@pytest.mark.parametrize(
    ("found", "page", "name", "reply_language"),
    [
        # A clear question wins over the page, German and English included.
        (Language("de", "German", "message"), "en", "German", "Deutsch"),
        (Language("en", "English", "message"), "de", "English", "Englisch"),
        (Language("tr", "Turkish", "history"), "de", "Turkish", "Türkisch"),
        # Nothing clear: the page's language.
        (None, "en", "English", "Englisch"),
    ],
)
async def test_the_answer_and_its_quick_replies_follow_the_detected_language(
    turn_io: FakeIO,
    monkeypatch: pytest.MonkeyPatch,
    found: Optional[Language],
    page: str,
    name: str,
    reply_language: str,
) -> None:
    seen: dict[str, Any] = {}

    async def _quick_replies(**kwargs: Any) -> GroupChatTitleQuickReplyGenerator:
        seen.update(kwargs)
        return GroupChatTitleQuickReplyGenerator(chat_title="t", quick_replies=[])

    monkeypatch.setattr(stream, "generate_chat_title_and_chick_replies", _quick_replies)
    asked = _detected(monkeypatch, found)
    script = Script(say("Antwort."))
    await _run(
        script,
        monkeypatch,
        user_message="Wie hat die SPD abgestimmt?",
        chat_history=[
            {"role": "user", "content": "Why did the Greens vote no?"},
            {"role": "assistant", "content": "…", "party_id": "wahl-chat"},
        ],
        language=page,
    )

    assert asked == [
        ("Wie hat die SPD abgestimmt?", ["Why did the Greens vote no?"], page)
    ]
    assert f"Write the whole answer in {name}" in (
        script.requests[0][1].instructions or ""
    )
    question = str(script.requests[0][0][-1].parts[-1].content)
    assert question == f"Wie hat die SPD abgestimmt?\n\n(Answer in {name}.)"
    assert seen["reply_language"] == reply_language
    assert f"auf {reply_language} formuliert" in seen["quick_reply_guidelines"]


async def test_status_lines_stay_in_the_pages_language(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    _detected(monkeypatch, Language("tr", "Turkish", "message"))
    script = Script(call(("search", {"query": "Rente"})), say("Cevap."))
    parts = await _run(
        script,
        monkeypatch,
        user_message="Rente hakkında ne düşünüyorlar?",
        language="en",
    )

    labels = [e["label"] for e in _events(parts, "tool_status")]
    assert labels and all(
        label in {"Searching sources …", "Sources searched"} for label in labels
    )


async def test_a_slow_detection_leaves_the_page_language(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def detect(*_a: Any, **_k: Any) -> Language:
        await asyncio.sleep(10)
        raise AssertionError("waited too long")

    monkeypatch.setattr(stream.answer_language, "detect", detect)
    monkeypatch.setattr(stream, "_LANGUAGE_TIMEOUT_S", 0.05)
    script = Script(say("Antwort."))
    await _run(script, monkeypatch, user_message="Merz", language="de")

    assert "Write the whole answer in German" in (
        script.requests[0][1].instructions or ""
    )


async def test_anchor_sources_come_first(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    turn_io.feed[DEBATE_ID] = feed_item(DEBATE_ID, "debate", speech_ids=SPEECH_IDS[:1])
    turn_io.speeches = [speech_chunk(SPEECH_IDS[0], 0, "Rede zur Mietpreisbremse.")]
    script = Script(
        call(
            (
                "search",
                {"query": "Mietpreisbremse", "source_types": ["party_manifesto"]},
            )
        ),
        say("In der Debatte begründete die SPD … [0]."),
    )

    parts = await _run(script, monkeypatch, anchor={"feed_item_id": DEBATE_ID})

    statuses = _events(parts, "tool_status")
    assert (statuses[0]["call_id"], statuses[0]["tool"], statuses[0]["state"]) == (
        "anchor",
        "get_debate",
        "running",
    )
    assert _kinds(parts).index("tool_status") < _kinds(parts).index("sources_ready")
    sources = _events(parts, "sources_ready")[0]["sources"]
    assert [s["source_type"] for s in sources] == [
        "parliamentary_speech",
        "party_manifesto",
    ]
    assert "## Bezug" in (script.requests[0][1].instructions or "")
    assert "Schlagzeile" in (script.requests[0][1].instructions or "")


async def test_focus_from_the_request_scopes_search_and_prompt(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    turn_io.feed[DEBATE_ID] = feed_item(DEBATE_ID, "debate", speech_ids=SPEECH_IDS[:1])
    turn_io.speeches = [speech_chunk(SPEECH_IDS[0], 0, "Rede zur Mietpreisbremse.")]
    script = Script(
        call(
            (
                "search",
                {"query": "Mietpreisbremse", "source_types": ["party_manifesto"]},
            )
        ),
        say("Volt will bezahlbare Mieten [1]."),
    )

    await _run(
        script,
        monkeypatch,
        party_ids=["volt", "nope"],
        anchor={"feed_item_id": DEBATE_ID},
    )

    instructions = script.requests[0][1].instructions or ""
    assert (
        "## Fokus\nThe user pinned these parties for this chat:\n- Volt, id volt\n"
        in instructions
    )
    assert "nope" not in instructions
    assert "## Bezug" in instructions
    assert {c["party_id"] for c in turn_io.retrieve_calls} == {"volt"}


async def test_unknown_anchor_answers_normally(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level("INFO")
    script = Script(say("Dazu habe ich keine Quellen."))

    parts = await _run(script, monkeypatch, anchor={"poll_id": 424242})

    assert "anchor miss" in caplog.text
    assert _events(parts, "sources_ready")[0]["sources"] == []
    assert _events(parts, "party_complete")[0]["status"]["indicator"] == "success"
    assert "## Bezug" not in (script.requests[0][1].instructions or "")


async def test_model_failure_ends_with_the_error_contract(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(_m: list[ModelMessage], _i: AgentInfo) -> ModelResponse:
        raise RuntimeError("model down")

    parts = await _run(Script(broken), monkeypatch)

    assert _kinds(parts)[-5:] == [
        "error",
        "party_complete",
        "finish-step",
        "finish",
        "[DONE]",
    ]
    assert _events(parts, "party_complete")[0]["status"]["indicator"] == "error"


async def test_history_drops_old_citations(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    script = Script(say("Ja."))
    await _run(
        script,
        monkeypatch,
        chat_history=[
            {"role": "user", "content": "Frage eins"},
            {
                "role": "assistant",
                "content": "Antwort [0][2, 3].",
                "party_id": "wahl-chat",
            },
            {
                "role": "user",
                "content": "Wie hat die SPD zur Mietpreisbremse abgestimmt?",
            },
        ],
    )
    messages = script.requests[0][0]
    texts = [
        p.content
        for m in messages
        for p in m.parts
        if isinstance(p, (TextPart, UserPromptPart))
    ]
    assert texts == [
        "Frage eins",
        "Antwort.",
        with_language("Wie hat die SPD zur Mietpreisbremse abgestimmt?", "German"),
    ]


# --- routing in the chat service (AC-3) ------------------------------------


async def test_general_context_bypasses_the_party_pipeline(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def _context(_context_id: str):
        return general_context()

    async def _forbidden(*_a: Any, **_k: Any) -> Any:
        raise AssertionError("election pipeline must not run for a general context")

    monkeypatch.setattr(service, "aget_context_by_id", _context)
    monkeypatch.setattr(service, "aget_parties_for_context", _forbidden)
    monkeypatch.setattr(service, "get_question_targets_and_type", _forbidden)
    monkeypatch.setattr(service, "detect_source_filter", _forbidden)
    monkeypatch.setattr(service, "fetch_party_response_stream", _forbidden)
    monkeypatch.setattr(
        stream, "resolve_model", lambda: Script(say("Hallo [0].")).model
    )

    parts = [
        part if part == "[DONE]" else json.loads(part)
        async for part in service.generate_chat_stream(_body(), None)
    ]
    assert _events(parts, "responding_parties")[0]["party_ids"] == ["wahl-chat"]
    assert _events(parts, "party_complete")[0]["status"]["indicator"] == "success"
    assert parts[-1] == "[DONE]"


async def test_open_procedure_choices_become_quick_replies(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    choices = [
        ProcessChoice(vorgang_id="338366", label="Haushaltsbegleitgesetz 2027 (WP 21)"),
        ProcessChoice(vorgang_id="338317", label="Haushaltsgesetz 2027 (WP 21)"),
    ]

    async def _get_process(deps: Any, args: Any, **_: Any) -> ProcessResult:
        return ProcessResult(choices=choices, note="Ask the user.")

    monkeypatch.setattr(stream.agent_module.process, "get_process", _get_process)
    script = Script(
        call(("get_process", {"name": "Haushalt 2027"})),
        say("Welches Verfahren meinst du?"),
    )

    parts = await _run(
        script, monkeypatch, user_message="Wie ist der Stand beim Haushalt 2027?"
    )

    assert _events(parts, "quick_replies_title")[0]["quick_replies"] == [
        c.label for c in choices
    ]
    # Asking which one, not told to answer from what it has.
    messages, info = script.requests[1]
    assert not info.function_tools
    assert ANSWER_NOW not in str(messages[-1].parts[-1].content)


@pytest.fixture()
def related_search(monkeypatch: pytest.MonkeyPatch) -> list[dict]:
    """Switches the feed search on with a fake ``find``; records its calls."""
    calls: list[dict] = []
    monkeypatch.setenv(related.ENV, "on")

    async def _find(query: str, parliament: str) -> list[str]:
        calls.append({"query": query, "parliament": parliament})
        return ["bundestag_2026-11-13_v1", "bundestag_2026-11-12_d1-top3"]

    monkeypatch.setattr(related, "find", _find)
    return calls


async def test_related_items_follow_the_answer(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch, related_search: list[dict]
) -> None:
    script = Script(say("Die SPD stimmte mit Ja."))

    parts = await _run(script, monkeypatch)

    assert related_search == [
        {
            "query": "Wie hat die SPD zur Mietpreisbremse abgestimmt?",
            "parliament": "bundestag",
        }
    ]
    assert _events(parts, "related_items") == [
        {
            "type": "related_items",
            "session_id": "s-1",
            "items": [
                {"id": "bundestag_2026-11-13_v1"},
                {"id": "bundestag_2026-11-12_d1-top3"},
            ],
        }
    ]
    kinds = _kinds(parts)
    assert (
        kinds.index("party_complete")
        < kinds.index("related_items")
        < kinds.index("quick_replies_title")
    )


async def test_no_related_items_when_anchored(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch, related_search: list[dict]
) -> None:
    turn_io.feed[DEBATE_ID] = feed_item(DEBATE_ID, "debate", speech_ids=SPEECH_IDS[:1])
    turn_io.speeches = [speech_chunk(SPEECH_IDS[0], 0, "Rede zur Mietpreisbremse.")]
    script = Script(say("In der Debatte begründete die SPD … [0]."))

    parts = await _run(script, monkeypatch, anchor={"feed_item_id": DEBATE_ID})

    assert related_search == []
    assert _events(parts, "related_items") == []


async def test_no_related_items_without_matches(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch, related_search: list[dict]
) -> None:
    async def _none(query: str, parliament: str) -> list[str]:
        return []

    monkeypatch.setattr(related, "find", _none)
    parts = await _run(Script(say("Hallo!")), monkeypatch)

    assert _events(parts, "related_items") == []
    assert "quick_replies_title" in _kinds(parts)


async def test_related_items_fail_open(
    turn_io: FakeIO,
    monkeypatch: pytest.MonkeyPatch,
    related_search: list[dict],
    caplog: pytest.LogCaptureFixture,
) -> None:
    async def _broken(query: str, parliament: str) -> list[str]:
        raise RuntimeError("qdrant down")

    monkeypatch.setattr(related, "find", _broken)
    parts = await _run(Script(say("Die SPD stimmte mit Ja.")), monkeypatch)

    assert _events(parts, "related_items") == []
    assert _events(parts, "party_complete")[0]["status"]["indicator"] == "success"
    assert "quick_replies_title" in _kinds(parts)
    assert "qdrant down" in caplog.text


async def test_slow_related_search_is_skipped(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch, related_search: list[dict]
) -> None:
    import asyncio

    async def _slow(query: str, parliament: str) -> list[str]:
        await asyncio.sleep(10)
        return ["late"]

    monkeypatch.setattr(related, "find", _slow)
    monkeypatch.setattr(stream, "_RELATED_TIMEOUT_S", 0.01)
    parts = await _run(Script(say("Die SPD stimmte mit Ja.")), monkeypatch)

    assert _events(parts, "related_items") == []
    assert "quick_replies_title" in _kinds(parts)


async def test_related_search_is_cancelled_when_the_turn_fails(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch, related_search: list[dict]
) -> None:
    import asyncio

    cancelled: list[bool] = []

    async def _hanging(query: str, parliament: str) -> list[str]:
        try:
            await asyncio.sleep(10)
        except asyncio.CancelledError:
            cancelled.append(True)
            raise
        return []

    def broken(_m: list[ModelMessage], _i: AgentInfo) -> ModelResponse:
        raise RuntimeError("model down")

    monkeypatch.setattr(related, "find", _hanging)
    parts = await _run(Script(broken), monkeypatch)
    await asyncio.sleep(0)

    assert _events(parts, "related_items") == []
    assert cancelled == [True]


async def test_short_follow_up_does_not_search(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch, related_search: list[dict]
) -> None:
    history = [
        {"role": "user", "content": "Wie hat die SPD zur Mietpreisbremse abgestimmt?"},
        {"role": "assistant", "content": "Mit Ja.", "party_id": "wahl-chat"},
    ]
    await _run(
        Script(say("Mit Nein.")),
        monkeypatch,
        user_message="Und die Grünen?",
        chat_history=history,
    )
    assert related_search == []

    await _run(
        Script(say("Mit Nein.")),
        monkeypatch,
        user_message="Wie haben die Grünen zur Mietpreisbremse abgestimmt?",
        chat_history=history,
    )
    assert len(related_search) == 1


async def test_a_looked_up_vote_stays_among_the_related_items(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch, related_search: list[dict]
) -> None:
    async def _find(query: str, parliament: str) -> list[str]:
        return [f"bundestag_2026-11-13_v{POLL_ID}", "bundestag_2026-11-12_d1-top3"]

    monkeypatch.setattr(related, "find", _find)
    script = Script(
        call(("get_vote", {"poll_id": POLL_ID})), say("Die SPD stimmte mit Ja [0].")
    )

    parts = await _run(script, monkeypatch)

    assert _events(parts, "related_items")[0]["items"] == [
        {"id": f"bundestag_2026-11-13_v{POLL_ID}"},
        {"id": "bundestag_2026-11-12_d1-top3"},
    ]


def _detected_after_first_request(
    monkeypatch: pytest.MonkeyPatch, found: Language
) -> Callable[[Step], Step]:
    """Fakes a language call that ends only once the first model request has
    gone out; returns a wrapper for that request's step."""
    released = asyncio.Event()

    async def detect(*_a: Any, **_k: Any) -> Language:
        await released.wait()
        return found

    monkeypatch.setattr(stream.answer_language, "detect", detect)

    def first(step: Step) -> Step:
        def run(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
            released.set()
            return step(messages, info)

        return run

    return first


def _question(request: tuple[list[ModelMessage], AgentInfo]) -> str:
    return next(
        str(part.content)
        for message in reversed(request[0])
        for part in getattr(message, "parts", [])
        if isinstance(part, UserPromptPart) and str(part.content).startswith("Wie hat")
    )


async def test_the_first_request_does_not_wait_for_the_language(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = _detected_after_first_request(
        monkeypatch, Language("de", "German", "message")
    )
    script = Script(first(call(("search", {"query": "Rente"}))), say("Antwort."))
    parts = await _run(
        script, monkeypatch, user_message="Wie hat die SPD abgestimmt?", language="en"
    )

    # Sent with the page's language, before the detection ended ...
    assert "Write the whole answer in English" in (
        script.requests[0][1].instructions or ""
    )
    # ... every later request with the detected one.
    assert "Write the whole answer in German" in (
        script.requests[1][1].instructions or ""
    )
    assert _question(script.requests[1]).endswith("(Answer in German.)")
    assert _events(parts, "party_complete")[-1]["complete_message"] == "Antwort."


async def test_a_direct_answer_in_a_replaced_guess_is_written_again(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = _detected_after_first_request(
        monkeypatch, Language("de", "German", "message")
    )
    script = Script(first(say("The answer.")), say("Die Antwort."))
    parts = await _run(
        script, monkeypatch, user_message="Wie hat die SPD abgestimmt?", language="en"
    )

    assert len(script.requests) == 2
    assert "Write the whole answer in German" in (
        script.requests[1][1].instructions or ""
    )
    assert _question(script.requests[1]).endswith("(Answer in German.)")
    streamed = "".join(
        p["delta"] for p in parts if p != "[DONE]" and p["type"] == "text-delta"
    )
    assert streamed == "Die Antwort."
    assert _events(parts, "party_complete")[-1]["complete_message"] == "Die Antwort."


async def test_a_direct_answer_in_the_right_guess_streams_once(
    turn_io: FakeIO, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = _detected_after_first_request(
        monkeypatch, Language("en", "English", "page")
    )
    script = Script(first(say("The answer.")), say("unused"))
    parts = await _run(script, monkeypatch, user_message="Wie hat sie?", language="en")

    assert len(script.requests) == 1
    assert _events(parts, "party_complete")[-1]["complete_message"] == "The answer."
