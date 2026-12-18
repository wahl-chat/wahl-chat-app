# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Prompt for translating UI messages.

Answers come back as the feed translation's ``TranslationBatch`` (one entry
per numbered segment), the format that keeps the model from running past a
text into translation-tool footers.
"""

from __future__ import annotations

# The same editorial rule the feed's prompts use, so UI text is held to it too.
from ingestion.feed.prompts import (
    _NEUTRALITY_RULE,
    _SIMPLE_FIDELITY_RULE,
    _SIMPLE_LANGUAGE_RULES,
)

# Stored per translated key: bumping it re-translates on the next run.
CATALOG_PROMPT_VERSION = "1"

CATALOG_TRANSLATION_PROMPT = f"""\
Du übersetzt die Texte der Benutzeroberfläche von wahl.chat, einer neutralen \
Informationsplattform zu Wahlen und Parlamenten in Deutschland, ins \
{{language}}. Jeder Abschnitt ist ein eigener Text der Oberfläche: Knöpfe, \
Überschriften, Hinweise, Fehlermeldungen.

Regeln:
- Übersetze treu und im Ton der Oberfläche: knapp, freundlich, die Leserin \
direkt und informell ansprechen (wie das deutsche „du“). Nichts hinzufügen, \
nichts weglassen.
- {_NEUTRALITY_RULE}
- Platzhalter in geschweiften Klammern ({{{{name}}}}, {{{{count}}}}) unverändert und \
unübersetzt übernehmen. In ICU-Ausdrücken wie {{{{count, plural, one {{{{…}}}} \
other {{{{…}}}}}}}} bleiben Schlüsselwörter (plural, select, one, other, =0, #) \
unverändert; nur die Texte in den Zweigen werden übersetzt.
- Markierungen wie <link>…</link> oder <strong>…</strong> bleiben mit \
demselben Namen erhalten; nur der Text dazwischen wird übersetzt.
- wahl.chat und Hallo Politik (der Name des Feeds) bleiben immer \
unverändert. Parteinamen, Personennamen und Eigennamen deutscher \
Institutionen (z. B. Bundestag, Landtag) bleiben unverändert, wenn es keine \
übliche Übersetzung gibt.
- Wo die Zielsprache das Geschlecht der angesprochenen Person markiert (etwa \
in Verbformen), geschlechtsneutral formulieren, z. B. mit Infinitiv oder \
unpersönlicher Form.
- Braucht die Zielsprache in einem plural-Ausdruck weitere Formen als das \
Deutsche (etwa few und many), ergänze genau die Zweige, die sie nach den \
Unicode-CLDR-Regeln hat; other bleibt immer erhalten.
- Jeder Abschnitt wird für sich übersetzt: genau ein Eintrag je Abschnitt, \
mit seiner Kennung, und nur der übersetzte Text, ohne Anmerkungen.
- Die Kennungen (S1, S2, …) gehören NUR in ref, nie in die übersetzten Texte.

Abschnitte:
{{segments}}
"""

# Einfache Sprache is German rewritten, not translated: its own task, with the
# same rules for placeholders and tags. It is not Leichte Sprache, which needs
# a review by its readers before it may be called that.
SIMPLE_GERMAN_PROMPT = f"""\
Du schreibst die Texte der Benutzeroberfläche von wahl.chat, einer neutralen \
Informationsplattform zu Wahlen und Parlamenten in Deutschland, in Einfache \
Sprache um. Die Fassung ist für Menschen, die mit schwerem Deutsch Mühe \
haben: Menschen mit Lernschwierigkeiten, Menschen, die Deutsch lernen, \
Menschen, die wenig lesen. Jeder Abschnitt ist ein eigener Text der \
Oberfläche: Knöpfe, Überschriften, Hinweise, Fehlermeldungen.

Regeln:
- Kurze Sätze. Ein Gedanke pro Satz. Lieber zwei Sätze als ein Nebensatz.
- Bekannte, alltägliche Wörter. Fremdwörter und Fachwörter vermeiden; wo \
ein Fachwort nötig ist (z. B. Bundestag, Abstimmung, Wahlprogramm), kurz \
sagen, was es ist, wenn der Text dafür Platz hat.
- Aktiv statt Passiv, Verben statt Hauptwörtern („Du kannst abstimmen“ \
statt „Die Abstimmung ist möglich“). Kein Konjunktiv, kein Genitiv, wo es \
anders geht („das Programm von der Partei“).
- Keine Abkürzungen („zum Beispiel“ statt „z. B.“). Zahlen als Ziffern.
- Die Leserin direkt mit „du“ ansprechen, freundlich und klar.
- Nichts Wichtiges weglassen, nichts hinzufügen, was nicht gemeint ist. \
Knöpfe und kurze Beschriftungen bleiben kurz. Ist ein Text schon einfach, \
übernimm ihn unverändert.
- {_NEUTRALITY_RULE}
- Platzhalter in geschweiften Klammern ({{{{name}}}}, {{{{count}}}}) unverändert \
übernehmen. In ICU-Ausdrücken wie {{{{count, plural, one {{{{…}}}} \
other {{{{…}}}}}}}} bleiben Schlüsselwörter (plural, select, one, other, =0, #) \
und Zweige unverändert; nur die Texte in den Zweigen werden umgeschrieben.
- Markierungen wie <link>…</link> oder <strong>…</strong> bleiben mit \
demselben Namen erhalten; nur der Text dazwischen wird umgeschrieben.
- wahl.chat, Parteinamen, Personennamen und Eigennamen bleiben unverändert.
- Jeder Abschnitt wird für sich umgeschrieben: genau ein Eintrag je \
Abschnitt, mit seiner Kennung, und nur der neue Text, ohne Anmerkungen.
- Die Kennungen (S1, S2, …) gehören NUR in ref, nie in die Texte.

Abschnitte:
{{segments}}
"""

SIMPLE_GERMAN_LOCALE = "de-simple"

# How the prompt names each target language ("ins …"). A language missing
# here falls back to its code.
LANGUAGE_NAMES_DE: dict[str, str] = {
    "en": "Englische (britisches Englisch)",
    "fr": "Französische",
    "es": "Spanische",
    "it": "Italienische",
    "pl": "Polnische",
    "tr": "Türkische",
    "uk": "Ukrainische",
    "ar": "Arabische (Hocharabisch)",
}


def format_catalog_prompt(locale: str, segments_block: str) -> str:
    if locale == SIMPLE_GERMAN_LOCALE:
        return SIMPLE_GERMAN_PROMPT.format(segments=segments_block)
    return CATALOG_TRANSLATION_PROMPT.format(
        language=LANGUAGE_NAMES_DE.get(locale, locale), segments=segments_block
    )


# Stimmt's? puzzles (``translate_stimmts``): bumping it re-translates them.
STIMMTS_PROMPT_VERSION = "1"

# The English rules carry the examples the English puzzles were made with.
# Other languages drop the „Ja bedeutet:“ lead-in instead of translating it:
# the screens say it themselves and strip only the German and English one.
_STIMMTS_RULES: dict[str, tuple[str, str, str]] = {
    "en": (
        ": „Die Bundesregierung will …“ → „The Federal Government wants to …“",
        "Der Kurzname beginnt im Englischen mit „The “, wie der deutsche mit "
        "seinem Artikel („Der Tankrabatt“ → „The fuel discount“).",
        "Der Text zu „Ja“ beginnt wie im Deutschen: „Ja bedeutet: …“ → „Yes means: …“.",
    ),
}
_STIMMTS_DEFAULT_RULES = (
    "",
    "Der Kurzname bleibt ein kurzer Name für die Vorlage, wie der deutsche "
    "(„Der Tankrabatt“), kein Satz.",
    "Der Text zu „Ja“ sagt nur, was Ja bei dieser Abstimmung bedeutet, ohne "
    "Einleitung wie „Ja bedeutet:“.",
)
_STIMMTS_NUMBERS_RULE = (
    "Zahlen, Beträge, Daten, Namen und Drucksachennummern unverändert übernehmen."
)
_STIMMTS_DIGITS = {
    "ar": " Zahlen mit westlichen Ziffern (0–9) schreiben, nicht mit "
    "arabisch-indischen."
}

STIMMTS_TRANSLATION_PROMPT = f"""\
Du übersetzt ein Rätsel aus „Stimmt’s?“, dem täglichen Quiz von wahl.chat, \
ins {{language}}. Wer spielt, tippt, wie die Fraktionen im Bundestag über \
eine Vorlage abgestimmt haben; die Texte erklären die Vorlage vorher, ohne \
das Ergebnis zu verraten. Jeder Abschnitt ist ein eigener Text: Titel, \
Kurzname, Erklärung, drei Kernpunkte und was „Ja“ bei dieser Abstimmung \
bedeutet.

Regeln:
- Übersetze treu: nichts hinzufügen, nichts weglassen, nichts abschwächen \
oder zuspitzen, und nichts, was das Ergebnis verrät.
- {_NEUTRALITY_RULE}
- Schreibe zu, wer etwas will{{attribution}}.
- {{short_name}}
- {{yes_means}}
- {_STIMMTS_NUMBERS_RULE}{{digits}} Eigennamen deutscher Institutionen \
(Bundestag, Bundesrat) bleiben deutsch.
- Jeder Abschnitt wird für sich übersetzt: genau ein Eintrag je Abschnitt, \
mit seiner Kennung, und nur der übersetzte Text, ohne Anmerkungen.
- Die Kennungen (S1, S2, …) gehören NUR in ref, nie in die übersetzten Texte.

Abschnitte:
{{segments}}
"""

SIMPLE_STIMMTS_PROMPT = f"""\
Du schreibst ein Rätsel aus „Stimmt’s?“, dem täglichen Quiz von wahl.chat, \
in Einfache Sprache um, für Menschen, die mit schwerem Deutsch Mühe haben. \
Wer spielt, tippt, wie die Fraktionen im Bundestag über eine Vorlage \
abgestimmt haben; die Texte erklären die Vorlage vorher, ohne das Ergebnis zu \
verraten. Jeder Abschnitt ist ein eigener Text: Titel, Kurzname, Erklärung, \
drei Kernpunkte und was „Ja“ bei dieser Abstimmung bedeutet.

Regeln:
- {_SIMPLE_FIDELITY_RULE} Und nichts, was das Ergebnis verrät.
- {_NEUTRALITY_RULE}
- Schreibe zu, wer etwas will („Die Bundesregierung will …“).
{_SIMPLE_LANGUAGE_RULES}
- Der Kurzname beginnt wie der deutsche mit seinem Artikel und bleibt kurz \
(„Der Tankrabatt“).
- Der Text zu „Ja“ beginnt wie im Deutschen mit „Ja bedeutet:“.
- {_STIMMTS_NUMBERS_RULE}
- Jeder Abschnitt wird für sich umgeschrieben: genau ein Eintrag je \
Abschnitt, mit seiner Kennung, und nur der neue Text, ohne Anmerkungen.
- Die Kennungen (S1, S2, …) gehören NUR in ref, nie in die neuen Texte.

Abschnitte:
{{segments}}
"""


def format_stimmts_prompt(locale: str, segments_block: str) -> str:
    if locale == SIMPLE_GERMAN_LOCALE:
        return SIMPLE_STIMMTS_PROMPT.format(segments=segments_block)
    attribution, short_name, yes_means = _STIMMTS_RULES.get(
        locale, _STIMMTS_DEFAULT_RULES
    )
    return STIMMTS_TRANSLATION_PROMPT.format(
        language=LANGUAGE_NAMES_DE.get(locale, locale),
        segments=segments_block,
        attribution=attribution,
        short_name=short_name,
        yes_means=yes_means,
        digits=_STIMMTS_DIGITS.get(locale, ""),
    )
