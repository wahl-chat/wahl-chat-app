# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

from __future__ import annotations

import base64
import json
import subprocess
from pathlib import Path
from typing import Any

import pytest

from ingestion.feed.subtitles import transcribe
from ingestion.feed.subtitles.shift import _words

VIDEO = "https://example.invalid/app1/2/2_h264.mp4"


def test_audio_is_cut_with_the_seek_before_the_input() -> None:
    # An input seek reads only the bytes around the clip, not the whole file.
    command = transcribe.ffmpeg_audio_command(VIDEO, 89.0, 2.5)
    assert command[0] == "ffmpeg"
    # Without it, ffmpeg run from a job reads the job's stdin and can hang.
    assert "-nostdin" in command
    assert command[command.index("-ss") + 1] == "89.0"
    assert command.index("-ss") < command.index("-i")
    assert command[command.index("-i") + 1] == VIDEO
    assert command[command.index("-t") + 1] == "2.5"
    assert command[command.index("-ac") + 1] == "1"
    assert command[command.index("-ar") + 1] == "16000"
    assert command[command.index("-f") + 1] == "wav"
    assert "-vn" in command
    assert command[-1] == "pipe:1"


def test_cut_audio_returns_the_wav_ffmpeg_wrote(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[tuple[list[str], dict[str, Any]]] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        seen.append((command, kwargs))
        return subprocess.CompletedProcess(command, 0, stdout=b"RIFF", stderr=b"")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    assert transcribe.cut_audio(VIDEO, 3.0, 2.5) == b"RIFF"
    command, kwargs = seen[0]
    assert command == transcribe.ffmpeg_audio_command(VIDEO, 3.0, 2.5)
    assert kwargs["timeout"] == 15
    assert kwargs["check"] is True
    assert kwargs["capture_output"] is True


def test_cut_audio_refuses_an_empty_clip(monkeypatch: pytest.MonkeyPatch) -> None:
    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        return subprocess.CompletedProcess(command, 0, stdout=b"", stderr=b"")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    with pytest.raises(transcribe.TranscriptionError):
        transcribe.cut_audio(VIDEO, 3.0, 2.5)


def test_a_slow_host_is_a_transcription_error(monkeypatch: pytest.MonkeyPatch) -> None:
    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        raise subprocess.TimeoutExpired(command, kwargs["timeout"])

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    with pytest.raises(transcribe.TranscriptionError, match="timed out"):
        transcribe.cut_audio(VIDEO, 3.0, 2.5)


def test_a_failed_cut_carries_the_end_of_ffmpeg_s_message(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    stderr = b"x" * 1000 + b"Server returned 404 Not Found"

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        raise subprocess.CalledProcessError(8, command, output=b"", stderr=stderr)

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    with pytest.raises(transcribe.TranscriptionError) as caught:
        transcribe.cut_audio(VIDEO, 3.0, 2.5)
    message = str(caught.value)
    assert "404 Not Found" in message
    assert "x" * 400 not in message


def test_a_failing_whisper_is_a_transcription_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        raise subprocess.CalledProcessError(1, command, output="", stderr="no model")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    transcriber = transcribe.whisper_transcriber("/m.bin", cut=lambda *_: b"RIFF")
    with pytest.raises(transcribe.TranscriptionError, match="no model"):
        transcriber(VIDEO, 1.0, 2.5)


def test_a_missing_whisper_binary_is_a_transcription_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        raise FileNotFoundError(command[0])

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    transcriber = transcribe.whisper_transcriber("/m.bin", cut=lambda *_: b"RIFF")
    with pytest.raises(transcribe.TranscriptionError):
        transcriber(VIDEO, 1.0, 2.5)


def test_whisper_reads_the_clip_and_returns_the_text_it_printed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[list[str]] = []
    written: list[bytes] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        seen.append(command)
        written.append(Path(command[command.index("-f") + 1]).read_bytes())
        assert kwargs["timeout"] and kwargs["check"] is True
        stdout = "\n Sie haben heute\n  gesagt, dass \n\n"
        return subprocess.CompletedProcess(command, 0, stdout=stdout, stderr="")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    monkeypatch.delenv("WHISPER_CLI", raising=False)
    cuts: list[tuple[str, float, float]] = []

    def cut(video_url: str, start: float, duration: float) -> bytes:
        cuts.append((video_url, start, duration))
        return b"RIFFwav"

    heard = transcribe.whisper_transcriber("/models/ggml-base.bin", cut=cut)(
        VIDEO, 89.0, 3.0
    )
    assert heard == "Sie haben heute gesagt, dass"
    assert cuts == [(VIDEO, 89.0, 3.0)]
    assert written == [b"RIFFwav"]
    command = seen[0]
    assert command[0] == "whisper-cli"
    assert command[command.index("-m") + 1] == "/models/ggml-base.bin"
    assert command[command.index("-l") + 1] == "de"
    assert "-nt" in command and "-np" in command


def test_whisper_runs_the_binary_named_in_the_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[str] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        seen.append(command[0])
        return subprocess.CompletedProcess(command, 0, stdout="", stderr="")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    monkeypatch.setenv("WHISPER_CLI", "/opt/whisper/bin/whisper-cli")
    transcribe.whisper_transcriber("/m.bin", cut=lambda *_: b"RIFF")(VIDEO, 0, 1)
    assert seen == ["/opt/whisper/bin/whisper-cli"]


class _Reply:
    def __init__(self, text: str) -> None:
        self.text = text


class _Model:
    def __init__(self, reply: str) -> None:
        self.reply = reply
        self.messages: list[Any] = []

    def invoke(self, messages: list[Any]) -> _Reply:
        self.messages.append(messages)
        return _Reply(self.reply)


def test_gemini_sends_the_clip_as_wav_and_returns_its_plain_text() -> None:
    model = _Model("  Sie haben heute gesagt \n")
    transcriber = transcribe.gemini_transcriber(model=model, cut=lambda *_: b"RIFF")
    assert transcriber(VIDEO, 89.0, 2.5) == "Sie haben heute gesagt"
    (message,) = model.messages[0]
    parts = message.content
    audio = [part for part in parts if part.get("type") == "media"]
    assert audio == [
        {
            "type": "media",
            "mime_type": "audio/wav",
            "data": base64.b64encode(b"RIFF").decode("ascii"),
        }
    ]
    prompt = " ".join(part["text"] for part in parts if part.get("type") == "text")
    assert "German" in prompt and "verbatim" in prompt


def test_gemini_errors_reach_the_caller_as_transcription_errors() -> None:
    class _Failing:
        def invoke(self, messages: list[Any]) -> _Reply:
            raise TimeoutError("slow")

    transcriber = transcribe.gemini_transcriber(
        model=_Failing(), cut=lambda *_: b"RIFF"
    )
    with pytest.raises(transcribe.TranscriptionError, match="slow"):
        transcriber(VIDEO, 1.0, 2.5)


def _whisper_available(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    *,
    binary: bool = True,
    model: bool = True,
) -> Path:
    path = tmp_path / "ggml-base.bin"
    if model:
        path.write_bytes(b"model")
    monkeypatch.setenv("WHISPER_MODEL_PATH", str(path))
    monkeypatch.delenv("WHISPER_CLI", raising=False)
    monkeypatch.setattr(
        transcribe.shutil,
        "which",
        lambda name: f"/usr/bin/{name}" if binary else None,
    )
    return path


def test_default_is_whisper_when_binary_and_model_are_there(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    path = _whisper_available(monkeypatch, tmp_path)
    seen: list[list[str]] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        seen.append(command)
        return subprocess.CompletedProcess(command, 0, stdout="Text", stderr="")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    monkeypatch.setattr(transcribe, "cut_audio", lambda *_: b"RIFF")
    transcriber = transcribe.default_transcriber()
    assert transcriber is not None
    assert transcriber(VIDEO, 1.0, 2.5) == "Text"
    assert seen[0][seen[0].index("-m") + 1] == str(path)


def test_no_default_without_the_whisper_binary(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _whisper_available(monkeypatch, tmp_path, binary=False)
    assert transcribe.default_transcriber() is None


def test_no_default_without_the_model_file(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _whisper_available(monkeypatch, tmp_path, model=False)
    assert transcribe.default_transcriber() is None


def test_no_default_without_a_model_path(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _whisper_available(monkeypatch, tmp_path)
    monkeypatch.delenv("WHISPER_MODEL_PATH")
    assert transcribe.default_transcriber() is None


def test_the_default_looks_up_the_binary_named_in_the_environment(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _whisper_available(monkeypatch, tmp_path)
    looked_up: list[str] = []

    def which(name: str) -> None:
        looked_up.append(name)
        return None

    monkeypatch.setattr(transcribe.shutil, "which", which)
    monkeypatch.setenv("WHISPER_CLI", "/opt/whisper-cli")
    assert transcribe.default_transcriber() is None
    assert looked_up == ["/opt/whisper-cli"]


def test_the_speech_audio_is_downloaded_once_as_mono_16k_wav() -> None:
    command = transcribe.ffmpeg_download_command(VIDEO, "/tmp/x/speech.wav")
    assert command[0] == "ffmpeg"
    assert "-nostdin" in command
    assert command[command.index("-i") + 1] == VIDEO
    assert "-vn" in command
    assert "-ss" not in command
    assert command[command.index("-ac") + 1] == "1"
    assert command[command.index("-ar") + 1] == "16000"
    assert command[command.index("-f") + 1] == "wav"
    assert command[-1] == "/tmp/x/speech.wav"


def test_local_audio_yields_the_file_and_removes_it_afterwards(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[tuple[list[str], dict[str, Any]]] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        seen.append((command, kwargs))
        Path(command[-1]).write_bytes(b"RIFF")
        return subprocess.CompletedProcess(command, 0, stdout=b"", stderr=b"")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    with transcribe.local_audio(VIDEO) as path:
        assert Path(path).read_bytes() == b"RIFF"
    assert not Path(path).exists()
    command, kwargs = seen[0]
    assert command == transcribe.ffmpeg_download_command(VIDEO, path)
    assert kwargs["timeout"] == 120
    assert kwargs["check"] is True


def test_a_failed_download_is_a_transcription_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        raise subprocess.TimeoutExpired(command, kwargs["timeout"])

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    with pytest.raises(transcribe.DownloadTimeout, match="timed out"):
        with transcribe.local_audio(VIDEO):
            pass
    # Still the one type a caller of the recognisers catches.
    assert issubclass(transcribe.DownloadTimeout, transcribe.TranscriptionError)


def test_the_download_timeout_can_be_shortened(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[float] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        seen.append(kwargs["timeout"])
        Path(command[-1]).write_bytes(b"RIFF")
        return subprocess.CompletedProcess(command, 0, stdout=b"", stderr=b"")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    with transcribe.local_audio(VIDEO, timeout=30.0):
        pass
    assert seen == [30.0]


def test_a_failing_download_is_no_download_timeout(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        raise subprocess.CalledProcessError(1, command, stderr=b"404 Not Found")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    with pytest.raises(transcribe.TranscriptionError) as raised:
        with transcribe.local_audio(VIDEO):
            pass
    assert not isinstance(raised.value, transcribe.DownloadTimeout)


def test_an_empty_download_is_a_transcription_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        Path(command[-1]).write_bytes(b"")
        return subprocess.CompletedProcess(command, 0, stdout=b"", stderr=b"")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    with pytest.raises(transcribe.TranscriptionError):
        with transcribe.local_audio(VIDEO):
            pass


def test_probes_are_cut_from_the_local_file(monkeypatch: pytest.MonkeyPatch) -> None:
    # The transcribers take a path where they take a URL: ffmpeg opens either,
    # so a probe cut from the downloaded file costs no request to the host.
    cut: list[list[str]] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess:
        if command[0] == "ffmpeg":
            cut.append(command)
            return subprocess.CompletedProcess(command, 0, stdout=b"RIFF", stderr=b"")
        return subprocess.CompletedProcess(command, 0, stdout="Guten Tag", stderr="")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    heard = transcribe.whisper_transcriber("/m.bin")("/tmp/x/speech.wav", 12.0, 2.5)
    assert heard == "Guten Tag"
    assert cut == [transcribe.ffmpeg_audio_command("/tmp/x/speech.wav", 12.0, 2.5)]


FIXTURE = Path(__file__).parent / "fixtures" / "whisper_dtw.json"


def _fixture() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(FIXTURE.read_text(encoding="utf-8"))
    return data


def test_words_from_whisper_json_joins_tokens_into_words() -> None:
    data = _fixture()
    words = transcribe.words_from_whisper_json(data)
    expected = [w for seg in data["transcription"] for w in _words(seg["text"])]
    assert [w.word for w in words] == expected
    first_tokens = [
        t["t_dtw"] / 100
        for seg in data["transcription"]
        for t in seg["tokens"]
        if t["text"].startswith(" ")
    ]
    assert [w.start for w in words] == first_tokens


def test_words_skip_special_tokens() -> None:
    data = {
        "transcription": [
            {
                "tokens": [
                    {"text": "[_BEG_]", "t_dtw": -1},
                    {"text": " Guten", "t_dtw": 10},
                    {"text": " Tag", "t_dtw": 40},
                    {"text": "[_TT_123]", "t_dtw": -1},
                ]
            }
        ]
    }
    words = transcribe.words_from_whisper_json(data)
    assert [(w.word, w.start) for w in words] == [("guten", 0.1), ("tag", 0.4)]


def test_punctuation_joins_the_current_word() -> None:
    data = {
        "transcription": [
            {
                "tokens": [
                    {"text": " Ja", "t_dtw": 10},
                    {"text": ",", "t_dtw": 20},
                    {"text": " gut", "t_dtw": 30},
                    {"text": ".", "t_dtw": 40},
                ]
            }
        ]
    }
    words = transcribe.words_from_whisper_json(data)
    assert [(w.word, w.start) for w in words] == [("ja", 0.1), ("gut", 0.3)]


def test_words_refuse_missing_dtw() -> None:
    data = {"transcription": [{"tokens": [{"text": " Hallo", "t_dtw": -1}]}]}
    with pytest.raises(transcribe.TranscriptionError):
        transcribe.words_from_whisper_json(data)


def test_word_timer_command(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.delenv("WHISPER_CLI", raising=False)
    seen: list[tuple[list[str], dict[str, Any]]] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess[str]:
        seen.append((command, kwargs))
        out = Path(command[command.index("-of") + 1] + ".json")
        out.write_text(FIXTURE.read_text(encoding="utf-8"), encoding="utf-8")
        return subprocess.CompletedProcess(command, 0, "", "")

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    timer = transcribe.whisper_word_timer("/m/ggml-base.bin", cut=lambda *_: b"RIFF")
    words = timer(VIDEO, 1.0, 14.0)
    command, kwargs = seen[0]
    assert words and words[0].word == "sie"
    assert command[command.index("-m") + 1] == "/m/ggml-base.bin"
    assert command[command.index("-l") + 1] == "de"
    assert command[command.index("-dtw") + 1] == "base"
    for flag in ("-ojf", "-nfa", "-np"):
        assert flag in command
    assert kwargs["timeout"] == 30


def test_word_timer_wraps_process_failures(monkeypatch: pytest.MonkeyPatch) -> None:
    def run(command: list[str], **kwargs: Any) -> None:
        raise subprocess.TimeoutExpired(command, 60)

    monkeypatch.setattr(transcribe.subprocess, "run", run)
    timer = transcribe.whisper_word_timer("/m", cut=lambda *_: b"RIFF")
    with pytest.raises(transcribe.TranscriptionError):
        timer(VIDEO, 0.0, 14.0)


def test_default_word_timer_needs_model_and_binary(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    for name, kwargs in (
        ("ok", {}),
        ("nobin", {"binary": False}),
        ("nomodel", {"model": False}),
    ):
        folder = tmp_path / name
        folder.mkdir()
        _whisper_available(monkeypatch, folder, **kwargs)
        timer = transcribe.default_word_timer()
        assert (timer is not None) == (name == "ok")
    folder = tmp_path / "nopath"
    folder.mkdir()
    _whisper_available(monkeypatch, folder)
    monkeypatch.delenv("WHISPER_MODEL_PATH")
    assert transcribe.default_word_timer() is None
