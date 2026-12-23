# PROD — project wahl-chat. NON-SECRET config only; this file is committed.
# Secret VALUES never live here — secret_env maps env vars to Secret Manager secret ids.
# Ensure each referenced secret has a version before `terraform apply` (see ../../README.md).

project_id = "wahl-chat"
region     = "europe-west1"

# These secrets get a sentinel version so an apply never depends on a real key;
# the value is added out of band.
bootstrap_secret_ids = ["dip-api-key", "revalidate-secret", "push-secret"]

# The prod deployer creates the per-secret accessor grants and the scheduler
# service account's run.invoker bindings. Turning this off removes those grants.
manage_iam = true

services = {
  # ── wahl-chat-backend ───────────────────────────────────────────────────────
  "wahl-chat-backend" = {
    service_account   = "303509010343-compute@developer.gserviceaccount.com"
    cpu               = "1"
    memory            = "512Mi"
    min_instances     = 1
    max_instances     = 100
    health_check_path = "/healthz"

    env = {
      API_NAME              = "wahl-chat-api"
      ENV                   = "prod"
      LANGCHAIN_TRACING_V2  = "false"
      LANGCHAIN_ENDPOINT    = "https://api.smith.langchain.com"
      LANGCHAIN_PROJECT     = "wahl-chat"
      OPENAI_API_VERSION    = "2024-08-01-preview"
      AZURE_OPENAI_ENDPOINT = "https://prod-wahl-chat-azure-openai.openai.azure.com/"
      QDRANT_URL            = "https://f27dc9d9-98bc-4242-9aa1-8e235ecd611e.europe-west3-0.gcp.cloud.qdrant.io"
      VERTEX_PROJECT_ID     = "sit-ipai-found-r-wkzt-run-e7gv"
      VERTEX_LOCATION       = "global"
      VERTEX_REQUIRED       = "1"
      EMBEDDING_PROVIDER    = "gemini"
      EMBEDDING_MODEL       = "gemini-embedding-2"
      EMBEDDING_DIM         = "3072"
    }

    secret_env = {
      VERTEX_SA_JSON       = "VERTEX_SA_JSON"
      QDRANT_API_KEY       = "QDRANT_API_KEY"
      LANGCHAIN_API_KEY    = "wahl-chat-backend-langchain-api-key"
      PERPLEXITY_API_KEY   = "wahl-chat-backend-perplexity-api-key"
      AZURE_OPENAI_API_KEY = "wahl-chat-backend-azure-openai-api-key"
      GOOGLE_API_KEY       = "wahl-chat-backend-google-api-key"
      OPENAI_API_KEY       = "wahl-chat-backend-openai-api-key"
    }
  }

  # ── wahl-agent-backend ──────────────────────────────────────────────────────
  # Runs under the Firebase App Hosting compute SA, not the default compute SA.
  "wahl-agent-backend" = {
    service_account = "firebase-app-hosting-compute@wahl-chat.iam.gserviceaccount.com"
    cpu             = "1"
    memory          = "512Mi"
    min_instances   = 1
    max_instances   = 3

    env = {
      OPENAI_MODEL                       = "gpt-5.2"
      WAHL_CHAT_BACKEND_URL              = "https://wahl-chat-backend-303509010343.europe-west1.run.app"
      WAHL_CHAT_CONTEXT_ID               = "bundestagswahl-2025"
      FIRESTORE_CONVERSATIONS_COLLECTION = "wahl_agent_conversations"
      FIRESTORE_TOPICS_COLLECTION        = "wahl_agent_topics"
    }

    secret_env = {
      OPENAI_API_KEY = "openaiApiKey"
    }
  }
}

# ═══════════════════════════════════════════════════════════════════════════════
# INGESTION JOBS (Cloud Run Jobs + Cloud Scheduler)
# Mirrors dev (see envs/dev/terraform.tfvars for the full rationale per job).
# ALL SCHEDULES START PAUSED (`paused = true` in the defaults): the prod corpus is
# live, so unpause per job only after one verified manual `gcloud run jobs execute`
# run — never let the scheduler be a job's first-ever execution against prod data.
# ═══════════════════════════════════════════════════════════════════════════════

ingestion_job_defaults = {
  service_account = "303509010343-compute@developer.gserviceaccount.com"
  cpu             = "1"
  memory          = "1Gi"
  timeout_seconds = 900
  args            = ["--batch-size", "200", "--time-budget", "780"]
  paused          = true
}

ingestion_env_common = {
  ENV                = "prod"
  QDRANT_URL         = "https://f27dc9d9-98bc-4242-9aa1-8e235ecd611e.europe-west3-0.gcp.cloud.qdrant.io"
  COLLECTION_NAME    = "wahlchat_chunks_prod"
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
  # Sharded AW vote jobs — see dev tfvars for the full rationale (no legislature
  # ids in infra; runtime sharding via AW_LEGISLATURE_SET + CLOUD_RUN_TASK_INDEX).
  "ingest-aw-votes-bund" = {
    env = {
      CONNECTOR_ID       = "abgeordnetenwatch_votes"
      AW_LEGISLATURE_SET = "federal"
    }
    task_count  = 4
    parallelism = 2
    schedule    = "0 4 * * *"
    # Verified by a manual run against prod.
    paused = false
  }

  "ingest-aw-votes-laender" = {
    env = {
      CONNECTOR_ID       = "abgeordnetenwatch_votes"
      AW_LEGISLATURE_SET = "landtag"
    }
    task_count  = 48
    parallelism = 3
    schedule    = "30 4 * * 0"
  }

  "ingest-speeches" = {
    env = {
      CONNECTOR_ID = "bundestag_speeches,openparliament_tv"
    }
    secret_env = {
      DIP_API_KEY = "dip-api-key"
    }
    schedule = "0 3 * * *"
    # Verified by a manual run against prod.
    paused = false
  }

  # Bundestag procedures (DIP Vorgänge): after speeches (03:00) and votes
  # (04:00) so it can link what they wrote, before the feed (06:00) that
  # shows where a procedure stands. The first run is a manual --backfill.
  "ingest-procedures" = {
    env = {
      CONNECTOR_ID = "procedures"
    }
    # --revalidate clears the web's feed cache after it moved a feed item's
    # procedure on.
    secret_env = {
      DIP_API_KEY       = "dip-api-key"
      REVALIDATE_SECRET = "revalidate-secret"
    }
    # Not the runner's --batch-size/--time-budget defaults: its own CLI.
    # --time-budget stops new procedure translations with time left for the
    # feed-item links that follow them; the rest wait for the next run.
    args            = ["--revalidate", "--time-budget", "2700"]
    timeout_seconds = 3600
    schedule        = "15 5 * * *"
  }

  "ingest-manifestos" = {
    env = {
      CONNECTOR_ID             = "manifestos"
      ELECTION_FIXTURES_SOURCE = "firestore"
    }
    schedule = "0 5 * * 0"
  }

  "ingest-manifesto-uploads" = {
    env = {
      CONNECTOR_ID             = "manifesto_uploads"
      ELECTION_FIXTURES_SOURCE = "firestore"
      MANIFESTO_UPLOADS_SOURCE = "bucket"
    }
    schedule = "30 5 * * 0"
  }

  "ingest-feed" = {
    env = {
      CONNECTOR_ID             = "feed"
      ELECTION_FIXTURES_SOURCE = "firestore"
    }
    # --revalidate busts the web's feed cache after a run that wrote, so new
    # items show at once, then asks the web to push the day's Hot Topic with
    # its own secret.
    secret_env = {
      REVALIDATE_SECRET = "revalidate-secret"
      PUSH_SECRET       = "push-secret"
    }
    args     = ["--days", "14", "--time-budget", "780", "--revalidate"]
    schedule = "*/30 6-7 * * *"
    # Verified by a manual run against prod.
    paused = false
  }
}
