# SPDX-FileCopyrightText: 2026 wahl.chat
#
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0

"""Does the general chat serve a question asked in English as well as the
same question asked in German?

For each question pair, in order:

    related items   the feed items the chat would show under each answer,
                    and how close the two searches rank the feed
                    (``related_items``)
    answers         both questions through the chat's own turn, keeping the
                    final answer, its sources and the source texts the model
                    read (``answers``)
    cited sources   which sources each final answer cites, compared in code
    judge           a model compares the facts the two answers state, and
                    checks each answer against its own sources (``judge``)

Every value lands in ``results.json``; ``report.md`` is rendered from it on
request (``report``). Run ``python -m wahlchat_evals.language_parity --help``.
"""
