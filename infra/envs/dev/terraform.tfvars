# DEV — project wahl-chat-dev. NON-SECRET config only; this file is committed.
# Secret VALUES never live here — secret_env maps env vars to Secret Manager secret ids.
# Ensure each referenced secret has a version before `terraform apply` (see ../../README.md).

project_id = "wahl-chat-dev"
region     = "europe-west1"

# dip-api-key gets a sentinel version so an apply never depends on a real key;
# the value is added out of band.
bootstrap_secret_ids = ["dip-api-key", "push-secret"]
# Superseded by VERTEX_SA_JSON; kept under prevent_destroy while revisions still read it
# (README: renaming).
retained_secret_ids = ["vertex-sa-json"]

# The dev deployer creates the per-secret accessor grants and the scheduler
# service account's run.invoker bindings. Editor cannot; CI applies as the deployer.
manage_iam = true

services = {
  # ── wahl-chat-backend-dev ───────────────────────────────────────────────────
  "wahl-chat-backend-dev" = {
    service_account   = "670868139461-compute@developer.gserviceaccount.com"
    cpu               = "1000m"
    memory            = "512Mi"
    min_instances     = 0
    max_instances     = 1
    health_check_path = "/healthz"

    env = {
      API_NAME             = "wahl-chat-api"
      ENV                  = "dev"
      LANGCHAIN_TRACING_V2 = "true"
      LANGCHAIN_ENDPOINT   = "https://api.smith.langchain.com"
      LANGCHAIN_PROJECT    = "wahl-chat-dev"
      OPENAI_API_VERSION   = "2024-08-01-preview"
      QDRANT_URL           = "https://f27dc9d9-98bc-4242-9aa1-8e235ecd611e.europe-west3-0.gcp.cloud.qdrant.io"
      EMBEDDING_PROVIDER   = "gemini"
      EMBEDDING_MODEL      = "gemini-embedding-2"
      EMBEDDING_DIM        = "3072"
      COLLECTION_NAME      = "wahlchat_chunks_dev"
      VERTEX_PROJECT_ID    = "sit-ipai-found-r-wkzt-run-e7gv"
      VERTEX_LOCATION      = "global"
      VERTEX_REQUIRED      = "1"
    }

    secret_env = {
      VERTEX_SA_JSON     = "VERTEX_SA_JSON"
      QDRANT_API_KEY     = "QDRANT_API_KEY"
      LANGCHAIN_API_KEY  = "wahl-chat-backend-langchain-api-key"
      OPENAI_API_KEY     = "wahl-chat-backend-openai-api-key"
      PERPLEXITY_API_KEY = "wahl-chat-backend-perplexity-api-key"
      GOOGLE_API_KEY     = "wahl-chat-backend-google-api-key"
    }
  }

  # ── wahl-agent-backend ──────────────────────────────────────────────────────
  "wahl-agent-backend" = {
    service_account = "670868139461-compute@developer.gserviceaccount.com"
    cpu             = "1000m"
    memory          = "512Mi"
    min_instances   = 1
    max_instances   = 3

    env = {
      OPENAI_MODEL    = "openai/gpt-5.2"
      OPENAI_BASE_URL = "https://router.requesty.ai/v1"
    }

    secret_env = {
      OPENAI_API_KEY = "openaiApiKey"
    }
  }
}

# ═══════════════════════════════════════════════════════════════════════════════
# INGESTION JOBS (Cloud Run Jobs + Cloud Scheduler)
# Jobs run the ingestion image (CI is the image authority — cloudbuild.backend.yaml
# builds it and updates the jobs). A job only sets CONNECTOR_ID (entrypoint
# dispatch). Runs are cursor-resumable: 15-minute executions that continue where
# they left off. The Bundestag chain (speeches → federal votes → feed) runs
# nightly, so a sitting reaches the feed the night after its protocol appears
# (Friday's usually by Tuesday); the other sources change slowly and run weekly.
# Backfills are manual `gcloud run jobs execute` runs.
# ═══════════════════════════════════════════════════════════════════════════════

# Shared plumbing merged into every job by envs/dev/main.tf.
ingestion_job_defaults = {
  service_account = "670868139461-compute@developer.gserviceaccount.com"
  cpu             = "1"
  memory          = "1Gi"
  timeout_seconds = 900
  # --time-budget below the task timeout so the runner exits gracefully mid-batch
  # instead of being killed; the cursor resumes next run either way.
  args = ["--batch-size", "200", "--time-budget", "780"]
}

ingestion_env_common = {
  ENV                = "dev"
  QDRANT_URL         = "https://f27dc9d9-98bc-4242-9aa1-8e235ecd611e.europe-west3-0.gcp.cloud.qdrant.io"
  COLLECTION_NAME    = "wahlchat_chunks_dev"
  EMBEDDING_PROVIDER = "gemini"
  EMBEDDING_MODEL    = "gemini-embedding-2"
  EMBEDDING_DIM      = "3072"
  VERTEX_PROJECT_ID  = "sit-ipai-found-r-wkzt-run-e7gv"
  VERTEX_LOCATION    = "global"
  VERTEX_REQUIRED    = "1"
}

ingestion_secret_env_common = {
  QDRANT_API_KEY = "QDRANT_API_KEY"
  VERTEX_SA_JSON = "VERTEX_SA_JSON"
  OPENAI_API_KEY = "wahl-chat-backend-openai-api-key"
}

jobs = {
  # AW votes run as SHARDED jobs: no legislature ids live in infra — each Cloud Run
  # task resolves its AW_LEGISLATURE_ID from legislature_config.py at runtime
  # (AW_LEGISLATURE_SET + CLOUD_RUN_TASK_INDEX, see run.py), so newly configured
  # legislature periods are covered on the next scheduled run. task_count is
  # over-provisioned (spare tasks exit 0 in seconds); if the config ever outgrows
  # it, the last task logs a loud ERROR. parallelism stays low — the AW API is
  # shared and rate-limited (the connector runs keyless; wire AW_API_KEY as a
  # secret only if a real key exists — a bootstrap sentinel would be sent as a
  # credential and break requests).

  # Bundestag (current + prior term): nightly, for the feed's vote items.
  "ingest-aw-votes-bund" = {
    env = {
      CONNECTOR_ID       = "abgeordnetenwatch_votes"
      AW_LEGISLATURE_SET = "federal"
    }
    task_count  = 4
    parallelism = 2
    schedule    = "0 4 * * *"
  }

  # All configured Landtag legislatures: weekly.
  "ingest-aw-votes-laender" = {
    env = {
      CONNECTOR_ID       = "abgeordnetenwatch_votes"
      AW_LEGISLATURE_SET = "landtag"
    }
    task_count  = 48
    parallelism = 3
    schedule    = "30 4 * * 0"
  }

  # DIP speeches then op.tv video speeches, sequentially in ONE process — their
  # must-never-overlap invariant is structural (run.py comma dispatch).
  "ingest-speeches" = {
    env = {
      CONNECTOR_ID = "bundestag_speeches,openparliament_tv"
    }
    secret_env = {
      DIP_API_KEY = "dip-api-key"
    }
    schedule = "0 3 * * *"
  }

  # AW election-programme catalogue.
  # Bundestag procedures (DIP Vorgänge): after speeches (03:00) and votes
  # (04:00) so it can link what they wrote, before the feed (06:00) that
  # shows where a procedure stands. The first run is a manual --backfill.
  "ingest-procedures" = {
    env = {
      CONNECTOR_ID = "procedures"
    }
    # --revalidate clears the web's feed cache after it moved a feed item's
    # procedure on; the bypass token lets the POST through dev.wahl.chat's
    # Deployment Protection.
    secret_env = {
      DIP_API_KEY                     = "dip-api-key"
      REVALIDATE_SECRET               = "revalidate-secret"
      VERCEL_AUTOMATION_BYPASS_SECRET = "vercel-automation-bypass"
    }
    # ENV=dev writes the deployed dev Firestore, which the guard only allows
    # when asked to explicitly. --time-budget stops new procedure
    # translations with time left for the feed-item links that follow them;
    # the rest wait for the next run.
    args            = ["--allow-remote", "--revalidate", "--time-budget", "2700"]
    timeout_seconds = 3600
    schedule        = "15 5 * * *"
  }

  "ingest-manifestos" = {
    env = {
      CONNECTOR_ID             = "manifestos"
      ELECTION_FIXTURES_SOURCE = "firestore" # read contexts/parties from the live DB, not committed fixtures
    }
    schedule = "0 5 * * 0"
  }

  # Uploaded party PDFs: a full run over the live bucket covers dropped storage
  # events and objects that were in the bucket before any event fired.
  "ingest-manifesto-uploads" = {
    env = {
      CONNECTOR_ID             = "manifesto_uploads"
      ELECTION_FIXTURES_SOURCE = "firestore"
      MANIFESTO_UPLOADS_SOURCE = "bucket" # list the live bucket, not the committed manifest
    }
    schedule = "30 5 * * 0"
  }

  # Parliament feed on the web's start page, built from the speeches and votes
  # above (CONNECTOR_ID=feed hands over to the feed runner in the entrypoint).
  # Every half hour from 06:00 to 07:30, nightly: each run publishes day by day
  # and stops before the cap, the next one continues, and once nothing is new a
  # run skips every day without LLM calls.
  "ingest-feed" = {
    env = {
      CONNECTOR_ID             = "feed"
      ELECTION_FIXTURES_SOURCE = "firestore" # party names + colours from the live DB
    }
    # ENV=dev writes the deployed dev Firestore, which the target guard only
    # allows when asked to explicitly.
    # --revalidate busts the web's feed cache after a run that wrote, so new
    # items show at once, then asks the web to push the day's Hot Topic with
    # its own secret. dev.wahl.chat is behind Vercel's Deployment
    # Protection; the bypass token lets the POSTs through it.
    secret_env = {
      REVALIDATE_SECRET               = "revalidate-secret"
      PUSH_SECRET                     = "push-secret"
      VERCEL_AUTOMATION_BYPASS_SECRET = "vercel-automation-bypass"
    }
    args     = ["--days", "14", "--time-budget", "780", "--allow-remote", "--revalidate"]
    schedule = "*/30 6-7 * * *"
  }
}
