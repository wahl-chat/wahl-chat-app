#!/usr/bin/env python3
"""
Download the Stimmt's? puzzles and their running order from Firestore into the
gitignored working copy, web/lib/stimmts/content/ (puzzles.json, schedule.json).

Firestore is the source of truth: the working copy exists only on the machine
that last uploaded. Editing from a missing or stale copy and uploading it would
overwrite the live puzzles, so rebuild it with this script first:

    make export-stimmts              # dev
    make export-stimmts ENV=prod     # production (read-only)

It never writes to Firestore, and refuses to overwrite an existing working copy
unless run with --force, so local edits are never lost by accident.
"""

import json
import os
import sys
from pathlib import Path

from seed_firestore import ENV, initialize_firebase
from seed_stimmts import CONTENT_DIR, project_problem


def build_content(
    puzzles: list[dict], puzzle_ids: list[str]
) -> tuple[list[dict], dict]:
    """The working copy's two files. Scheduled puzzles come first, in running
    order, so the library reads like the game; spares follow, sorted by id."""
    by_id = {puzzle["id"]: puzzle for puzzle in puzzles}
    scheduled = [by_id[puzzle_id] for puzzle_id in puzzle_ids if puzzle_id in by_id]
    spares = sorted(
        (puzzle for puzzle in puzzles if puzzle["id"] not in set(puzzle_ids)),
        key=lambda puzzle: puzzle["id"],
    )
    return [*scheduled, *spares], {"puzzleIds": list(puzzle_ids)}


def write_content(
    content_dir: Path, puzzles: list[dict], schedule: dict, force: bool
) -> None:
    files = {"puzzles.json": puzzles, "schedule.json": schedule}
    existing = [name for name in files if (content_dir / name).exists()]
    if existing and not force:
        raise FileExistsError(
            f"{', '.join(existing)} already in {content_dir}; "
            "rerun with --force to replace the working copy"
        )
    content_dir.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (content_dir / name).write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n"
        )


def main() -> None:
    db = initialize_firebase()
    if not os.getenv("FIRESTORE_EMULATOR_HOST"):
        problem = project_problem(getattr(db, "project", None), ENV)
        if problem:
            sys.exit(f"❌ {problem}")
    puzzles = [doc.to_dict() for doc in db.collection("stimmts_puzzles").stream()]
    schedule_doc = db.collection("stimmts_schedule").document("current").get()
    puzzle_ids = (schedule_doc.to_dict() or {}).get("puzzleIds", [])
    missing = [
        puzzle_id
        for puzzle_id in puzzle_ids
        if puzzle_id not in {p["id"] for p in puzzles}
    ]
    if missing:
        sys.exit(f"❌ Scheduled puzzles missing from the library: {missing}")
    library, schedule = build_content(puzzles, puzzle_ids)
    try:
        write_content(CONTENT_DIR, library, schedule, force="--force" in sys.argv)
    except FileExistsError as exc:
        sys.exit(f"❌ {exc}")
    project = getattr(db, "project", "the emulator")
    print(
        f"Exported {len(library)} puzzles, {len(puzzle_ids)} scheduled days "
        f"from {project} into {CONTENT_DIR}"
    )


if __name__ == "__main__":
    main()
