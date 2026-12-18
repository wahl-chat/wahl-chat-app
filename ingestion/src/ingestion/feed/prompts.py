# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Prompts and structured-output schemas for the feed's LLM steps.

The prompts say what to do, why and by which editorial rules; the schema
field descriptions say what each field must hold. Every prompt draws its
rules from the constants below, so the generation and the translation of a
text are held to the same standard of neutrality, grounding and attribution.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from pydantic import BaseModel, Field

from ingestion.feed.models import SIMPLE_GERMAN
from ingestion.feed.topics import DigestTopic, topic_legend

# Recorded on the German texts an item is generated with. A change does not
# regenerate stored items: rebuild a chosen window with --force after the eval.
PROMPT_VERSION = "12"
# Stored on each translation: bumping it re-translates, never regenerates.
TRANSLATION_PROMPT_VERSION = "1"
# Part of each item's terms hash: bumping it looks for terms again. Stored on
# each glossary definition.
GLOSSARY_PROMPT_VERSION = "2"
# Stored on each glossary entry's translation: bumping it re-translates the
# terms and their definitions, never rewrites the German.
GLOSSARY_TRANSLATION_PROMPT_VERSION = "1"
# Part of a translation's terms hash: bumping it finds the words that render
# each German term in the translations again.
TERM_MAPPING_PROMPT_VERSION = "1"
# Stored on each politician's translation: bumping it re-translates offices,
# Gremien, roll-call titles and the other display texts of every record.
POLITICIAN_TRANSLATION_PROMPT_VERSION = "1"
# Procedure titles and step summaries (``ingestion.procedures.translate``).
PROCEDURE_TRANSLATION_PROMPT_VERSION = "1"

# The shared rulebook.
_AUDIENCE = "eine tägliche, neutrale Übersicht"
_NEUTRALITY_RULE = "Keine Wertung, keine Empfehlung, keine Spekulation über Motive."
_GROUNDING_RULE = "Erfinde nichts, was nicht in den Auszügen steht."
_ATTRIBUTION_RULE = (
    "Neutral bleiben: Positionen den Fraktionen zuschreiben, nicht bewerten."
)
_POSITION_SENTENCE_RULE = (
    "Der Positionssatz steht direkt hinter dem Parteinamen: ohne Subjekt, mit "
    'dem Verb im Plural ("Wenden sich gegen …", "Fordern …", "Begrüßen …"), nicht '
    '"Die Fraktion kritisierte …".'
)
_QUESTION_STYLE = (
    "kurze Fragen (höchstens 8 Wörter) aus Sicht einer Bürgerin, "
    "die man dazu stellen würde"
)


# Votes and debates are tagged alike, so both land under the same filters.
# The model sees the topics as "- key: label" lines; it answers with the key.
_TOPICS_DESCRIPTION = (
    "1 bis 2 Themen als Kennung aus der Themenliste (das Wort vor dem "
    "Doppelpunkt), das wichtigste zuerst. Ein zweites nur, wenn es wesentlich "
    "berührt wird; 'other' nur, wenn nichts passt."
)


def _refs_only_rule(examples: str, field: str, elsewhere: str) -> str:
    return f"Die Kennungen ({examples}) gehören NUR in {field}, nie in {elsewhere}."


# Every bullet and position names the speeches it draws on, so the reader can
# open the very passage; the code finds the passage, the model only the speech.
_SOURCES_DESCRIPTION = (
    "Die Kennungen der ein bis zwei Reden, die sagen, was der Satz aussagt, "
    "z. B. ['R3']. Bei einem Positionssatz nur Reden seiner Fraktion."
)
_SOURCES_RULE = (
    "Jeder Stichpunkt und jeder Positionssatz stützt sich auf die Reden, die "
    "er in sources nennt; ein Positionssatz nur auf Reden SEINER Fraktion. "
    + _refs_only_rule("R1, R2, …", "sources", "die Texte")
)

_QUESTIONS_DESCRIPTION = f"Genau 3 {_QUESTION_STYLE}, z. B. 'Was heißt das für mich?'."


class VoteEnrichment(BaseModel):
    ref: str = Field(description="Die Kennung der Abstimmung, z. B. 'V3'.")
    topics: list[DigestTopic] = Field(description=_TOPICS_DESCRIPTION)
    short_title: str = Field(
        description="Verständlicher Titel, höchstens 12 Wörter, ohne Drucksachennummern."
    )
    summary: str = Field(
        description="Höchstens 2 neutrale Sätze: worüber wurde abgestimmt und was ändert sich."
    )
    suggested_questions: list[str] = Field(
        default_factory=list, description=_QUESTIONS_DESCRIPTION
    )


class VoteEnrichmentBatch(BaseModel):
    votes: list[VoteEnrichment]


class PartyPositionDraft(BaseModel):
    party_id: str = Field(
        description="Partei-Kennung genau wie in der Liste der Fraktionen, z. B. 'spd'."
    )
    position: str = Field(
        description="Ein neutraler Satz zur Position der Fraktion. "
        + _POSITION_SENTENCE_RULE
    )
    sources: list[str] = Field(default_factory=list, description=_SOURCES_DESCRIPTION)


# Every card is a debate, so a headline that says so carries no information
# and makes the feed read the same card after card.
_DEBATE_HEADLINE_DESCRIPTION = (
    "Kurze Überschrift, höchstens 10 Wörter. Nennt direkt den Inhalt oder "
    "Streitpunkt. Nicht mit „Debatte über/zu“, „Bundestag debattiert“ oder "
    "ähnlichen Formeln beginnen. Gut: „Mehr Geld für Kitas: Streit um die "
    "Finanzierung“. Schlecht: „Debatte über die Kita-Finanzierung“."
)


class KeyPointDraft(BaseModel):
    text: str = Field(description="Ein kurzer Satz, ohne Kennungen wie R3.")
    sources: list[str] = Field(default_factory=list, description=_SOURCES_DESCRIPTION)


class OpeningQuoteDraft(BaseModel):
    speaker: str = Field(
        description="Nur der Name der ersten Redner:in, ohne Partei, genau wie in den Reden."
    )
    quote: str = Field(
        description=(
            "Ein kurzer Kernsatz (höchstens 25 Wörter) aus der ersten Rede, "
            "Zeichen für Zeichen kopiert."
        )
    )


class DebateDraft(BaseModel):
    topics: list[DigestTopic] = Field(description=_TOPICS_DESCRIPTION)
    headline: str = Field(description=_DEBATE_HEADLINE_DESCRIPTION)
    summary: str = Field(
        description=(
            "1 bis 2 neutrale Sätze: worum ging es in der Debatte. Nur das "
            "Thema; die Positionen gehören in positions."
        )
    )
    positions: list[PartyPositionDraft] = Field(
        default_factory=list,
        description=(
            "Genau ein Eintrag für jede Fraktion aus der Liste der Fraktionen, "
            "keine andere."
        ),
    )
    key_points: list[KeyPointDraft] = Field(
        default_factory=list,
        description=(
            "Genau 3 Stichpunkte, je ein kurzer Satz: was vorgelegt wurde, "
            "worüber am meisten gestritten wurde, wie es weitergeht."
        ),
    )
    opening_quote: Optional[OpeningQuoteDraft] = Field(
        default=None, description="Ein wörtlicher Satz aus der ersten Rede."
    )
    suggested_questions: list[str] = Field(
        default_factory=list, description=_QUESTIONS_DESCRIPTION
    )


class PositionsDraft(BaseModel):
    positions: list[PartyPositionDraft] = Field(
        description=(
            "Genau ein Eintrag für jede Fraktion aus der Liste der Fraktionen, "
            "keine andere."
        )
    )


# The reason comes before the verdict, so the model reasons before it decides.
class PositionCheck(BaseModel):
    ref: str = Field(description="Die Kennung des Positionssatzes, z. B. 'P2'.")
    reason: str = Field(
        description=(
            "Zuerst, in einem kurzen Satz: was sagen die Reden dieser Fraktion, "
            "und weicht der Satz davon ab?"
        )
    )
    supported: bool = Field(
        description=(
            "true nur, wenn der Satz nichts enthält, was die Reden dieser "
            "Fraktion nicht sagen, nichts zuspitzt oder abschwächt und keine "
            "Forderung erfindet. Im Zweifel false."
        )
    )


class PositionCheckBatch(BaseModel):
    checks: list[PositionCheck]


class TranslatedSegment(BaseModel):
    ref: str = Field(description="Die Kennung des Abschnitts, z. B. 'S3'.")
    text: str = Field(description="Der Abschnitt auf Englisch, und nur dieser.")


class TranslationBatch(BaseModel):
    segments: list[TranslatedSegment]


VOTE_ENRICHMENT_PROMPT = f"""\
Du bereitest Abstimmungen aus dem {{parliament}} für {_AUDIENCE} \
für Bürgerinnen und Bürger auf. Wer den Eintrag liest, soll ohne Fachwissen \
verstehen, worüber abgestimmt wurde.

Themenliste:
{{topics}}

Regeln:
- {_GROUNDING_RULE}
- {_NEUTRALITY_RULE}
- Gib für JEDE Abstimmung genau einen Eintrag mit ihrer Kennung zurück.

Abstimmungen:
{{votes}}
"""

_POSITION_FIDELITY_RULE = (
    "Jeder Positionssatz gibt nur wieder, was die Redner:innen dieser Fraktion "
    "in DIESER Debatte gesagt haben: nichts zuspitzen, nichts abschwächen, "
    "keine Forderung erfinden (wer eine Prüfung verlangt, fordert keine "
    "Abschaffung)."
)

DEBATE_PROMPT = f"""\
Du fasst eine Debatte aus dem {{parliament}} vom {{day}} für {_AUDIENCE} \
zusammen. Grundlage sind ausschließlich die folgenden Reden zum \
Tagesordnungspunkt „{{agenda}}“, in der Reihenfolge, in der sie gehalten \
wurden. Wer die Zusammenfassung liest, soll verstehen, worum es ging und wo \
jede Fraktion steht, ohne die Reden zu lesen.

Fraktionen, die gesprochen haben: {{parties}}

Themenliste:
{{topics}}

Regeln:
- {_GROUNDING_RULE}
- {_NEUTRALITY_RULE}
- {_ATTRIBUTION_RULE}
- {_POSITION_FIDELITY_RULE}
- {_SOURCES_RULE}

Reden:
{{speeches}}
"""

POSITIONS_PROMPT = f"""\
Du fasst für {_AUDIENCE} zusammen, welche Position einzelne Fraktionen in \
einer Debatte aus dem {{parliament}} zum Tagesordnungspunkt „{{agenda}}“ \
vertreten haben. Grundlage sind ausschließlich die Reden unten.

Fraktionen: {{parties}}

Regeln:
- {_GROUNDING_RULE}
- {_NEUTRALITY_RULE}
- {_ATTRIBUTION_RULE}
- {_POSITION_FIDELITY_RULE}
- {_SOURCES_RULE}

Reden:
{{speeches}}
"""

VERIFY_PROMPT = f"""\
Du prüfst Positionssätze für {_AUDIENCE}, bevor sie unter dem Namen einer \
Fraktion veröffentlicht werden. Eine falsch zugeschriebene Position ist der \
schwerste Fehler, den diese Übersicht machen kann.

Prüfe jeden Satz einzeln gegen die Reden SEINER Fraktion zum \
Tagesordnungspunkt „{{agenda}}“ im {{parliament}}.
Gib für JEDEN Satz genau einen Eintrag mit seiner Kennung zurück.

Positionssätze:
{{positions}}

Reden je Fraktion:
{{speeches}}
"""

# The rules every translation pass shares: items, glossary entries and the
# politicians' display texts are translated to the same standard.
_FIDELITY_RULE = (
    "Übersetze treu: nichts hinzufügen, nichts weglassen, nichts abschwächen "
    "oder zuspitzen."
)
_NUMBERS_RULE = (
    "Zahlen, Namen, Partei-Kennungen, Drucksachen- und Protokollnummern "
    "unverändert übernehmen."
)
_INSTITUTIONS_RULE = (
    "Ämter, Ausschüsse und Verfahren mit der üblichen englischen Bezeichnung "
    "übersetzen, wie die englischen Seiten des Bundestages sie verwenden "
    "(„Bundesministerin der Finanzen“ → „Federal Minister of Finance“, "
    "„Haushaltsausschuss“ → „Budget Committee“). Eigennamen deutscher "
    "Institutionen und Gesetze (z. B. Bundestag, Bundesrat) dürfen deutsch "
    "bleiben, wenn es keine übliche englische Bezeichnung gibt."
)
_SEGMENT_RULE = (
    "Jeder Abschnitt wird für sich übersetzt: genau ein Eintrag je Abschnitt, "
    "mit seiner Kennung, und nur der übersetzte Abschnitt, ohne Anmerkungen. "
    + _refs_only_rule("S1, S2, …", "ref", "den übersetzten Texten")
)


@dataclass(frozen=True)
class _Language:
    """How the translation prompts speak of one target language. The
    English values are the wording the stored English translations were
    made with; another language gets the same rules without the English
    examples."""

    # "Englische": „ins Englische“, „auf Englisch“, „der englische Text“.
    name: str
    position_example: str
    institutions: str
    numbers: str = _NUMBERS_RULE
    # Each starts with its own separator, so an empty one leaves the
    # sentence around it whole.
    politician_example: str = ""
    attribution_example: str = ""
    # May name the {parliament}.
    title_form: str = ""

    @property
    def adverb(self) -> str:
        return self.name.removesuffix("e")

    @property
    def adjective(self) -> str:
        return self.name.lower()


_GENERIC_POSITION_EXAMPLE = (
    "In der Zielsprache ebenso: ohne Subjekt, mit dem Verb in der Mehrzahl, "
    "so dass der Satz direkt hinter dem Parteinamen stehen kann."
)
_GENERIC_INSTITUTIONS_RULE = (
    "Ämter, Ausschüsse und Verfahren mit der Bezeichnung übersetzen, die in "
    "der Zielsprache für die deutschen üblich ist. Eigennamen deutscher "
    "Institutionen und Gesetze (z. B. Bundestag, Bundesrat) dürfen deutsch "
    "bleiben, wenn es keine übliche Bezeichnung gibt."
)

_LANGUAGES: dict[str, _Language] = {
    "en": _Language(
        name="Englische",
        position_example=(
            'Im Englischen ebenso: "Oppose …", "Call for …", "Welcome …", '
            'nicht "The parliamentary group criticised …".'
        ),
        institutions=_INSTITUTIONS_RULE,
        politician_example=" („Fraktion der SPD“ → „SPD parliamentary group“)",
        attribution_example=(
            " („Die Bundesregierung will …“ → „The Federal Government wants to …“)"
        ),
        title_form=(
            ", in der Form, die englische Seiten des {parliament}es für "
            "Gesetzentwürfe verwenden („Entwurf eines Gesetzes zur …“ → "
            "„Draft Act on …“)"
        ),
    ),
    "pl": _Language(
        name="Polnische",
        position_example=_GENERIC_POSITION_EXAMPLE,
        institutions=_GENERIC_INSTITUTIONS_RULE,
    ),
    "tr": _Language(
        name="Türkische",
        position_example=_GENERIC_POSITION_EXAMPLE,
        institutions=_GENERIC_INSTITUTIONS_RULE,
    ),
    "uk": _Language(
        name="Ukrainische",
        position_example=_GENERIC_POSITION_EXAMPLE,
        institutions=_GENERIC_INSTITUTIONS_RULE,
    ),
    # Western digits: the checks compare every number with the German, and
    # the site shows Arabic with Latin digits like the sources it cites.
    "ar": _Language(
        name="Arabische",
        position_example=_GENERIC_POSITION_EXAMPLE,
        institutions=_GENERIC_INSTITUTIONS_RULE,
        numbers=(
            f"{_NUMBERS_RULE} Zahlen mit westlichen Ziffern (0–9) schreiben, "
            "nicht mit arabisch-indischen."
        ),
    ),
}

# Einfache Sprache: German rewritten by the rules of Leichte Sprache, as far
# as a model can follow them. It is never called Leichte Sprache, which needs
# a review by its readers first.
_SIMPLE_READERS = (
    "für Menschen, die mit schwerem Deutsch Mühe haben: Menschen mit "
    "Lernschwierigkeiten, Menschen, die Deutsch lernen, Menschen, die wenig lesen"
)
_SIMPLE_FIDELITY_RULE = (
    "Nichts Wichtiges weglassen, nichts hinzufügen, was nicht im Text steht, "
    "nichts abschwächen oder zuspitzen. Erklären ist erlaubt, Erfinden nicht."
)
_SIMPLE_LANGUAGE_RULES = """\
- Kurze Sätze. Eine Aussage pro Satz. Lieber zwei Sätze als ein Nebensatz.
- Bekannte, alltägliche Wörter. Immer dasselbe Wort für dieselbe Sache.
- Fremdwörter und Fachwörter vermeiden. Ist ein Fachwort nötig (z. B. \
Gesetz, Ausschuss, Antrag), in einem kurzen Satz sagen, was es bedeutet, \
wenn der Text dafür Platz hat.
- Lange zusammengesetzte Wörter mit Bindestrich trennen \
(„Renten-Versicherung“). Namen, Parteinamen und Eigennamen bleiben, wie \
sie sind.
- Aktiv statt Passiv, Verben statt Hauptwörtern. Kein Konjunktiv. Kein \
Genitiv, wo es anders geht („das Gesetz von der Regierung“).
- Positiv formulieren, wo der Sinn gleich bleibt. Eine Verneinung mit \
„nicht“ oder „kein“, nicht versteckt in einem Wort.
- Keine Abkürzungen („zum Beispiel“ statt „z. B.“). Keine Redewendungen \
und keine Bilder, die man nicht wörtlich versteht.
- Zahlen als Ziffern, genau wie im Original."""
_SIMPLE_SEGMENT_RULE = (
    "Jeder Abschnitt wird für sich umgeschrieben: genau ein Eintrag je "
    "Abschnitt, mit seiner Kennung, und nur der neue Text, ohne Anmerkungen. "
    + _refs_only_rule("S1, S2, …", "ref", "den neuen Texten")
)


def _language(locale: str) -> _Language:
    try:
        return _LANGUAGES[locale]
    except KeyError:
        raise ValueError(f"no translation prompt for {locale!r}") from None


# Segment by segment, not field by field inside one JSON object: asked to
# translate a whole entry, the model runs past the end of a paragraph into
# the footers of web translation tools and never closes the JSON string.
TRANSLATION_PROMPT = f"""\
Du übersetzt Einträge aus dem {{parliament}} für {_AUDIENCE} \
für Bürgerinnen und Bürger ins {{language}}. Grundlage sind ausschließlich die \
folgenden deutschen Auszüge; sie sind bereits geprüft und veröffentlicht. \
Jeder Auszug ist in nummerierte Abschnitte geteilt: Überschrift, \
Zusammenfassung, Stichpunkte, Positionssätze der Fraktionen, Fragen, \
Antworten, wörtliche Zitate und die Ämter von Mitgliedern der Regierung, \
die geredet haben.

Regeln:
- {_FIDELITY_RULE} {_GROUNDING_RULE}
- {_NEUTRALITY_RULE}
- {_ATTRIBUTION_RULE}
- {_POSITION_SENTENCE_RULE} {{position_example}}
- {{numbers}} Belegnummern wie [1] oder [2][3] an ihrer Stelle \
übernehmen.
- {{institutions}}
- Wörtliche Zitate (in „…“) sinngetreu übersetzen, nicht umschreiben oder \
kürzen.
- {_SEGMENT_RULE}

Abschnitte:
{{segments}}
"""

SIMPLE_TRANSLATION_PROMPT = f"""\
Du schreibst Einträge aus dem {{parliament}} für {_AUDIENCE} für \
Bürgerinnen und Bürger in Einfache Sprache um, {_SIMPLE_READERS}. Grundlage \
sind ausschließlich die folgenden deutschen Auszüge; sie sind bereits geprüft \
und veröffentlicht. Jeder Auszug ist in nummerierte Abschnitte geteilt: \
Überschrift, Zusammenfassung, Stichpunkte, Positionssätze der Fraktionen, \
Fragen und Antworten.

Regeln:
- {_SIMPLE_FIDELITY_RULE} {_GROUNDING_RULE}
- {_NEUTRALITY_RULE}
- {_ATTRIBUTION_RULE}
{_SIMPLE_LANGUAGE_RULES}
- {_POSITION_SENTENCE_RULE} In Einfacher Sprache ebenso: „Sind gegen …“, \
„Wollen …“, „Finden … gut“.
- Überschriften und Fragen bleiben kurz.
- {_NUMBERS_RULE} Belegnummern wie [1] oder [2][3] bleiben hinter der \
Aussage, die sie belegen; wird ein Satz geteilt, stehen sie hinter dem Teil, \
den sie belegen.
- {_SIMPLE_SEGMENT_RULE}

Abschnitte:
{{segments}}
"""

GLOSSARY_TRANSLATION_PROMPT = f"""\
Du übersetzt Erklärungen von Fachbegriffen aus dem {{parliament}} für \
{_AUDIENCE} ins {{language}}, für Leser:innen ohne politisches Vorwissen. Die \
Erklärungen sind bereits gegen offizielle Quellen geprüft. Jeder Begriff \
steht in einem eigenen Abschnitt, seine Erklärung im Abschnitt direkt danach.

Regeln:
- {_FIDELITY_RULE} Die Erklärung sagt auf {{adverb}} genau, was sie auf \
Deutsch sagt, in ebenso einfacher Sprache.
- Den Begriff in der Grundform übersetzen, nur den Begriff, ohne den \
deutschen in Klammern.
- {{institutions}}
- {{numbers}}
- {_NEUTRALITY_RULE}
- {_SEGMENT_RULE}

Abschnitte:
{{segments}}
"""

SIMPLE_GLOSSARY_PROMPT = f"""\
Du schreibst Erklärungen von Fachbegriffen aus dem {{parliament}} für \
{_AUDIENCE} in Einfache Sprache um, {_SIMPLE_READERS}. Die Erklärungen sind \
bereits gegen offizielle Quellen geprüft. Jeder Begriff steht in einem \
eigenen Abschnitt, seine Erklärung im Abschnitt direkt danach.

Regeln:
- {_SIMPLE_FIDELITY_RULE} Die Erklärung sagt in Einfacher Sprache genau, \
was sie im Original sagt.
- Den Begriff selbst unverändert übernehmen: Er ist das Wort, das erklärt \
wird.
{_SIMPLE_LANGUAGE_RULES}
- {_NUMBERS_RULE}
- {_NEUTRALITY_RULE}
- {_SIMPLE_SEGMENT_RULE}

Abschnitte:
{{segments}}
"""

# No Einfache Sprache: offices, Gremien and roll-call titles are names as the
# Bundestag publishes them, and a plain rewrite would rename them.
POLITICIAN_TRANSLATION_PROMPT = f"""\
Du übersetzt Angaben aus den Profilen von Abgeordneten und Mitgliedern der \
Regierung im {{parliament}} ins {{language}}, wie der {{parliament}} sie \
veröffentlicht: Ämter und Funktionen, Ministerien und Fraktionen, Gremien \
und die Rollen darin, Berufe, Titel namentlicher Abstimmungen und die \
Überschriften der Veröffentlichungspflichtigen Angaben. Jede Angabe steht \
für sich in einem eigenen Abschnitt.

Regeln:
- {_FIDELITY_RULE}
- {{institutions}}
- Namen von Personen, Parteien, Wahlkreisen, Orten, Unternehmen, Vereinen \
und Stiftungen unverändert übernehmen; nur die Wörter um sie herum \
übersetzen{{politician_example}}.
- {{numbers}}
- {_NEUTRALITY_RULE}
- {_SEGMENT_RULE}

Abschnitte:
{{segments}}
"""


PROCEDURE_TRANSLATION_PROMPT = f"""\
Du übersetzt Angaben zu Verfahren im {{parliament}} ins {{language}}: den \
amtlichen Titel eines Verfahrens, wie die Datenbank des {{parliament}}es ihn \
führt, und kurze, geprüfte Zusammenfassungen seiner Drucksachen für \
Bürgerinnen und Bürger ohne Fachwissen. Jede Angabe steht für sich in einem \
eigenen Abschnitt.

Regeln:
- {_FIDELITY_RULE}
- {_ATTRIBUTION_RULE} Wer etwas will oder empfiehlt, bleibt \
genannt{{attribution_example}}.
- {{institutions}}
- Titel bleiben Titel: knapp, ohne Erklärungen{{title_form}}. Abkürzungen \
von Gesetzen bleiben stehen.
- {{numbers}}
- {_NEUTRALITY_RULE}
- {_SEGMENT_RULE}

Abschnitte:
{{segments}}
"""

SIMPLE_PROCEDURE_PROMPT = f"""\
Du schreibst Angaben zu Verfahren im {{parliament}} in Einfache Sprache um, \
{_SIMPLE_READERS}: den amtlichen Titel eines Verfahrens, wie die Datenbank \
des {{parliament}}es ihn führt, und kurze, geprüfte Zusammenfassungen seiner \
Drucksachen. Jede Angabe steht für sich in einem eigenen Abschnitt.

Regeln:
- {_SIMPLE_FIDELITY_RULE}
- {_ATTRIBUTION_RULE} Wer etwas will oder empfiehlt, bleibt genannt.
{_SIMPLE_LANGUAGE_RULES}
- Titel bleiben Titel: kurz, ohne Erklärungen. Sie sagen in einfachen \
Worten, worum es geht. Abkürzungen von Gesetzen bleiben stehen.
- {_NUMBERS_RULE}
- {_NEUTRALITY_RULE}
- {_SIMPLE_SEGMENT_RULE}

Abschnitte:
{{segments}}
"""


def format_procedure_translation_prompt(
    parliament: str, segments_block: str, locale: str
) -> str:
    if locale == SIMPLE_GERMAN:
        return SIMPLE_PROCEDURE_PROMPT.format(
            parliament=parliament, segments=segments_block
        )
    language = _language(locale)
    return PROCEDURE_TRANSLATION_PROMPT.format(
        parliament=parliament,
        segments=segments_block,
        language=language.name,
        attribution_example=language.attribution_example,
        institutions=language.institutions,
        title_form=language.title_form.format(parliament=parliament),
        numbers=language.numbers,
    )


def format_vote_prompt(parliament: str, votes_block: str) -> str:
    return VOTE_ENRICHMENT_PROMPT.format(
        parliament=parliament, topics=topic_legend(), votes=votes_block
    )


def format_debate_prompt(
    parliament: str, day: str, agenda: str, parties: str, speeches: str
) -> str:
    return DEBATE_PROMPT.format(
        parliament=parliament,
        day=day,
        agenda=agenda,
        topics=topic_legend(),
        parties=parties,
        speeches=speeches,
    )


def format_positions_prompt(
    parliament: str, agenda: str, parties: str, speeches: str
) -> str:
    return POSITIONS_PROMPT.format(
        parliament=parliament, agenda=agenda, parties=parties, speeches=speeches
    )


def format_verify_prompt(
    parliament: str, agenda: str, positions: str, speeches: str
) -> str:
    return VERIFY_PROMPT.format(
        parliament=parliament, agenda=agenda, positions=positions, speeches=speeches
    )


def format_translation_prompt(parliament: str, segments_block: str, locale: str) -> str:
    if locale == SIMPLE_GERMAN:
        return SIMPLE_TRANSLATION_PROMPT.format(
            parliament=parliament, segments=segments_block
        )
    language = _language(locale)
    return TRANSLATION_PROMPT.format(
        parliament=parliament,
        segments=segments_block,
        language=language.name,
        position_example=language.position_example,
        numbers=language.numbers,
        institutions=language.institutions,
    )


def format_glossary_translation_prompt(
    parliament: str, segments_block: str, locale: str
) -> str:
    if locale == SIMPLE_GERMAN:
        return SIMPLE_GLOSSARY_PROMPT.format(
            parliament=parliament, segments=segments_block
        )
    language = _language(locale)
    return GLOSSARY_TRANSLATION_PROMPT.format(
        parliament=parliament,
        segments=segments_block,
        language=language.name,
        adverb=language.adverb,
        institutions=language.institutions,
        numbers=language.numbers,
    )


def format_politician_translation_prompt(
    parliament: str, segments_block: str, locale: str
) -> str:
    language = _language(locale)
    return POLITICIAN_TRANSLATION_PROMPT.format(
        parliament=parliament,
        segments=segments_block,
        language=language.name,
        institutions=language.institutions,
        politician_example=language.politician_example,
        numbers=language.numbers,
    )


# --- glossary ---------------------------------------------------------------


class TermDraft(BaseModel):
    surface: str = Field(
        description="Der Begriff genau so, wie er im Text steht, Zeichen für Zeichen."
    )
    term: str = Field(
        description=(
            "Die Grundform im Nominativ Singular, z. B. „Aktuelle Stunde“ für "
            "„Aktuellen Stunde“, „Parlamentarischer Staatssekretär“ für "
            "„Parlamentarische Staatssekretärin“."
        )
    )


class ItemTerms(BaseModel):
    ref: str = Field(description="Die Kennung des Textes, z. B. 'T2'.")
    terms: list[TermDraft] = Field(
        default_factory=list,
        description="Höchstens 4 Fachbegriffe; leer, wenn keiner vorkommt.",
    )


class TermExtractionBatch(BaseModel):
    items: list[ItemTerms]


# The reason comes before the verdict, so the model reasons before it decides.
class FormCheck(BaseModel):
    ref: str = Field(description="Die Kennung der Zuordnung, z. B. 'F2'.")
    reason: str = Field(
        description=(
            "Zuerst, in einem kurzen Satz: ist die Wortform derselbe Begriff wie "
            "die Grundform?"
        )
    )
    ok: bool = Field(
        description=(
            "true nur, wenn die Wortform eine gebeugte Form, die Mehrzahl oder "
            "die weibliche oder männliche Form genau dieses Begriffs ist. false, "
            "wenn sie ein anderer, ein engerer oder ein weiterer Begriff ist "
            "(„Ausschuss“ ist nicht „Petitionsausschuss“). Im Zweifel false."
        )
    )


class FormCheckBatch(BaseModel):
    checks: list[FormCheck]


class TermSurface(BaseModel):
    ref: str = Field(description="Die Kennung des Begriffs, z. B. 'M2'.")
    surface: str = Field(
        description=(
            "Die Wörter, die den Begriff im englischen Text wiedergeben, Zeichen "
            "für Zeichen aus diesem Text kopiert. Leer, wenn der englische Text "
            "ihn nicht als eigene Wortfolge wiedergibt."
        )
    )


class TermSurfaceBatch(BaseModel):
    surfaces: list[TermSurface]


class TermDefinition(BaseModel):
    ref: str = Field(description="Die Kennung des Begriffs, z. B. 'B3'.")
    definition: str = Field(
        description=(
            "1 bis 2 Sätze, höchstens 35 Wörter, in einfacher Sprache: was der "
            "Begriff im parlamentarischen Alltag bedeutet. Nur, was die Quellen "
            "des Begriffs sagen."
        )
    )
    sources: list[str] = Field(
        description=(
            "Die Kennungen der Quellen, auf denen die Erklärung beruht, z. B. "
            "['B3-Q1']. Leer, wenn die Quellen den Begriff nicht erklären."
        )
    )


class TermDefinitionBatch(BaseModel):
    definitions: list[TermDefinition]


# The reason comes before the verdict, so the model reasons before it decides.
class DefinitionCheck(BaseModel):
    ref: str = Field(description="Die Kennung des Begriffs, z. B. 'B3'.")
    reason: str = Field(
        description=(
            "Zuerst: jede Aussage der Erklärung einzeln, und ob die Quellen sie "
            "belegen. Dann: ist sie neutral?"
        )
    )
    ok: bool = Field(
        description=(
            "true nur, wenn jede Aussage der Erklärung in den Quellen steht, sie "
            "nichts wertet, keine Partei und kein aktuelles Beispiel nennt und "
            "ohne Vorwissen verständlich ist. Eine Zahl, ein Wochentag oder eine "
            "Regel, die die Quellen nicht nennen, macht sie falsch. Im Zweifel "
            "false."
        )
    )


class DefinitionCheckBatch(BaseModel):
    checks: list[DefinitionCheck]


TERMS_PROMPT = f"""\
Leser:innen ohne politisches Vorwissen lesen {_AUDIENCE} über den \
{{parliament}}. Unten stehen kurze Texte daraus, jeder mit einer Kennung wie \
[T1]. Nenne für jeden Text die Fachbegriffe aus dem parlamentarischen \
Verfahren, dem Staatsaufbau oder der Verwaltung, die so jemand vermutlich \
nicht kennt: etwa Aktuelle Stunde, Regierungsbefragung, Beschlussempfehlung, \
Petitionsausschuss, Parlamentarische Staatssekretärin.

Regeln:
- Nur Begriffe, die wörtlich im Text stehen.
- Die Grundform ist derselbe Begriff, nur ungebeugt: nie ein anderer, ein \
engerer oder ein weiterer Begriff.
- Keine Partei- oder Personennamen, keine Alltagswörter und keine \
Themenwörter wie „Rente“ oder „Klimaschutz“.
- Gib jeden Text mit seiner Kennung zurück, auch wenn er keinen Begriff enthält.

Texte:
{{texts}}
"""

FORM_CHECK_PROMPT = """\
Prüfe jede Zuordnung einer Wortform zu einem Fachbegriff aus dem \
{parliament}. Die Erklärung des Begriffs wird überall gezeigt, wo die \
Wortform steht: Sie muss genau dieser Begriff sein, nicht ein verwandter. \
Jede Zuordnung hat eine Kennung wie [F1] und, wo vorhanden, den Satz, in \
dem die Wortform stand.

Zuordnungen:
{forms}
"""

RESEARCH_PROMPT = """\
Suche, was der Fachbegriff „{term}“ im {parliament} bedeutet. Nutze nur \
offizielle Erklärungen: zuerst das Glossar auf bundestag.de, dann \
bundesregierung.de, dann das Politiklexikon der Bundeszentrale für \
politische Bildung (bpb.de). Fasse in wenigen Sätzen zusammen, was diese \
Seiten über den Begriff sagen, ohne eigenes Wissen hinzuzufügen.
{context}"""

TERM_MAPPING_PROMPT = f"""\
Unten stehen {{versions}} kurzer Texte aus {_AUDIENCE} über den \
{{parliament}}, jeder mit einer Kennung wie [T1]. Darunter stehen die \
Fachbegriffe, die im deutschen Original markiert sind, jeder mit einer \
Kennung wie [M1], so wie das Original sie schreibt und mit seiner Grundform. \
Die Markierung soll {{in_text}} auf den Wörtern stehen, die genau \
diesen Begriff wiedergeben.

Regeln:
- Gib für jeden Begriff die Wörter an, die ihn {{in_text}} seines \
Abschnitts wiedergeben, Zeichen für Zeichen aus diesem Text kopiert.
- Nur die Wörter für den Begriff selbst, keine längere Passage, keine \
Wörter, die nicht zu ihm gehören.
- Gibt {{the_text}} den Begriff nicht wieder, oder nur umschrieben \
über mehrere getrennte Stellen, gib eine leere Zeichenfolge zurück.
- Gib jeden Begriff mit seiner Kennung zurück.

Texte:
{{texts}}
"""

DEFINITION_PROMPT = f"""\
Erkläre die folgenden Fachbegriffe für {_AUDIENCE} über den {{parliament}}, \
für Leser:innen ohne politisches Vorwissen. Jeder Begriff hat eine Kennung \
wie [B1], darunter, wo vorhanden, den Satz, in dem er stand, und Auszüge \
aus offiziellen Quellen mit Kennungen wie [B1-Q1].

Regeln:
- Erkläre den Begriff nur aus seinen Quellen. Was keine Quelle sagt, gehört \
nicht in die Erklärung, auch wenn es stimmt. Erklären die Quellen den \
Begriff nicht, gib keine Quelle an.
- Erkläre, was der Begriff im parlamentarischen Alltag bedeutet, nicht, wie \
er politisch zu bewerten ist.
- {_NEUTRALITY_RULE}
- Nenne keine Parteien, keine Personen und keine aktuellen Beispiele.
- Ist ein Begriff ein Amt, erkläre das Amt, nicht die Person.

Begriffe:
{{terms}}
"""

DEFINITION_CHECK_PROMPT = f"""\
Prüfe jede Erklärung eines Fachbegriffs aus dem {{parliament}} gegen die \
Auszüge aus ihren Quellen. Jede Aussage der Erklärung muss in den Auszügen \
stehen; was dort fehlt, ist ein Fehler, auch wenn es stimmen mag. Die \
Erklärung soll außerdem neutral und ohne Vorwissen verständlich sein. \
{_NEUTRALITY_RULE}

Erklärungen:
{{definitions}}
"""


def format_terms_prompt(parliament: str, texts_block: str) -> str:
    return TERMS_PROMPT.format(parliament=parliament, texts=texts_block)


def format_term_mapping_prompt(parliament: str, texts_block: str, locale: str) -> str:
    if locale == SIMPLE_GERMAN:
        versions = "in Einfache Sprache umgeschriebene Fassungen"
        in_text, the_text = (
            "im Text in Einfacher Sprache",
            "der Text in Einfacher Sprache",
        )
    else:
        adjective = _language(locale).adjective
        versions = f"{adjective} Übersetzungen"
        in_text, the_text = f"im {adjective}n Text", f"der {adjective} Text"
    return TERM_MAPPING_PROMPT.format(
        parliament=parliament,
        texts=texts_block,
        versions=versions,
        in_text=in_text,
        the_text=the_text,
    )


def format_definition_prompt(parliament: str, terms_block: str) -> str:
    return DEFINITION_PROMPT.format(parliament=parliament, terms=terms_block)


def format_definition_check_prompt(parliament: str, definitions_block: str) -> str:
    return DEFINITION_CHECK_PROMPT.format(
        parliament=parliament, definitions=definitions_block
    )


def format_form_check_prompt(parliament: str, forms_block: str) -> str:
    return FORM_CHECK_PROMPT.format(parliament=parliament, forms=forms_block)


def format_research_prompt(parliament: str, term: str, context: str) -> str:
    return RESEARCH_PROMPT.format(
        parliament=parliament,
        term=term,
        context=f"\nDer Begriff stand in diesem Satz: „{context}“\n" if context else "",
    )
