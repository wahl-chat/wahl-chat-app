# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import os
from pathlib import Path

import pytest

from ingestion.env_file import load_env_file

_KEY = "VERTEX_SA_JSON_FILE"


@pytest.fixture
def env_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    # Another directory as cwd: the case that used to miss the key.
    monkeypatch.chdir(tmp_path)
    folder = tmp_path / "ai-backend"
    folder.mkdir()
    for key in (_KEY, "WAHLCHAT_ENV_FILE_TEST", "VERTEX_SA_JSON", "VERTEX_REQUIRED"):
        monkeypatch.delenv(key, raising=False)
    return folder


def test_a_relative_key_path_is_read_next_to_the_env_file(env_dir: Path) -> None:
    env = env_dir / ".env"
    env.write_text(f"{_KEY}=vertex-sa.json\nWAHLCHAT_ENV_FILE_TEST=1\n")
    try:
        assert load_env_file(env) == env
        assert os.environ[_KEY] == str(env_dir.resolve() / "vertex-sa.json")
        assert os.environ["WAHLCHAT_ENV_FILE_TEST"] == "1"
    finally:
        os.environ.pop(_KEY, None)
        os.environ.pop("WAHLCHAT_ENV_FILE_TEST", None)
        os.environ.pop("VERTEX_REQUIRED", None)


def test_an_absolute_key_path_is_kept(env_dir: Path) -> None:
    env = env_dir / ".env"
    env.write_text(f"{_KEY}=/keys/vertex-sa.json\n")
    try:
        load_env_file(env)
        assert os.environ[_KEY] == "/keys/vertex-sa.json"
    finally:
        os.environ.pop(_KEY, None)
        os.environ.pop("VERTEX_REQUIRED", None)


def test_an_exported_key_path_wins_and_stays_as_given(
    env_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env = env_dir / ".env"
    env.write_text(f"{_KEY}=vertex-sa.json\n")
    monkeypatch.setenv(_KEY, "exported/vertex-sa.json")
    try:
        load_env_file(env)
        assert os.environ[_KEY] == "exported/vertex-sa.json"
    finally:
        os.environ.pop("VERTEX_REQUIRED", None)


def test_a_configured_vertex_key_makes_the_run_strict(env_dir: Path) -> None:
    env = env_dir / ".env"
    env.write_text(f"{_KEY}=vertex-sa.json\n")
    try:
        load_env_file(env)
        assert os.environ["VERTEX_REQUIRED"] == "1"
    finally:
        os.environ.pop(_KEY, None)
        os.environ.pop("VERTEX_REQUIRED", None)


def test_an_exported_opt_out_stays(
    env_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env = env_dir / ".env"
    env.write_text(f"{_KEY}=vertex-sa.json\n")
    monkeypatch.setenv("VERTEX_REQUIRED", "0")
    try:
        load_env_file(env)
        assert os.environ["VERTEX_REQUIRED"] == "0"
    finally:
        os.environ.pop(_KEY, None)


def test_no_vertex_key_stays_lenient(env_dir: Path) -> None:
    env = env_dir / ".env"
    env.write_text("WAHLCHAT_ENV_FILE_TEST=1\n")
    try:
        load_env_file(env)
        assert "VERTEX_REQUIRED" not in os.environ
    finally:
        os.environ.pop("WAHLCHAT_ENV_FILE_TEST", None)


def test_every_cli_loads_its_env_through_this_helper() -> None:
    # A CLI with its own load_dotenv reads a relative key path against the
    # working directory and is not strict, so its calls can quietly leave
    # Vertex.
    source = Path(__file__).resolve().parents[1] / "src" / "ingestion"
    own = [
        str(path.relative_to(source))
        for path in source.rglob("*.py")
        if path.name != "env_file.py" and "from dotenv import" in path.read_text()
    ]
    assert own == []
