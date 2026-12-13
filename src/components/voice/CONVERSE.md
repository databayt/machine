# Converse — live voice mode (machine#183)

Talk to Kun hands-free: an orb, a live transcript of both sides, spoken replies, interruption.
The listening half is the existing streaming session (`session.rs`, `session_vad.rs`); this adds
the turn loop, a fast streaming brain, and a voice that plays in the webview.

## The loop
```
mic (page) ─feed─▶ VAD session ─UserFinal─▶ brain (kun /api/machine/talk, SSE; 2B fallback)
                                                   │ text deltas
                                                   ▼
                        sentence splitter ─sentence─▶ Speaker (PCM) ─ReplyAudio─▶ page plays it
     barge-in: a VAD piece opens while the page is playing ─▶ BargeIn, reply cancelled
```

## Early final (`converse_early.rs`)
The pause that ends a turn is 500 ms (`HANGOVER_FRAMES`). Waiting for it, then decoding, then asking the brain puts all three
in a row. The early final overlaps them:
1. 250 ms into the pause (`EARLY_FRAMES` = 10 quiet frames, a piece that already counts as speech) the detector offers the
   piece as it stands (`Out::Early`). The listener decodes it on the final model without closing it. That decode is not a
   piece: it takes no number, and the tap (`converse_tap.rs`) keeps its answer.
2. When it finds words and the person has not spoken since, the brain starts on them at once. Everything it says is held:
   no `user_final`, `thinking`, `reply_delta`, `reply_audio` or `handed_off`, nothing voiced, nothing in the history.
3. At 500 ms the piece closes with the same audio. The tap answers the close's final job from the early decode (the piece is
   decoded once), `user_final` goes out, the held stream becomes the turn: its events are replayed, the rest flows live.
4. Speech before the close, an empty or failed early decode, or a text that differs at the close: the held brain is cancelled
   and dropped, and the turn runs as it always did (decode at the close, brain after it).
No early brain starts while a reply is in flight (its history is only known once it is cut off), when muted, or for a piece
the 25 s limit could cut before the pause ends. Barge-in, interrupt, mute, stop and the forced cut behave as before.
A cancelled early brain is still one call to kun's talk route (and its monthly cap).

## Privacy (machine#194)
A live conversation leaves the computer: the ChatGPT seat hears the microphone, and Kun's own loop posts each turn
(and up to 20 earlier ones) to kun's talk route. So it runs on own data only. `validation.rs` holds the rule:
- A department whose pack says `"data": "private"` gets no live voice, on either engine. Checked in Rust at
  `voice_converse_start` and at the seat's `web_voice_start`; the page hides the button (`voice_live_allowed`).
- A chat that holds client data (a cited CRM record) gets none either, in any department: the page passes `private`
  and Rust refuses.
- A department name that cannot be read, or no kun checkout, is refused: unknown is not own.
- The same rule keeps a private department's dictation off the remote speech engine (`stt.vibevoice`): it is decoded
  on this computer whatever `voice.engine` says.

## Commands (plugin `voice`)
| Command | Args | Returns |
|---|---|---|
| `voice_live_allowed` | `dept?` | `bool`: whether this department may talk live at all. The page shows the button only then; the start commands check again. |
| `voice_converse_start` | `lang: "ar"\|"en"\|null`, `dept?`, `repo?`, `history?: {role:"user"\|"assistant", text}[]` (≤ 20), `private?: bool`, `onEvent: Channel<ConverseEvent>` | `u32` id. Starting cancels any converse or dictation session before it. Refused for private data (see Privacy). |
| `voice_converse_feed` | raw body: LE f32 mono; headers `x-session`, `x-rate` (same as `voice_session_feed`) | `()` |
| `voice_converse_playback` | `session: u32`, `playing: bool` | `()`: the page says whether reply audio is audible now (barge-in only counts while `true`). |
| `voice_converse_interrupt` | `session: u32` | `()`: cancel the reply in flight (tap on the orb). |
| `voice_converse_mute` | `session: u32`, `muted: bool` | `()`: muted input is dropped before the VAD. |
| `voice_converse_stop` | `session: u32` | `()`: ends the session; `Closed` follows. |

## Events (`ConverseEvent`, serde `tag = "kind"`, `rename_all = "snake_case"`, every event carries `session`)
| kind | fields | meaning |
|---|---|---|
| `level` | `rms: f32` | mic level, ~20/s |
| `interim` | `text` | grey live words of the user's current piece |
| `user_final` | `turn: u32`, `text`, `lang` | the user's turn ended (VAD hangover 500 ms); the brain starts, or, with the early final, already has |
| `thinking` | `turn` | waiting for the brain's first words |
| `reply_delta` | `turn`, `text` | reply text as it arrives (append) |
| `reply_audio` | `turn`, `seq: u32` (from 0 each turn), `sample_rate: u32`, `pcm: String` | base64 of LE i16 mono; play in `seq` order |
| `reply_done` | `turn`, `source: "haiku"\|"local"\|"none"` | no more deltas or audio for this turn |
| `barge_in` | `turn` | the user spoke over the reply: stop playback now, drop queued audio of `turn` |
| `handed_off` | `turn`, `dept`, `text` | the brain asked for real work: the page sends `text` to the chat for `dept` |
| `silent_input` | | 2 s of dead mic |
| `error` | `msg` | shown once, the session goes on |
| `closed` | | after stop |

## Brain: `POST /api/machine/talk` (kun)
Body `{ text, lang, history: {role,text}[] (≤20), dept?, repo? }`, machine-token auth like `/api/machine/front`.
Answers `text/event-stream`: `data: {"type":"delta","text":"…"}`, `data: {"type":"handoff","dept":"tech","text":"…"}`,
`data: {"type":"done"}`, or one `data: {"type":"error","reason":"off|cap|billing|model_error|invalid"}`
(then the app falls back to the on-device 2B). Haiku on the front lane's key and monthly cap; replies are
spoken style: 1–3 short sentences, the person's language, no markdown, no lists.

## Targets
End of user speech → first `reply_audio`: ≤ 1.5 s p50. Barge-in → audio stops: ≤ 300 ms.

## Numbers (machine#193)
Every turn leaves one row in `~/.kun/machine/voice-turns.jsonl` (`turnlog.rs`): stage times in milliseconds from the
last loud frame of the person's speech, the language, the speech model and the reply's source. Never the words, and
the file never leaves the computer. `ConverseConfig.model` names the speech model for the row and
`ConverseConfig.log` receives it (`None` in tests, `turnlog::append` in the app).

The clock is `converse_clock.rs`. The actor's own detector stamps each piece it closes, the listener's final jobs are
numbered the same way (`LangTap`), and a turn is timed from its own piece, so a draft decode that holds the listener
shows up as transcript delay. A piece cut at the 25 s limit, or a turn whose piece was not found, is tagged `forced`.
`first_audio`, `audio_end` and `interrupt_stop` come from `voice_converse_playback`.

With the early final (above) the stages are dated by when they happened, not by when the page was told:
- `endpoint` is still the close at 500 ms. `transcript` is when the early decode finished, so it can be below `endpoint`; the
  report shows the wait after the end of turn (`transcript` minus `endpoint`) as 0 then, not as a missing number.
- `first_token` is when the brain's first words arrived, also possibly below `endpoint` (recorded as it was, not clamped to
  the close). The report's "first token" is `first_token` minus `transcript` and stays a brain latency.
- `first_sentence` is when the first sentence was handed to the voice: the close at the earliest, since nothing is voiced
  before it. "first audio" (`first_audio` minus `first_sentence`) is therefore still the voice's own delay.
- A turn that took the normal path (speech resumed, no early words) is timed exactly as before.

`Kun --voice-eval --latency` reads the rows back as p50 and p90 per stage (`EVAL.md`). Its budgets are the voice
plan's, which are tighter than the targets above: speech end to first audio 1.0 s and interrupt to silence 200 ms,
both at p90.
