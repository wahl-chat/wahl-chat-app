"""The Stimmt's? export rebuilds the gitignored working copy from Firestore."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from types import ModuleType

import pytest

_SCRIPTS = Path(__file__).resolve().parents[2] / "firebase" / "scripts"


def _load(name: str) -> ModuleType:
    if str(_SCRIPTS) not in sys.path:
        sys.path.insert(0, str(_SCRIPTS))
    spec = importlib.util.spec_from_file_location(f"_{name}", _SCRIPTS / f"{name}.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


export = _load("export_stimmts")
seed = _load("seed_stimmts")


def test_scheduled_first_then_spares() -> None:
    puzzles, schedule = export.build_content(
        [{"id": "c"}, {"id": "a"}, {"id": "b"}], ["b", "c"]
    )
    assert [puzzle["id"] for puzzle in puzzles] == ["b", "c", "a"]
    assert schedule == {"puzzleIds": ["b", "c"]}


def test_fields_survive_unchanged() -> None:
    puzzle = {
        "id": "x",
        "parties": [{"party": "spd", "yes": 120, "answer": "yes"}],
        "translations": {"en": {"title": "A title", "keyPoints": ["one"]}},
    }
    puzzles, _ = export.build_content([puzzle], ["x"])
    assert puzzles == [puzzle]


def test_refuses_to_overwrite(tmp_path: Path) -> None:
    (tmp_path / "puzzles.json").write_text("[]")
    puzzles = [{"id": "x"}]
    schedule = {"puzzleIds": ["x"]}
    with pytest.raises(FileExistsError):
        export.write_content(tmp_path, puzzles, schedule, force=False)
    export.write_content(tmp_path, puzzles, schedule, force=True)
    assert json.loads((tmp_path / "puzzles.json").read_text()) == puzzles
    assert json.loads((tmp_path / "schedule.json").read_text()) == schedule


def test_round_trip_with_seed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    puzzles, schedule = export.build_content(
        [{"id": "spare"}, {"id": "day1", "title": "Ä"}], ["day1"]
    )
    export.write_content(tmp_path, puzzles, schedule, force=False)
    monkeypatch.setattr(seed, "CONTENT_DIR", tmp_path)
    assert seed.load_content() == (puzzles, ["day1"])
