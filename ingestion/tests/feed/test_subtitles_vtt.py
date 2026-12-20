# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from __future__ import annotations

import pytest
import requests

from ingestion.feed.subtitles import vtt
from ingestion.feed.subtitles.vtt import (
    Cue,
    bundestag_vtt_url,
    content_id,
    fetch_bundestag_vtt,
    parse_vtt,
    shift_cues,
    write_vtt,
)

REAL = (
    "WEBVTT \n\n00:00:07.340 --> 00:00:10.339\nSehr geehrter Herr Präsident!\n"
    "Meine sehr geehrten Kollegen!\n\n00:00:11.540 --> 00:00:14.510\n"
    "Ich glaube, Frau Lang, Sie haben\neindeutig das Thema verfehlt oder die\n"
)
VIDEO = (
    "https://cldf-od.r53.cdn.tv1.eu/1000153copo/ondemand/app144277506/145293313/"
    "7655857/7655857_h264_1280_720_3000kb_baseline_de_3000.mp4"
)


def test_parses_bundestag_cues() -> None:
    assert parse_vtt(REAL)[0] == Cue(
        7.34, 10.339, "Sehr geehrter Herr Präsident!\nMeine sehr geehrten Kollegen!"
    )


def test_parses_bom_crlf_ids_settings_and_short_times() -> None:
    body = "\ufeffWEBVTT\r\n\r\n1\r\n00:07.340 --> 00:10.339 line:85%\r\nHallo\r\n"
    assert parse_vtt(body) == [Cue(7.34, 10.339, "Hallo")]


def test_skips_note_blocks() -> None:
    body = "WEBVTT\n\nNOTE hi\n00:01.000 --> 00:02.000\n\n00:03.000 --> 00:04.000\nx\n"
    assert parse_vtt(body) == [Cue(3.0, 4.0, "x")]


def test_a_whitespace_only_line_separates_cues() -> None:
    body = (
        "WEBVTT\n\n00:01.000 --> 00:02.000\nHallo Welt\n \n"
        "00:03.000 --> 00:04.000\nZweite Zeile\n\t\n"
    )
    assert parse_vtt(body) == [
        Cue(1.0, 2.0, "Hallo Welt"),
        Cue(3.0, 4.0, "Zweite Zeile"),
    ]


def test_cue_text_ends_at_a_line_with_an_arrow() -> None:
    # As in WebVTT: a timing line is never cue text, even without a blank
    # line before it, and starts the next cue.
    body = (
        "WEBVTT\n\n00:01.000 --> 00:02.000\nHallo Welt\n"
        "00:03.000 --> 00:04.000\nZweite Zeile\n"
    )
    assert parse_vtt(body) == [
        Cue(1.0, 2.0, "Hallo Welt"),
        Cue(3.0, 4.0, "Zweite Zeile"),
    ]
    broken = "WEBVTT\n\n00:01.000 --> 00:02.000\nHallo\nkaputt --> x\nRest\n"
    assert parse_vtt(broken) == [Cue(1.0, 2.0, "Hallo")]


def test_empty_body_has_no_cues() -> None:
    assert parse_vtt("WEBVTT \n") == []
    assert parse_vtt("") == []


def test_round_trip() -> None:
    assert parse_vtt(write_vtt(parse_vtt(REAL))) == parse_vtt(REAL)


def test_write_starts_with_header_and_uses_hours() -> None:
    out = write_vtt([Cue(7.34, 10.339, "a")])
    assert out.startswith("WEBVTT\n\n00:00:07.340 --> 00:00:10.339\na")


def test_shift_clamps_and_drops() -> None:
    assert shift_cues([Cue(0.5, 1.0, "a"), Cue(2.0, 3.0, "b")], -1.5) == [
        Cue(0.5, 1.5, "b")
    ]


def test_url_from_video() -> None:
    assert bundestag_vtt_url(VIDEO) == (
        "https://webtv.bundestag.de/pservices/player/vtt/"
        "?application=144277506&content=7655857"
    )
    assert content_id(VIDEO) == "7655857"


def test_url_none_for_other_hosts() -> None:
    assert bundestag_vtt_url("https://example.org/a.mp4") is None
    assert content_id("https://example.org/a.mp4") is None


class _Response:
    def __init__(self, content: bytes, fail: bool = False) -> None:
        self.content = content
        self._fail = fail

    def raise_for_status(self) -> None:
        if self._fail:
            raise requests.HTTPError("boom")


def test_fetch_decodes_utf8_without_charset(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, object] = {}

    def fake_get(url: str, timeout: float) -> _Response:
        seen["url"] = url
        return _Response(REAL.encode("utf-8"))

    monkeypatch.setattr(vtt.requests, "get", fake_get)
    cues = fetch_bundestag_vtt(VIDEO)
    assert cues[0].text.startswith("Sehr geehrter Herr Präsident!")
    assert "content=7655857" in str(seen["url"])


def test_fetch_empty_file_is_no_cues(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        vtt.requests, "get", lambda url, timeout: _Response(b"WEBVTT \n")
    )
    assert fetch_bundestag_vtt(VIDEO) == []


def test_fetch_raises_on_host_error(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        vtt.requests, "get", lambda url, timeout: _Response(b"", fail=True)
    )
    with pytest.raises(requests.RequestException):
        fetch_bundestag_vtt(VIDEO)


def test_fetch_other_host_makes_no_request(monkeypatch: pytest.MonkeyPatch) -> None:
    def boom(url: str, timeout: float) -> _Response:
        raise AssertionError("no request expected")

    monkeypatch.setattr(vtt.requests, "get", boom)
    assert fetch_bundestag_vtt("https://example.org/a.mp4") == []
