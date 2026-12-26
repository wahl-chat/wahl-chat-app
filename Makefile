# Development convenience targets for the wahl.chat monorepo

.PHONY: dev dev-web dev-backend install install-web install-backend \
        lint lint-web lint-backend test-backend test-smoke test-local-mode \
        stores-up stores-down seed seed-prod seed-local revalidate \
        seed-stimmts seed-stimmts-local export-stimmts \
        dev-local auth bootstrap-collection \
        run-abgeordnetenwatch-votes run-all-landtage-votes run-speeches \
        run-manifestos run-manifesto-uploads upload-manifesto-uploads \
        collect-speeches fetch-mdb-stammdaten \
        update-speeches speeches-stats export-prod-slice \
        build-feed setup-feed-collection backfill-feed eval-feed \
        run-procedures procedures-report eval-procedure-documents \
        eval-procedure-chat eval-web-context eval-citation-check eval-answer-language \
        translate-messages translate-stimmts copy-translations

# --- Install dependencies ---

install: install-web install-backend

install-web:
	cd web && bun install

# uv workspace: one `uv sync` at the repo root installs both Python members
# (ai-backend + ingestion) into the shared workspace environment.
install-backend:
	uv sync

# --- Local data stores ---

# --project demo-wahl-chat: the emulator MUST run under the same project the web
# app and seed script use (web/.env NEXT_PUBLIC_FIREBASE_PROJECT_ID). Otherwise
# the emulator's configured project (.firebaserc default) differs from the app's;
# the in-memory store serves both namespaces so seeding appears to work, but
# export/import only covers the configured project and silently drops the app's
# data. The demo- prefix is Firebase's offline-only demo-project convention.
#
# Data persists across restarts via --import/--export-on-exit: seeded fixtures
# survive `stores-down`, so the Next.js server's first fetch sees real data
# instead of an empty store. Export happens on clean shutdown (SIGTERM from
# stores-down); a first run with no export metadata starts empty — Firebase
# warns and continues.
EMULATOR_PROJECT ?= demo-wahl-chat
stores-up:
	docker compose up -d qdrant
	mkdir -p firebase/.emulator-data
	cd firebase && nohup firebase emulators:start --project $(EMULATOR_PROJECT) --only firestore,auth --import=.emulator-data --export-on-exit=.emulator-data > ../firebase-emulators.log 2>&1 &
	@echo "Waiting for Qdrant on localhost:6333 (max 30s) ..."
	@for i in $$(seq 1 30); do \
		if curl -sf http://localhost:6333/readyz > /dev/null 2>&1; then \
			echo "Qdrant is ready."; \
			break; \
		fi; \
		if [ $$i -eq 30 ]; then \
			echo "ERROR: Qdrant not ready after 30s — see 'docker compose logs qdrant'" >&2; \
			exit 1; \
		fi; \
		sleep 1; \
	done
	@echo "Waiting for the Firestore emulator on localhost:8081 (max 30s) ..."
	@for i in $$(seq 1 30); do \
		if curl -s -o /dev/null http://localhost:8081 2>/dev/null; then \
			echo "Firestore emulator is ready."; \
			exit 0; \
		fi; \
		sleep 1; \
	done; \
	echo "ERROR: Firestore emulator not ready after 30s — see firebase-emulators.log" >&2; \
	exit 1

# --- Ingestion target store ---
# Collection setup and every ingestion run default to the local Qdrant container.
# Override these to target a deployed store (there is no scheduled orchestration
# yet). Export the API key in the shell (e.g. from a secret file) rather than
# writing it on the command line:
#   export QDRANT_API_KEY=...   # or: set -a; source secrets.env; set +a
#   make run-speeches QDRANT_URL=https://<host>:6333 ENV=prod
# ENV scopes the collection name (wahlchat_chunks_{ENV}); dev and prod are isolated.
QDRANT_URL ?= http://localhost:6333
ENV ?= dev
# QDRANT_API_KEY is unset by default (local Qdrant is unauthenticated) and is
# exported into the recipe environment instead of being interpolated into the
# recipe text: make echoes recipes (and `make -n` prints them), so a key in
# QDRANT_ENV would leak into terminal/CI logs. Export only when non-empty, so
# an empty string never reaches the client as a bogus credential.
ifneq ($(QDRANT_API_KEY),)
export QDRANT_API_KEY
endif
QDRANT_ENV := QDRANT_URL=$(QDRANT_URL) ENV=$(ENV)

# bootstrap-collection: create the Qdrant collection (wahlchat_chunks_{ENV}) if
# it does not exist. Idempotent — setup_collection is a no-op when the collection
# already matches. A fresh Qdrant volume has no collection, so the runner's first
# get_cursor() call 404s without this. Run after stores-up (Qdrant must be ready).
bootstrap-collection:
	cd ingestion && $(QDRANT_ENV) uv run python -m ingestion.setup_collection

stores-down:
	docker compose down
	pkill -f "firebase emulators" || true

# REVALIDATE_SECRET is optional for seed (warns and continues) and required
# for revalidate. Export rather than interpolate so `make -n` cannot leak it.
ifneq ($(REVALIDATE_SECRET),)
export REVALIDATE_SECRET
endif

# seed: write firestore_data/{ENV} into the matching real Firebase project
# (wahl-chat-dev / wahl-chat) via ADC or the env's service-account JSON.
# Refuses FIRESTORE_EMULATOR_HOST — that path is seed-local. After the write,
# the script busts that ENV's Next.js cache when REVALIDATE_SECRET is set.
#   make seed
#   make seed ENV=prod
#   REVALIDATE_SECRET=... make seed
seed:
	@test -z "$(FIRESTORE_EMULATOR_HOST)" || (echo "ERROR: FIRESTORE_EMULATOR_HOST is set — use 'make seed-local' for the emulator" && exit 1)
	@if [ "$(ENV)" = "prod" ]; then \
		read -r -p "This seeds PRODUCTION Firestore (project wahl-chat). Continue? [y/N] " confirm < /dev/tty; \
		case "$$confirm" in [yY]|[yY][eE][sS]) ;; *) echo "Aborted." && exit 1;; esac; \
	fi
	cd ai-backend && ENV=$(ENV) uv run python ../firebase/scripts/seed_firestore.py

seed-prod:
	$(MAKE) seed ENV=prod

# Needs no cloud credentials: FIRESTORE_EMULATOR_HOST makes the seed script use the
# emulator with anonymous credentials. GOOGLE_CLOUD_PROJECT must match the project the
# emulator runs under, or the data lands in a namespace the app never reads.
seed-local:
	@test -n "$(FIRESTORE_EMULATOR_HOST)" || (echo "ERROR: FIRESTORE_EMULATOR_HOST not set — set it to localhost:8081 before seeding" && exit 1)
	cd ai-backend && FIRESTORE_EMULATOR_HOST=$(FIRESTORE_EMULATOR_HOST) \
		GOOGLE_CLOUD_PROJECT=$(EMULATOR_PROJECT) \
		uv run python ../firebase/scripts/seed_firestore.py

# The Firebase project for ENV. Gcloud's default login ignores ENV, so the
# Stimmt's? scripts get it explicitly and refuse any other project.
STIMMTS_PROJECT = $(if $(filter prod,$(ENV)),wahl-chat,wahl-chat-dev)

# export-stimmts: download ENV's live puzzles and running order into the
# gitignored web/lib/stimmts/content/, the working copy seed-stimmts uploads.
# Read-only; refuses to replace an existing copy without ARGS=--force.
#   make export-stimmts
#   make export-stimmts ENV=prod
export-stimmts:
	@test -z "$(FIRESTORE_EMULATOR_HOST)" || (echo "ERROR: FIRESTORE_EMULATOR_HOST is set — unset it to export from ENV=$(ENV)" && exit 1)
	cd ai-backend && ENV=$(ENV) GOOGLE_CLOUD_PROJECT=$(STIMMTS_PROJECT) uv run python ../firebase/scripts/export_stimmts.py $(ARGS)

# seed-stimmts: upload the Stimmt's? puzzles from the gitignored
# web/lib/stimmts/content/ to ENV's Firebase project, after checking them with
# the web app's validator. Busts the site's `stimmts-content` cache when
# REVALIDATE_SECRET is set (see docs/stimmts/CONTENT.md).
#   REVALIDATE_SECRET=... make seed-stimmts
#   REVALIDATE_SECRET=... make seed-stimmts ENV=prod
seed-stimmts:
	@test -z "$(FIRESTORE_EMULATOR_HOST)" || (echo "ERROR: FIRESTORE_EMULATOR_HOST is set — use 'make seed-stimmts-local' for the emulator" && exit 1)
	@test -f web/lib/stimmts/content/puzzles.json || (echo "ERROR: web/lib/stimmts/content/puzzles.json not found — nothing to upload" && exit 1)
	@if [ "$(ENV)" = "prod" ]; then \
		read -r -p "This uploads the puzzles to PRODUCTION Firestore (project wahl-chat). Continue? [y/N] " confirm < /dev/tty; \
		case "$$confirm" in [yY]|[yY][eE][sS]) ;; *) echo "Aborted." && exit 1;; esac; \
	fi
	$(MAKE) translate-stimmts
	cd web && bun test lib/stimmts/local-content.test.ts
	cd ai-backend && ENV=$(ENV) GOOGLE_CLOUD_PROJECT=$(STIMMTS_PROJECT) uv run python ../firebase/scripts/seed_stimmts.py

# Seeds the local working copy, or the test fixtures without one.
seed-stimmts-local:
	@test -n "$(FIRESTORE_EMULATOR_HOST)" || (echo "ERROR: FIRESTORE_EMULATOR_HOST not set — set it to localhost:8081 before seeding" && exit 1)
	@if [ -f web/lib/stimmts/content/puzzles.json ]; then $(MAKE) translate-stimmts; fi
	cd web && bun test lib/stimmts/local-content.test.ts
	cd ai-backend && FIRESTORE_EMULATOR_HOST=$(FIRESTORE_EMULATOR_HOST) \
		GOOGLE_CLOUD_PROJECT=$(EMULATOR_PROJECT) \
		uv run python ../firebase/scripts/seed_stimmts.py

# revalidate: bust the hosted app's election-config cache for ENV
# (prod → wahl.chat, dev → dev.wahl.chat). Does not write Firestore.
#   REVALIDATE_SECRET=... make revalidate
#   REVALIDATE_SECRET=... make revalidate ENV=prod
#   REVALIDATE_SECRET=... make revalidate ARGS="--context abgeordnetenhauswahl-berlin-2026"
revalidate:
	@test -n "$(REVALIDATE_SECRET)" || (echo "ERROR: REVALIDATE_SECRET is not set — copy it from https://vercel.com/wahl-chat/web/settings/environment-variables" && exit 1)
	cd ai-backend && ENV=$(ENV) uv run python ../firebase/scripts/revalidate_frontend_cache.py $(ARGS)

dev-local: stores-up bootstrap-collection
	$(MAKE) -j2 dev-web dev-backend

# --- Development servers ---

dev:
	$(MAKE) -j2 dev-web dev-backend

dev-web:
	cd web && bun run dev

# BACKEND_HOST=0.0.0.0 exposes the backend on the LAN for phone testing.
BACKEND_HOST ?= 127.0.0.1

dev-backend:
	cd ai-backend && uv run python -m src.app --host $(BACKEND_HOST)

# --- Linting ---

lint: lint-web lint-backend

lint-web:
	cd web && bun run lint

lint-backend:
	cd ai-backend && uv run ruff check src/
	cd ingestion && uv run ruff check src/
	cd packages/wahlchat-common && uv run ruff check src/
	cd evals && uv run ruff check src/

# --- Testing ---

# All three workspace members: chat service, corpus layer, shared contract.
test-backend:
	cd ai-backend && uv run pytest tests/ --ignore=tests/test_chat_sse.py --ignore=tests/test_local_mode.py
	cd ingestion && uv run pytest tests/
	cd packages/wahlchat-common && uv run pytest tests/
	cd evals && uv run pytest tests/

test-smoke:
	cd ai-backend && uv run pytest tests/test_chat_sse.py -x

# test-local-mode: exercises the seed-script FIRESTORE_EMULATOR_HOST guard
# end-to-end. Deliberately NOT part of CI or test-backend — it needs
# LIVE local stores: run `make stores-up` first.
test-local-mode:
	cd ai-backend && uv run pytest tests/test_local_mode.py -x

# --- Ingestion connector run targets (Makefile is the interim scheduler) ---
# Cloud Scheduler is deferred to a planned Terraform deployment workstream (infra/).
# These targets invoke the same ingestion.run entrypoint; they default to the
# local Qdrant container but target a deployed store when QDRANT_URL / QDRANT_API_KEY
# / ENV are overridden (see the QDRANT_ENV block above).
# Requires: make stores-up first for local runs.

# run-abgeordnetenwatch-votes: loops the connector over ALL configured federal
# (Bundestag) legislature IDs — the connector requires an explicit
# AW_LEGISLATURE_ID (no silent default period), and a federal run must cover
# every configured period, not just the oldest. IDs come from
# FEDERAL_LEGISLATURE_IDS in legislature_config.py (single-sourced).
run-abgeordnetenwatch-votes: bootstrap-collection
	@failed=""; \
	for id in $$(cd ingestion && uv run python -c \
	    "from wahlchat_common.legislature_config import FEDERAL_LEGISLATURE_IDS; print(*FEDERAL_LEGISLATURE_IDS)"); do \
	    echo "=== Bundestag legislature_id=$$id ==="; \
	    if ! (cd ingestion && AW_LEGISLATURE_ID=$$id $(QDRANT_ENV) \
	        uv run python -m ingestion.run --connector abgeordnetenwatch_votes $(ARGS)); then \
	        echo "!!! Bundestag legislature_id=$$id FAILED"; \
	        failed="$$failed $$id"; \
	    fi; \
	done; \
	if [ -n "$$failed" ]; then \
	    echo "=== run-abgeordnetenwatch-votes: FAILED legislature ids:$$failed ==="; \
	    exit 1; \
	fi; \
	echo "=== run-abgeordnetenwatch-votes: all federal legislatures completed ==="

# run-all-landtage-votes: loops the connector over all 16 Landtag legislature IDs (run
# selectivity).  IDs are sourced from LANDTAG_LEGISLATURE_IDS in legislature_config.py so the
# list stays single-sourced in config — no hardcoded integers in the Makefile.
# Each iteration passes AW_LEGISLATURE_ID=<id> to a subprocess so the connector's
# module-level _DEFAULT_LEGISLATURE_ID reads the correct value at import time.
# Requires: make stores-up first; AW_API_KEY in ingestion/.env if rate-limited.
# Each iteration runs in a subshell; a failure (e.g. zero-poll fail-fast
# on a newly-constituted Landtag) is recorded but does NOT abort the remaining
# legislatures. After the loop, failed IDs are summarised and the target exits
# non-zero so CI / the operator sees the partial failure instead of it being
# swallowed by the last iteration's exit status.
run-all-landtage-votes: bootstrap-collection
	@failed=""; \
	for id in $$(cd ingestion && uv run python -c \
	    "from wahlchat_common.legislature_config import LANDTAG_LEGISLATURE_IDS; print(*LANDTAG_LEGISLATURE_IDS)"); do \
	    echo "=== Landtag legislature_id=$$id ==="; \
	    if ! (cd ingestion && AW_LEGISLATURE_ID=$$id $(QDRANT_ENV) \
	        uv run python -m ingestion.run --connector abgeordnetenwatch_votes $(ARGS)); then \
	        echo "!!! Landtag legislature_id=$$id FAILED"; \
	        failed="$$failed $$id"; \
	    fi; \
	done; \
	if [ -n "$$failed" ]; then \
	    echo "=== run-all-landtage-votes: FAILED legislature ids:$$failed ==="; \
	    exit 1; \
	fi; \
	echo "=== run-all-landtage-votes: all legislatures completed ==="

# fetch-mdb-stammdaten: pre-fetch the MdB-Stammdaten XML (speaker→party lookup
# the speech connectors use) for the host dev loop. The registry speech run
# fetches it on demand at run time, so this target just warms the local cache —
# and it is what the bulk/JSONL backfill paths (which use the tolerant loader)
# rely on. Idempotent: skips if already present (delete it to refresh). The URL
# and download logic live in one place (bundestag_speeches.constants / .mdb).
fetch-mdb-stammdaten:
	cd ingestion && uv run python -m ingestion.connectors.bundestag_speeches.mdb

# Speeches: runs the live incremental BundestagSpeechesConnector via run.py.
# --batch-size and --time-budget flow via ARGS (run.py flags).
# --wahlperiode is NOT a run.py flag — set it via the DIP_WAHLPERIODE env var
# (connector __init__ default 21).
# Requires: a valid DIP_API_KEY in ingestion/.env; make stores-up first.
run-speeches: bootstrap-collection fetch-mdb-stammdaten
	cd ingestion && $(QDRANT_ENV) \
		uv run python -m ingestion.run --connector bundestag_speeches $(ARGS)

# Procedures (DIP Vorgänge): sync, Drucksache text, links on votes/speeches,
# feed items, coverage report. First run: ARGS="--backfill". Writes Firestore,
# so locally it needs FIRESTORE_EMULATOR_HOST=localhost:8081.
# Requires: DIP_API_KEY in ingestion/.env (or ai-backend/.env).
run-procedures: bootstrap-collection
	cd ingestion && $(QDRANT_ENV) \
		uv run python -m ingestion.procedures.bulk $(ARGS)

procedures-report:
	cd ingestion && $(QDRANT_ENV) \
		uv run python -m ingestion.procedures.bulk --report $(ARGS)

# --- Standalone ingestion scripts (NOT registry connectors) ---
# Manifestos run as their own module (own argparse) — NOT a --connector ID in run.py.
# Self-loads ingestion/.env (falling back to ai-backend/.env) and defaults
# QDRANT_URL to local.
# Pass script flags via ARGS, e.g.:
#   make run-manifestos ARGS="--ids 367 --limit 1"   # smoke one program
#   make run-manifestos ARGS="--dry-run"             # parse only, zero OpenAI cost
# Requires: make stores-up first.

# Manifestos: embeds party-manifesto chunks into Qdrant. PDFs are downloaded and
# parsed in-memory; HTML manifestos are scraped (main content only). Citations
# point at the original source URL — nothing is stored or re-served, so no
# Firestore is needed. Needs Qdrant only.
run-manifestos: bootstrap-collection
	cd ingestion && $(QDRANT_ENV) \
		uv run python -m ingestion.connectors.manifestos.bulk $(ARGS)

# PledgeTracker: stub mode ingests the packaged fixture. Live mode (set
# PLEDGETRACKER_ENABLE_LIVE=true + PLEDGETRACKER_API_KEY in ingestion/.env,
# falling back to ai-backend/.env) submits registry pledges to the Cambridge
# queue API (~3 min GPU time per pledge, one at a time). Local runs need
# FIRESTORE_EMULATOR_HOST. ENV=prod already writes to real Firestore; for the
# deployed *dev* Firebase project pass ARGS="--allow-remote" (the
# accidental-write guard otherwise refuses).
# Examples:
#   FIRESTORE_EMULATOR_HOST=localhost:8081 make run-pledgetracker ARGS="--dry-run"
#   FIRESTORE_EMULATOR_HOST=localhost:8081 PLEDGETRACKER_ENABLE_LIVE=true \
#     make run-pledgetracker ARGS="--registry data/pledges/sachsen_anhalt_pledges.jsonl --batch-size 2"
#   make run-pledgetracker ARGS="--allow-remote --registry data/pledges/sachsen_anhalt_pledges.jsonl"
run-pledgetracker: bootstrap-collection
	cd ingestion && $(QDRANT_ENV) FIRESTORE_EMULATOR_HOST=$(FIRESTORE_EMULATOR_HOST) \
		uv run python -m ingestion.connectors.pledgetracker.bulk $(ARGS)

# Parliament feed (web /): every agenda item debated and every poll of a
# sitting day becomes a feed item (Firestore feed_items, grouped by
# feed_editions), translated to English and indexed in Qdrant wahlchat_feed_{ENV}.
#   make export-prod-slice                        # recent votes/speeches prod → local
#   make setup-feed-collection                    # once, idempotent
#   FIRESTORE_EMULATOR_HOST=localhost:8081 make build-feed ARGS="--dry-run --out /tmp/feed.json"
#   FIRESTORE_EMULATOR_HOST=localhost:8081 make build-feed
# export-prod-slice reads PROD_QDRANT_URL / PROD_QDRANT_API_KEY from the shell
# and only ever scrolls prod; the write target is the local QDRANT_URL.
export-prod-slice:
	cd ingestion && $(QDRANT_ENV) uv run python -m ingestion.feed.export_prod_slice $(ARGS)

setup-feed-collection:
	cd ingestion && $(QDRANT_ENV) uv run python -m ingestion.feed.index

build-feed:
	cd ingestion && $(QDRANT_ENV) FIRESTORE_EMULATOR_HOST=$(FIRESTORE_EMULATOR_HOST) \
		GOOGLE_CLOUD_PROJECT=$(EMULATOR_PROJECT) \
		uv run python -m ingestion.feed.bulk $(ARGS)

# One-time backfill of a deployed feed, before the merge that ships the feed to
# that environment: from the end of the 2026 summer recess on. Needs its Qdrant
# exported and its admin-SDK key in ingestion/ or ai-backend/ (or gcloud ADC).
# A run that writes ends by busting that deployment's feed cache, so it also
# needs its REVALIDATE_SECRET (from the web project's Vercel env vars):
#   QDRANT_URL=... QDRANT_API_KEY=... make backfill-feed TARGET=dev ARGS="--plan --since 2026-09-01"
#   QDRANT_URL=... QDRANT_API_KEY=... REVALIDATE_SECRET=... make backfill-feed TARGET=dev ARGS="--since 2026-09-01"
backfill-feed:
	@test -n "$(TARGET)" || (echo "ERROR: set TARGET=dev or TARGET=prod" && exit 1)
	cd ingestion && ENV=$(TARGET) FIRESTORE_EMULATOR_HOST= \
		uv run python -m ingestion.feed.backfill --env $(TARGET) $(ARGS)

# Party positions against the hand-checked gold set, before any change to the
# feed's prompts or models (LLM calls, writes nothing):
#   make eval-feed
#   make eval-feed ARGS="--make-gold"   # once: draft gold positions to check by hand
eval-feed:
	cd evals && uv run python -m wahlchat_evals.feed $(ARGS)

# Procedures in answers: speeches + votes alone vs. with procedure profiles and
# Drucksachen, on a fixed question set, side by side for a person to judge.
# Needs procedures in the local store (make run-procedures).
#   make eval-procedure-documents ARGS="--out /tmp/procedure-documents.md"
eval-procedure-documents:
	cd evals && $(QDRANT_ENV) uv run python -m wahlchat_evals.procedure_documents $(ARGS)

# The generic chat's agent on procedure questions, one answer per question
# (LLM calls, writes nothing). Reads the
# local emulator and store, like the backend in local mode.
#   make eval-procedure-chat ARGS="--out /tmp/procedure-chat.md"
eval-procedure-chat:
	cd ai-backend && $(QDRANT_ENV) FIRESTORE_EMULATOR_HOST=$${FIRESTORE_EMULATOR_HOST:-localhost:8081} \
		GOOGLE_CLOUD_PROJECT=$(EMULATOR_PROJECT) PYTHONPATH=.:../evals/src \
		uv run python -m wahlchat_evals.procedure_chat $(ARGS)

# How many citations hold, and what the repair would change, on eval runs:
#   make eval-citation-check ARGS="--runs DIR/runs.json --out-dir DIR2"
eval-citation-check:
	cd ai-backend && PYTHONPATH=.:../evals/src uv run python -m wahlchat_evals.citation_check $(ARGS)

# Which language the general chat answers in, asked of a running backend
# (full chat turns, so LLM calls). Paths are relative to evals/:
#   make eval-answer-language ARGS="--url http://localhost:8080 --label before --out /tmp/before.json"
#   make eval-answer-language ARGS="--compare /tmp/before.json /tmp/after.json"
eval-answer-language:
	cd evals && uv run python -m wahlchat_evals.answer_language $(ARGS)

# The chat with and without press coverage, written out for blind judging:
#   make eval-web-context ARGS="--out-dir /tmp/web-context"
eval-web-context:
	cd ai-backend && $(QDRANT_ENV) FIRESTORE_EMULATOR_HOST=$${FIRESTORE_EMULATOR_HOST:-localhost:8081} \
		GOOGLE_CLOUD_PROJECT=$(EMULATOR_PROJECT) PYTHONPATH=.:../evals/src \
		uv run python -m wahlchat_evals.web_context $(ARGS)
# UI translations (web/messages): fill a language's catalogs from German. Only
# missing or changed messages go to the model; see AGENTS.md "Adding a language".
#   make translate-messages LOCALE=fr ARGS="--dry-run"
#   make translate-messages LOCALE=fr
# Copies translations between environments where the German is identical
# (politician records and procedures mostly; dev and prod write their own
# feed texts). A dry run unless ARGS="--write"; writing prod also needs
# ARGS="--write --confirm-project wahl-chat". Run after both deployments
# carry the same languages.
copy-translations:
	@test -n "$(FROM)" -a -n "$(TO)" || (echo "ERROR: set FROM and TO, e.g. make copy-translations FROM=dev TO=prod" && exit 1)
	cd ai-backend && env -u FIRESTORE_EMULATOR_HOST uv run python -m ingestion.i18n_catalog.copy_translations --from $(FROM) --to $(TO) $(ARGS)

translate-messages:
	@test -n "$(LOCALE)" || (echo "ERROR: set LOCALE, e.g. make translate-messages LOCALE=fr" && exit 1)
	cd ingestion && uv run python -m ingestion.i18n_catalog.translate_messages --locale $(LOCALE) $(ARGS)

# Stimmt's? puzzles: translate the prose of every puzzle in the gitignored
# web/lib/stimmts/content/puzzles.json whose translation is missing or whose
# German changed, into that file. seed-stimmts runs it first, and the web's
# validator refuses a scheduled puzzle without a current translation.
#   make translate-stimmts ARGS="--dry-run"
translate-stimmts:
	cd ingestion && uv run python -m ingestion.i18n_catalog.translate_stimmts $(ARGS)

# Uploaded manifestos: party PDFs supplied directly, for elections with no AW
# coverage. Metadata comes from the object path + Firestore seed fixtures.
#   make run-manifesto-uploads ARGS="--check"    # validate metadata, no reads
#   make run-manifesto-uploads ARGS="--dry-run"  # parse + chunk, zero embed cost
# Requires: make stores-up first.
run-manifesto-uploads: bootstrap-collection
	@if [ "$(ENV)" = "prod" ]; then \
		read -r -p "This embeds into the PRODUCTION Qdrant collection (wahlchat_chunks_prod). Continue? [y/N] " confirm < /dev/tty; \
		case "$$confirm" in [yY]|[yY][eE][sS]) ;; *) echo "Aborted." && exit 1;; esac; \
	fi
	cd ingestion && $(QDRANT_ENV) \
		uv run python -m ingestion.connectors.manifesto_uploads.bulk $(ARGS)

# Upload staged PDFs to the bucket with public read applied AS PART OF each copy —
# citations are plain GCS URLs governed by object ACLs, not storage.rules. A
# separate ACL pass after the copy is not safe: if it fails (permissions, auth,
# glob mismatch) the objects already exist and every citation 403s, which is a
# half-done upload rather than an obvious failure. --predefined-acl makes each
# object public as it lands, and the target then fails unless a representative
# citation actually resolves.
# Requires the bucket to use object ACLs (NOT uniform bucket-level access), which
# is what serving citations by plain GCS URL already implies.
#   make upload-manifesto-uploads ELECTION=<context_id>
#   make upload-manifesto-uploads ENV=prod
# Requires the gcloud CLI, authenticated with write access.
UPLOAD_ENV ?= $(if $(ENV),$(ENV),dev)
UPLOAD_BUCKET = $(if $(filter prod,$(UPLOAD_ENV)),wahl-chat.firebasestorage.app,wahl-chat-dev.firebasestorage.app)
upload-manifesto-uploads:
	@command -v gcloud >/dev/null || (echo "ERROR: gcloud CLI not found" && exit 1)
	@test -d firebase/storage_data/public || (echo "ERROR: nothing staged in firebase/storage_data/public" && exit 1)
	@if [ "$(UPLOAD_ENV)" = "prod" ]; then \
		read -r -p "This uploads to the PRODUCTION bucket (gs://$(UPLOAD_BUCKET)). Continue? [y/N] " confirm < /dev/tty; \
		case "$$confirm" in [yY]|[yY][eE][sS]) ;; *) echo "Aborted." && exit 1;; esac; \
	fi
	@if [ -n "$(ELECTION)" ]; then \
	  test -d "firebase/storage_data/public/$(ELECTION)" || \
	    (echo "ERROR: firebase/storage_data/public/$(ELECTION) does not exist" && exit 1); \
	  SRC="firebase/storage_data/public/$(ELECTION)"; \
	else \
	  SRC="firebase/storage_data/public/*"; \
	fi; \
	REL=$$(cd firebase/storage_data/public && \
	  find $(if $(ELECTION),"$(ELECTION)",.) -type f -name '*.pdf' | head -1 | sed 's|^\./||'); \
	test -n "$$REL" || (echo "ERROR: no staged PDF found to upload or verify" && exit 1); \
	echo "Uploading $$SRC -> gs://$(UPLOAD_BUCKET)/public/ (public-read) ..."; \
	gcloud storage cp -r --predefined-acl=publicRead $$SRC "gs://$(UPLOAD_BUCKET)/public/" || exit 1; \
	URL="https://storage.googleapis.com/$(UPLOAD_BUCKET)/public/$$REL"; \
	echo "Verifying a citation resolves publicly: $$URL"; \
	CODE=$$(curl -s -o /dev/null -w '%{http_code}' -I "$$URL"); \
	test "$$CODE" = "200" || (echo "ERROR: citation check failed with HTTP $$CODE for $$URL" && \
	  echo "       Objects were uploaded but are NOT publicly readable — citations will 403." && \
	  echo "       If the bucket uses uniform bucket-level access, grant public read at the" && \
	  echo "       bucket level instead of per object." && exit 1); \
	echo "Done. Citation verified (HTTP 200): $$URL"

# collect-speeches: optional --from-jsonl backfill that replays speeches.jsonl
# through the relocated corpus mapper without hitting the DIP API.
# JSONL path: positional arg > SPEECHES_JSONL env > repo-root speeches.jsonl.
# No DIP_API_KEY required for the bulk path (JSONL → mapper → embed).
# The MdB-Stammdaten XML is fetched by the fetch-mdb-stammdaten prereq below.
# Requires: make stores-up first; OPENAI_API_KEY in ingestion/.env.
collect-speeches: bootstrap-collection fetch-mdb-stammdaten
	cd ingestion && $(QDRANT_ENV) \
		uv run python -m ingestion.connectors.bundestag_speeches.bulk $(ARGS)

# --- Scheduled-update emulation targets for bundestag_speeches (Cloud Run Job model) ---
# scheduling deferred to infra/IaC (like AW); run these locally to emulate the daily/weekly Cloud Run incremental update Job.

# SPEECH_BATCH controls the --batch-size cap for update-speeches; override with: make update-speeches SPEECH_BATCH=10
SPEECH_BATCH ?= 25

# update-speeches: mirrors the scheduled Cloud Run incremental update Job for bundestag_speeches.
# Scheduling deferred to infra/IaC, like AW. Requires: make stores-up; DIP_API_KEY in ingestion/.env.
update-speeches: bootstrap-collection fetch-mdb-stammdaten
	cd ingestion && $(QDRANT_ENV) \
		uv run python -m ingestion.run --connector bundestag_speeches --batch-size $(SPEECH_BATCH)

# speeches-stats: quick read-only Qdrant verification for parliamentary_speech.
# Prints total chunk count, count with external_id set, and current cursor (max external_id).
speeches-stats:
	cd ingestion && $(QDRANT_ENV) \
		uv run python -c "\
import os; \
from ingestion.setup_collection import COLLECTION_NAME; \
from ingestion.run import get_cursor; \
from qdrant_client import QdrantClient, models; \
c = QdrantClient(url=os.environ.get('QDRANT_URL', 'http://localhost:6333'), api_key=os.environ.get('QDRANT_API_KEY')); \
total = c.count(COLLECTION_NAME, count_filter=models.Filter(must=[models.FieldCondition(key='source_type', match=models.MatchValue(value='parliamentary_speech'))]), exact=True).count; \
with_ext = c.count(COLLECTION_NAME, count_filter=models.Filter(must=[models.FieldCondition(key='source_type', match=models.MatchValue(value='parliamentary_speech'))], must_not=[models.IsNullCondition(is_null=models.PayloadField(key='external_id'))]), exact=True).count; \
cursor = get_cursor(c, COLLECTION_NAME, 'parliamentary_speech'); \
print(f'parliamentary_speech total chunks : {total}'); \
print(f'chunks with external_id set       : {with_ext}'); \
print(f'current cursor (max external_id)  : {cursor}') \
"

# --- Authentication (prod only — NOT used in local mode) ---

auth:
	gcloud auth application-default login
	gcloud config set project wahl-chat-dev
