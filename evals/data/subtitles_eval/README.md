# Subtitle timing gold set

`gold.json` holds speeches whose subtitle shift a person has checked by ear.
`make eval-subtitles` compares the speech recognition engines against the
entries with `"checked_by_ear": true` and ignores the rest.

## Filling it

Draft candidates with whisper.cpp (needs `ffmpeg`, `whisper-cli` on the PATH
or `WHISPER_CLI`, and `WHISPER_MODEL_PATH` pointing at a model such as
`ggml-base.bin`):

```bash
make eval-subtitles ARGS="--make-gold --videos URL1 URL2"
make eval-subtitles ARGS="--make-gold --videos-json /path/to/card_videos.json"
```

The JSON list may hold video URLs or card videos (`{"video_url": …, "start": …}`
as stored on a debate's `card_video`). Pick about 20 card videos from recent
sitting days. Each new video is appended with `"checked_by_ear": false`, the
hits per shift, and where to listen. Videos already in the file are skipped.

## Checking an entry

1. Open the `video_url` in a player and jump to `listen_at` seconds.
2. The words in `listen_for` must begin within half a second of that point.
3. If they begin later or earlier, correct `shift` by that difference
   (to the half second).
4. Set `"checked_by_ear": true`.

A speech whose shift cannot be heard clearly (applause, the chair talking
over it) is better removed than guessed.
