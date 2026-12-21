<!--
SPDX-FileCopyrightText: 2026 wahl.chat

SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
-->

# AGENTS.md — wahl.chat

This is the source-of-truth guide for humans and AI assistants working in this
repository: what the system is, how it is built, how to run it, how to treat
data, and how to verify changes. It describes the architecture **as it exists on
this branch**, not a migration plan.

Provider-specific files (e.g. `CLAUDE.md`) are symlinks to this file, created by
`./scripts/setup-agent-docs.sh`. Edit `AGENTS.md` — never a symlink.

## Overview

wahl.chat is a grounded political information chatbot for German elections
(federal, state, and local). It answers questions about parties' positions and
substantiates its answers with citations to primary sources.

The heart of the system is the **data layer and ingestion pipeline**: one
trustworthy, continuously-updated corpus that serves every election from a
single store, ingested once per source and reused across elections. Schema,
contract, pipeline framework, and reference connectors form shared common
ground solid enough that connectors for new sources can be built in parallel
without diverging.

Planned user-facing features (party matcher scoring, profile/onboarding,
proactive chat) are designed-for but not yet built.

## Architecture

Three deployable components (four images) plus two data stores:

- **`web/`** — Next.js 15 / React 19 frontend. Chat UI streams tokens and
  citations from the backend over SSE using the Vercel AI SDK v5
  (`@ai-sdk/react` `useChat`).
- **`ai-backend/`** — Python FastAPI service (ASGI, uvicorn). Serves the chat
  RAG pipeline over Server-Sent Events, including query-time retrieval
  (`src/retrieve.py`).
- **`ingestion/`** — connectors, the runner, and Qdrant collection setup.
  This package is a separate image for the scheduled Cloud Run Jobs.

**The two deployables do not import each other.** Shared code is in
`packages/wahlchat-common`:

    ai-backend  ->  wahlchat-common  <-  ingestion

The package holds the corpus contract: vector space, collection name, the
embedding factory, payload enums, governance levels, the 36 AW legislature
periods, PledgeTracker record types, and Vertex credentials.
Put further shared code in this package.

Every dependency of the package is already a direct dependency of both images.
A new dependency here is installed in both images.

The chat service and the ingestion Job receive environment variables separately.
`check_fingerprint()` compares the stored provider, model, and dimension with
the running process. The comparison runs on read and on write.

All three are uv workspace members sharing one lockfile. `--package` in each
Dockerfile installs one deployable plus `wahlchat-common`, and nothing else.
- **`firebase/`** — Firebase config, Cloud Functions, Firestore security rules,
  and seed data. Firestore holds application/session data (election contexts,
  parties, chat sessions); the Firestore emulator is used in local dev.
- **Qdrant** — the single vector store for the corpus (one collection per
  environment).
- **Google Gemini** — `gemini-embedding-2` for embeddings and Gemini (via
  `langchain-google-genai`) for answer generation. The embeddings factory can
  also build an OpenAI client, but no environment runs it; see the locked-model
  note under "How to treat data".

### Data flow

```
source APIs / documents
        │  (ingestion connectors: discover → fetch → normalize)
        ▼
   ChunkRecord[]  (Pydantic contract, ingestion/src/ingestion/schemas.py)
        │  (runner: embed with gemini-embedding-2 → upsert)
        ▼
   Qdrant  wahlchat_chunks_{env}   ← single corpus collection
        │  (retrieval: filtered vector search, ai-backend/src/retrieve.py)
        ▼
   services/chat  (Gemini generation, grounded + cited)
        │  (SSE, Vercel AI SDK v5 UI-message-stream)
        ▼
   web useChat  →  streamed answer + citations
```

**Ingestion** is a synchronous single-pass pipeline
(`ingestion/src/ingestion/run.py`). Every connector subclasses `BaseConnector`
(`ingestion/src/ingestion/connector.py`) and
implements three pure data-transform methods:

- `discover(since)` — list upstream external IDs to fetch, filtered by the
  cursor. (Do **not** use a naive `external_id > since` filter — use
  set-difference or a lookback floor so transient failures are re-surfaced. See
  the `discover` docstring.)
- `fetch(external_id)` — retrieve one raw item.
- `normalize(raw)` — transform into a list of validated `ChunkRecord`s.

The runner owns everything else: it derives the cursor (`since`) from Qdrant's
`max(external_id)` for the connector's `source_type` (no separate watermark
store), embeds chunk text, and upserts. Upserts are **idempotent** via
deterministic point IDs (`compute_chunk_id(source_item_id, chunk_index)`), and
change-aware via `content_hash` so upstream corrections re-embed while unchanged
items are cheaply skipped. Connectors that need store-side follow-up override
`post_upsert()`.

Connectors are registered in a closed `{connector_id: factory}` map
(`ingestion/src/ingestion/registry.py`). Registered IDs:

- `abgeordnetenwatch_votes` — Abgeordnetenwatch vote records (the canonical
  `vote_record` producer; federal + all 16 Landtage).
- `bundestag_speeches` — live incremental Bundestag plenary speeches from the
  DIP API (`source="dip"`).
- `openparliament_tv` — keyless openparliament.tv bulk speeches (`source="op"`);
  coexists with and supersedes DIP twins, deduped on `speech_key`.
- `manifestos` — party manifesto chunks (has its own local CLI in
  `connectors/manifestos/bulk.py`; also runnable via the registry).
- `manifesto_uploads` — party manifesto PDFs supplied to us directly
  (`source="upload"`), for elections Abgeordnetenwatch does not cover. Same
  `party_manifesto` corpus as `manifestos`. An uploaded `wahlprogramm` is retired
  automatically once AW carries the same programme (AW is the citable source); a
  `parteidokument` never is. One policy, two triggers: AW's `post_upsert`
  (`connectors/manifestos/supersede.py`) retires it immediately — the common order,
  since parties send drafts before AW lists the final text — and this connector
  re-decides the same thing per document on every run, which makes it idempotent if
  that hook ever fails. Both read the class from the object path, so neither can
  remove a document the AW copy does not replace.

Outside the registry (bespoke runner, like the manifesto bulk CLIs):

- `pledgetracker` — evidence timelines for political pledges from the Cambridge
  PledgeTracker research project (EMNLP 2025 demo,
  https://aclanthology.org/2025.emnlp-demos.64/). Not in `CONNECTOR_FACTORIES`:
  pledges have no monotonic cursor and the runner dual-writes Firestore
  (`pledges/{pledge_id}`, the source of truth incl. timelines) + Qdrant (one
  `pledge_record` vector per pledge, timelines never embedded). Runner:
  `ingestion/src/ingestion/connectors/pledgetracker/bulk.py` (see "Running
  PledgeTracker ingestion").
- `procedures` — Bundestag procedures (DIP Vorgänge) for WP 20 and 21:
  every Gesetzgebung, Antrag, Entschließungsantrag and plenary debate, plus any
  Vorgang that reached the plenary (single Fragestunde questions excluded).
  Firestore `procedures/{vorgang_id}` holds the record (stages, decisions,
  Drucksachen, Sachgebiete); Qdrant holds one `procedure` profile vector each
  and `drucksache` chunks of each Vorblatt, Antrag and committee Bericht
  (`doc_section` overview/report; law text and Begründung are not stored). The same job links votes (date +
  tally against DIP decisions) and speeches (DIP `aktivitaet`) by writing
  `vorgang_ids`, `sachgebiete` and `procedure_link` payload-only, and attaches
  procedure summaries to feed items (`--revalidate` then clears the web cache
  tag `feed`: the feed build finds those items unchanged and would not). For
  laws in the feed or with a recent stage it writes checked step summaries of
  their Drucksachen (`step_summaries`, one LLM call per law), then translates
  each such procedure's title and summaries (`translations`, one call per
  language when the German changed; see "Languages"). `--no-summaries` skips
  both. What a synced change still needs from the later steps is kept
  in `procedures_meta/sync` (`pending_*`) until that step succeeds, so a
  failed or stopped run leaves it to the next one. Runs after the speech and
  vote ingestion (it links what they wrote) and before the feed build.
  Runner: `ingestion/src/ingestion/procedures/bulk.py`; reader:
  `ai-backend/src/services/procedure_service.py`.

The **data contract** for a corpus chunk is `ChunkRecord` and the per-source
`meta` builders (`VoteMeta`, `SpeechMeta`, `DrucksacheMeta`) in
`ingestion/src/ingestion/schemas.py`.
`AuthorityTier` and `SourceType` are defined in `wahlchat_common.enums`.
`schemas.py` re-exports them.
Connectors produce `ChunkRecord`s. The runner stores them.

### Qdrant collection design

One collection per environment: `wahlchat_chunks_{ENV}` (created by
`ingestion/src/ingestion/setup_collection.py`). Rationale and invariants:

- **Single collection, payload filtering** — not one collection per election or
  per party. Cross-election shared documents are stored once; queries filter by
  payload. Collection count stays bounded.
- **Multitenancy by `party_id`** — `party_id` is a tenant key
  (`is_tenant=True`), and HNSW is configured `m=0, payload_m=16` (no global
  graph is built, because every query filters by `party_id`).
- **Region** is stored as a scalar `region` keyword on each chunk and matched
  with `MatchAny` against the election's region path at query time — never as a
  queryable array field.
- **Locked vector space** — 3072-dim, COSINE distance. `EMBEDDING_DIM` and
  `EMBEDDING_MODEL` in `setup_collection.py` are the canonical source of truth;
  changing either invalidates index parity. The runner asserts every vector's
  dimension before upsert (`DimensionMismatchError`).

### Chat / SSE transport

The chat endpoint is `POST /api/v1/chat` (`src/routes/chat.py`). It streams
Vercel AI SDK v5 UI-message-stream parts as SSE (`text/event-stream`, header
`x-vercel-ai-ui-message-stream: v1`), which the frontend's `useChat` parses.
SSE is used instead of WebSockets/Socket.IO because WebSockets fail behind some
corporate networks. Other routers: `pro_con`, `voting_behavior`, `misc`, plus a
`/healthz` check.

### Generic chat

A context of `type: general` (`bundestag-aktuell`, served at `/chat`) is
answered by a tool-calling agent instead of the election RAG pipeline:
`services/chat/service.py` hands the request to
`generic_chat/stream.stream_generic_chat`. The agent (pydantic-ai) searches the
corpus, votes, debates, procedures and the feed, and the web (Perplexity).
`ChatRequestDto` carries `anchor` (the feed item, vote or procedure the chat
was opened from), `preset` (a feed button's fixed question) and `language`.
The stream adds a `tool_status` event per tool call.

- **Press coverage.** A procedure the agent looks up also brings up to three
  dated, on-topic results from preferred outlets and Fraktion sites
  (`generic_chat/web_context.py`). `GENERIC_CHAT_WEB_CONTEXT=off` turns it off.
- **Citation check.** After the answer, one small-model call re-points a
  citation to the source that supports its sentence, or drops the number; the
  text stays (`generic_chat/citation_check.py`). Fails open after 5 s.
  `GENERIC_CHAT_CITATION_CHECK=off` turns it off.
- **Answer language.** One small-model call names the language of the
  question and up to three earlier messages (`generic_chat/language.py`);
  the answer is written in the first clear one, else the page's. Uses the
  page's language after 2 s. `GENERIC_CHAT_LANGUAGE_DETECTION=off` turns it
  off. Details under "Languages".
- **Related feed items.** A turn without an anchor searches the feed index
  (`wahlchat_feed_{ENV}`, see `generic_chat/related.py`) alongside the answer
  and, when items clearly match, sends `related_items` (`items: [{id}]`, up to
  5 feed item ids) before `quick_replies_title`. Skipped for short follow-ups
  and parliaments without a feed; fails open after 3 s.
  `GENERIC_CHAT_RELATED_ITEMS=off` turns it off.
- **Preset cache.** A feed button's answer (no web, no press) is stored in
  Firestore `cached_chat_answers/{sha256}`, server-only (admin SDK). The key
  holds the rendered prompt, so new data on the item misses the cache; entries
  older than 7 days are ignored. Bump `presets._VERSION` when the answer path
  changes.
- `PERPLEXITY_API_KEY` is required for web search and press coverage;
  without it both return nothing and the chat answers from the corpus.

## Repository layout

| Path | What lives there |
|------|------------------|
| `web/` | Next.js frontend (app router in `web/app/[locale]/`, shared code in `web/lib/`). Package manager: bun. |
| `web/messages/`, `web/i18n/` | UI text per language (`messages/{locale}/{namespace}.json`) and the locale setup (next-intl); see "Languages". |
| `pyproject.toml` (repo root) | uv workspace root: one lockfile (`uv.lock`) and one shared environment for the Python members `ai-backend` + `ingestion`. |
| `ai-backend/` | Python chat backend. Depends on `wahlchat-common`, never on `ingestion`. Package manager: uv. |
| `packages/wahlchat-common/` | Code shared by the Python components: corpus vector space + collection identity, embeddings factory, payload enums, governance levels, the 36 AW legislature periods, Vertex credentials. |
| `ai-backend/src/app.py` | FastAPI entry point (uvicorn). |
| `ai-backend/src/routes/` | HTTP routers: `chat` (SSE), `pro_con`, `voting_behavior`, `misc`. |
| `ai-backend/src/config/` | LLM client setup (`llms.py`). |
| `ai-backend/src/core/` | Cross-cutting helpers: auth, prompts, SSE framing, utils. |
| `ai-backend/src/services/chat/service.py`, `chatbot_async.py` | RAG chat pipeline + LLM streaming. |
| `ai-backend/src/generic_chat/` | The generic chat for `type: general` contexts: agent, tools, procedures, prompt, preset cache, press coverage, citation check (see "Generic chat"). |
| `ai-backend/src/retrieve.py` | Query-time retrieval over the corpus: filtered vector search, two-pass term windows, vote re-rank, prefer-op dedup. |
| `ingestion/` | Connectors + runner. Ships its own image for the scheduled Jobs. Depends on `wahlchat-common`, never on `ai-backend`. |
| `ingestion/src/ingestion/` | Ingestion framework: `connector.py` (base class), `run.py` (runner), `registry.py`, `schemas.py` (data contract), `setup_collection.py`, `embeddings.py`, `vertex_credentials.py`, `governance_levels.py`, `legislature_config.py`, `ids.py`, `speech_key.py`, `speech_dedup.py`. |
| `ingestion/src/ingestion/connectors/` | Per-source connectors: `abgeordnetenwatch/`, `bundestag_speeches/`, `openparliament_tv/`, `manifestos/`, `manifesto_uploads/`. Each has `connector.py`, a `client.py`, and `mappers/` that build `ChunkRecord`s. |
| `ingestion/src/ingestion/feed/` | The parliament feed: builds feed items from the corpus, translates and indexes them (see "The parliament feed"). |
| `ingestion/src/ingestion/procedures/` | Bundestag procedures: DIP sync, Drucksache text, links on votes/speeches/feed items, coverage report (`make run-procedures`, `make procedures-report`). |
| `ingestion/tests/` | pytest suite for the corpus layer (runner, schema, connectors). |
| `evals/` | Offline evaluations (uv workspace member `wahlchat-evals`): the feed eval (`make eval-feed`) and its gold set in `evals/data/feed_eval/`; the Drucksache retrieval comparison (`make eval-procedure-documents`); the generic chat on procedure and "why" questions (`make eval-procedure-chat`), with and without press coverage for blind judging (`make eval-web-context`), and its citation check (`make eval-citation-check`); the language the general chat answers in, asked of a running backend before and after a change (`make eval-answer-language`). Not part of any image. |
| `ingestion/data/` | Connector inputs: `manifesto_uploads/{env}.txt` manifests; MdB-Stammdaten XML (gitignored, fetched on demand). |
| `ai-backend/src/models/` | Pydantic DTOs and domain models for the chat API. |
| `ai-backend/tests/` | pytest suite for the chat service and retrieval (Qdrant/embeddings mocked in `conftest.py`). |
| `firebase/` | Firestore rules (`firestore.rules`), Cloud Functions, seed script (`scripts/seed_firestore.py`), rules tests (`tests/`). |
| `infra/` | Scheduled-ingestion deployment — planned Terraform workstream (Cloud Run Jobs + Scheduler); see `infra/README.md`. |
| `scripts/` | Repo-root scripts: `check_gdpr_wall.py` (GDPR Art. 9 guard), `setup-agent-docs.sh`. |
| `Makefile` | Developer convenience targets (install, stores, dev, test, lint, ingestion runs). |
| `docker-compose.yml` | Local Qdrant service, plus a profile-gated ingestion runner that builds `ingestion/Dockerfile`. |
| `.dockerignore` (repo root) | Governs BOTH images — they build from the repo root, since the workspace lockfile lives there. |

## How to run it

Prerequisites: bun 1.3.x, uv 0.11.x, Docker (with Compose), Firebase CLI, Node
22+. No production credentials are needed for local development — all data
stores run locally.

The `Makefile` at the repo root is the entry point for most workflows.

```bash
# One-time: link CLAUDE.md → AGENTS.md for AI assistants (optional)
./scripts/setup-agent-docs.sh

# Install all dependencies (web via bun; ai-backend + ingestion via one uv sync)
make install

# Configure env (pre-filled for local mode; add LLM keys for chat)
cp ai-backend/.env.example ai-backend/.env
cp web/.env.example web/.env.local
# Only if you run ingestion connectors (needs OPENAI_API_KEY, DIP_API_KEY);
# omit it and the CLIs fall back to ai-backend/.env.
cp ingestion/.env.example ingestion/.env

# Start local stores: Qdrant (Docker) + Firestore emulator (port 8081)
make stores-up

# Seed scrubbed fixtures into the Firestore emulator (guarded — refuses to run
# without FIRESTORE_EMULATOR_HOST, so it can never write to production). This
# includes three real Bundestag sitting days for the parliament feed on `/`
# (firebase/firestore_data/emulator/feed.json, German + English, emulator
# only), so the feed works without corpus access or LLM keys.
FIRESTORE_EMULATOR_HOST=localhost:8081 make seed-local

# Real Firebase project (ENV=dev by default). Confirm before ENV=prod.
# Optional REVALIDATE_SECRET busts that deployment's Next.js cache afterwards.
make seed
make seed-prod
REVALIDATE_SECRET=... make revalidate

# Dev servers: web on :3000, backend on :8080
make dev            # assumes stores already up
make dev-local      # stores + both servers
make stores-down    # stop stores
```

Run individual services directly if you prefer:

```bash
cd web && bun run dev                       # frontend
cd ai-backend && uv run python -m src.app   # backend (add --debug for verbose logs)
```

### Running ingestion connectors

Before any ingestion, create the collection once (idempotent):

```bash
cd ingestion && QDRANT_URL=http://localhost:6333 uv run python -m ingestion.setup_collection
```

Then run a connector. All connectors go through the same
`python -m ingestion.run --connector <id>` entrypoint; the `Makefile` wraps
the common cases (Qdrant URL is wired to local automatically). They require
`make stores-up` first and the relevant API keys in `ingestion/.env`
(`OPENAI_API_KEY` always, plus `DIP_API_KEY` for speeches, optionally
`AW_API_KEY`). Setups that keep every key in `ai-backend/.env` still work — the
ingestion CLIs fall back to it when `ingestion/.env` does not exist.

```bash
make run-abgeordnetenwatch-votes          # federal votes
make run-all-landtage-votes               # loop over all 16 Landtag legislatures
make run-speeches ARGS="--batch-size 25"  # live DIP speeches
make run-manifestos ARGS="--dry-run"      # parse only, zero embedding cost
make run-manifesto-uploads ARGS="--check" # validate uploaded-PDF metadata
make speeches-stats                       # read-only Qdrant verification
```

#### Adding a manifesto we received as a file

For elections Abgeordnetenwatch hasn't catalogued (upcoming/communal). The upload
path carries the metadata — election and party must already exist in
`firebase/firestore_data/{env}/contexts.json` (with `region_path` + `level`) and
`parties_{context_id}.json`, since those decide whether a chunk is ever retrievable.

1. Name the file `{document-name}_{YYYY-MM-DD}.pdf`, place at
   `public/{context_id}/{class}/{party_id}/{file}.pdf` under `firebase/storage_data/`,
   where `{class}` is `wahlprogramme` (the programme the party runs on — AW may
   later replace it) or `parteidokumente` (a Grundsatzprogramm or Satzung we hold
   only because the party published no Wahlprogramm — never auto-retired).
2. Add the object path to `ingestion/data/manifesto_uploads/{env}.txt`.
3. `make upload-manifesto-uploads` (uploads + grants public read).
4. `make run-manifesto-uploads ARGS="--check"`, then drop `ARGS` to ingest.

`--since` (or `MANIFESTO_UPLOADS_SINCE`) floors by election date; documents below it
are neither ingested nor retired. Removing a manifest line retires that document's
chunks on the next run.

#### Running PledgeTracker ingestion

The Cambridge queue API is an async job queue in front of a single GPU: one job
at a time, ~3 minutes per pledge, results stored server-side. We own the pledge
list (`ingestion/data/pledges/*.jsonl`: claim, `pledge_date`, `pledge_author`,
optional `bundesland`/`party_id`/source metadata). Bundesländer map to ISO
3166-2 region codes (`DE-ST`), which must match the context seeds' `region_path`
elements. The runner is incremental: a freshness watermark skips pledges checked
within `--freshness-days` (default 7), interrupted runs resume via the job id
persisted on the Firestore doc, and `--batch-size` (default 3) bounds each
invocation — sized for the 15-minute scheduled-job cap. Pledge identity is
`party_id:claim:region:pledge_date`, so NEVER reword a claim in place — a live
run ends with a reconcile that retires store pledges no longer in the registry
(edited claims, removed rows), scoped to the registry's own regions
(`--skip-reconcile` opts out).

Requires `PLEDGETRACKER_API_KEY` in `ingestion/.env` (falling back to
`ai-backend/.env`; gitignored — never commit
it) and `PLEDGETRACKER_ENABLE_LIVE=true`; without them the runner ingests the
packaged demo fixture offline. `FIRESTORE_EMULATOR_HOST` is mandatory unless
`ENV=prod` (accidental-write guard); pass `--allow-remote` to deliberately
ingest into the deployed dev environment without an emulator. The flag unsets
the emulator host even if `.env` still has it (local mode sets it by default).

```bash
FIRESTORE_EMULATOR_HOST=localhost:8081 make run-pledgetracker ARGS="--dry-run"
FIRESTORE_EMULATOR_HOST=localhost:8081 PLEDGETRACKER_ENABLE_LIVE=true \
  make run-pledgetracker ARGS="--registry data/pledges/sachsen_anhalt_pledges.jsonl --batch-size 2"
# Deployed dev Firestore (wahl-chat-dev), not the emulator:
make run-pledgetracker ARGS="--allow-remote --registry data/pledges/sachsen_anhalt_pledges.jsonl --batch-size 2"
# Backfill short event headlines only (LLM calls, no queue jobs / Qdrant writes):
FIRESTORE_EMULATOR_HOST=localhost:8081 make run-pledgetracker ARGS="--backfill-titles"
```

Data-handling invariants: Cambridge's per-event `Ja`/`Nein` label maps to
`is_relevant_for_tracking` (useful evidence), never a fulfilled/broken verdict —
UI copy says "Ziele", not "Versprechen"; the events' full source text is never
stored (`url`/`title` suffice); the chat-side lookup is best-effort and may
return nothing (the UI then shows no PledgeTracker entry point).

#### The PledgeTracker study (consent, cohorts, questionnaire)

An in-app experiment with the Vlachos group (University of Cambridge): does
PledgeTracker change users' willingness to engage in political debate?

- **Scope**: only `abgeordnetenhauswahl-berlin-2026` and
  `landtagswahl-mecklenburg-vorpommern-2026` — `STUDY_CONTEXT_IDS` in
  `web/lib/pledge-study/study-config.ts`, which also holds the prompt-timing
  constants, the cohort hash, and the questionnaire form id. The shared
  vocabulary (`StudyParticipation`, `StudyCohort`) lives in
  `web/lib/pledge-study/types.ts`: **participation** says whether a user
  consented to the research instruments (`experimental` / `regular`), **cohort**
  says which version of the product they get (`control` / `manipulation`). The
  two are INDEPENDENT: everyone who answers the dialog is assigned an arm,
  declines included, so a `regular` user can be in `manipulation` and see the
  feature. "experimental" therefore never means "sees the feature".
- **Kill switch**: Firestore doc `system_status/pledge_study` `{enabled: true}`.
  Missing doc/field/error = off (the safe default); flipping it is a console
  edit, no deploy. **Off means PledgeTracker is hidden in EVERY context, not
  just the study ones** — the feature is new and only ships inside a study for
  now, so switching the study off must not silently roll the feature out to
  every election. Turning it ON is therefore what NARROWS visibility, to the
  manipulation arm inside a study context. It follows that non-study elections
  need the switch value too, which is why `ChatStudyWrapper` mirrors it into
  the store in every context. The local emulator UI is disabled, so write the doc over
  REST instead, with `-H 'Authorization: Bearer owner'` (plain writes are
  refused by the rules).
  The questionnaire form id is COMMITTED (`STUDY_QUESTIONNAIRE_FORM_ID` in
  `web/lib/pledge-study/study-config.ts`), like every other Fillout form here,
  so a fresh checkout and both deployments work with no env setup;
  `NEXT_PUBLIC_STUDY_QUESTIONNAIRE_URL` only overrides it for a test form.
- **Flow**: fresh chat in a study context → two-stage consent (short ask, then
  the Einverständniserklärung). A „Nein" is permanent per uid, and dismissing
  the dialog (Escape, overlay click, drawer swipe) is recorded as that same
  „Nein" — only an explicit „Ja" enrols, and everyone who was asked leaves a
  record, so the consent denominator is complete. A „Ja" assigns the cohort —
  deterministic hash(uid+salt), p=0.5 — and persists `study_participants/{uid}`
  with `participation`, `cohort` and `assignment_source` (the analysis source
  of truth). NEVER change the salt while the study runs.
  Both answers also record `context_id` and `party_ids` (the parties selected
  when the ask appeared), so non-response can be modelled rather than just
  counted — refusal by election, and by the party the user came to chat with.
  Every answer also records `consent_stage` (`ask` | `consent`) and, on a
  decline, `decline_reason` (`explicit` | `dismissed`): all four refusal paths
  land in the same action, and without these the short ask and the formal
  Einverständniserklärung are one undifferentiated number. Acceptances are
  always `consent_stage: 'consent'`. Rows written before 2026-09-17 have
  neither field — that is what "stage unknown" means in the analysis. Note
  that closing the TAB still leaves no record at all, at either stage.
  BOTH answers also assign and persist a `cohort`, from the same
  `hash(uid+salt)`, so a uid's arm never depends on the answer it gave. The 76
  declines written before 2026-09-18 have no cohort, and are **deliberately
  left that way — do NOT backfill them**. A missing cohort on a declined row
  is the marker for the old regime: those users were never exposed to the
  feature, so pooling them with post-2026-09-18 declines would mix the
  unexposed in with the A/B sample. They are never re-asked either (consent is
  sticky), so they stay arm-less for good, by choice.
  The `?sg=x` ("declined") override is the one decline that stays arm-less on
  purpose — it demonstrates that experience — and the decline action honours
  that absence instead of hashing an arm in.
- **Gate** (`web/lib/pledge-study/gate.ts`): the switch is checked FIRST — off
  or not-yet-known hides PledgeTracker everywhere. With it on, a study context
  admits the `manipulation` arm and nobody else. **THE ARM DECIDES, NOT THE
  CONSENT ANSWER** (changed 2026-09-18): consent governs the research
  instruments, the arm governs which build of the product is served, and
  requiring both left the manipulation arm in single digits. Control sees
  nothing — that is the comparison — and a user who was never asked has no arm
  and sees nothing either. Pre-exposure cannot contaminate anyone: the arm is a
  deterministic `hash(uid+salt)`, identical whenever it is computed, so there is
  no later assignment to spoil. Any other context is the ordinary product and
  shows the feature to everyone. Covered by `gate.test.ts`.
- **Telemetry** (`recordStudyEvent`, written for EVERYONE who answered the
  dialog — both arms and both answers; a user who was never asked has no row
  and is a strict no-op, or the consent denominator would be destroyed):
  append-only `events` on the participant doc — `first_message`, `first_answer_completed`,
  `second_answer_completed`, `pledge_shown` (viewport exposure),
  `pledge_modal_open`/`_close`,
  `prompt_shown`/`prompt_dismissed` (with trigger), `questionnaire_clicked`.
  Counts and firsts are derived from the log at analysis time.
- **Questionnaire prompts** (identical for both cohorts — control symmetry,
  and now genuinely so): `second_answer` fires `SECOND_ANSWER_DELAY_MS` (10s)
  after the PARTICIPANT's second answer completes; `absolute_timer` fires
  `ABSOLUTE_FALLBACK_MS` (90s) after the first completed answer of the chat,
  so a user who never sends a second message is still asked once. Both stand
  down once anything has prompted, so whichever comes first wins and two
  prompts cannot land seconds apart. Max 2 prompts ever, cap survives reloads.
  The answer count is per PARTICIPANT, not per chat: it is seeded from the
  event log at hydration and carried through `newChat`, because `newChat`
  empties `messages` and a per-chat count would silently miss a second
  question asked in a fresh chat. **Nothing about prompting reads PledgeTracker state.** The former
  `modal_close` and `longstop` triggers did, and since only the manipulation
  arm can open a pledge modal, that arm had prompt paths control could never
  reach — differential prompt exposure inside the instrument measuring the
  outcome. Rows written before this change carry the retired
  `timer`/`modal_close`/`longstop` trigger values; the vocabulary was renamed
  rather than reused so the two regimes stay distinguishable in `events`.
  The form opens IN-APP via
  `FilloutPopupEmbed` (same pattern as `survey-banner.tsx`), carrying
  `user_id` + `chat_session_id` + `cohort` as parameters (matching the form's
  hidden fields); trigger/context stay in the event log. Passing the cohort
  reverses the original no-self-unblinding rule — it is readable in the iframe
  URL — and it is a CONVENIENCE COPY only: `study_participants/{uid}` stays
  authoritative, because it alone carries `assignment_source` and so tells a
  real participant from a `?sg=` tester. A Fillout row's `cohort` cannot do
  that on its own. While the
  study is on, the study questionnaire is the ONLY thing anyone is asked for,
  app-wide: `StudyStatusProvider` holds one kill-switch subscription and
  `useStudyRunning()` suppresses the general feedback banner, the newsletter
  step after login, the Wahl-Swiper feedback card, the Stimmt’s? feedback
  question (once, in the feed), and the push offers (the menu entry stays,
  since the reader opens it). The rule ignores the
  cohort and consent, so no arm is exposed differently, and everything returns
  the moment the kill switch goes off.
- **Analysis joins**: `study_participants/{uid}` ↔ `chat_sessions.user_id`
  (sessions are also stamped `study_cohort` + `is_pledge_study`) ↔
  `page_visits.user_id`/`chat_session_ids` (dwell time) ↔ the questionnaire's
  `user_id` + `chat_session_id` answers. The uid is the Firebase anonymous uid
  throughout.
- **Forcing a variant** (`web/lib/pledge-study/variant-override.ts`): append
  `?sg=a` (consented control), `?sg=b` (consented manipulation), `?sg=x`
  (declined) in a study context; `?sg=off` clears it. Works in dev AND prod,
  including before launch — an override also forces the study on for that
  browser, client-side only, so the prod kill switch being off does not block
  testing. The values are opaque so a participant cannot read their arm off the
  URL; there is deliberately no signing or validation, since the repo is public
  and the bundle is inspectable. Persisted per tab in sessionStorage, ignored
  for Prolific participants.
  **Forced rows are flagged** `assignment_source: 'override'` (plus
  `override_variant`, `override_at`) and MUST be excluded from analysis. The
  flag write touches marker fields ONLY, never `consent_answer`/`cohort`, so
  it cannot destroy a real record — but **use a fresh browser profile**: an
  override link opened in a genuine participant's profile flags that
  participant out of the study. Two caveats: an override link bypasses the kill
  switch, and variants a/b can submit the real questionnaire, which Fillout
  records without the flag (cross-reference on `user_id` to exclude).
- Known simplifications: a prompt can land while another dialog is open (the
  triggers are time- and turn-based, not idle-based); the kill switch is
  client-read only
  (default-off hides everything until the snapshot arrives); a second device
  is a new participant (anonymous auth — accepted trade-off).

De-dup with AW is two-way and party+region+date scoped: an upload is skipped if AW
already has that party's programme; once AW ingests it, its `post_upsert` deletes
the uploaded twin.

Two backend switches, both explicit env vars (no auto-fallback):
`MANIFESTO_UPLOADS_SOURCE=bucket` lists the live bucket instead of the manifest
(what a deployed Job uses — the manifest ships inside the image);
`ELECTION_FIXTURES_SOURCE=firestore` reads the live database instead of the seed
files (also not in the image).

In production the same `ingestion.run` code path runs as a Cloud Run Job
(image: `ingestion/Dockerfile`)
with `CONNECTOR_ID` set in the job spec (deployment + scheduling is a planned
Terraform workstream — see `infra/README.md`).
Ingestion must tolerate the 15-minute scheduled-job cap: runs are
batch-windowed and time-budgeted (`--batch-size`, `--time-budget`) and resume
from the Qdrant-derived cursor on the next run.

### Stimmt's? (daily quiz at `/stimmts`)

The game's analytics events and their props are listed in
`docs/stimmts/DESIGN.md` under "Measuring".

- **Switch**: Firestore doc `system_status/stimmts`
  `{enabled: true, launch_date: "2026-11-15"}` (`launch_date` is a string,
  `YYYY-MM-DD`). The launch date is day 1 in Berlin time, day N is
  `launch_date + N − 1`, and the game runs for as many days as
  `stimmts_schedule/current` lists puzzles. The puzzles live in Firestore
  (`stimmts_puzzles/{id}`), not in the repo: they are uploaded from the
  gitignored `web/lib/stimmts/content/` with `make seed-stimmts`, which
  clears the web cache tag `stimmts-content` (changing them:
  `docs/stimmts/CONTENT.md`). The doc is public-read
  under the existing `system_status/{id}` rule; edit it in the console, no
  deploy. Open pages follow it live.
- **Server read.** The first paint of `/` and the other `(wide)` pages uses a
  server read of the switch, `getStimmtsStatus()` in
  `web/lib/firebase/firebase-server.ts`, cached for 5 minutes under the tag
  `stimmts-status` (bust it via `/api/revalidate` with that tag). After a
  flip, the feed card can take up to 5 minutes to appear in the HTML; until
  then it appears client-side, from the live listener. The menu entry is not
  in the first HTML at all: it is drawn only when the menu opens. A
  failed server read counts as off and is not cached.
- **Off is the default.** A missing doc, `enabled` not exactly `true`, or a
  `launch_date` that is not a real date all hide the game. Before the launch
  date it says when it starts. If Firestore cannot be reached (ad blocker,
  firewall), `/stimmts` offers a retry after 8 seconds; on `/` the feed card
  and, once the menu opens, the menu entry keep the server's reading.
- **Feed card.** Above the Hot Topic on `/`
  (`web/components/daily/stimmts-feed-card.tsx`), only while the switch is on
  and a puzzle runs today. The page is shared, so the server draws the card
  with empty slots and the browser fills in the name and countdown.
- **Menu entry.** The main menu has a Stimmt's? entry right under "News"
  (`web/components/navbar/stimmts-menu-entry.tsx`), while the switch is on. It
  links to `/stimmts/karten`. It
  is drawn only when the menu opens, never in the page's first HTML. The
  feed header uses the server reading; every other page uses the live status.
  Right after a game, the feed card shows the result once and flies into the
  menu button (`stimmts-fly-in.tsx`). On a device's first finished game only,
  the button pulses (not with reduced motion; the message still shows) and
  says "Stimmt’s? findest du jetzt im Menü"; the next menu open makes the
  entry glow three times (`stimmts:menu-hint` in `localStorage`,
  `web/lib/stimmts/menu-hint.ts`). Without storage there is no
  message and no glow.
- **Deck page.** `/stimmts/karten` (`web/components/stimmts/deck-page.tsx`):
  today's invite card until today is played, then the countdown; below it the
  finished Stimmkarten, newest first. The newest is open, older ones are strips.
- **Past days.** `/stimmts?tag=N` shows that day's full result screen in a past
  mode: a static Stimmkarte instead of the urn, the vote, a fresh chat, the
  Wahlperiode chamber, no share button, "Zurück zu den Karten" on top and
  "Zurück zu den News" at the bottom. A day the player missed says "Verpasst".
  A bad `tag` falls back to today (`web/lib/stimmts/past-day.ts`). `?day=N`
  stays the preview parameter.
- **Presence mark.** Whether this device played is device state on a shared,
  cached page. An inline script in the root layout
  (`web/lib/stimmts/presence.ts`) sets `data-stimmts` (`today` / `before`) and
  `data-stimmts-fly` on `<html>` before first paint, and rules in
  `web/app/globals.css` show or hide the card from those marks, so it neither
  flashes nor shifts the feed. The menu keeps the mark current
  (`web/lib/stimmts/use-todays-result.ts`).
- **Chat card.** Follow-up questions on the result screen and under the
  vote opened from it, one conversation for both, answered inside the card
  (`web/components/stimmts/chat-card.tsx`) with the general chat's thinking
  lines, Markdown and „Quellen“ button. Its one chip asks for the reasons
  given, with the `why` preset. "Im Chat weiter" opens
  the general chat at `/chat?q=…&poll_id=…` (the question and the vote's
  Abgeordnetenwatch poll id, no `party_id`; `preset` for the chip), which `web/middleware.ts`
  serves from the `bundestag-aktuell` context. The card asks the same
  general chat through `/api/chat`, anchored on the poll. Two switches go
  together: `STIMMTS_CHAT_ENABLED` in `web/lib/stimmts/chat-chips.ts` shows
  the card, and `CHAT_ANSWERS` in `web/lib/stimmts/chat-answer.ts` picks
  where its answers come from (`'general-chat'`, or a local placeholder for
  trying the card without a backend); a test refuses the card on with the
  placeholder. The ordered launch checklist (production switch doc,
  indexing) is in `docs/stimmts/DESIGN.md` under "Status and rollout".
- **Never change `launch_date` once anyone has played.** It renumbers every
  day, so played days turn into missed ones. Switching off and on again does
  not pause the calendar: the days keep counting from the launch date.
- **Local**: the emulator UI is disabled, so write the doc over REST:

  ```bash
  curl -X PATCH 'http://localhost:8081/v1/projects/demo-wahl-chat/databases/(default)/documents/system_status/stimmts' \
    -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
    -d '{"fields":{"enabled":{"booleanValue":true},"launch_date":{"stringValue":"2026-11-15"}}}'
  ```

### The parliament feed

The feed on `/` shows Bundestag debates and votes. It follows COPE (create
once, publish everywhere). Each debate and each vote becomes one **feed
item**. The job generates, checks and translates an item once. All surfaces
reuse the same item: the feed now, later briefings and social posts.

- **Items.** The source defines the items, not the model. One agenda item
  with speeches is one debate item. One poll is one vote item. The model
  writes the texts of one item at a time and sees the full debate.
- **Heat.** The model does not rate heat. Code counts the interjections in
  the protocol (calls, objections, laughter, unrest) per minute of debate
  (`feed/protocol_pages.py`). The web ranks the debates of one day from 1 to
  5 flames. The Hot Topic is the debate with the highest rate. A day without
  counts has no Hot Topic.
- **Vote under the Hot Topic.** The web shows a vote there only if it is from
  the same day and has a Drucksache in common with the debate. A common topic
  is not sufficient.
- **Speech order.** The corpus has no speech order. `feed/protocol_pages.py`
  reads the protocol XML. It sorts the speeches, links each speech to its PDF
  page, and removes a speech that both sources hold (it keeps the
  openparliament.tv copy). It also gives a title to a debate that only DIP
  holds. If the XML or PDF is not available, the job does not build the
  debate. The next run tries again. A sitting belongs to the day of its first
  speech.
- **Positions.** The job lists each Fraktion that spoke (`facts.parties`). A
  second call (`feed/verify.py`) checks each position against the speeches of
  that Fraktion. After one failed retry, the Fraktion shows its speeches
  only. Later runs retry only that position (`pending_positions`, at most
  `MAX_POSITION_ATTEMPTS`). They do not change the rest of the item. If a
  check call fails or the time budget stops it, the job keeps the stored
  version. Do not publish a position that was not checked.
- **Sources.** The prompt numbers the speeches (`[R3]`). The model names one
  or two speeches for each bullet and position. A position can only cite
  speeches of its own Fraktion. Code selects the sentence
  (`feed/passages.py`). It links the video time when openparliament.tv has it,
  else the protocol page. The sources are facts (`debate.key_point_sources`,
  `parties[].position_sources`). They are the same in all languages.
- **Video source.** Each debate links its page on openparliament.tv, where
  its videos and aligned transcripts come from (`debate.video_source_url`,
  `feed/op_links.py`). The bulk files name no agenda item, so the job looks
  it up once per sitting in openparliament.tv's media search by each
  speech's `origin_media_id`. A failed lookup keeps the stored link. Until
  an item has one, the web links the sitting's page there.
- **Sharing a day.** Each sitting header shares `/?tag=YYYY-MM-DD`; the feed
  loads older slices until that day is there and scrolls to it.
- **Item pages.** Every debate and vote has its own page at
  `/news/{item_id}` (`app/[locale]/(wide)/news/[itemId]`), so search and
  answer engines can index and cite it:
  - The page has the headline as its h1, its own canonical and hreflang,
    and `NewsArticle` JSON-LD with the protocol, video and vote record as
    sources (`lib/daily/news-jsonld.ts`).
  - In the feed, a card's headline links to that page. A plain click opens
    the same content as a dialog over the feed instead. The share button
    shares the page.
  - While the dialog is open, the address bar shows `/?item={id}`, not the
    page's URL. Back and Forward make the router ask the server for the
    current URL, and the server answers a URL with the route it belongs to. On
    `/news/…` that would replace the feed with the item's page. Keep the item
    a query on the feed. `/?item=` links open the feed with the dialog; their
    preview's `og:url` is the page.
  - The dialog and the page render one component
    (`components/daily/item-detail.tsx`).
  - `/news` itself redirects temporarily (307) to the feed, so browsers do
    not cache it and it can become a page of its own later.
  - The sitemap lists every published item, read from `feed_editions`
    (`getEditionItemIds`).
  - The JSON-LD on `/` lists the items the page shows, built from the same
    feed read as the cards and cleared with them by the cache tag `feed`.
    Keep it that way, so it cannot name an item the page does not show.
- **Answers.** One call per item answers its suggested questions
  (`feed/answers.py`, `suggested_answers`) with the chat's own rules and
  sources; a question without a valid answer stays a plain question, and
  later runs retry it up to `MAX_ANSWER_ATTEMPTS`. Debates store their
  `speech_ids`; `--backfill-speech-ids` fills them on stored items (no LLM
  calls).
- **Card video.** The job chooses the speech a debate card plays and the
  second it starts at (`feed/card_video.py`, stored as
  `debate.card_video`). After the run has published and cleared the web
  cache, it cuts the poster with ffmpeg at that same second
  (`feed/posters.py`, `public/feed/posters/` in the env bucket), as it does
  for the speakers' records: a slow video host never holds back the feed.
  After three failed cuts in a row the run stops cutting; the next run
  tries again. The web opens the player at that second and loads no video
  before play, so play continues from the frame the poster shows. Do not
  choose or clamp the start again in the web. A stored item gets its card
  video without a rebuild. Posters are not cut against the emulator, with
  `--dry-run` or with `--skip-posters`. A remote run needs an ffmpeg that
  writes WebP (libwebp) on the PATH; Homebrew's does not, the image's does.
- **Subtitles.** Each debate card's video has a German and an English
  track (`ingestion/src/ingestion/feed/subtitles/`).
  - **Source.** The Bundestag's own WebVTT for the video
    (`webtv.bundestag.de/pservices/player/vtt/`), which appears two to four
    days after the sitting. An empty file means "not out yet": neither a
    failure nor an attempt, the next run looks again. The parser accepts the
    variants the Bundestag serves (BOM, CRLF, cue ids and settings, no hours).
  - **Shift.** The file runs a near-constant number of seconds off the MP4.
    The job downloads each speech's audio once and measures one shift from
    the words whisper.cpp hears (`word_shift.py`): up to six 14 s clips, each
    giving the time of its cue's first words. The shift is the median of
    those times, to 0.1 s. It counts only when at least four clips agree
    within 0.5 s, including one of the first two and one of the last two
    (a drifting speech has no one shift), and it lies within -2 to +8 s;
    outside that range it is refused, not clamped. A clip whose first word
    was cut off, or whose opening phrase is ambiguous, gives no time. No
    clear shift means no subtitles: no subtitles are better than wrong ones.
    A word-timing call times out after 30 s. Recogniser: whisper.cpp when
    `WHISPER_CLI` (default `whisper-cli`) is on the PATH and
    `WHISPER_MODEL_PATH` names a model file; no recogniser or no ffmpeg
    skips the step.
  - **Recogniser in the image.** `ingestion/Dockerfile` builds whisper.cpp
    (CPU only, not tuned to the build machine's CPU) in its own stage and
    copies the statically linked `whisper-cli` (no libraries) into the runtime
    image, with the `base` model at `/opt/whisper/ggml-base.bin`
    (`WHISPER_MODEL_PATH`), checked against the SHA-1 whisper.cpp lists for it. Upgrading whisper.cpp
    or the model means changing the tag and the hash there together.
  - **Tracks.** German is the Bundestag's cues, shifted and otherwise as
    published. English is translated sentence by sentence with the
    publication roster and checked like the feed's texts (empty, runaway
    text, lost numbers) and for lost or doubled sentences, all or nothing per
    speech (`SUBTITLE_TRANSLATION_PROMPT`). Only English is cut into cues
    (`sentences.py`): at most 2 lines of 42 characters, never past its
    sentence's end and never into a cue under 0.7 s. A sentence whose span is
    too short for its text gets cues of more than two lines.
  - **Storage.** `public/feed/subtitles/{content_id}/{hash}.{locale}.vtt` in
    the env bucket, `text/vtt; charset=utf-8`, public and immutable. The hash
    covers the source cues, the shift and `SUBTITLE_PROMPT_VERSION`. A card
    with both tracks is never due again, so a corrected source or a new
    prompt reaches it only under `--force-subtitles`; a bump alone leaves
    every finished card as it is. A refused English keeps the German track
    and the stored shift, so the retry costs no listening.
  - **On the card.** `debate.card_video.subtitles` (`CardSubtitles`): `shift`,
    `tracks` (locale to path), `source_hash`, `attempts`. Subtitles belong to
    the video: a new `start` on the same `video_url` keeps them. A failure
    never removes a track made from the same source and shift.
  - **Attempts.** At most `MAX_SUBTITLE_ATTEMPTS` (3). Only "no clear shift",
    "English refused" and an audio download that ran its full timeout count.
    A missing file, a timed-out step, a speech stopped by the run's end and a
    host error count for nothing; a speech that cannot finish its word timing
    within its own minute counts as no clear shift. After
    `MAX_FAILURES_IN_A_ROW` host errors the step ends for the run.
  - **When it runs.** After the posters and the speakers, before the late
    cache clear and the push, so a slow recogniser never holds back the feed.
    Its time ends with the grace, 75 s after `--time-budget`. Listening
    stops 45 s before that end. A speech starts only while at least 245 s
    remain before it (`SUBTITLE_SPEECH_RESERVE_S`), so only when the steps
    before it finished at least 170 s before `--time-budget`. Each card is
    stored as soon as it is made. It never fails the run.
    `--skip-subtitles` leaves it out; `--force-subtitles`
    measures and writes every card of the window again. Against the emulator,
    or with `--dry-run`, it does nothing (no uploads); the seed carries a
    sample under `web/public/feed-subtitles/fixture/`.
  - **Older days.** A run with a longer `--days` window picks up cards that
    lack tracks. A run handles as many speeches as its grace allows, so
    backfill over several runs.
  - **Web.** One `<track>` in the video's native controls, for the page's
    language only (Chrome keeps it in the ⋮ menu). It is on by default except
    in German; the reader's choice is remembered per language in
    `localStorage` (`video:subtitles:{locale}`, never sent anywhere).
    `web/lib/daily/subtitles.ts` holds `SPEECH_SUBTITLES_ENABLED`, the kill
    switch. The files are served same-origin through the `/feed-subtitles`
    rewrite in `web/next.config.ts`, because the video host sends no CORS.
    A locale without a track shows nothing. The large views credit the
    Bundestag and show `TranslationNotice`. Events (categories only):
    `speech_video_play`, `speech_subtitles_toggled`
    (`web/lib/daily/analytics.ts`).
  - **Eval.** `make eval-subtitles` scores the shift methods against the
    entries of a gold file that a person has checked by ear (see the README
    next to it). `--method words|old` picks the method, `--gold` (repeatable)
    the files: `gold.json` and the held-out `gold_heldout.json`. It compares
    both methods until the old probe search is removed. Run it before
    changing the probes, the shifts or the engine.
- **Stores.**
  - Firestore `feed_items/{item_id}` is the source of truth.
  - `feed_editions/{parliament}_{YYYY-MM-DD}` lists the items of one day in
    order.
  - Qdrant `wahlchat_feed_{ENV}` only finds items. It holds ids and filter
    fields, no text (`search_feed()` in `feed/index.py`).
  - It is not the corpus collection, because feed items are our own
    summaries. The chat must not cite them. The vector space and the
    fingerprint check are the same as for the corpus.
  - `politicians/{mdb_id}` holds one record per speaker (see "Speakers").
  - `glossary/{term_id}` holds one explanation per expert term (see
    "Glossary").
  - `feed_items/{item_id}/counts/opinions` holds the readers' totals for an
    item (see "Feed opinions" under "How to treat data"). The feed job never
    writes it.
- **Facts and texts.**
  - `facts` come from the source: citations, speakers, vote counts, the
    quote. They are the same in all languages.
  - `content.{locale}` holds the texts. German comes from the German
    protocols. English is a translation of the German text.
  - A translation is current while its `source_hash` and
    `TRANSLATION_PROMPT_VERSION` match. A new language needs a translation
    pass, not a new generation.
  - If a translation loses a number, a party or a field, the job does not
    publish it. The reader then sees German.
  - Everything the job writes for display is translated in the same run, so
    new data is never German-only for longer than one failed check:
    - `content.en.speaker_roles` holds the government speakers' offices,
      which stay German in `facts`.
    - `content.en.terms` holds the English words for each German glossary
      term in the text.
    - Glossary entries carry `translations.en` (term and definition),
      translated right after the German definition is verified.
    - Politician records carry `translations.en`: offices, Gremien, roles,
      Beruf, vote titles and disclosure headings. Names, parties, Wahlkreise
      and the disclosed organisations stay as published.
  - Each translation stores the hash of the German it came from and is
    re-done when that changes. The web looks each text up on its own and
    shows German where a pair is missing. An English reader sees only
    glossary terms that have been translated.
  - `--translate-backfill` fills all of these for stored data. Run it once
    per environment after a change to what is translated.
- **Ids and rebuilds.**
  - Ids are stable: `{edition}_v{poll_id}` for votes and
    `{edition}_d{session}-{agenda slug}` for debates.
  - Each item stores a hash of its own sources only. Only a source change
    rebuilds an item. A late speech rebuilds only its own debate.
  - `prompt_version` and `format_version` are recorded on the item. They do
    not cause a rebuild.
  - After a prompt change, run the eval, then rebuild a chosen window with
    `--force`.
  - After a change to the stored shape, write a migration over `feed_items`.
    Do not regenerate the items for it.
  - The job marks an item `retracted` when its source disappears. It does not
    delete it.
- **Speakers.**
  - Each speaker on a debate (`facts.parties[].speakers`) carries `mdb_id`,
    the protocol's `<redner id>`, and `duration`, the length of the speech's
    video. Both are facts from the source: `attach_source_facts` adds them
    to stored items without a rebuild. A run over a longer `--days` window
    gives older items their ids; unchanged items cost no LLM call.
    Facts reach only the days a run covers. After adding one, backfill the
    stored days (`make backfill-feed`); its `--plan` output counts
    `speakers_without_mdb_id`.
  - A member of the government also carries `role`, the office they spoke
    in, from the protocol's `<rolle>`. The web shows it under the chip.
  - **Party.** A speech's party comes from its corpus chunk. When the chunk
    says `unbekannt`, the feed (`feed/speaker_parties.py`) tries the
    protocol's `<fraktion>`, then the MdB-Stammdaten by `<redner id>`, then
    `ingestion/data/government_speakers.json`: the hand-kept list of
    speakers from outside the Bundestag (ministers who are not MdBs,
    Bundesrat members), each with party and office. A minister is filed
    under their party with the office as a tag. A speaker still unresolved
    is logged by name and `<redner id>`: add them to the list.
  - Each list entry records its `redner_ids`, the page its office was
    checked on (`office_source_url`, bundesregierung.de), the page that
    names its party (`party_source_url`) and `checked_at`; the loader
    refuses an entry without them. `party` is the label as that page writes
    it ("CDU", "parteilos"), and the slug is derived from it as from a
    Stammdaten label. Where no official source names a party, `party` is
    `null`: the speech stays `unbekannt` but keeps the office tag.
    `valid_from`/`valid_to` bound the office: a speech from before it does
    not get it (a minister may have spoken as Ministerpräsident before).
  - A party the chunk does know is never changed; a protocol that disagrees
    is logged. A moved speech enters the debate's input hash, so only that
    debate is rebuilt. When the Stammdaten cannot be read, a debate with a
    speech the protocol leaves open is not built that run, as one without
    its protocol is not: answering `unbekannt` instead would rebuild a
    published debate over a failed download, and back the next run.
  - The web lists the speakers as chips under each Fraktion, with their
    photo. A chip opens the speaker's record from `politicians/{mdb_id}`
    (`feed/politicians.py`). The full record is read only on that tap.
  - The record is kept as the Bundestag publishes it. Nothing is summarised
    or reworded. It joins two official sources on name and birth date: the
    MdB-Stammdaten (Wahlperioden, offices) and the XML behind the profiles
    on bundestag.de (`xml/v2/mdb`: Gremien and roles, Wahlkreis, photo,
    Veröffentlichungspflichtige Angaben). `feed/politician_sources.py`
    reads both.
  - The record also holds the member's latest namentliche Abstimmungen,
    the ten the profile page lists (`abstimmunglinksByMdb`), each linked to
    the vote's page on bundestag.de.
  - The job refreshes the records after each run, after it has cleared the
    web cache for the feed: a slow bundestag.de never holds back the feed.
    It fetches a profile again when the index's change date moves, or after
    30 days, and the votes only when the Bundestag's roll-call list has a
    vote newer than the last read. A speaker the Stammdaten do not know gets
    a record only from `government_speakers.json` (party and office,
    `source: "roster"`); guests get none. A former member gets one from the
    Stammdaten alone. A member who left keeps the record and votes last
    read, and an empty vote page never replaces stored votes.
  - The photo is shown from bundestag.de with its credit, never copied.
- **Glossary.** Expert terms ("Aktuelle Stunde", "Beschlussempfehlung") are
  underlined on the web and explained on hover or tap, with a link to the
  official page the explanation rests on (`feed/glossary.py`,
  `feed/glossary_sources.py`).
  - After generation, like the translation, one call per batch of items
    names the terms in each item's German teaser, bullets and positions. A
    form the text does not contain as whole words is dropped. A second call
    checks that each new form is the same term as its base form, not a
    related one ("Ausschuss" is not "Petitionsausschuss"): the web
    underlines every stored form in offices and roles, so one wrong form
    would mislabel every office containing it. An item whose form the check
    left unanswered is tried again next run. The item stores the refs
    (`content.de.terms`) and `terms_hash`; a changed text is searched again,
    a stored item gets terms without a rebuild.
  - A new term is explained once in `glossary/{term_id}`, from official
    pages only: a model searches the web (Google Search grounding on the
    roster's Gemini models), the job keeps the results on bundestag.de,
    bundesregierung.de and bpb.de (no speeches or press releases), reads
    those pages, writes the explanation from them and checks every claim
    against them. Only `verified` entries with `sources` are shown. A term
    no official page explains, or an explanation its pages do not bear out,
    is rejected; it is written again at most `MAX_DEFINITION_ATTEMPTS` times
    over later runs that publish. A failed call, an unreadable page or an
    answer that leaves a term out counts as no attempt.
  - A new `GLOSSARY_PROMPT_VERSION` checks every stored entry and its forms
    again, and gives a term given up on its attempts back.
  - The speakers' offices go into the same call, so office terms get
    explained. The web matches offices and Gremium roles against the
    entries' `forms` instead of storing refs for them.
  - Hand-written entries live in `firebase/firestore_data/glossary.json`,
    each with its `sources`, seeded into every environment by
    `seed_firestore.py` (merged, so the forms the job collected stay). In a
    real project they are seeded `pending` and shown only once the job has
    checked them against their sources; one that fails is hidden and
    logged, never rewritten: fix it in the file. Write each claim as its
    source states it: the check reads the parts of a long page around the
    term, so a rule stated elsewhere on it does not count. The emulator
    seeds them `verified`, since no job runs there. After seeding, clear the
    web cache tag `feed`. Headlines stay plain: they are the card's link.
- **Bundestag only.** abgeordnetenwatch publishes Landtag votes one to five
  months late. `Parliament.in_feed` keeps the Landtage out of the default
  run. The web lets a reader save their Land for later, in the feed's
  settings. The choice stays on the device and is not sent or counted.
- **Code location.** `ingestion/src/ingestion/feed/`. The feed runs as a
  scheduled job and reads the corpus, so it is in the ingestion image. It
  does not import `ai-backend`. Like PledgeTracker, it is a bespoke runner,
  not a registry connector.
- **Models and prompts.**
  - All texts use the publication roster (`feed/publication_llms.py`): Gemini
    on Vertex with high reasoning first (3.7 Flash, then 3.6 Flash),
    `gpt-6.1-terra` as a fallback. It
    does not change the chat's rate-limit status.
  - The prompts give the task and the shared rules (`feed/prompts.py`:
    neutrality, grounding, attribution, position fidelity). The schema field
    descriptions give the rules for each field. Edit the constants, not
    copies.
  - Translation is done segment by segment.
  - Before you change a prompt or a model, run `make eval-feed`. The eval and
    its gold set are in `evals/`.
- **Running it.**
  - Run `make setup-feed-collection` once, then `make build-feed`. See the
    Makefile for `--dry-run`, `--force` and `--translate-backfill`.
  - Deployed, the feed is the Cloud Run Job `ingest-feed` (`CONNECTOR_ID=feed`).
    It runs each morning, after the nightly speech and vote jobs. A sitting
    appears the morning after its protocol is published.
  - `--time-budget` stops new items before the 15-minute job limit. The job
    runs several times each morning. Unchanged items cost no LLM calls.
  - After a run that wrote items, the job clears the web cache tag `feed`
    (`--revalidate`, with `REVALIDATE_SECRET`; dev also needs
    `VERCEL_AUTOMATION_BYPASS_SECRET`). Then it asks the web to push the
    day's Hot Topic with `PUSH_SECRET`, a secret of its own, so the
    developers who seed with `REVALIDATE_SECRET` cannot push.
  - If a model call fails (not a time-budget stop), the job publishes the
    rest and then exits with an error.
  - The job does not need `GOOGLE_API_KEY`. The AI Studio models join the
    roster only when the key is set.
- **Sitting days.**
  - The job stores the Bundestag sitting weeks in `feed_calendar/bundestag`
    (`feed/calendar.py`), from `FEED_START` (1 Sep 2026) to six weeks ahead.
  - The data comes from bundestag.de: the yearly Sitzungskalender for the
    weeks, and the agenda JSON for the exact days. If neither source answers,
    the stored copy stays.
  - The job refreshes the calendar once a day. No date in it comes from a
    model.
- **Top of the page.** `FilterBar` (`web/components/daily/daily-filters.tsx`)
  holds the feed's settings, one button for parliaments, topics, kinds and
  the sitting calendar. On a computer the ask field sits beside it
  (`FeedAskField`); on a phone it stays at the bottom.
- **AI disclosure.** `AiDisclaimer` (`variant="feed"`) says once, before the
  first generated text, that wahl.chat works with AI, and opens the full
  explanation. It stands above the feed and on each item's own page, which
  readers reach from search and shared links without passing the feed.
- **Page loading.**
  - The first visit gets the latest 14 days, counted from the newest edition
    that has items.
  - Near the bottom, the page loads the next 14 days with the
    `getOlderParliamentFeed` server action. It prefetches each next slice
    when the previous one arrives.
  - A failed read shows a retry button.
- **After each deploy to dev or prod**, check these items:
  1. If Firestore rules or indexes changed, run
     `cd firebase && firebase deploy --only firestore:rules,firestore:indexes --project <dev|prod>`.
  2. Approve the Terraform apply in GitHub Actions.
  3. Give each new Secret Manager secret its value
     (`gcloud secrets versions add <id> --data-file=-`).
  4. Make sure that the `ingest-*` jobs use the new image. The build trigger
     only starts for changes in `ai-backend/`. For a change in `ingestion/`
     only, start the build by hand.
  5. After a manual build or backfill (`make backfill-feed`), make sure the
     web cache tag `feed` was cleared.

### The installable app (`/`, "Installier die App")

wahl.chat installs to the home screen, dock or taskbar as a web app (PWA).
The research behind the install paths is summarised in
`web/lib/pwa/guides.ts`.

- **One app per environment.** `web/app/manifest.ts` builds the manifest
  from `web/lib/pwa/app-env.ts`. On a Vercel production deployment the app
  is "wahl.chat". Everywhere else (dev.wahl.chat, previews, local) it is
  "wahl.chat (Dev)", short name "DEV wahl.chat", with an amber DEV badge on
  its icon. The two are different origins, so browsers keep them apart.
  `VERCEL_ENV` is read at build time on the server only.
- **Icons.** `web/public/pwa/{prod,dev}/` holds the "any" and "maskable"
  icons and the apple touch icon. They are rendered from `web/app/icon.svg`
  by `node web/scripts/generate-pwa-icons.mjs` and committed. The script
  also copies prod's apple icon to `web/public/apple-touch-icon.png` (and
  `-precomposed`): iOS asks the root for it when a page links none, such as
  a tab loaded before a deploy. The manifest `id` is `/`: changing it makes
  browsers treat the app as a new one.
- **Install button.** `InstallAppButton` sits in the feed header. In the
  installed app CSS hides it, and "Meine Woche" takes its place from the
  first paint. Outside the app, "Meine Woche" is in the menu, next to a
  second install entry. The button's logo moves once, on a browser's first
  visit.
  - The classes `.pwa-browser-only` and `.pwa-app-only` in
    `web/app/globals.css` switch them.
  - They follow `display-mode: standalone`, or the `data-display-mode` mark
    that `DISPLAY_MODE_SCRIPT` (`web/lib/pwa/display-mode.ts`) sets on
    `<html>` before the first paint.
  - iOS needs the mark: it reports standalone only when it read the
    manifest at install, and `navigator.standalone` covers the rest.
- **Bottom edge.** With `viewport-fit=cover` the installed app runs under
  the home indicator. Everything anchored to the bottom adds
  `env(safe-area-inset-bottom)`. Phone sheets get it from `DrawerContent`,
  and the ask bars from `pb-[max(12px,env(safe-area-inset-bottom))]`.
- **Phone first.** On a computer the install card opens with a QR code that
  leads a phone to `/?app=1` (`web/lib/pwa/install-link.ts`), which opens the
  card there and drops the parameter. Installing on the computer is one tap
  further. The codes in `web/public/pwa/install-qr/` always point at
  production; `swift web/scripts/generate-install-qr.swift` (macOS) renders
  one per language.
- **Install card.** `web/components/pwa/install-guide-dialog.tsx`. It
  names what it detected from the user agent (`web/lib/pwa/detect.ts`):
  „Erkannt: iPhone · Safari · iOS 26“. A tap on that line opens the pickers
  to correct it: device (iPhone/iPad, Android, Computer), browser, and for
  Safari on iPhone and iPad the iOS version, shown as pictures, since
  Safari's page menu moved between iOS 26 and 27. Safari reports a frozen
  OS number in its user agent, so the version is read from `Version/`.
  The steps come from the matrix in `web/lib/pwa/guides.ts`. **When a
  browser moves its menus, change the matrix there.**
- **Step drawings.** `web/components/pwa/drawings.tsx`, converted from the
  "PWA" page of the design canvas: one SVG per distinct screen, 144×88, the
  element to tap ringed in red. Their labels come from `pwa.ui`, the
  browser's own words in German and English, so text and picture agree; the
  font shrinks for longer German labels. A test fails when a drawing is
  missing or unused.
- **One-tap install.** Only Chromium can install from our button
  (`navigator.install()`, else a kept `beforeinstallprompt` event, caught
  early by a head script). The card offers it when the selection matches the
  detected browser. Everywhere else the reader follows the steps.
- **Offline.** The auth service worker (`web/public/service-worker.js`)
  precaches `web/public/offline.html` and serves it when a page cannot load.
  Nothing else is cached. Bump `OFFLINE_CACHE` when the page changes.
- **Analytics.** `pwa_install_opened` (`source`: `header`, `menu` or `qr`),
  `pwa_selection_changed`,
  `pwa_install_prompted`, `pwa_install_result`, `pwa_installed`,
  `pwa_launch` (`display_mode`), categories only (`web/lib/pwa/analytics.ts`).
- **Counting installs and app users.** Two layers, and no flag in the
  reader's storage kept only for counting:
  - Every page view and event from the installed app carries
    `utm_source=app` (`beforeSend` in
    `web/components/providers/vercel-analytics.tsx`), so the analytics
    dashboard splits app and browser on any metric.
  - `page_visits` docs store `display_mode` (`standalone` | `browser`) when
    the visit starts. Distinct `user_id`s with standalone visits are the app
    users, and the first standalone visit of a uid counts an install on
    every platform (`pwa_installed` fires in Chromium only). On Apple
    systems the app has its own uid, so a reinstall counts again; elsewhere
    it shares the browser's and does not.
- **Separate storage on Apple systems.** On iOS, iPadOS and Safari on macOS
  the installed app does not share storage with the browser. It starts with
  a new anonymous uid, so browser chats are not there, and for the
  PledgeTracker study it is a new participant, like a second device. The
  card says so.
- **Dev behind Deployment Protection.** Chrome on Android builds its full
  app (WebAPK) on Google's servers, which cannot pass Vercel's protection,
  so the dev app may install as a shortcut. Prod is not affected.
- **Sign in with Apple.** The login form offers Apple next to Google and
  GitHub when `NEXT_PUBLIC_APPLE_SIGN_IN=true`. Set it on a deployment only
  after the Apple Developer account has a Services ID with that domain and
  the Firebase `authDomain`, the return URL
  `https://<authDomain>/__/auth/handler` and a key, and the Apple provider
  is switched on in that deployment's Firebase project. The Auth emulator
  fakes the Apple sign-in.

### Push notifications

The installed app, and browsers that support it, can get push notifications
for two topics: the daily Stimmt's? puzzle and the Hot Topic of a Bundestag
sitting day. They are sent with Firebase Cloud Messaging.

- **Topics.** `PUSH_TOPICS` in `web/lib/push/topics.ts` is a closed list.
  A topic is stored with the reader's push token, so nothing that says what
  someone thinks, or which political subjects they follow, may become one.
- **Store.** `push_subscriptions/{sha256(token)}` holds `{token, topics,
  locale, created_at, updated_at, last_seen_at}`.
  - No uid: sending never needs one, and it would tie a delivery address to
    the reader's chats and feed opinions. Holding the token is the proof of
    ownership for a `DELETE`.
  - Only the web server writes it, through `PUT`/`DELETE
    /api/push/subscription`, for a caller with a valid ID token. The rules
    deny every client access.
  - The device keeps its own copy of the choice in localStorage
    (`push:device`, `web/lib/push/client.ts`). It refreshes the token once a
    day while the site is used, which also moves `last_seen_at`.
  - A daily cron (`/api/push/retention`) deletes subscriptions not seen for
    90 days. A send deletes tokens FCM reports as gone.
- **Sends.** `push_sends/{kind}_{date}` is claimed with `create()` before a
  send, so a retry or a second trigger never pushes twice.
  - Stimmt's?: Vercel Cron calls `/api/push/stimmts` at 06:00 and 07:00 UTC.
    The route goes on only in the hour that is 8 o'clock in Berlin, and only
    while the game is on and a puzzle runs today.
  - Hot Topic: the feed job calls `POST /api/push/hot-topic` after a run that
    wrote, last, after its cache busts (`post_hot_topic_push`, with
    `PUSH_SECRET`), and only once the newest day is final
    (`ParliamentRun.newest_day_final`: no debate waits for its protocol,
    none failed, the budget did not cut the day short). A day is published
    in parts, and an earlier call would push a debate a later run may no
    longer crown. The route ranks the newest Bundestag day with `rankFeed`,
    as `/` does, and pushes its Hot Topic once. Days older than two days are
    not pushed. A failed call never fails the job.
  - A test send on a dev deployment: `/api/push/stimmts?force=1` with the
    cron secret skips the hour check.
- **Messages.** Built in `web/lib/push/messages.ts`, texts in
  `messages/{locale}/push.json`, read per language with `getTranslations`
  (`messagesByLocale` in `web/lib/push/i18n.ts`), so a new language needs no
  step here. iOS shows only icon, title and body, so the
  title is cut to 40 characters and the body to 110. A tap opens the page
  with `?via=push-{kind}`, which the page counts (`push_opened`) and removes.
  Our own `notificationclick` handler in `web/public/service-worker.js`
  runs before the messaging SDK's: „Später" only closes the notification.
  While a window of the site is visible, the SDK hands a push to the page
  instead of showing it. `PushPromptProvider` shows it as a toast then
  (`useForegroundPush`, read by `web/lib/push/foreground.ts`, which drops
  anything that would lead off the site); its button loads the push's URL,
  so the tap counts as `push_opened` like a tap on the notification.
  - Token cleanup deletes only tokens FCM reports as unregistered or
    invalid, never on `messaging/invalid-argument`: FCM also answers a bad
    message with it, and one bad send would delete every subscriber.
- **Asking.** Never with the system dialog first: a „Nicht erlauben" there
  can be undone only in the system settings. Our sheet
  (`web/components/push/push-consent-sheet.tsx`) asks first, and only its
  button opens the system dialog. Offers come from
  `web/components/push/push-prompt-provider.tsx`; the rules are in
  `web/lib/push/eligibility.ts`:
  - On the installed app's first launch.
  - After the first finished Stimmt's? game. On an iPhone in Safari, which
    has no push outside the app, it offers the install card instead.
  - Each offer comes once per device, never while another dialog is open,
    and never while the PledgeTracker study runs.
  - The menu entry „Benachrichtigungen" changes the choice at any time.
- **Setup per Firebase project.**
  1. Generate a Web Push certificate (Project settings → Cloud Messaging).
  2. Set its public key as `NEXT_PUBLIC_FIREBASE_VAPID_KEY` on the
     deployment.
  3. Without the key, no offer and no menu entry show.
  The emulators cannot issue push tokens.
- **Privacy.** Legal basis: a service the reader requested (Art. 6 (1) b
  GDPR, § 25 (2) Nr. 2 TDDDG), not consent: they choose the topics in our
  sheet and allow the system dialog. That holds only while every topic is
  one they can see in the sheet, so:
  - A new topic starts off for existing subscribers; they switch it on in
    the menu.
  - Nothing that reveals political opinions or interests (subjects such as
    Klima or Migration) may become a topic without an explicit Art. 9
    consent of its own, as feed opinions have.
  - The `#mPush` section of `/datenschutz` describes the data. Have changes
    to it reviewed.

### Seeding dev/prod

The two stores are seeded by different mechanisms, on purpose:

- **Firestore config** (contexts / parties / proposed_questions) — small and
  version-controlled. Seeded into a real project by running `seed_firestore.py`
  with `SEED_TARGET=real`; the script refuses a real target without an explicit
  project, and refuses prod without `SEED_CONFIRM_PROJECT`. The CI workflow that
  runs this via Workload Identity (no service-account key) on merge lands with the
  deployment workstream (see `infra/README.md`).
- **Qdrant corpus** — large and ingested, not version-controlled. Populated by
  the scheduled Cloud Run ingestion jobs; for the initial backfill, copy a Qdrant
  snapshot from the local/known-good store into the dev/prod store once (Qdrant
  snapshot create → upload → recover). Qdrant is never seeded from CI.

## How to treat data

- **Political opinions are GDPR Art. 9 special-category data.** Handling
  requires explicit consent and EU data residency (`europe-west1` /
  `europe-west3`). A user's political opinions must **never** be embedded into
  the corpus. Ingestion/corpus code must not read the Firestore `users/` path —
  this is enforced in CI by `scripts/check_gdpr_wall.py` (the "GDPR Art. 9
  wall"), which fails the build if ingestion code references `users/`
  collections. Firestore security rules gate chat-message privacy (tested in the
  `firebase-rules` CI job). Storing a user's own political answers needs a
  real affirmative opt-in — consent cannot be implied from app usage. Feed
  opinions (below) are the first feature that does it, and the party matcher
  must ship with the same kind of gate.
- **Feed opinions.** In the feed's detail view a reader can agree or disagree
  with each Fraktion's position and say how they would have voted. That is
  political opinion, so:
  - Nothing is stored without consent. The first tap opens a consent sheet
    (`components/daily/opinion-consent-sheet.tsx`). „Ja" stores
    `users/{uid}.feed_opinion_consent` (`{version, given_at}`). „Nein" or a
    dismissed sheet stores nothing, not even a decline, and the next tap asks
    again. Without consent the UI shows no scores or totals. The rules stop a
    client from writing or deleting the consent field, or the user doc that
    holds it: it is the proof of consent.
  - Each reader's answers live in `users/{uid}/feed_opinions/{item_id}`
    (`{item_id, kind, vote, positions: {party_id: 'up'|'down'}}`). Account
    linking keeps the anonymous uid, so the answers follow the reader into
    their account.
  - Each item's totals live in `feed_items/{item_id}/counts/opinions`
    (`{vote: {accept, reject}, positions: {party_id: {up, down}}}`), not on
    the item: the feed job rewrites the item doc on every rebuild.
    It carries no timestamp: the time of the last change would show when
    one reader answered.
  - Only the web server writes either, in one transaction
    (`POST /api/feed-opinions`, `lib/firebase/feed-opinions-admin.ts`), so a
    total always moves by exactly the reader's change. A taken-back answer
    deletes the reader's doc. Clients read only their own answers; the rules
    deny every client write.
  - Clients never read the totals from Firestore. `GET /api/feed-opinions`
    serves them, and withholds every target with fewer than
    `MIN_PUBLISHED_ANSWERS` (10) answers, so no total stands for one reader
    someone can name. The same threshold applies to totals published
    anywhere else. The totals are read once and after each answer, not live.
  - „Meine Bewertungen löschen" (`DELETE /api/feed-opinions`) withdraws
    consent: it removes the consent first, so an answer in flight is refused,
    then deletes every answer and takes it out of the totals. It is in the
    menu and in the `#mFeedBewertungen` section of `/datenschutz`.
    Embedded deployments have no menu, so they show no rating UI.
  - Retention: an anonymous uid is lost with the browser's storage, and with
    it the only way to withdraw. A daily Vercel Cron
    (`/api/feed-opinions/retention`, `web/vercel.json`, needs `CRON_SECRET`)
    deletes the answers of uids that no longer exist, and of anonymous uids
    not seen for `ABANDONED_AFTER_DAYS`. An account holder's answers stay until
    they withdraw. Vercel Cron runs only on production deployments.
  - The privacy policy section is `#mFeedBewertungen` on `/datenschutz`. A
    change of purpose there, or in the consent sheet, needs a new
    `OPINION_CONSENT_VERSION`.
  - Firestore (`eur3`) and the web functions (Vercel `fra1`) keep the data
    in the EU. Keep the answers out of the corpus; only anonymous totals may
    be published.
- **Feed interest signals.** The parliament feed's "Interessant? Ja/Nein"
  answers go to `feed_interest/{uid}_{item_id}` (`{user_id, item_id, value,
  at}`), keyed by the anonymous uid. They are a ranking signal, not a stance on
  the item, but they sit close to political opinion: keep them out of the
  corpus and out of anything user-facing. The rules make the collection
  write-only for clients; analysis reads via the admin SDK.
- **Local-only stores during this milestone.** Develop against local Qdrant and
  the Firestore emulator; do not point local work at production stores while the
  data design is still settling. The seed script hard-requires
  `FIRESTORE_EMULATOR_HOST`.
- **Corpus rollout gate.** The runtime must not serve corpus-grounded chat
  before the corpus is populated (scheduled ingestion + snapshot backfill are
  deferred — see `infra/README.md`). A deployment opts into enforcement with
  `REQUIRE_CORPUS=true`: the app then refuses to boot if `wahlchat_chunks_{ENV}`
  is missing/empty. Unset locally/in CI/tests, so an empty local store still
  boots.
- **The embedding model and vector store are locked.** Qdrant is the vector
  store; embeddings are Gemini `gemini-embedding-2` at 3072 dimensions, COSINE
  distance. Do not mix models or dimensions — it breaks index parity. Treat
  `EMBEDDING_DIM` / `EMBEDDING_MODEL` in `wahlchat_common.corpus` (re-exported
  by `setup_collection.py`) as immutable after the first run.

  A collection name does not record which model produced its vectors.
  OpenAI `text-embedding-3-large` is also 3072-dimensional.
  The dimension check accepts both spaces.
  Every read and every write calls `check_fingerprint()`
  (`acheck_fingerprint()` on the chat path).
  The check compares the stored provider, model, and dimension with the running
  process and raises on a mismatch.
  The check lives in `wahlchat_common.corpus`.
  The default provider is `gemini` and the default model is `gemini-embedding-2`.
  Set `EMBEDDING_PROVIDER=openai` only for a collection that was written with OpenAI.
- **The corpus is source-cited.** Chunks carry `citation_url` / `citation_title`
  and an `authority_tier` (`authoritative` | `factual_record` | `self_reported`
  | `promotional`). Preserve citations end-to-end; answers are grounded in
  retrieved chunks.

## Languages

The site speaks German and English. German is the default and keeps its URLs
(`wahl.chat/…`); every other language sits under its prefix
(`wahl.chat/en/…`), so links and search results stay language-specific.

- **Library and routing.** next-intl. Every page route lives under
  `web/app/[locale]/`; `web/i18n/routing.ts` sets `localePrefix: 'as-needed'`
  and no Accept-Language detection (many German readers run English browsers,
  and `/` must serve crawlers and visitors alike). On the feed's pages the
  selector sits in the menu and above the footer (`LanguageChoice`); elsewhere
  it is the flag in the header. A browser that lists no German is offered
  English above the feed (`EnglishHint`) until the reader dismisses it or
  picks a language; it is never redirected. The selector sets the `NEXT_LOCALE` cookie; `middleware.ts` sends prefix-less
  visits to the chosen language, runs its own rules on the path without the
  prefix and keeps the prefix in every redirect.
- **One registry.** `web/i18n/locales.ts` lists the locales with endonym,
  `Intl` tag (`en-GB`) and Open Graph locale. Routing, the selector, dates,
  hreflang and the sitemap all read from it.
- **Where text goes.**
  - Short UI strings: `web/messages/{locale}/{namespace}.json`, one namespace
    per area, registered in `messages/{locale}/index.ts`. Components use
    `useTranslations` / `getTranslations`; values are ICU messages (`{name}`,
    `{count, plural, …}`, `t.rich` tags), never sentences glued from fragments.
  - Long structured prose (the how-to guide, topic example questions, legal
    pages): per-locale modules with one shared shape (`*.de.ts` / `*.en.ts`),
    picked by locale.
  - Links: `Link`, `useRouter`, `redirect` from `@/i18n/navigation`, so internal
    links keep the language. ESLint refuses `next/link` and the redirecting
    parts of `next/navigation` outside `web/i18n/`. Absolute URLs:
    `localizedUrl(path, locale)`. Dates: `formatDate(value, locale)`.
  - Render tests wrap components in `withIntl` (`web/lib/testing/with-intl.tsx`).
- **German is the source and the compiler checks it.** `messages/de` types every
  key (`i18n/global.d.ts`), so a missing or mistyped key fails `tsc`.
  `messages/catalogs.test.ts` checks that every locale has exactly the German
  keys and placeholders.
- **Content the jobs translate.** Each job writes its own languages, so new
  content reaches English readers without a manual step:
  - Subtitles: the feed job translates each speech's German track
    (see "Subtitles" under "The parliament feed"). The step and the prompt are
    English-only today: a new language needs its code in `SUBTITLE_LOCALES`
    in `ingestion/src/ingestion/feed/subtitles/step.py`, a translation call and
    prompt per language (`translate.py`, `SUBTITLE_TRANSLATION_PROMPT`). No
    `SUBTITLE_PROMPT_VERSION` bump: a card missing the new language's track
    is due again on its own and reuses its stored shift, while a bump would
    make every speech be listened to again.
  - The feed stores its texts per locale, including the suggested answers, the
    glossary, speakers' offices and politician records (see "The parliament
    feed").
  - The procedures job translates each procedure's title and step summaries
    right after writing the summaries (`procedures/translate.py`,
    `ProcedureRecord.translations`), for the procedures it summarises. The
    web labels DIP's fixed vocabulary (stage names, Vorgangstypen) from the
    `procedures` catalog; `lib/daily/procedure-messages.test.ts` fails on a
    value without a label.
  - Stimmt's? puzzles carry `translations.en` (`docs/stimmts/CONTENT.md`).
    `make seed-stimmts` runs `make translate-stimmts` first, and the validator
    refuses a scheduled puzzle without a current translation.
- **Chat answers.** The general chat answers in the language of the
  question, German and English included: a clear German question on the
  English page is answered in German. One small model call
  (`generic_chat/language.py`) labels the question and up to three earlier
  messages, each clear or unclear. Unclear means only names, party
  abbreviations, political terms or numbers, a word used alike in many
  languages ("ok"), or a mix without a leading language; German names and law
  titles never make a message German. The question's language wins when
  clear, else the newest clear earlier message's, else the page's language,
  which the web sends. A failed or slow call (over 2 s) counts as unclear.
  A feed button's question skips the call and uses the page's language.
  Status lines, feed headlines and the chat's labels on an answer ("In
  short") follow the page. `GENERIC_CHAT_LANGUAGE_DETECTION=off` turns the
  call off; `make eval-answer-language` measures it on a gold set. Its preset
  cache key includes the language. The election chat
  answers in German, and English readers see a note saying so; before it
  follows the language, the language must enter its answer cache key
  (`ai-backend/src/services/chat/answer_cache.py`).
- **Stays German.** Firestore content (election and party names, proposed
  questions, swiper theses), the Fillout forms, quotes and sources.
  The web app manifest (`app/manifest.ts`) stays German: there is one per
  site.
- **German is the reliable version, and readers are told.**
  `TranslationNotice` (`web/components/locale/translation-notice.tsx`) renders
  nothing in German. Elsewhere it says that the text is translated and that
  German is the reliable version, with a "Read in German" switch. It appears
  in the site's footers, on the legal pages, in the feed's AI
  information (opened from the note above the feed and on an item's page, or
  from the menu),
  next to a feed item's sources,
  in glossary explanations, on Stimmt's? puzzles and under the general chat's
  input; translated procedure prose carries a
  "Translated" tag. A new surface that shows translated content needs it too.
  "Read in German" goes through the language selector's own switch
  (`useSwitchLocale`): a plain link to the prefix-less German page would be
  sent back to the remembered language by the middleware.
- **The opinions consent** (`opinions.consent`) is a courtesy translation of
  an Art. 9 consent text, like the legal pages. Have changes to it, and to the
  `translation` notices, reviewed.
- **The legal pages** have English courtesy translations behind the `legal`
  notice saying only the German version is binding. Have changes to them
  reviewed.

### Adding a language

1. Add its code to `LOCALES` and an entry to `LOCALE_INFO` in
   `web/i18n/locales.ts`, and its flag to `web/components/locale/flags.tsx`.
2. `make translate-messages LOCALE=xx` fills `web/messages/xx/` from German
   with the publication LLM roster. Only missing or changed messages are sent;
   placeholders, plural branches and tags are checked, and anything that fails
   is reported instead of written. Review the result.
3. Create `web/messages/xx/index.ts` like the German one, and add the catalog
   to `messages/catalogs.test.ts`.
4. Translate the per-locale prose modules (`*.de.ts` siblings) and decide on the
   legal pages.
5. For the feed and the procedures, add the code to `TRANSLATED_LOCALES` in
   `ingestion/src/ingestion/feed/models.py` and run `make build-feed` with
   translation; the next `make run-procedures` translates the procedures.
6. For Stimmt's?, add the code to `LOCALES` (and its short-name start to
   `SHORT_NAME_START`) in `ingestion/src/ingestion/i18n_catalog/translate_stimmts.py`
   and to the puzzle types and validator in `web/lib/stimmts/`, then run
   `make translate-stimmts`.
7. Add the language to `web/scripts/generate-install-qr.swift` and run it.
8. Check the `translation` notices read right in the new language.

Hand-written catalogs are recorded as current with
`make translate-messages LOCALE=xx ARGS="--adopt"`, so later runs only touch
messages whose German changed.

## Coding guidelines

- **Language.** Write code, identifiers, and comments in English. Keep
  German-election domain terms (e.g. `Wahlperiode`, `Landtag`, `Drucksache`,
  `Fraktion`, party slugs) as-is — do not translate them.
- **Prefer strong types over loose strings/dicts.** Use enums
  (`AuthorityTier`, `SourceType`) and typed Pydantic models over bare strings;
  use typed `meta` builders (`VoteMeta`, `SpeechMeta`) rather than free-form
  dicts. For Gemini tool declarations use `Literal[...]` rather than Python
  `Enum` (avoids a langchain-google-genai class of bug — see `retrieve.py`).
- **Comment style.** Comments should explain *why* — rationale, non-obvious
  semantics, gotchas, and invariants. Do **not**:
  - restate what the code plainly does;
  - narrate the development process or describe what changed "in this PR" —
    comments should be timeless and read correctly by someone seeing the code
    fresh.
- **Prefer small, well-named functions over walls of comments.** When a long
  function needs block comments to stay navigable (nested loops, multi-stage
  logic), split it into smaller, meaningfully named functions instead — the
  names carry the narration.
- **No internal references, anywhere.** Internal planning/decision/tracking
  identifiers must never appear in the codebase — not in comments, and not in
  runtime strings (error messages, logs, `argparse` help, `Field(description=)`,
  printed output). This covers decision/plan/research IDs (`D-…`, `T-…`, `C…`,
  `G…`, `SC…`, `VEC-…`, `FOUND-…`), phase numbers (`Phase 9`), plan/task refs
  (`plan 01-08`, `Task 2`), doc filenames (`RESEARCH.md`, `PLAN.md`), and
  code-review finding IDs (`HIGH-1`, `MED-02`). Write the reasoning or the
  user-facing message, never the paper trail.
- **The repository is open source.** Anyone can read the code, the commit
  messages, the PR descriptions and the review comments. Write them for an
  outside reader. Do not put secrets, credentials, personal data, user
  data or internal-only details (unreleased plans, private infrastructure,
  people's names in place of roles) in any of them.
## How to test / verify changes

Local commands (mirror what CI runs):

```bash
# Python — run per workspace member (chat service + corpus layer).
# `uv sync` once at the repo root installs both into one environment.
cd ai-backend
uv run ruff check src/            # lint
uv run mypy src/                  # type-check
uv run pytest                     # chat + retrieval suite (Qdrant/embeddings mocked)
cd ../ingestion
uv run ruff check src/            # lint
uv run mypy src/                  # type-check
uv run pytest                     # connector suite
cd ../packages/wahlchat-common
uv run pytest                     # shared-contract suite
cd ../../evals
uv run pytest                     # eval helpers (no LLM calls)
# From repo root:
make test-backend                 # all three suites (excludes smoke + local-mode)
make test-smoke                   # E2E SSE smoke test (in-process ASGI)
make test-local-mode              # seed-guard test — needs live stores (make stores-up)

# GDPR Art. 9 wall guard (repo root)
python3 scripts/check_gdpr_wall.py

# Frontend
cd web
bun run lint                      # next lint + biome ci
bun run typecheck                 # tsc --noEmit
bun run test                      # bun test
bun run build                     # stop the dev server first — see below
```

`bun run build` and `next dev` share `web/.next`, so building while a dev server
is running corrupts it: pages start failing with
`Cannot find module './vendor-chunks/@firebase.js'`, or render with no stylesheet
at all, which looks like the CSS was deleted. Stop the dev server before
building, and recover with `rm -rf web/.next` before starting it again.

The backend test suite mocks Qdrant and embeddings (`tests/conftest.py`), so no
running services or live API keys are needed. `git` pre-commit hooks are wired
via husky (`.husky/`).

CI (`.github/workflows/ci.yml`) runs four jobs on every push/PR:

- **backend** — GDPR wall guard → `uv sync --locked` → ruff → mypy → pytest
  (excluding the smoke and local-mode tests).
- **frontend** — `bun install --frozen-lockfile` → `bun audit --audit-level=high`
  (supply-chain gate) → lint → tsc → build.
- **firebase-rules** — Firestore security-rules tests against the emulator
  (proves the chat-message privacy rules).
- **smoke-test** — the E2E SSE smoke test, in-process via `httpx.ASGITransport`
  (needs backend + frontend green first).

Verify changes with the relevant test suites — extend them with regression /
integration coverage for what you changed rather than relying on lint output.
Linting, formatting, and type-checking run automatically in the pre-commit
hooks and CI, so they need no explicit step. Run the GDPR wall guard if you
changed ingestion code.
