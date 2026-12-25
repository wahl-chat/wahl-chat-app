"""The Stimmt's? upload never changes a day players have already seen, and
never writes to a project other than the one ENV names."""

from __future__ import annotations

import importlib.util
import sys
from datetime import UTC, date, datetime
from pathlib import Path

import pytest

_SCRIPTS = Path(__file__).resolve().parents[2] / "firebase" / "scripts"
if str(_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS))
_spec = importlib.util.spec_from_file_location(
    "_seed_stimmts", _SCRIPTS / "seed_stimmts.py"
)
assert _spec and _spec.loader
seed = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(seed)

LIVE = [f"p{i}" for i in range(30)]


def test_days_shown_counts_launch_day_as_one() -> None:
    assert seed.days_shown("2026-12-05", date(2026, 12, 5)) == 1
    assert seed.days_shown("2026-12-05", date(2027, 1, 3)) == 30
    assert seed.days_shown("2026-12-05", date(2026, 12, 4)) == 0


def test_days_shown_without_a_launch_date_is_zero() -> None:
    assert seed.days_shown(None, date(2027, 1, 3)) == 0
    assert seed.days_shown("", date(2027, 1, 3)) == 0


def test_days_shown_refuses_a_launch_date_it_cannot_read() -> None:
    # The calendar keeps counting while the switch is off, so the switch is
    # no reason to skip the check; a typo in the date must not skip it either.
    for value in ("2026-02-30", "20261205", "5.12.2026"):
        with pytest.raises(ValueError):
            seed.days_shown(value, date(2027, 1, 3))


def test_berlin_today_after_midnight() -> None:
    assert seed.berlin_today(datetime(2027, 1, 3, 23, 30, tzinfo=UTC)) == date(
        2027, 1, 4
    )


def test_appending_is_allowed() -> None:
    assert seed.history_problems(LIVE, [*LIVE, "q1"], 30) == []


def test_changing_a_shown_day_is_refused() -> None:
    new = list(LIVE)
    new[4] = "other"
    problems = seed.history_problems(LIVE, new, 30)
    assert len(problems) == 1
    assert "Day 5" in problems[0]


def test_shortening_is_refused() -> None:
    problems = seed.history_problems(LIVE, LIVE[:20], 21)
    assert len(problems) == 1
    assert "(none)" in problems[0]


def test_future_days_may_change() -> None:
    new = LIVE[:21] + [f"q{i}" for i in range(9)]
    assert seed.history_problems(LIVE, new, 21) == []


def test_days_past_the_live_schedule_were_never_shown() -> None:
    # The game shows its closing screen after the last scheduled day, so an
    # append that lands a day late still changes nothing anyone saw.
    new = LIVE + [f"q{i}" for i in range(30)]
    assert seed.history_problems(LIVE, new, 31) == []
    assert seed.history_problems([], new, 40) == []


def test_project_must_match_env() -> None:
    assert seed.project_problem("wahl-chat", "prod") is None
    assert seed.project_problem("wahl-chat-dev", "dev") is None
    assert "wahl-chat-dev" in seed.project_problem("wahl-chat-dev", "prod")
    assert seed.project_problem(None, "prod") is not None
