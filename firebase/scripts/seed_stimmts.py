#!/usr/bin/env python3
"""
Upload the Stimmt's? puzzles and their running order to Firestore.

The puzzles are not committed: the reviewed working copy lives in the
gitignored web/lib/stimmts/content/ (puzzles.json, schedule.json), and
Firestore holds what players see:

- stimmts_puzzles/{id}: one doc per puzzle, fields as in web/lib/stimmts/types.ts
- stimmts_schedule/current: {"puzzleIds": [...]}, day 1 first

Run it through `make seed-stimmts` / `make seed-stimmts-local`, which first
check the files against the web app's validator. Puzzles are only ever set,
never deleted: removing a puzzle that has run would break the history of
everyone who played it (see docs/stimmts/CONTENT.md).

In the emulator, without a local working copy, the test fixtures are seeded
instead, so a fresh checkout can play.
"""

import json
import os
import re
import sys
from datetime import date, datetime
from zoneinfo import ZoneInfo

from seed_firestore import ENV, REPO_ROOT, frontend_cache, initialize_firebase

STIMMTS_DIR = REPO_ROOT / "web" / "lib" / "stimmts"
CONTENT_DIR = STIMMTS_DIR / "content"
FIXTURE_PUZZLES_FILE = STIMMTS_DIR / "fixtures" / "puzzles.json"
CACHE_TAG = "stimmts-content"
BERLIN = ZoneInfo("Europe/Berlin")
HISTORY_RULE = 'docs/stimmts/CONTENT.md, "The one rule after launch"'


def berlin_today(now: datetime) -> date:
    """The game's days turn over at midnight in Berlin, not in UTC."""
    return now.astimezone(BERLIN).date()


def days_shown(launch_date: str | None, today_berlin: date) -> int:
    """How many days players have already seen: day 1 is the launch date.

    The switch is ignored: the calendar keeps counting while the game is off,
    and players' saved games still point at those days. A missing launch date
    means the game never launched. One that is not `YYYY-MM-DD` raises, so a
    typo in the console cannot switch the check off.
    """
    if not launch_date:
        return 0
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", launch_date):
        raise ValueError(f"launch_date {launch_date!r} is not YYYY-MM-DD")
    launch = date.fromisoformat(launch_date)
    return max(0, (today_berlin - launch).days + 1)


def history_problems(live_ids: list[str], new_ids: list[str], shown: int) -> list[str]:
    """Every shown day whose puzzle the upload would replace or remove.

    Changing one turns it into a missed day for everyone who played it, and
    changes their Wahlperiode and share images.
    """
    problems = []
    # A day past the end of the live schedule showed the closing screen, not a
    # puzzle, so a late append changes nothing anyone saw.
    for index in range(min(shown, len(live_ids))):
        live = live_ids[index]
        new = new_ids[index] if index < len(new_ids) else "(none)"
        if live != new:
            problems.append(f'Day {index + 1}: live "{live}" would become "{new}"')
    return problems


def project_problem(project: str | None, env: str) -> str | None:
    """Gcloud's default login ignores ENV, so the client may point at the
    other deployment's project. Name the mismatch instead of writing there."""
    expected = frontend_cache.EXPECTED_FIRESTORE_PROJECTS.get(env)
    if expected is None:
        return f"Unknown ENV={env!r}: use dev or prod."
    if project == expected:
        return None
    return (
        f"Firestore project {project!r} does not match ENV={env} "
        f"(expected {expected!r}). Run through `make`, which sets "
        "GOOGLE_CLOUD_PROJECT for ENV."
    )


def load_content() -> tuple[list[dict], list[str]]:
    puzzles_file = CONTENT_DIR / "puzzles.json"
    if puzzles_file.exists():
        print(f"Reading {CONTENT_DIR}")
        puzzles = json.loads(puzzles_file.read_text())
        schedule = json.loads((CONTENT_DIR / "schedule.json").read_text())
        return puzzles, schedule["puzzleIds"]
    if os.getenv("FIRESTORE_EMULATOR_HOST"):
        print(f"No {puzzles_file}: seeding the test fixtures")
        puzzles = json.loads(FIXTURE_PUZZLES_FILE.read_text())
        return puzzles, [puzzle["id"] for puzzle in puzzles]
    sys.exit(f"❌ {puzzles_file} not found: nothing to upload.")


def seed(db, puzzles: list[dict], puzzle_ids: list[str]) -> None:
    batch = db.batch()
    for puzzle in puzzles:
        batch.set(db.collection("stimmts_puzzles").document(puzzle["id"]), puzzle)
    batch.set(
        db.collection("stimmts_schedule").document("current"),
        {"puzzleIds": puzzle_ids},
    )
    batch.commit()
    print(f"🗳️  Seeded {len(puzzles)} puzzles, {len(puzzle_ids)} scheduled days")


def revalidate(firestore_project: str | None) -> None:
    if os.getenv("FIRESTORE_EMULATOR_HOST"):
        return
    try:
        frontend_cache.post_revalidate(
            [], firestore_project=firestore_project, tags=[CACHE_TAG]
        )
    except (
        frontend_cache.RevalidateConfigError,
        frontend_cache.RevalidateRequestError,
    ) as exc:
        print(f"\n⚠️  {exc}")
        print(
            " Firestore is written, but the site may show the old puzzles\n"
            " for up to an hour. Bust the cache with:\n"
            f"   REVALIDATE_SECRET=... ENV={ENV} make seed-stimmts\n"
        )


def check_history(db, puzzle_ids: list[str]) -> None:
    status = db.collection("system_status").document("stimmts").get().to_dict() or {}
    schedule = (
        db.collection("stimmts_schedule").document("current").get().to_dict() or {}
    )
    try:
        shown = days_shown(
            status.get("launch_date"), berlin_today(datetime.now(BERLIN))
        )
    except ValueError as exc:
        sys.exit(f"❌ system_status/stimmts: {exc}. Nothing uploaded.")
    problems = history_problems(schedule.get("puzzleIds", []), puzzle_ids, shown)
    if problems:
        print(f"❌ {shown} days have been shown; this upload would change:")
        for problem in problems:
            print(f"   {problem}")
        sys.exit(
            f"Nothing uploaded. Only days after today may change ({HISTORY_RULE})."
        )


def main() -> None:
    puzzles, puzzle_ids = load_content()
    db = initialize_firebase()
    if not os.getenv("FIRESTORE_EMULATOR_HOST"):
        problem = project_problem(getattr(db, "project", None), ENV)
        if problem:
            sys.exit(f"❌ {problem}")
    if os.getenv("FIRESTORE_EMULATOR_HOST"):
        # Local data comes and goes (fixtures, exports); no player saw it.
        print("Emulator: skipping the check of days already shown")
    else:
        check_history(db, puzzle_ids)
    seed(db, puzzles, puzzle_ids)
    revalidate(getattr(db, "project", None))


if __name__ == "__main__":
    main()
