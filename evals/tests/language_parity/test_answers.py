# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import json

from wahlchat_evals.language_parity.answers import cited_sources, read_events


def _event(data: dict) -> str:
    return json.dumps({"type": "data-chat_event", "data": data})


SOURCES = [
    {"source": "Abstimmung A", "url": "https://a", "page": 1},
    {"source": "Rede B", "url": "https://b", "page": 1},
]


def test_the_final_answer_and_the_last_source_list_are_kept() -> None:
    turn = read_events(
        [
            json.dumps({"type": "text-delta", "id": "t", "delta": "Entwurf"}),
            _event({"type": "sources_ready", "sources": SOURCES[:1]}),
            _event({"type": "sources_ready", "sources": SOURCES}),
            _event(
                {
                    "type": "party_complete",
                    "complete_message": "Geprüft [0].",
                    "status": {"indicator": "success"},
                }
            ),
            "not json",
        ]
    )
    assert turn.text == "Geprüft [0]."
    assert turn.sources == SOURCES
    assert turn.error is None


def test_a_failed_turn_is_an_error() -> None:
    turn = read_events(
        [
            _event({"type": "error", "message": "Fehler"}),
            _event(
                {
                    "type": "party_complete",
                    "complete_message": "Es tut mir Leid",
                    "status": {"indicator": "error", "message": "Fehler"},
                }
            ),
        ]
    )
    assert turn.error == "Fehler"


def test_a_stream_without_its_final_answer_is_an_error() -> None:
    turn = read_events([_event({"type": "sources_ready", "sources": SOURCES})])
    assert turn.error == "the stream ended without party_complete"


def test_citation_numbers_map_to_their_sources_once_each() -> None:
    cited = cited_sources([1, 0, 1, 7], SOURCES)
    assert [source.title for source in cited] == ["Rede B", "Abstimmung A"]
    assert cited[0].key == "https://b|Rede B|1"


def test_an_empty_answer_is_named_as_such() -> None:
    turn = read_events(
        [
            _event({"type": "sources_ready", "sources": SOURCES}),
            _event(
                {
                    "type": "party_complete",
                    "complete_message": "",
                    "status": {"indicator": "success"},
                }
            ),
        ]
    )
    assert turn.error == "the chat returned an empty answer"
