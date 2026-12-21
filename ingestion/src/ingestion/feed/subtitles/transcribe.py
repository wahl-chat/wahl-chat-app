# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Speech recognition for the shift probes: what is heard in a short clip.

The feed job times words with `whisper_word_timer` / `default_word_timer`.
The `Transcriber` engines (whisper.cpp run locally, and Gemini with audio
input) remain only for the subtitle eval's old method (`make eval-subtitles`),
which compares them on the same clip, cut by ffmpeg straight from the video
URL, so the engines are all that differs.

The feed job downloads a speech's audio once (`local_audio`) and hands the
transcribers that file's path in place of the URL: ffmpeg opens either, and a
cut from a local file takes milliseconds where one from the video host took
up to half a minute.

Every failure, whether ffmpeg timing out on the video host, whisper failing
or the model call raising, surfaces as one `TranscriptionError`, so a caller
catches one type. It propagates: a failing host is the caller's to count, not
a speech without a shift.
"""

from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import tempfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional, Protocol

from ingestion.feed.subtitles.shift import Transcriber, _words

# A clip needs the file's index and a few seconds around `start`; a cut that
# takes longer is a slow host, not a long file.
_CUT_TIMEOUT_S = 15
# The whole speech's audio: ffmpeg reads the full file from the host, video
# included, since the MP4 interleaves both.
DOWNLOAD_TIMEOUT_S = 120.0
# The base model hears a few seconds in well under a second; this only
# stops a hung process.
_WHISPER_TIMEOUT_S = 30
_GEMINI_TIMEOUT_S = 30
# Word timing runs the model with DTW over a clip of about 14 s, which takes
# a few seconds on the base model; this only stops a hung process.
_WORD_TIMER_TIMEOUT_S = 30
# The longest one word-timing call can take (cut, then recognition): the step
# stops starting calls this long before its deadline so the last one ends by it.
WORD_PROBE_MAX_S = _CUT_TIMEOUT_S + _WORD_TIMER_TIMEOUT_S
# Whisper and Gemini both resample to 16 kHz mono; cutting it that way keeps
# each request small.
_SAMPLE_RATE = 16000
GEMINI_MODEL = "gemini-3.6-flash"
GEMINI_PROMPT = (
    "Transcribe the German speech in this audio clip verbatim. "
    "Reply with the words only, in German: no timestamps, no speaker names, "
    "no comments. If no speech is audible, reply with nothing."
)

# Enough of ffmpeg's or whisper's message to name the cause (an HTTP status,
# a missing model) without the whole log.
_STDERR_TAIL = 300

AudioCutter = Callable[[str, float, float], bytes]


class TranscriptionError(Exception):
    """A clip could not be cut or heard: host timeout, tool or model failure."""


class DownloadTimeout(TranscriptionError):
    """The speech's audio did not arrive within the download's timeout.

    Told apart from other failures because a file that never downloads in
    time is the speech's own trouble as much as the host's, and is counted
    against the speech.
    """


def _tail(stderr: bytes | str | None) -> str:
    if stderr is None:
        return ""
    text = stderr.decode("utf-8", "replace") if isinstance(stderr, bytes) else stderr
    return text.strip()[-_STDERR_TAIL:]


def _process_error(
    what: str, exc: subprocess.SubprocessError | OSError
) -> TranscriptionError:
    if isinstance(exc, subprocess.TimeoutExpired):
        return TranscriptionError(f"{what} timed out after {exc.timeout} s")
    if isinstance(exc, subprocess.CalledProcessError):
        return TranscriptionError(
            f"{what} exited with {exc.returncode}: {_tail(exc.stderr)}"
        )
    return TranscriptionError(f"{what} failed: {exc}")


def ffmpeg_audio_command(video_url: str, start: float, duration: float) -> list[str]:
    # `-ss` before `-i` seeks in the input, so ffmpeg fetches only the
    # bytes around the clip; after `-i` it would read the file from the start.
    return [
        "ffmpeg",
        # A job's stdin is not ours: ffmpeg reading it can stall the cut.
        "-nostdin",
        "-v",
        "error",
        "-ss",
        str(start),
        "-i",
        video_url,
        "-t",
        str(duration),
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(_SAMPLE_RATE),
        "-f",
        "wav",
        "pipe:1",
    ]


def cut_audio(video_url: str, start: float, duration: float) -> bytes:
    """The clip from `start` for `duration` seconds, as mono 16 kHz WAV."""
    try:
        result = subprocess.run(
            ffmpeg_audio_command(video_url, start, duration),
            capture_output=True,
            timeout=_CUT_TIMEOUT_S,
            check=True,
        )
    except (subprocess.SubprocessError, OSError) as exc:
        raise _process_error(f"ffmpeg cut at {start} s", exc) from exc
    if not result.stdout:
        raise TranscriptionError(f"ffmpeg wrote no audio for {video_url}#t={start}")
    return result.stdout


def ffmpeg_download_command(video_url: str, path: str) -> list[str]:
    return [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-i",
        video_url,
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(_SAMPLE_RATE),
        "-f",
        "wav",
        path,
    ]


@contextmanager
def local_audio(
    video_url: str, *, timeout: float = DOWNLOAD_TIMEOUT_S
) -> Iterator[str]:
    """The speech's audio as a mono 16 kHz WAV file, removed on exit.

    A cut from the video host costs a request each, and slow ones took up to
    half a minute; a speech's probes all come from this one download.
    """
    with tempfile.TemporaryDirectory() as folder:
        path = str(Path(folder) / "speech.wav")
        try:
            subprocess.run(
                ffmpeg_download_command(video_url, path),
                capture_output=True,
                timeout=timeout,
                check=True,
            )
        except subprocess.TimeoutExpired as exc:
            raise DownloadTimeout(
                f"ffmpeg download of {video_url} timed out after {timeout} s"
            ) from exc
        except (subprocess.SubprocessError, OSError) as exc:
            raise _process_error(f"ffmpeg download of {video_url}", exc) from exc
        if not Path(path).is_file() or Path(path).stat().st_size == 0:
            raise TranscriptionError(f"ffmpeg wrote no audio for {video_url}")
        yield path


def _whisper_cli() -> str:
    return os.getenv("WHISPER_CLI") or "whisper-cli"


def _one_line(text: str) -> str:
    return " ".join(text.split())


def whisper_transcriber(
    model_path: str, *, cut: Optional[AudioCutter] = None
) -> Transcriber:
    """whisper.cpp's CLI on each clip, German forced: auto-detection on a
    2.5 s clip mistakes names and loanwords for another language."""

    def transcribe(video_url: str, start: float, duration: float) -> str:
        audio = (cut or cut_audio)(video_url, start, duration)
        # whisper-cli reads its audio from a file only.
        with tempfile.TemporaryDirectory() as folder:
            clip = Path(folder) / "clip.wav"
            clip.write_bytes(audio)
            try:
                result = subprocess.run(
                    [
                        _whisper_cli(),
                        "-m",
                        model_path,
                        "-f",
                        str(clip),
                        "-l",
                        "de",
                        "-nt",
                        "-np",
                    ],
                    capture_output=True,
                    text=True,
                    timeout=_WHISPER_TIMEOUT_S,
                    check=True,
                )
            except (subprocess.SubprocessError, OSError) as exc:
                raise _process_error("whisper", exc) from exc
        return _one_line(result.stdout)

    return transcribe


class _ChatModel(Protocol):
    def invoke(self, messages: list[Any]) -> Any: ...


def _gemini_model() -> _ChatModel:
    from ingestion.llm_clients import gemini
    from wahlchat_common.vertex_credentials import vertex_enabled

    # Recognition needs no reasoning; minimal thinking keeps each call short.
    model: _ChatModel = gemini(
        GEMINI_MODEL,
        vertex=vertex_enabled(),
        thinking_level="minimal",
        timeout=_GEMINI_TIMEOUT_S,
    )
    return model


def _reply_text(reply: Any) -> str:
    text = reply.text
    return str(text() if callable(text) else text)


def gemini_transcriber(
    *, model: Optional[_ChatModel] = None, cut: Optional[AudioCutter] = None
) -> Transcriber:
    """Gemini on Vertex (AI Studio when Vertex is not configured), with the
    clip as an inline WAV part and plain text back."""
    from langchain_core.messages import HumanMessage

    chat = model if model is not None else _gemini_model()

    def transcribe(video_url: str, start: float, duration: float) -> str:
        audio = base64.b64encode((cut or cut_audio)(video_url, start, duration)).decode(
            "ascii"
        )
        message = HumanMessage(
            content=[
                {"type": "text", "text": GEMINI_PROMPT},
                {"type": "media", "mime_type": "audio/wav", "data": audio},
            ]
        )
        try:
            reply = chat.invoke([message])
        except Exception as exc:
            raise TranscriptionError(f"Gemini: {type(exc).__name__}: {exc}") from exc
        return _one_line(_reply_text(reply))

    return transcribe


def whisper_from_env() -> Optional[Transcriber]:
    """whisper.cpp when its binary (`WHISPER_CLI`, default `whisper-cli`) is
    on the PATH and `WHISPER_MODEL_PATH` names an existing model file."""
    model_path = os.getenv("WHISPER_MODEL_PATH")
    if not model_path or not Path(model_path).is_file():
        return None
    if shutil.which(_whisper_cli()) is None:
        return None
    return whisper_transcriber(model_path)


def default_transcriber() -> Optional[Transcriber]:
    """The whisper.cpp `Transcriber`, or None when it is not available here.

    Kept for the eval's old method only; the feed job uses `default_word_timer`.
    """
    return whisper_from_env()


@dataclass(frozen=True)
class HeardWord:
    """A lower-case word the recogniser heard and when it starts in the clip."""

    word: str
    start: float


WordTimer = Callable[[str, float, float], list[HeardWord]]


def _is_special_token(text: str) -> bool:
    # whisper.cpp marks its control tokens as `[_BEG_]` or `[_TT_123]`.
    return text.startswith("[_") and text.endswith("]")


def words_from_whisper_json(data: dict[str, Any]) -> list[HeardWord]:
    """Words with start times from whisper-cli's full JSON (`-ojf -dtw`).

    A token that begins with a space starts a word; the rest, punctuation
    included, continues it. The start is the first token's DTW time, which
    follows the audio far more closely than the segment offsets. DTW is applied
    only with flash attention off: otherwise every time is -1, and timing
    words at -0.01 s would pass as a real result, so it is refused.
    """
    groups: list[tuple[float, str]] = []
    for segment in data.get("transcription", []):
        for token in segment.get("tokens", []):
            text = str(token.get("text", ""))
            if _is_special_token(text):
                continue
            if text.startswith(" ") or not groups:
                if not _words(text):
                    continue
                dtw = token.get("t_dtw", -1)
                if dtw < 0:
                    raise TranscriptionError(
                        "whisper gave no DTW word times (flash attention on?)"
                    )
                groups.append((dtw / 100, text))
            else:
                start, joined = groups[-1]
                groups[-1] = (start, joined + text)
    return [
        HeardWord(word=word, start=start)
        for start, text in groups
        for word in _words(text)
    ]


def whisper_word_timer(
    model_path: str,
    *,
    dtw_preset: str = "base",
    cut: Optional[AudioCutter] = None,
) -> WordTimer:
    """whisper.cpp with DTW token timestamps on each clip, German forced."""

    def time_words(video_url: str, start: float, duration: float) -> list[HeardWord]:
        audio = (cut or cut_audio)(video_url, start, duration)
        with tempfile.TemporaryDirectory() as folder:
            clip = Path(folder) / "clip.wav"
            clip.write_bytes(audio)
            prefix = Path(folder) / "out"
            try:
                subprocess.run(
                    [
                        _whisper_cli(),
                        "-m",
                        model_path,
                        "-f",
                        str(clip),
                        "-l",
                        "de",
                        "-np",
                        "-ojf",
                        # DTW silently yields no times with flash attention on.
                        "-nfa",
                        "-dtw",
                        dtw_preset,
                        "-of",
                        str(prefix),
                    ],
                    capture_output=True,
                    text=True,
                    timeout=_WORD_TIMER_TIMEOUT_S,
                    check=True,
                )
                data = json.loads(
                    prefix.with_suffix(".json").read_text(encoding="utf-8")
                )
            except (subprocess.SubprocessError, OSError, ValueError) as exc:
                if isinstance(exc, (subprocess.SubprocessError, OSError)):
                    raise _process_error("whisper", exc) from exc
                raise TranscriptionError(
                    f"whisper wrote unreadable JSON: {exc}"
                ) from exc
        return words_from_whisper_json(data)

    return time_words


def default_word_timer() -> Optional[WordTimer]:
    """The word timer when whisper.cpp is available here, under the same
    environment rules as `whisper_from_env`."""
    model_path = os.getenv("WHISPER_MODEL_PATH")
    if not model_path or not Path(model_path).is_file():
        return None
    if shutil.which(_whisper_cli()) is None:
        return None
    return whisper_word_timer(model_path)
