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
import sys

from seed_firestore import ENV, REPO_ROOT, frontend_cache, initialize_firebase

STIMMTS_DIR = REPO_ROOT / "web" / "lib" / "stimmts"
CONTENT_DIR = STIMMTS_DIR / "content"
FIXTURE_PUZZLES_FILE = STIMMTS_DIR / "fixtures" / "puzzles.json"
CACHE_TAG = "stimmts-content"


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


def main() -> None:
    puzzles, puzzle_ids = load_content()
    db = initialize_firebase()
    seed(db, puzzles, puzzle_ids)
    revalidate(getattr(db, "project", None))


if __name__ == "__main__":
    main()
