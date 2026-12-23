# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

import os
from pathlib import Path
from typing import Optional
import re
import logging

from dotenv import load_dotenv
from pydantic import SecretStr
from langchain_core.documents import Document

from openai.types.chat import ChatCompletion

from src.models.chat import Message, Role
from src.models.context import ContextParty
from src.models.party import WAHL_CHAT_PARTY

# .env sits at the backend root (ai-backend/), above src/core/.
BASE_DIR = Path(__file__).resolve().parents[2]
EXPECTED_API_NAME = "wahl-chat-api"

# Client-facing generic error text: internal exception details (str(e)) must
# never reach the wire — they can leak stack/config/internal identifiers. Full
# detail belongs in server logs only (logger.error with exc_info).
GENERIC_ERROR_MESSAGE = (
    "Es ist ein interner Fehler aufgetreten. Bitte versuche es später erneut."
)

logger = logging.getLogger(__name__)


def load_env():
    """Load environment variables from the .env file if API_NAME is not already set to the expected value (used as an indicator of correctly provided environment variables)."""
    api_name = os.getenv("API_NAME")

    if api_name == EXPECTED_API_NAME:
        return

    if api_name is not None:
        raise ValueError(
            f"API_NAME environment variable is set to '{api_name}' but expected '{EXPECTED_API_NAME}'. "
            "Please check your environment configuration."
        )

    env_path = BASE_DIR / ".env"
    if env_path.exists():
        print(f"Loading environment variables from {env_path}...")
        load_dotenv(env_path, override=True)
        print(f"Loaded environment variables from {env_path}.")

    api_name = os.getenv("API_NAME")
    if not api_name:
        raise ValueError(
            "API_NAME environment variable not set. Please set it in your environment or .env file."
        )
    if api_name != EXPECTED_API_NAME:
        raise ValueError(
            f"API_NAME environment variable is set to '{api_name}' but expected '{EXPECTED_API_NAME}'. "
            "Please check your environment configuration or .env file."
        )


def safe_load_api_key(api_key: str) -> Optional[SecretStr]:
    key = os.getenv(api_key)
    if not key:
        return None
    return SecretStr(key)


def get_cors_allowed_origins(env: Optional[str]) -> list[str]:
    """Enumerated CORS origins — NEVER "*".

    app.py runs the CORS middleware with allow_credentials=True; a wildcard
    there makes Starlette reflect ANY Origin with credentials, so origins must
    always be an explicit list. CORS_EXTRA_ORIGINS (comma-separated) extends
    the list per deployment (e.g. the Vercel URL of the deployed dev demo) —
    entries are VALIDATED at startup: a "*" (which would silently turn the
    deployment into reflect-any-origin-with-credentials) or a non-http(s)
    entry fails boot instead of weakening CORS via a config typo.

    Raises:
        ValueError: When CORS_EXTRA_ORIGINS contains a wildcard or an entry
                    that is not an absolute http(s) origin.
    """
    extra_origins = [
        origin.strip()
        for origin in (os.getenv("CORS_EXTRA_ORIGINS") or "").split(",")
        if origin.strip()
    ]
    for origin in extra_origins:
        if "*" in origin:
            raise ValueError(
                f"CORS_EXTRA_ORIGINS entry {origin!r} contains a wildcard — "
                "with allow_credentials=True this would reflect ANY origin. "
                "List each allowed origin explicitly."
            )
        if not origin.startswith(("http://", "https://")):
            raise ValueError(
                f"CORS_EXTRA_ORIGINS entry {origin!r} is not an absolute "
                "http(s) origin (expected e.g. https://demo.example.app)."
            )
    if env == "dev":
        return [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ] + extra_origins
    return [
        "https://wahl.chat",
        "https://embed.wahl.chat",
        "https://pre-prod.wahl.chat",
        "https://dev.wahl.chat",
        "http://localhost:3000",
        "http://localhost:8080",
    ] + extra_origins


def build_chat_history_string(
    chat_history: list[Message],
    parties: list[ContextParty],
    default_assistant_name=WAHL_CHAT_PARTY.name,
) -> str:
    chat_history_string = ""
    for i, message in enumerate(chat_history):
        sender = ""
        if message.role == Role.USER:
            sender = "Nutzer"
        else:
            sending_party = next(
                (party for party in parties if party.party_id == message.party_id),
                None,
            )
            if sending_party:
                sender = sending_party.name
            else:
                sender = default_assistant_name
        chat_history_string += f'{i + 1}. {sender}: "{message.content}"\n'
    return chat_history_string


def build_document_string_for_context(
    doc_num: int, doc: Document, doc_num_label="ID"
) -> str:
    # Include authority_tier when present so the LLM can weigh source trust.
    authority_tier = doc.metadata.get("authority_tier")
    authority_line = f"- Vertrauensstufe: {authority_tier}\n" if authority_tier else ""
    return f"""{doc_num_label}: {doc_num}
- Dokumentname: {doc.metadata.get("document_name", "unbekannt")}
- Veröffentlichungsdatum: {doc.metadata.get("document_publish_date", "unbekannt")}
{authority_line}- Inhalt: "{doc.page_content}"
"""


def build_party_str(party: ContextParty):
    return f"""ID: {party.party_id}
- Abkürzung: {party.name}
- Langform: {party.long_name}
- Beschreibung: {party.description}
- Spitzenkandidat*In für die Bundestagswahl 2025: {party.candidate}
- Ist im aktuellen Bundestag vertreten: {party.is_already_in_parliament}
"""


def build_message_from_perplexity_response(response: ChatCompletion) -> Message:
    logger.debug(f"Processing raw perplexity response: {response}")
    # construct a source dict from response citations
    sources = []
    # type ignore because citations actually exists but is not typed
    for link in response.citations:  # type: ignore
        sources.append({"source": link})

    # postprocess perplexity response
    response_text = response.choices[0].message.content

    # give sources addition space before "[id]" -> " [id-1]" or "[id_1, id_2, ...]" --> " [id_1 - 1, id_2 - 1, ...]"
    def replacement(match):
        source_numbers = match.group(1).replace(", ", ",").split(",")
        new_ids = [int(num) - 1 for num in source_numbers]
        new_ids_str = ", ".join([str(num) for num in new_ids])
        # Return the modified string with a space in front
        return f" [{new_ids_str}]"

    # Match patterns like [1], [3], [5] or [1, 2, 3]
    sources_pattern = r"\[((\d+|(\d+, ))*)\]"
    response_text = re.sub(sources_pattern, replacement, response_text or "")
    logger.debug(f"Processed perplexity response text: {response_text}")

    return Message(role=Role.ASSISTANT, content=response_text, sources=sources)


def sanitize_references(text: str) -> str:
    # GPT 4o-mini sometimes references with [id1], [<1>], ... instead of [1]
    # This function sanitizes the references to [1], [2], ... by removing any non-numeric characters from the reference
    # Only matches citation-like patterns (containing digits), not markdown links like [text](url)

    def sanitize_citation(match):
        content = match.group(1)
        cleaned_content = re.sub(r"[^0-9, ]", "", content)
        return f"[{cleaned_content}]"

    # Only match brackets that contain at least one digit (citations), not followed by (url)
    # This avoids breaking markdown links like [text](url)
    citations_pattern = r"\[([^\]]*\d[^\]]*)\](?!\()"

    sanitized_text = re.sub(citations_pattern, sanitize_citation, text)
    return sanitized_text


def unframed(text: str) -> str:
    """Text to put inside a prompt's tag frame (``<source>``, ``<message>``):
    no angle brackets, so it cannot close its frame, and on one line."""
    return " ".join(text.replace("<", "‹").replace(">", "›").split())


if __name__ == "__main__":
    text = """Die Grünen setzen sich für **gute Arbeit** und **faire Löhne** für Fabrikarbeiter ein. Sie wollen:

- **Faire Mindestlöhne**: Ein Mindestlohn von zunächst **15 Euro** im Jahr 2025, der auch für unter 18-Jährige gilt, um die Inflation auszugleichen. [id1]
- **Stärkung der Mitbestimmung**: Die betriebliche Mitbestimmung soll gestärkt werden, um Beschäftigten mehr Einfluss auf ihre Arbeitsbedingungen zu geben. [<2>]
- **Schutz vor Missbrauch**: Gegen Schein-Selbstständigkeit und den Missbrauch von Werkverträgen soll entschieden vorgegangen werden. [id2, id3]

Diese Maßnahmen zielen darauf ab, die Arbeitsbedingungen und die soziale Absicherung für Fabrikarbeiter zu verbessern.
"""
    sanitized_text = sanitize_references(text)
    print(sanitized_text)
