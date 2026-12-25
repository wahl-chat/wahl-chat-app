# Stimmt's? — design note

A daily puzzle for wahl.chat: players guess how each Fraktion in the Bundestag
voted on one real roll-call vote, see what happened, collect the day's
Stimmkarte in their Wahlperiode, and share the score.

Status: the game is complete, with all 30 puzzles of the pilot written and
scheduled, and **off by default**; it goes live by flipping a Firestore switch
(see the Stimmt's? section in `AGENTS.md`). The feed on `/` invites to it
with a card above the Hot Topic, and players find their result through an
icon in the header. The chat card on the result screen answers follow-up
questions from the general chat. See [Status and rollout](#status-and-rollout).

## Why it exists

- wahl.chat traffic follows the election calendar and drops between elections.
  A daily puzzle gives people a reason to come back in quiet periods.
- It teaches how the parties actually vote, which is often not what their
  reputation suggests; the puzzles are picked for exactly those surprises.
- A result that can be shared brings in new visitors.
- Every puzzle ends with a door into the general chat, to ask why a party
  voted the way it did.

## The game

One real Bundestag roll-call vote per day. Everyone gets the same puzzle on the
same day, where a day is a calendar day in Berlin. The run lasts 30 days, one
Wahlperiode, starting on the launch date.

1. **First visit.** "So funktioniert's" opens once: four short rules, including
   that a vote can be a few months old. It can be reopened with the (i) button
   "So funktioniert’s" in the logo row.
2. **Start screen.** The task as the heading ("Rate, wie die 5 Fraktionen
   abgestimmt haben.") with the five party logos, each with a "?". Under it
   the briefing card: topic and date, the title, what "Ja" means, and three
   key points, each with its source page. "Mehr Info" adds the briefing and
   "Das Dokument" (the Drucksache's cover data and PDF); it expands on phones
   and turns the card to its back side on desktop. "Los geht’s" is pinned to
   the bottom of a phone's screen. A visitor who opens a friend's shared
   result sees the challenge banner above it (see Sharing).
3. **Answers.** The Fraktionen come one at a time in seating order: Die Linke,
   SPD, Bündnis 90/Die Grünen, CDU/CSU, AfD. For each, Ja, Nein or Enthaltung.
   Each tip is saved on tap and can still be changed: from the tip row above
   the buttons, until the player resolves the game.
4. **Review.** Once every Fraktion has a tip, "Deine Tipps" lists all five.
   Tapping a tile changes that tip; the chamber does nothing here. "Auflösen"
   finishes the game and ends the changes.
5. **Reveal.** "Auflösen" turns all five parties over, left to right. Each
   party's real vote and counts show beside the player's tip. When the last
   party is turned over, the result follows by itself after a short pause
   (almost at once with reduced motion). A vote looked at again from the
   result, without tips, has no such move: it has its own "Zurück zum
   Ergebnis" button.
6. **Result.** From the top: the stamped Stimmkarte (the score, a verdict
   per party), which the player casts into the urn of this Wahlperiode, and
   the urn; the vote result card, which opens the vote again; the chat card
   (switched off, but shown in preview); and the Wahlperiode card with the
   Wahlperiode as 30 seats, where a past day opens again (`/stimmts?tag=N`),
   and under it the "Ergebnis teilen" and "Stil ändern" buttons. The card
   leads so it is on
   screen when the result opens. Once it is cast, the countdown to the next
   puzzle takes its place and the Wahlperiode card gains the score row (score,
   date, the five verdicts) at its top, since the Stimmkarte no longer shows
   it. The goal of the screen is to cast the card, see how the Bundestag
   voted and ask about it; feedback and old days come second. On a touch
   screen the card is dragged down into the urn (the hint says "Stimmkarte
   in die Urne ziehen"); a mouse can drag it too, and a tap, a click or
   Enter also casts. The card shrinks toward the slot as it nears it and
   slides through it, and the urn gives a little as it lands; with reduced
   motion the card fades into the urn instead.
7. **After the first finished puzzle,** once: whether we should make more
   small games („Ja, gern" / „Eher nicht").
8. **After the last day,** a closing screen: the player's Wahlperiode, how many
   days they played and how many tips were right, and "Weitere Quizze sind in
   Arbeit. Bleib dran!"

## Screens and states

**Getting back to the game.** The main menu has a Stimmt's? entry under
"News". It opens the deck page
(`/stimmts/karten`): today's invite card until today is played, then the
countdown ("Nächstes Quiz in"), and below it the finished Stimmkarten, newest
first. The newest is open ("Ergebnis ansehen"), older ones are strips. After a
device's first finished game the feed card flies into the menu button, which
pulses and says "Stimmt’s? findest du jetzt im Menü" (with reduced motion the
pulse is skipped and the message still shows); the next menu open makes the
entry glow three times. A past day (`/stimmts?tag=N`, from the open card or the
chamber) is the full result screen in a past mode: a static Stimmkarte instead
of the urn, the vote, a fresh chat, the chamber, no share button, "Zurück zu
den Karten" on top and "Zurück zu den News" at the bottom. A missed day says
"Verpasst". A `tag` that names no past puzzle shows today.

```mermaid
stateDiagram-v2
  [*] --> Loading
  Loading --> Unreachable: no answer from Firestore in 8 s
  Unreachable --> Loading: "Erneut versuchen"
  Loading --> Off: switch off, missing or malformed
  Loading --> NotStarted: before the launch date
  Loading --> Start: today's puzzle, no answers
  Loading --> Answering: answers already saved
  Loading --> Result: already finished
  Loading --> Closing: after the last day
  NotStarted --> Start: Berlin midnight of the launch date
  Start --> Answering: "Los geht's"
  Answering --> Review: every party has a tip
  Answering --> Result: finished in another tab
  Review --> Reveal: "Auflösen"
  Review --> Result: finished in another tab
  Reveal --> Result: the last party turned over, after a pause
  Result --> Start: Berlin midnight, the next puzzle
  Result --> Closing: Berlin midnight after the last day
```

| Screen | Shows | When |
| --- | --- | --- |
| Loading | the logo, pulsing | until the switch and the saved progress are read |
| Unreachable | "Gerade nicht erreichbar", retry | Firestore silent for 8 s (ad blocker, firewall, offline) |
| Off | "Kommt bald" | switch off, doc missing, or a malformed launch date |
| Not started | "Bald geht's los", the date; a countdown on the eve | before the launch date |
| Start, Answering, Review, Reveal, Result | the game | from the launch date to the last day |
| Closing | the Wahlperiode, the numbers, "Weitere Quizze sind in Arbeit" | after the last day |

A page left open past midnight moves to the new day by itself, also when a
sleeping phone or a frozen tab held the timer back, and says so in a short
notice ("Neuer Tag, neues Quiz"), adding that unfinished tips no longer
count.

## Decisions and why

**Product**

- Federal level only, the five Fraktionen (CDU/CSU is one, stored as `cdu`).
  The validator requires exactly these, in seating order.
- One tip per party, score 0 to 5. A tip is final once revealed: until
  "Auflösen" the player can change any of them (from the tip row, or by
  tapping a tile in the review), because second thoughts before the reveal
  cost nothing, while nothing can change after the real votes are shown.
- Players predict what parties did; they are never asked for their own
  position. Political opinions are special-category data (see `AGENTS.md`),
  and a prediction is not an opinion.
- No streak. The Wahlperiode (one seat per day, 30 days) shows the player's
  run instead, and missed days stay visible as missed: there is no catching
  up. It is worked out from the saved games, so it can never disagree with
  them.
- A party is summed up as the option most of its members chose. A vote where
  a Fraktion split (less than 80 percent for one option) is not a fair puzzle,
  and the validator refuses it.

**Launch and the switch**

- One public-read Firestore doc, `system_status/stimmts`
  `{enabled, launch_date}`, read live. For the first paint of `/` (the feed
  card) and for the menu entry's first reading it is also read on the server, cached for 5
  minutes; a failed read counts as off and is not cached. The launch date is day 1, so the
  stored content holds no dates and the calendar starts whenever the game
  is switched on. Anything unclear (missing doc, `enabled` not exactly true, a
  date that does not exist) means off, so a typo can hide the game but never
  start it on the wrong day.
- The launch date must not change once anyone has played: it would renumber
  every day. Switching off and on does not pause the calendar.

**Content**

- Puzzles are data in Firestore, not in the repository:
  `stimmts_puzzles/{id}` is the library (every reviewed puzzle, spares
  included), `stimmts_schedule/current` the running order. They are uploaded
  from a gitignored working copy with `make seed-stimmts`;
  [CONTENT.md](CONTENT.md) is the guide.
- **Uploaded means approved.** There is no draft status: the pages pass the
  whole library to the browser, so a draft could not be kept out anyway. A
  batch is reviewed before it is uploaded.
- Future days' answers reach the browser too. They are public facts about
  past votes; the switch hides the game, not the data.
- After launch, only days not yet shown may change.

**Sharing**

- The shared text carries the vote's title, the score and an invitation,
  nothing per party, so it gives nothing away to someone who has not played:
  the title is public on the start screen anyway. Two games of the same day
  with the same score share identical text (tested).
- On phones the share sheet gets the text; elsewhere the text is copied; if
  copying fails, the text is shown to copy by hand. No image file goes with
  it: the link at the end of the text is built from the page's own address
  (so a share from dev opens dev) and carries the chosen style as `t`, and
  the chat app draws the preview from the page's `og:image`, which names the
  host the request came in on (`lib/stimmts/share-metadata.ts`).
- The share image (`/stimmts/share`, square, story and link preview) is drawn
  from its URL: format, number, score, the day it was played, and the
  player's period as one character per day. It shows the vote's title too,
  looked up in the stored puzzles by the number (`n`), never read from the
  URL, so nobody can put words on it. It still shows no per-party result.
  Nothing is stored, and the image needs no launch date.
- A shared result links to `/stimmts?n=…&s=…&d=…`, plus `&t=…` for a style
  other than Standard, which only the link preview reads. A visitor who opens it
  sees a challenge banner above the start screen ("Schaffst du mehr als
  3/5?"), but only when `d` is today, since another day's score is a
  different quiz, and only while the visitor has not finished today's
  puzzle. The parameters are checked like the share image's.
- Each image has one canonical URL; any other spelling redirects to it, so the
  CDN holds each image once. Its fonts are loaded once per server; if they
  cannot be loaded, the image is drawn in next/og's own face and not cached.
- The share image can wear the player's style (`t=`). Only a non-standard
  style is in the URL; an unknown value redirects (308) to the canonical URL
  without it, so it draws as Standard.
- The plain `/stimmts` link previews a general card with no number or date,
  which is right whether or not the game is running.

**Stile**

- The player can dress the result screen and the share image in a style:
  Standard, Papier (3 finished games), Kuppel (5), Nacht (7), Gold (15) and
  Festlich, which is only available in December. Games are counted as
  finished games on this device. The choice (`stimmts:style`) and the styles
  already looked at (`stimmts:styles-seen`) stay in the browser's storage,
  which may be blocked, in which case the choice holds for the visit.
- A "Stil ändern" sheet opens from the result screen: it shows each style,
  how far the player is from unlocking the next, and marks new ones.
- A style changes the look only. The seat colours are the parties' and never
  change.

**Measuring**

- Vercel Analytics has no stable visitor id, so the game works out on the
  device whether a player is new or returning and where they came from, and
  sends only counts and categories: never the tips, never typed text, never an
  id. Every value is a string, number, boolean or null. The events:
  - `stimmts_puzzle_started` (day, entry, games_before, played_yesterday):
    when the player presses start. Once per puzzle and browser, not again on a
    reload or in another tab.
  - `stimmts_puzzle_completed` (day, score, games_before, played_yesterday):
    when the player finishes the game on this page.
  - `stimmts_result_shared` (screen: result or closing; method: share or copy;
    day, or null from the closing screen).
  - `stimmts_more_games` (answer: yes, no or dismissed; games; placement:
    feed).
  - `stimmts_chat_asked` (kind: chip or typed; chip: reasons, or null for
    a typed question; day): once per question
    asked in the chat card. Never the question's text. A question asked on a
    past day is counted too; its `day` tells which day it was asked about.
- `games_before` is how many games this device had finished before this one
  (0 is a first game ever). `played_yesterday` is true when a saved game was
  finished on the previous Berlin day, with the preview clock when it runs.
  Both leave out the puzzle itself, so start and completion agree.
- `entry` is where the player came from: `shared_link` (opened with any valid
  shared result link, from any day, whether or not the challenge banner
  shows), `feed_card` or `menu` (a click leaves a short-lived marker in
  sessionStorage, read and cleared at the start; one older than ten minutes
  counts as direct; an old `header_icon` marker reads as `direct`), otherwise
  `direct`. A shared link wins over a marker. Opening a past day or a deck
  strip is not counted as a start.
- Feedback is one tap, asked once in the feed, as a small card at the bottom of
  the screen on a feed visit after the first finished puzzle (not on the visit
  where the fly-in plays): „Stimmt’s?
  ist neu. Sollen wir mehr kleine Spiele machen?" with „Ja, gern" and „Eher
  nicht". It asks about the format, never about the vote, so the card names no
  bill. An answer or a close both count as asked. While the PledgeTracker
  study runs the card is hidden, because the study questionnaire is then the
  only ask in the app. The card is also hidden while the game's switch is off
  or not yet known.

**Accessibility**

- Playable by keyboard and screen reader: focus moves to each new screen's
  heading, the next party is announced, the answer buttons keep focus through
  the double-tap guard. The chamber is one image to a screen reader; the list
  under it ("Deine Tipps") offers the same actions as real buttons.
- Fits 320 px screens ("Enth." below about 370 px), and the Wahlperiode's seats
  have tap areas larger than their dots.

**The chat card (switched off)**

- The point of the game is to learn, and the natural next question is "why
  did this party vote that way?". The chat card on the result screen offers
  one question as a chip, „Welche Gründe wurden für die Abstimmung
  genannt?“, asked with the general chat's `why` preset so the answer gives
  each Fraktion's reasons, and a free question, shown while
  `STIMMTS_CHAT_ENABLED` in `chat-chips.ts` is on. The same card sits under
  the vote opened from the result („So wurde abgestimmt“), and both show one
  conversation (`use-chat.ts`). A chip or a typed question is answered inside
  the card the way the general chat answers: its thinking lines while the
  agent looks things up, its Markdown, and its „Quellen“ button. Only the
  latest answer stays open; older ones fold into a row that unfolds on tap,
  and a chip once asked disappears. "Im Chat weiter" opens the general chat
  at `/chat?q&poll_id` (plus `preset` for the chip), anchored on the day's
  vote. The card's answers come from the same general chat through
  `/api/chat` (`CHAT_ANSWERS = 'general-chat'` in `chat-answer.ts`; the
  local placeholder is only for trying the card without a backend, and a
  test refuses it with the card on). It must never open a study context.

**Technical**

- Everything the player has done lives on the device (`localStorage`);
  nothing about the player is stored on the server.
- The rules are plain functions without a browser, tested directly; the
  components display state and forward taps. Firestore is only touched by the
  switch listener and the server read of the puzzles, which hands them to the
  rules as plain data, so the rules stay testable with `bun test`.

## Architecture

```mermaid
flowchart LR
  subgraph Store["Content in Firestore"]
    P[stimmts_puzzles]
    S[stimmts_schedule]
  end
  F[("Firestore system_status/stimmts")] -- live --> ST["status: off / launch date"]
  F -- "server read, cached 5 min" --> SR["first paint of /: feed card; menu entry on open"]
  P -- "server read, cached 1 h" --> V[validate]
  S -- "server read, cached 1 h" --> V
  V --> C["content: puzzles, createSchedule"]
  ST --> L["launch date (or today, in preview)"]
  L --> C
  K["clock: real, or preview ?day=N"] --> T["today's puzzle"]
  C --> T
  T --> UI["game page"]
  UI -- "an answer" --> PS["progress store"]
  PS <--> LS[("localStorage")]
  UI --> SH["share text, share image URL"]
  UI --> AN["analytics events"]
```

### Principles

- **Parse, don't cast.** Puzzles, the switch doc and saved progress are
  checked when read. A broken puzzle fails the check before upload, and one
  that slips through hides the game rather than showing it broken;
  damaged saved data is dropped instead of breaking the page, and a save from
  a newer version of the game is left alone rather than overwritten.
- **Hydration-safe.** The server and the first browser render show the same
  loading state; saved progress, the time and the address are read after
  mount. The feed card sits on a shared, cached page: an
  inline script marks `<html>` with this device's presence before first
  paint, CSS shows or hides it from that mark, and the card keeps fixed
  empty slots for the name and countdown until mount, so the feed never
  moves.
- **The Berlin clock.** "Today" is the Berlin calendar date, never the
  player's own. The next midnight is found by bisection, which stays correct
  on the 23-hour and 25-hour days.
- **Tips are saved on tap and final once revealed.** The screen is derived from
  the saved tips, so a reload resumes where the player was. Resolving
  finishes the game, and a finished game cannot be changed. Every write starts
  from what is saved, so an older tab cannot overwrite a newer one.

### Where things live

| Area | Files (in `web/lib/stimmts/` unless noted) |
| --- | --- |
| Contract and content | `types.ts`, `validate.ts`, `content.ts`, `local-content.test.ts` (checks the working copy); the server read in `web/lib/firebase/firebase-server.ts`; the upload in `firebase/scripts/seed_stimmts.py`; test fixtures in `fixtures/` |
| Switch and launch | `status.ts`, `use-stimmts-status.ts`; the listener in `web/lib/firebase/firebase.ts`, the cached server read in `web/lib/firebase/firebase-server.ts` |
| Feed and menu | `feed-entry.ts` (what the feed card shows), `presence.ts` (the mark on `<html>`), `todays-result.ts`, `flip.ts` (the fly-in's transform); `web/components/daily/stimmts-feed-card.tsx`, `stimmts-feedback-card.tsx` (the one-time more-games question), `stimmts-fly-in.tsx`; `web/components/navbar/stimmts-menu-entry.tsx`, `web/lib/stimmts/menu-hint.ts` (the one-time teaching), `use-todays-result.ts` (keeps the mark current) |
| Time and schedule | `berlin-time.ts`, `schedule.ts`, `preview.ts`, `countdown.ts` |
| Game rules | `score.ts`, `progress.ts`, `period.ts` (the Wahlperiode), `result-layout.ts` (which optional parts the result shows), `source.ts` (whether a source is Abgeordnetenwatch), `topic.ts` (a puzzle's topic as the feed's topic) |
| State | `progress-store.ts`, `use-progress.ts` |
| Sharing | `share.ts`, `share-action.ts`, `share-image.ts`, `load-once.ts`, `challenge.ts` (the banner for a shared link); `web/components/stimmts/share-decor.tsx` (a style's dress on the image) |
| Styles | `styles.ts` (the styles and their milestones), `style-store.ts`, `style-themes.ts`, `style-sheet-view.ts`; `web/components/stimmts/style-frame`, `style-decor`, `style-button`, `style-sheet` |
| Start screen and chat | `start-view.ts`, `drucksache.ts` (PDF and source-page links), `chat-chips.ts`, `chat-answer.ts` (answer source), `chat-turns.ts` (the card's turns), `use-chat.ts` (the day's conversation) |
| Measuring | `analytics.ts`, `analytics-props.ts` (the properties each event carries), `claim-once.ts` (count an event once per browser), `feedback.ts` |
| Look | `fonts.ts`, `parties.ts`, `hemicycle.ts`, `chamber-state.ts`, `game-view.ts`, `logo.ts`; logos in `web/public/images/stimmts/logos/` |
| Wording | `labels.ts` |
| Screens | `web/components/stimmts/`: `stimmts-game` (switch, clock, store, which state), `puzzle-game` (which screen), `start-screen`, `more-info`, `key-points`, `start-bar`, `guess-step`, `tip-row`, `review-step`, `reveal`, `result`, `vote-result-card`, `chat-card`, `closing-screen`, `status-screen`, and their parts |
| Routes | `web/app/(wide)/stimmts/page.tsx`, in the feed's header and theme (not indexed until launch) and the share image at `web/app/stimmts/share/route.tsx`; `/stimmts` is a static page in `web/middleware.ts` and a reserved segment for page visits |

### Preview mode

For testing before and after launch. It is on in local development and
wherever `NEXT_PUBLIC_STIMMTS_PREVIEW=true`, and never on Vercel's production
deployment (decided on the server, where `VERCEL_ENV` is known).

- The game plays even while the switch is off: day 1 is the configured launch
  date if there is one, otherwise today.
- `?day=N` opens the N-th day, up to the day after the last puzzle (the
  closing screen).
- A bar at the bottom resets one puzzle, keeping the other days, or
  everything.

## Content

How to swap or add a puzzle is in [CONTENT.md](CONTENT.md).

### The puzzle contract

- id, date of the vote, topic label, neutral title
- `shortName`, the feed card's name after "Heute: ": article and noun, at
  most 22 characters ("Der Tankrabatt")
- a spoiler-free briefing and a "Ja bedeutet …" line
- optionally `keyPoints`: three short points for the start screen, each with
  its source as `{document, page}` (a Drucksache of the puzzle and the PDF
  page)
- the overall outcome
- per Fraktion, in seating order: the answer and the counts (yes, no,
  abstain, did not vote); the members without a Fraktion, so the chamber
  shows all 630 seats
- optionally the bill's Drucksache (type, number, date, who submitted it, the
  full official title, the PDF, the version voted on), copied exactly; without
  it the briefing uses a plain layout
- the source link (the vote's Abgeordnetenwatch page)

### What the data showed

From Abgeordnetenwatch's data for the 21st Bundestag (October 2026):

- **85 roll-call votes** in the term, 46 of them in 2026. Several fall on the
  same day and topic, so the pool of distinct puzzles is smaller, but enough
  for 30 plus spares.
- **Parties vote as blocs**, so the 80 percent rule rarely refuses a vote.
- **Union and SPD almost always vote alike** (coalition discipline). The
  surprises live in the opposition and in Enthaltung, so votes are picked for
  variety of patterns.
- **"Ja" does not always mean what it sounds like.** On a committee's
  recommendation Ja can mean "reject the motion"; hence the explicit line.
- **The official description gives the answer away** ("hat zugestimmt", the
  tally), so the briefing is a short neutral rewrite, read by a person.
- **The sources are not always right.** Abgeordnetenwatch marked one vote as
  accepted that its own counts show was rejected, and DIP spells a Fraktion
  differently from the printed cover. The exporter flags an outcome that
  contradicts the counts, and the reviewer checks the Drucksache against its
  PDF.

### Data source

Puzzles are drafted by `ingestion/scripts/stimmts/export.py` from
Abgeordnetenwatch's public API (votes and per-member results, tallied with the
chat corpus's own code) and, for the bill sheet, the Bundestag's DIP API
(Drucksachen). The stored chat corpus is not used: it lacks the Drucksache
links the bill sheet needs. DIP names the first signers of a motion and their
total, hence the optional `memberCount`. The exporter leaves the text to a
person and notes what it cannot word with certainty (a motion of several
Fraktionen, several linked bills). The game never calls these APIs at runtime;
everything is prepared offline and uploaded.

### Choosing the votes

Written down before picking, so the selection can be defended as neutral:

- 21st Bundestag roll-call votes.
- At most one puzzle per topic cluster, and votes on the same day kept apart.
- Prefer direct laws and motions; a committee recommendation only when "Ja
  bedeutet …" fits in one clear sentence.
- Many distinct topics, motions from government and opposition, a mix of
  angenommen and abgelehnt, and at least a third with a real surprise.
- Sensitive topics are fine when framed neutrally; no run of puzzles should
  feel one-sided.

## Constraints

- **Neutrality.** Facts with sources only, no loaded framing.
- **Privacy.** Progress stays on the device. Nothing political about the
  player is stored or sent.
- **Same puzzle for everyone.** Puzzle N is a function of the Berlin date and
  the launch date. The answers ship to the browser, which is acceptable for a
  casual game.
- **Translation.** Browsers that translate the page rewrite text in place and
  garble anything updating every second, so the countdown is not translated.

## Testing

Unit tests cover the content contract, the switch, the Berlin day including
both clock changes, the launch-relative schedule, scoring, saving and resuming
(including other tabs and newer saves), the Wahlperiode, the preview clock,
the share text, image URLs and share action, the font loader, the countdown
and the feedback rule, the feed card's rules (when it shows, the countdown,
its spoken label) and the presence mark (the inline script run as it
runs in the page). They run on fixtures, so real content can change
without touching them; separate tests check the shipped content.

Checked in a browser: every switch state live, the share route (valid,
redirected and refused URLs, a font outage), keyboard and screen-reader
flows, 320 px and 375 px widths, two tabs, and a tab moved past midnight.
On `/`: the feed card for a new reader and for a player, with no flash and no
shift of the feed; and the switch flipped while the page is open. The menu
entry and its check, the fly-in to the menu button after a game, the one-time
pulse, message and glow, the deck page and the past days have not been
checked in a browser yet.
The logic that lives in components and hooks (which screen shows, a game
finished in another tab, counting each event once, the new-day notice, the
switch's 8-second timeout) has no automated test, since the web tests run
without a browser; the browser checks above are its only coverage, so repeat
them after changing it.

## Status and rollout

**Done:** the game, the switch, the status and closing screens, the intro,
sharing, robustness, accessibility, analytics and the more-games question; the
landing-page card on `/`, the menu entry, the deck page and the past days; the exporter; the 30 puzzles,
reviewed in three batches, and their running order (see
[puzzle-selection.md](puzzle-selection.md) for why each vote was picked); the
chat card, on the general chat; indexing (`/stimmts` is in the sitemap and
names the plain game as canonical; the share image route keeps its
`X-Robots-Tag: noindex`, and `/stimmts/karten` stays `noindex`).

**Launched** on 2026-12-05 (`launch_date`), for 30 days. **Season two** runs
days 31 to 60 (2027-01-04 to 2027-02-02): a new Wahlperiode on the same
calendar, with the numbers continuing at Nr. 31 (see "Adding a season" in
[CONTENT.md](CONTENT.md)). The first three weeks showed that nearly every
started game is finished, that shared links bring about a third of all
starts, and that few devices return for many days, so a fresh period costs
players little.

**Launch checklist.** In this order.

1. *The chat card.* On a preview deployment, ask the chip and one typed question
   with a real `poll_id`, and open "Im Chat weiter". The general chat's
   anchor card shows a vote given only by its `poll_id` as
   "Abstimmung Nr. N".
2. *The production switch.* Firestore console, production project, document
   `system_status/stimmts`: `{enabled: true, launch_date: "YYYY-MM-DD"}`.
   Never change `launch_date` once anyone has played. Then bust the cache tag
   `stimmts-status` through `/api/revalidate`, or wait up to 5 minutes.

**Judging the pilot.** Return rate, completion, shares and the answers to the
more-games question over the 30 days.

## Risks and open questions

- **Content quality.** Each briefing must be neutral and correct; it is the
  slowest part of the work.
- **The chat card** depends on the general chat. Whether it reliably finds a
  vote from 2025 or 2026 from its `poll_id` alone is untested until
  checklist step 1, and its anchor card names such a vote only by number.
- **Sharing on Instagram** is up to Instagram: a website cannot add an app to
  the share sheet.

## Later ideas

- Other modes: "Welche Partei?" with clues, civic trivia, a coalition builder.
  Regional editions.
- A crowd statistic ("62 % hatten alle richtig"), which needs a server-side
  counter.
- Topic tags as a first interest signal. A per-user profile needs the
  explicit consent gate first.
- A weekly vote generated from newly ingested votes.
