# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Read, shift and write WebVTT, and fetch the Bundestag's own subtitle file.

The Bundestag serves one VTT per video next to the MP4, with the same two ids
in both URLs. The files are not uniform: a BOM, CRLF line endings, cue ids,
cue settings and timestamps without hours all occur, and a file whose body is
only the header means the subtitles are not out yet. The parser accepts all of
them, so a variant never turns into a failed run.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Optional

import requests

_VIDEO_URL = re.compile(r"/app(?P<app>\d+)/(?:[^/]+/)*(?P<id>\d+)/(?P=id)_[^/]*\.mp4")
_TIMING = re.compile(
    r"^(?P<start>(?:\d+:)?\d{1,2}:\d{2}\.\d{3})\s*-->\s*"
    r"(?P<end>(?:\d+:)?\d{1,2}:\d{2}\.\d{3})(?:\s.*)?$"
)
_VTT_URL = (
    "https://webtv.bundestag.de/pservices/player/vtt/?application={app}&content={id}"
)


@dataclass(frozen=True)
class Cue:
    start: float
    end: float
    text: str  # lines joined with "\n"


def _seconds(stamp: str) -> float:
    *head, tail = stamp.split(":")
    hours, minutes = (
        (int(head[0]), int(head[1])) if len(head) == 2 else (0, int(head[0]))
    )
    return hours * 3600 + minutes * 60 + float(tail)


def _stamp(seconds: float) -> str:
    # Whole milliseconds first: formatting the float directly can print 59.9995 as 60.000.
    millis = round(seconds * 1000)
    hours, rest = divmod(millis, 3_600_000)
    minutes, rest = divmod(rest, 60_000)
    secs, ms = divmod(rest, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d}.{ms:03d}"


def parse_vtt(body: str) -> list[Cue]:
    normalised = body.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    cues: list[Cue] = []
    # A line of spaces separates blocks too: read as text, it would fold the
    # next cue's timing line into this cue.
    for block in re.split(r"\n[ \t]*\n", normalised):
        cues.extend(_block_cues([line for line in block.split("\n") if line.strip()]))
    return cues


def _block_cues(lines: list[str]) -> list[Cue]:
    # A cue id, when present, is the line above the timing line.
    timing_at = next((i for i, line in enumerate(lines) if _TIMING.match(line)), None)
    if timing_at is None or timing_at > 1:
        return []
    cues: list[Cue] = []
    rest = lines[timing_at:]
    while rest:
        match = _TIMING.match(rest[0])
        if match is None:
            break
        # As in WebVTT, a line with an arrow is never cue text: it ends the
        # cue, and starts the next one when it is a timing line.
        end = next((i for i, line in enumerate(rest[1:], 1) if "-->" in line), None)
        text_lines = rest[1:end]
        text = "\n".join(line.strip() for line in text_lines)
        if text:
            cues.append(Cue(_seconds(match["start"]), _seconds(match["end"]), text))
        rest = rest[end:] if end is not None else []
    return cues


def write_vtt(cues: list[Cue]) -> str:
    blocks = [f"{_stamp(c.start)} --> {_stamp(c.end)}\n{c.text}" for c in cues]
    return "WEBVTT\n\n" + "\n\n".join(blocks) + ("\n" if blocks else "")


def shift_cues(cues: list[Cue], shift: float) -> list[Cue]:
    shifted: list[Cue] = []
    for cue in cues:
        end = cue.end + shift
        if end <= 0:
            continue
        shifted.append(Cue(max(0.0, cue.start + shift), end, cue.text))
    return shifted


def content_id(video_url: str) -> Optional[str]:
    match = _VIDEO_URL.search(video_url)
    return match["id"] if match else None


def bundestag_vtt_url(video_url: str) -> Optional[str]:
    match = _VIDEO_URL.search(video_url)
    if match is None:
        return None
    return _VTT_URL.format(app=match["app"], id=match["id"])


def fetch_bundestag_vtt(video_url: str, *, timeout: float = 15) -> list[Cue]:
    """The Bundestag's cues for a video; ``[]`` when none are published yet.

    Raises ``requests.RequestException`` on a host error, so the caller can
    tell an unreachable host from a file that is not out yet.
    """
    url = bundestag_vtt_url(video_url)
    if url is None:
        return []
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    # The host sends no charset, so requests would guess Latin-1.
    return parse_vtt(response.content.decode("utf-8", errors="replace"))
