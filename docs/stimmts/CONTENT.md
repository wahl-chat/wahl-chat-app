# Stimmt's? — changing the puzzles

How to swap, add or reorder puzzles, and what must never change once the game
is live. For how the game is built, see [DESIGN.md](DESIGN.md); for the on/off
switch, see the Stimmt's? section in [AGENTS.md](../../AGENTS.md).

## Where the puzzles live

The game reads the puzzles from Firestore, not from the repository:

- **`stimmts_puzzles/{id}`** is the library: every reviewed puzzle, including
  spares that are not scheduled. Each one is identified by its `id`.
- **`stimmts_schedule/current`** is the running order: `puzzleIds`, a list of
  puzzle ids. The first id is day 1, the second day 2, and so on. The game
  lasts as many days as the list is long.

You edit them in a working copy, two files in `web/lib/stimmts/content/`
(gitignored, never committed): `puzzles.json` (the library, a list of
puzzles) and `schedule.json` (`{"puzzleIds": [...]}`). Upload them with:

```bash
REVALIDATE_SECRET=... make seed-stimmts            # dev (wahl-chat-dev)
REVALIDATE_SECRET=... make seed-stimmts ENV=prod   # production, asks first
```

It runs the checks (below) first and uploads nothing if they fail. It sets
every puzzle and the running order, and then clears the site's cache so
players see the change at once. Without `REVALIDATE_SECRET` the site picks it
up within an hour. It never deletes a puzzle from Firestore; remove one in
the console if you really must (see the rule below).

Firestore is the source of truth. Before editing, rebuild the working copy
from it, or the next upload overwrites newer puzzles with older ones:

```bash
make export-stimmts            # from dev
make export-stimmts ENV=prod   # from production, read-only
```

It refuses to replace an existing working copy unless run with
`ARGS=--force`. Both scripts work on the project that matches `ENV`
(`wahl-chat-dev` or `wahl-chat`) and refuse any other, since gcloud's default
login would otherwise pick its own default project.

Day 1 is the launch date set in Firestore (`system_status/stimmts`), so day N
is the launch date plus N − 1 days, counted in Berlin time. The puzzles contain
no dates at all.

**Uploaded means approved.** Everything in the library reaches players,
answers included, so only upload a puzzle once a person has reviewed it (see
the checklist below).

## The one rule after launch

**Only change days that have not been shown yet.** Today's day number is the
number of days since the launch date, plus one. Positions up to and including
today are history:

- Replacing a past day's id turns that day into a missed day for everyone who
  played it, and changes what their Wahlperiode and share images show.
- Moving an already shown puzzle to a later day makes it appear as already
  played on that day.
- Removing a shown puzzle from `puzzles.json` breaks the history the same way.

Everything after today can be swapped, reordered or removed freely. Before the
launch, everything can change. An upload takes effect at once, with no review
or deploy in between. `make seed-stimmts` therefore compares the running order
with the live one and uploads nothing if a day already shown (counted in
Berlin time from the launch date, whether the switch is on or off) would
change. It also refuses a launch date that is not `YYYY-MM-DD`. Days past the
end of the live order were never shown, so appending after the last day is
still allowed. The emulator skips the check.

## Adding a season

The game runs for as many days as the running order lists. To continue it,
append: 30 more ids make days 31 to 60.

1. `make export-stimmts ENV=prod` for a current working copy.
2. Choose the votes and write the puzzles as under "Add a new vote".
3. Append their ids to `schedule.json`. Never touch the earlier ids.
4. Upload to dev, play the change-over in preview (`?day=30`, `?day=31`),
   then upload to production before the last day of the current run.

Day 31 starts a new Wahlperiode: the chamber and the urn start empty at
„Tag 1 von 30“. The numbers continue (Nr. 31), so share links and past days
keep working. Finished Stimmkarten stay in the deck, and unlocked Stile stay,
since they count every finished game.

## Swap a puzzle for a spare

1. Find a spare: a puzzle in `puzzles.json` whose `id` is not in
   `schedule.json`.
2. In `schedule.json`, replace the id you want to drop with the spare's id, at
   the same position.
3. Upload with `make seed-stimmts`.

The dropped puzzle can stay in `puzzles.json` as a spare.

## Add a new vote

1. Pick a roll-call vote (namentliche Abstimmung) of the 21st Bundestag from
   [puzzle-selection.md](puzzle-selection.md), which lists every one with its
   voting pattern, or on
   [Abgeordnetenwatch](https://www.abgeordnetenwatch.de/bundestag/21/abstimmungen).
   The selection rules are in DESIGN.md under "Choosing the votes".
2. Add its poll id and the reason to `PICKS` in
   `ingestion/scripts/stimmts/selection.py`, and run the exporter from
   `ingestion/` (it needs `DIP_API_KEY` in `ingestion/.env` or
   `ai-backend/.env`):

   ```bash
   PYTHONPATH=src:../packages/wahlchat-common/src:scripts uv run python -m stimmts.export
   ```

   It writes a draft to `ingestion/scripts/stimmts/output/drafts.json`
   (never committed): the counts, answers and Drucksache filled in from the
   official records, the text fields empty, and `_review.notes` on anything to
   check. It also regenerates `puzzle-selection.md`. `--refresh` fetches
   everything again; `--no-dip` skips the Drucksachen and needs no key.
3. Copy the draft into `puzzles.json` without `_review`, write the text, and
   check the rest against the sources. The fields are defined and documented
   in `web/lib/stimmts/types.ts`:
   - `id`: a short slug, unique and never reused.
   - `pollId`: the vote's Abgeordnetenwatch poll id, a positive whole number,
     unique across puzzles (the validator refuses a puzzle without one, or a
     repeat). The exporter writes it. For a puzzle added by hand, it is the
     number in the poll's API URL, `abgeordnetenwatch.de/api/v2/polls/<id>`,
     and the key of the `PICKS` entry from step 2. The chat card
     anchors the general chat on it.
   - `voteDate`, `outcome`, and per party the counts (`yes`, `no`, `abstain`,
     `noShow`) and the `answer`: copied from the vote's page.
   - `unaffiliated`: members without a Fraktion, so the chamber adds up to all
     630 seats.
   - `parties`: exactly `linke`, `spd`, `gruene`, `cdu`, `afd`, in that order.
   - `title`, `topic`, `briefing`, `yesMeans`: written by us (see the checklist).
   - `shortName`: the feed card's name for the puzzle (see "Short name").
   - `keyPoints` (optional): three short bullets for the front of the
     briefing card, each with its source page (see below). The `briefing`
     moves into „Mehr Info“ (it expands on phones and is the card's back
     side on desktop).
   - `document` (optional): the Drucksache as printed on its cover. Leave it
     out if it cannot be verified; the briefing then uses the plain layout.
   - `source`: the vote's Abgeordnetenwatch page.
4. Add its id to `schedule.json` (or leave it out as a spare).
5. Upload with `make seed-stimmts`.

## Topics

The `topic` is a short German word, like `Energie` or `Migration`. The game
shows it with the feed's coloured topic dot. The feed has fewer, broader
topics, so `web/lib/stimmts/topic.ts` maps each word to one of them
(`Energie` to climate, `Verteidigung` to foreign policy, and so on).

Reuse a word that is already mapped where you can. A new word needs a new
line in that map, or the checks fail: without it, the puzzle would have no
dot.

## Key points

The briefing card shows three bullets before the long `briefing`. Players
read them first, often on a phone, so they must be quick to take in:

- Exactly three bullets, each at most 12 words.
- Plain language, one fact per bullet.
- Cover what changes, who it affects, and what it costs or demands.
- Plain text only: no `**` or other markup, since nothing renders it.
- No hint at the result: no outcome, no tally, no party positions.
- Every number or claim must be backed by the cited page.

Each key point is an object with `text` and `source`:

```json
{
  "text": "Tanken kann bis zu rund 17 Cent pro Liter billiger werden.",
  "source": { "document": "21/8157", "page": 428 }
}
```

`source.page` is the PDF page, the one `#page=N` opens, not the number
printed on the paper. The link is built from the Drucksache number
(`drucksache.ts`), so no URL is stored. When the puzzle has a `document`, a
source may only cite its `number` or its `votedIn.number`.

The validator checks the count, the length, no `*`, no spaces at the start
or end, a Drucksache number like `21/8157` and a whole page of 1 or more.

Words are counted at the spaces, so a dash between spaces counts:
`Oktober – Dezember` is three words.

## Short name

`shortName` completes "Heute: …" on the feed card:

- An article (Der, Die or Das) plus a noun or short noun phrase.
- At most 22 characters, spaces and article included.
- Everyday words, no verb.
- Neutral: no hint at how the vote went or where the parties stand.

## English

The site also speaks English (`/en/stimmts`). Each puzzle carries its English
text in `translations.en`: `title`, `shortName`, `briefing`, `yesMeans`, the
three `keyPoints` texts if the puzzle has key points, and `sourceHash`. Facts
stay as they are: the numbers, the parties, the Drucksache with its official
German title, and the sources of the key points.

`sourceHash` is the SHA-256 of the German texts the translation was made from
(`puzzleSourceHash` in `web/lib/stimmts/translation.ts`). When you edit the
German, the hash no longer matches. English readers then see the German text
until the puzzle is translated again.

`make translate-stimmts` drafts the translations into the working copy.
Review them like the German: neutral, plain, and with every number of the
German. The English short name completes "Today: …", so it starts with "The ".

`make seed-stimmts` refuses to upload a scheduled puzzle without a current
English translation, an English short name that does not start with "The ",
an English text that drops a number of the German one, or a different number
of key points. A spare that is not scheduled may wait for its translation.

## Review checklist

Before a puzzle is uploaded, a person checks:

- [ ] The counts and answers match the vote's page, and every Fraktion's answer
      holds at least 80 percent of its votes cast (the validator enforces this).
- [ ] The title and the short name are neutral and do not hint at the result.
- [ ] The briefing explains what was voted on, in plain German, without the
      outcome, the tally, or who argued for or against it.
- [ ] The key points, if any, follow the rules above and say nothing the
      briefing does not. Each cited page really shows its number or claim.
- [ ] `yesMeans` says in one sentence what a Ja vote meant. Take extra care
      with committee recommendations, where Ja can mean rejecting a motion.
- [ ] The Drucksache fields are copied exactly from the PDF, or left out.
      Compare them with the cover, not with DIP: DIP shortens committee
      names ("Sportausschuss" for "Ausschuss für Sport und Ehrenamt"), writes
      some Fraktionen differently ("DIE LINKE", "der AfD"), and flattens the
      cover's dashes (the exporter restores those).
- [ ] Across the schedule, topics and parties are mixed, and no run of days
      feels one-sided.

## Checks

```bash
cd web && bun test lib/stimmts/local-content.test.ts
```

`make seed-stimmts` runs this first. The test loads the working copy through
the validator (skipped when there is none, as in CI) and fails on a puzzle
that breaks the contract: an answer the counts do not support, parties missing
or out of order, seats that do not add up to all 630 members, a topic word
with no feed topic, key points that break the rules, unknown or duplicate ids
in the schedule, a title the share image cannot draw, a scheduled puzzle
without a current English translation.

To see a puzzle as players will, upload it to the emulator
(`FIRESTORE_EMULATOR_HOST=localhost:8081 make seed-stimmts-local`; without a
working copy it seeds the test fixtures), run `bun run dev` in `web/` with the
emulators on and open `http://localhost:3000/stimmts?day=N`. Locally, preview
mode is always on, and `?day=N` opens day N.

## Going live with a change

A change reaches players when it is uploaded, with no deploy: upload to dev
first, check it there, then upload to production. If it has to land before a
particular day's puzzle opens (at midnight Berlin time), upload it the day
before.

Share images are cached by URL for a year, so an image already drawn keeps
its old title. Another reason not to change a day that has been shown.
