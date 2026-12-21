# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Turn subtitle cues into timed sentences, and sentences back into cues.

Cue breaks fall wherever the line is full, not where a sentence ends, so a
cue cannot be translated on its own. The translation works on whole sentences
instead and each keeps the span of the German it came from. Sentences go back
into cues by characters, because English runs longer than German over the same
span: a cue never leaves its sentence's span and never flashes by, so a long
translation costs a third line before it costs a cue the reader cannot finish.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from ingestion.feed.subtitles.vtt import Cue

_SENTENCE_END = re.compile(r"[.!?…]+[\"“”')\]]*(?=\s|$)")
# Speakers say these constantly; a full stop after one ends no sentence.
_ABBREVIATIONS = frozenset(
    "dr prof abg nr art abs bzw bzgl ca usw vgl mio mrd hr fr std ggf evtl inkl "
    "bspw sog str tel mdb dt".split()
)
# After a number these make the full stop an ordinal ("3. Lesung", "1. Januar").
_ORDINAL_NOUNS = frozenset(
    "lesung wahlperiode sitzung beratung runde mal platz quartal halbjahr "
    "jahrhundert reihe stufe etappe".split()
)
_MONTHS = frozenset(
    "januar februar märz april mai juni juli august september oktober november "
    "dezember".split()
)
_OPENERS = "(\"“„'["
_SOFT_BREAK = (",", ";", ":", "—", "–")


@dataclass(frozen=True)
class TimedSentence:
    start: float
    end: float
    text: str


@dataclass(frozen=True)
class _Span:
    begin: int  # offset of the cue's first character in the joined text
    end: int
    cue: Cue


def _time_at(spans: list[_Span], offset: int, *, ends_here: bool) -> float:
    """The time of a character boundary, from its share of the cue's span.

    A sentence end sits after its last character, so at a cue's end it belongs
    to that cue; a sentence start sits on its first character, so at a cue's
    start it belongs to the next one. This keeps the cue edges exact.
    """
    for span in spans:
        inside = (
            span.begin < offset <= span.end
            if ends_here
            else span.begin <= offset < span.end
        )
        if inside:
            share = (offset - span.begin) / (span.end - span.begin)
            return span.cue.start + (span.cue.end - span.cue.start) * share
    return spans[-1].cue.end if ends_here else spans[0].cue.start


def _is_no_break(text: str, match: re.Match[str]) -> bool:
    """Whether a full stop belongs to an abbreviation, initial or ordinal.

    Only a lone "." can: "!", "?" and "…" always end the sentence. A number
    followed by an ordinary capitalised word ("im Jahr 2023. Danach") still
    ends it.
    """
    if match.group().rstrip("\"“”')]") != ".":
        return False
    word_start = text.rfind(" ", 0, match.start()) + 1
    word = text[word_start : match.start()].lstrip(_OPENERS)
    if word.lower() in _ABBREVIATIONS:
        return True
    if len(word) == 1 and word.isalpha():  # an initial, or "z. B."
        return True
    if word.isdigit():
        following = text[match.end() :].split(None, 1)
        if not following:
            return False
        nxt = following[0].strip(_OPENERS + ',;:.!?)]"”“')
        return (
            nxt[:1].islower() or nxt.lower() in _MONTHS or nxt.lower() in _ORDINAL_NOUNS
        )
    return False


def cues_to_sentences(cues: list[Cue]) -> list[TimedSentence]:
    spans: list[_Span] = []
    parts: list[str] = []
    position = 0
    for cue in cues:
        text = " ".join(cue.text.split())
        if not text:
            continue
        spans.append(_Span(position, position + len(text), cue))
        parts.append(text)
        position += len(text) + 1  # the joining space
    if not spans:
        return []
    joined = " ".join(parts)

    boundaries = [
        m.end() for m in _SENTENCE_END.finditer(joined) if not _is_no_break(joined, m)
    ]
    if not boundaries or boundaries[-1] < len(joined):
        boundaries.append(len(joined))

    sentences: list[TimedSentence] = []
    cursor = 0
    for boundary in boundaries:
        raw = joined[cursor:boundary]
        text = raw.strip()
        if text:
            first = cursor + (len(raw) - len(raw.lstrip()))
            sentences.append(
                TimedSentence(
                    _time_at(spans, first, ends_here=False),
                    _time_at(spans, boundary, ends_here=True),
                    text,
                )
            )
        cursor = boundary
    return sentences


def _soft_cut(words: list[str]) -> int:
    """Where to break a full line: after the last punctuation, if that keeps
    at least half the line, else after the last word."""
    total = len(" ".join(words))
    for index in range(len(words) - 1, 0, -1):
        if words[index - 1].endswith(_SOFT_BREAK):
            if len(" ".join(words[:index])) * 2 >= total:
                return index
            break
    return len(words)


def _wrap(text: str, max_line: int) -> list[str]:
    lines: list[str] = []
    current: list[str] = []
    for word in text.split():
        while current and len(" ".join([*current, word])) > max_line:
            cut = _soft_cut(current)
            lines.append(" ".join(current[:cut]))
            current = current[cut:]
        current.append(word)
    if current:
        lines.append(" ".join(current))
    return lines


def _merge_flashes(
    pieces: list[tuple[float, float, str]], min_duration: float
) -> list[tuple[float, float, str]]:
    """Fold the shortest too-short piece into a neighbour until none is left.

    Three lines on screen are better than a subtitle nobody can read.
    """
    while len(pieces) > 1:
        shortest = min(range(len(pieces)), key=lambda i: pieces[i][1] - pieces[i][0])
        if pieces[shortest][1] - pieces[shortest][0] >= min_duration:
            break
        other = shortest + 1 if shortest + 1 < len(pieces) else shortest - 1
        low, high = sorted((shortest, other))
        merged = (
            pieces[low][0],
            pieces[high][1],
            pieces[low][2] + "\n" + pieces[high][2],
        )
        pieces[low : high + 1] = [merged]
    return pieces


def _durations(weights: list[int], span: float, floor: float) -> list[float]:
    """Shares of ``span`` by weight, none below ``floor`` while that is possible.

    A cue the characters would leave a hair short is lifted to the floor and
    the others give up that time, so an even split is never refused for a few
    hundredths of a second.
    """
    shares = [span * w / sum(weights) for w in weights]
    if floor * len(weights) > span:
        return shares
    lifted: set[int] = set()
    while True:
        free = [i for i in range(len(shares)) if i not in lifted]
        room = span - floor * len(lifted)
        free_weight = sum(weights[i] for i in free)
        shares = [
            floor if i in lifted else room * weights[i] / free_weight
            for i in range(len(shares))
        ]
        short = [i for i in free if shares[i] < floor]
        if not short:
            return shares
        lifted.update(short)


def _timed_pieces(
    sentence: TimedSentence, texts: list[str], floor: float = 0.0
) -> list[tuple[float, float, str]]:
    """Give each text its share of the sentence's span, by characters."""
    weights = [len(t.replace("\n", " ")) for t in texts]
    durations = _durations(weights, sentence.end - sentence.start, floor)
    pieces: list[tuple[float, float, str]] = []
    start = sentence.start
    for index, (text, duration) in enumerate(zip(texts, durations)):
        # The last edge is the sentence's own end, not a float sum of shares.
        end = sentence.end if index == len(texts) - 1 else start + duration
        pieces.append((start, end, text))
        start = end
    return pieces


def _balanced_groups(words: list[str], count: int) -> list[list[str]]:
    """Cut the words into ``count`` runs of about equal length in characters."""
    total = len(" ".join(words))
    groups: list[list[str]] = [[]]
    used = 0
    for index, word in enumerate(words):
        remaining_words = len(words) - index
        remaining_groups = count - len(groups)
        target = total * len(groups) / count
        if (
            groups[-1]
            and remaining_groups
            and (used >= target or remaining_words == remaining_groups)
        ):
            groups.append([])
        groups[-1].append(word)
        used += len(word) + 1
    return groups


def _rebalanced(
    sentence: TimedSentence, max_line: int, max_lines: int, min_duration: float
) -> list[tuple[float, float, str]] | None:
    """Fewest cues that each fit ``max_lines`` lines and last ``min_duration``.

    Splitting the words evenly, rather than the wrapped lines, is what lets a
    last short line ("voraus.") share a cue with the words before it instead of
    flashing by alone or being folded into a third line.
    """
    words = sentence.text.split()
    span = sentence.end - sentence.start
    fewest = -(-len(_wrap(sentence.text, max_line)) // max_lines)
    for count in range(fewest, min(len(words), int(span / min_duration)) + 1):
        groups = _balanced_groups(words, count)
        if len(groups) != count:
            continue
        wrapped = [_wrap(" ".join(g), max_line) for g in groups]
        if any(len(lines) > max_lines for lines in wrapped):
            continue
        pieces = _timed_pieces(
            sentence, ["\n".join(lines) for lines in wrapped], min_duration
        )
        if all(end - start >= min_duration - 1e-9 for start, end, _ in pieces):
            return pieces
    return None


def _sentence_cues(
    sentence: TimedSentence, max_line: int, max_lines: int, min_duration: float
) -> list[Cue]:
    """Cues for one sentence, each within ``max_lines`` lines of ``max_line``.

    A cue holds more lines only when the sentence's span cannot hold enough
    cues of ``min_duration`` for its text to fit ``max_lines`` lines each; then
    the shortest cues are folded into their neighbours, since a crowded
    subtitle is better than one that flashes by.
    """
    lines = _wrap(sentence.text, max_line)
    if not lines:
        return []
    pieces = _rebalanced(sentence, max_line, max_lines, min_duration)
    if pieces is None:
        texts = [
            "\n".join(lines[i : i + max_lines]) for i in range(0, len(lines), max_lines)
        ]
        pieces = _merge_flashes(_timed_pieces(sentence, texts), min_duration)
    return [Cue(s, e, t) for s, e, t in pieces]


def sentences_to_cues(
    sentences: list[TimedSentence],
    *,
    max_line: int = 42,
    max_lines: int = 2,
    min_duration: float = 0.7,
) -> list[Cue]:
    cues: list[Cue] = []
    for sentence in sentences:
        cues.extend(_sentence_cues(sentence, max_line, max_lines, min_duration))
    return cues
