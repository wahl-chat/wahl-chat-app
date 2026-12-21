# Subtitle timing gold set

`gold.json` holds speeches whose subtitle shift a person has checked by ear.
`make eval-subtitles` scores the shift finder against the entries with
`"checked_by_ear": true` and ignores the rest.

`gold_heldout.json` has the same shape and holds speeches that were not used
to tune the finder. Score both files in one run:

```bash
make eval-subtitles ARGS="--gold data/subtitles_eval/gold.json --gold data/subtitles_eval/gold_heldout.json"
```

Each file is scored and printed separately. `--method words` (the default)
runs the word-timing finder as the step does; `--method old` runs the earlier
probe search with `--engines`.

**Fix the pass criteria before a run.** Write down what counts as good enough
(for example, no wrong shift on the held-out file and a given share found)
before looking at its numbers, and never tune the finder on the held-out file.

## Filling it

Draft candidates by timing words with whisper.cpp (needs `ffmpeg`, `whisper-cli` on the PATH
or `WHISPER_CLI`, and `WHISPER_MODEL_PATH` pointing at a model such as
`ggml-base.bin`):

```bash
make eval-subtitles ARGS="--make-gold --videos URL1 URL2"
make eval-subtitles ARGS="--make-gold --videos-json /path/to/card_videos.json"
```

The JSON list may hold video URLs or card videos (`{"video_url": …, "start": …}`
as stored on a debate's `card_video`). Pick about 20 card videos from recent
sitting days. Each new video is appended with `"checked_by_ear": false`, the
probe estimates, and where to listen. Its shift is the finder's, or the median
of the estimates when the finder doubts the speech. Videos already in the file
are skipped; use `--gold PATH` to draft into another file.

## Checking an entry

1. Open the `video_url` in a player and jump to `listen_at` seconds.
2. The words in `listen_for` must begin within half a second of that point.
3. If they begin later or earlier, correct `shift` by that difference
   (to the half second).
4. Set `"checked_by_ear": true`.

A speech whose shift cannot be heard clearly (applause, the chair talking
over it) is better removed than guessed.
