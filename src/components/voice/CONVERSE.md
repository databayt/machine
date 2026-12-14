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

## The voice (machine#210)
- **Voice pick** (`speaker_av.rs`, `tts::pick_voice`): the best installed voice by quality (premium, then enhanced, then
  compact), then a well-known name, then a usual region. Novelty voices, the Eloquence and old speech-synthesis voices, and
  other languages are never chosen. Every sentence ends with a 0.12 s pause (`postUtteranceDelay`, which the renderer does
  write into the buffers; the `say` fallback is padded with silence instead). `warm` renders with the chosen voice.
- **Notice** (`actions_notice.rs`): when the best voice for the conversation's language (both, when it is not known) is
  compact, `notice` tells the person how to download a Premium one. It is a `ConverseEvent::Notice`, shown with the status.
- **First sound sooner** (`converse_split.rs`): the first piece of a reply is cut at its first comma once the open text is
  over 40 characters, if that leaves at least 20 characters; after it the 120-character rule applies.
- **A sign of listening** (`converse_ack.rs`, off unless `ConverseConfig.ack`): "Mm." / "Okay." (ar: "طيب." / "أيوه.") are
  rendered when the conversation starts. 700 ms into a turn, with no audio of the reply ready and the turn before not acked,
  one is sent as the reply's `reply_audio` with `seq` 0; the reply's own sentences follow from `seq` 1, so the page's
  in-order queue needs no change. The turn log's `first_audio` stays the first real sentence (`Tracker::ack`).
- **Patience mid-thought** (`converse_hold.rs`): when the early decode ends on a connective or a filler (and, but, so,
  because, um, uh, like, or; و بس يعني عشان لأنو لكن; never after a `?`), the detector waits 900 ms for that piece, once, and
  no early brain starts. The tap asks through a `HoldLink` the session worker reads right after the early decode returns.
  Speech that comes back inside the extra pause continues the piece and the next pause is the plain 500 ms.
- **Join a split turn** (`converse_join.rs`): a `Final` that arrives while the previous reply has said nothing (an ack does
  not count) and began under 6 s ago is asked together with the previous turn's words. The new `user_final` carries
  `replaces` (the earlier turn); the page drops that turn's lines. Neither half nor the cancelled reply enters the history
  on its own. A reply that has spoken is cut off by barge-in as before.
- **Windows (machine#217)** (`speaker_win.rs`): replies are spoken with the voices installed on the computer, rendered
  in-process through the WinRT `SpeechSynthesizer` (no process per sentence, no bundled model, no cloud voice). The voice
  the person chose in Settings wins for its language, then Zira for English and Naayf for Arabic. As far as we know Windows keeps
  Narrator's "Natural" voices to itself. A language with no installed voice stays text (a voice of another language
  never reads it), and a `Notice` says where to add one: Settings, Time & language, Speech, Manage voices. The voice list is
  re-read at each conversation start, so a voice the person just added works without restarting. A render that takes over
  8 s fails the sentence and the voice stays off until the engine thread finishes its job.
- **Microphone on Windows** (`mic.rs`, `mic_win.rs`): the main window's own page (the bundled UI, or the dev server in a dev
  build) is granted the microphone without WebView2's Allow/Block prompt; every other request, and every other window, is
  answered as before. WebView2 remembers a Block in its profile and never asks again, so when the app's own page first
  loads the app writes Allow for its origin, which heals a teammate who pressed Block once.

## Privacy (machine#194)
A live conversation leaves the computer. Since 2026-12-13 the owner lets Kun's own loop talk in **every** department
and chat: each turn (and up to 20 earlier ones) goes to kun's talk route, private departments included.
`validation.rs` still holds the rule for the rest:
- The ChatGPT seat (`web_voice_start`) stays own data only: it refuses a private department or a `private` chat and
  hands over to Kun's voice. An unknown department is refused too.
- A private department's dictation stays off the remote speech engine (`stt.vibevoice`): it is decoded
  on this computer whatever `voice.engine` says.

## What the page sends at the start
With `voice_converse_start` the page also hands over three things about where the person is (machine#223):
- `screen`: the short name of the screen (`chat`, `settings/voice`; `home` for the front page), from the path with the
  language dropped (`screenOf`). Absent when the path is not plain.
- `utcOffsetMin`: minutes east of UTC, `-new Date().getTimezoneOffset()`, so Rust can say the person's local time.
- `chat` and `privateChat`: the last 12 messages of the chat on screen (each cut to 2,000 characters; Rust keeps the last 6,
  600 characters each), oldest first, and whether the chat is private. `privateChat` is always sent; absent reads as private.

While the conversation is open the page reads the chat again every 3 seconds and, when it changed (`chatSignature`: private
or not, the count, the length of all the text, the last message's role and length), sends it with `voice_converse_chat`. A failed push is ignored; the
next tick tries again. The chat's messages go only from a chat that is not private; a chat that turns private clears them on
the next tick, and a turn already on its way cannot be recalled. The page reads privacy from the chat's ref at the moment of
each read, never from a prop, and treats a chat as private also when any message on screen carries a CRM record in its
references (`voiceChat` in `chat/voice-chat-pure.ts`), so a chat loaded without its flag is still held back. What "private"
does not cover: client data that reaches a chat only inside a reply (a tool's answer) with no record attached by the person.
kun strips e-mail addresses, phone numbers and long digit runs from these messages before the model reads them. A voice button with no chat (a screen that is not a chat) sends none.

## Commands (plugin `voice`)
| Command | Args | Returns |
|---|---|---|
| `voice_converse_start` | `lang: "ar"\|"en"\|null`, `dept?`, `repo?`, `history?: {role:"user"\|"assistant", text}[]` (≤ 20), `screen?`, `chat?: {role, text}[]\|null`, `privateChat`, `utcOffsetMin`, `onEvent: Channel<ConverseEvent>` | `u32` id. Starting cancels any converse or dictation session before it. See Privacy. |
| `voice_converse_feed` | raw body: LE f32 mono; headers `x-session`, `x-rate` (same as `voice_session_feed`) | `()` |
| `voice_converse_playback` | `session: u32`, `playing: bool` | `()`: the page says whether reply audio is audible now (barge-in only counts while `true`). |
| `voice_converse_interrupt` | `session: u32` | `()`: cancel the reply in flight (tap on the orb). |
| `voice_converse_mute` | `session: u32`, `muted: bool` | `()`: muted input is dropped before the VAD. |
| `voice_converse_stop` | `session: u32` | `()`: ends the session; `Closed` follows. |
| `voice_converse_chat` | `session: u32`, `chat: {role, text}[]`, `privateChat: bool` | `()`: replaces the conversation's snapshot of the chat on screen; with `privateChat` it clears it. |

## Events (`ConverseEvent`, serde `tag = "kind"`, `rename_all = "snake_case"`, every event carries `session`)
| kind | fields | meaning |
|---|---|---|
| `level` | `rms: f32` | mic level, ~20/s |
| `interim` | `text` | grey live words of the user's current piece |
| `user_final` | `turn: u32`, `text`, `lang`, `replaces: u32\|null` | the user's turn ended (VAD hangover 500 ms); the brain starts, or, with the early final, already has. `replaces`: an earlier turn this one continues (see "Join a split turn") |
| `thinking` | `turn` | waiting for the brain's first words |
| `reply_delta` | `turn`, `text` | reply text as it arrives (append) |
| `reply_audio` | `turn`, `seq: u32` (from 0 each turn), `sample_rate: u32`, `pcm: String` | base64 of LE i16 mono; play in `seq` order |
| `reply_done` | `turn`, `source: "haiku"\|"local"\|"none"` | no more deltas or audio for this turn |
| `barge_in` | `turn` | the user spoke over the reply: stop playback now, drop queued audio of `turn` |
| `handed_off` | `turn`, `dept`, `text` | the brain asked for real work: the page sends `text` to the chat for `dept` |
| `silent_input` | | 2 s of dead mic. Held while a reply plays: when playback ends it is sent only if the mic is still dead (last level below `1e-4`), else dropped (`converse_notice.rs`) |
| `notice` | `text` | a hint, not an error (a better voice can be installed) |
| `error` | `msg` | shown once, the session goes on |
| `closed` | | after stop |

## Brain: `POST /api/machine/talk` (kun)
Body `{ text, lang, history: {role,text}[] (≤20), dept?, repo?, sub?, block? }`: an unset optional field is left out, never `null` (kun refuses it), machine-token auth like `/api/machine/front`.
Answers `text/event-stream`: `data: {"type":"delta","text":"…"}`, `data: {"type":"handoff","dept":"tech","text":"…"}`,
`data: {"type":"done"}`, or one `data: {"type":"error","reason":"off|cap|billing|model_error|invalid"}`
(then the app falls back to the on-device 2B). Haiku on the front lane's key and monthly cap; replies are
spoken style: 1–3 short sentences, the person's language, no markdown, no lists.

### The `timing` event
Once per answered turn, right after the first `delta` or `handoff` (never before it, never after `done`: the app stops
reading at `done`, and a turn cut by a barge-in never gets there). A turn that ends in `error` before any words sends none.
Numbers and fixed codes only, never a word of what was said:

`data: {"type":"timing","ms":{"auth":41,"brief":3,"notes":182,"ledger":96,"model":640,"total":905},"brief":"memory","notes":"hit","tokens":{"in":3120,"read":0,"write":0}}`

`ms`, whole milliseconds: `auth` is the route's sign-in check; `brief` is the company brief, from asking for it to having it
(or giving up); `notes` is the knowledge search for this question; `ledger` is the two budget reserves (day and month), which
run while the model is already asked; `model` runs from calling the model to its first text delta or its handoff; `total` runs
from the request reaching the route to that first event being handed to the stream.
`brief` is where the brief came from: `memory` (this instance, fresh), `shared` (the Workers cache, fresh), `stale` (an old one
was served while a new one builds), `built` (none existed, a build was waited for), `fallback` (the build did not come in time,
"who you are" stood in), `late` (the brief call failed or passed its limit, the turn ran with none), `none` (no source wired).
`notes` is `hit` (notes went into the prompt), `none` (nothing found), `late` (failed or too slow) or `off` (no search wired).
`tokens` come from the model's own usage: `in` (input, not cached), `read` (cache reads), `write` (cache writes), each 0 when absent.
`inst` (kun 15 Dec 2026 and later) names the instance of kun's Worker that answered: `n`, its count of talk requests with
this one, and `age`, the ms since its first. `n` 1 is the turn that started the instance and waited about a second for
it. The row keeps `n` and `age` in seconds.

**Waking kun.** One person's turns are spread over several instances, and each is slow the first time it is used
(kun#469). When a conversation starts the app sends two waves of twelve `GET`s to the talk route, and one wave each
minute while it stays open (`talk_wake.rs`): kun answers 204, the instance is running and knows the token, and no model
is asked. Measured: no request met a cold instance 30 and 60 seconds after a wake; two of eight did after 120.

The app (`talk_timing.rs`) is lenient: a missing or mistyped field is left absent (never read as 0), a code that is not one of the
words above is dropped, an event with nothing usable is ignored, and it never fails a turn. An older kun sends none, and an app up to
0.3.16 ignores the event type. It is measurement only: it reaches the turn's row in `voice-turns.jsonl` (see EVAL.md) and changes
nothing a turn does. The on-device 2B sends none. An early (held) stream replays it with its other events.

### Why a turn failed (machine#216)
A failed turn has one code (`talk_why.rs`), shown to the person in brackets, carried by the brain's `Error { code, msg }`, and kept
in the turn log as `why` (a code only, never words; rows without it still parse; the page's `error` event is still `{ msg }`).

| code | cause |
|---|---|
| `offline` / `timeout` | the request did not reach kun / ran out of time (a stream read that broke before any words is `offline`) |
| `no_token` / `unauthorized` | no machine token / HTTP 401 or 403 |
| `limited` | HTTP 429 |
| `off` / `cap` / `billing` / `invalid` | the SSE `error` reason of the same name |
| `server` | any other status, an undecodable answer, `model_error` or an unknown reason, or a stream that failed after words |
| `empty` | the stream ended with no words |

A first try that fails within 5 s with `offline` or `server`, with nothing said and the turn not cancelled, is tried once more
after 200 ms; the other codes never are. A `timeout` is retryable by rule, but today it only arises when the 30 s limit is used
up, and a try that long is not doubled. A stream that stalls after its headers ends as `offline`.

The dead-microphone notice (`converse_notice.rs`) is held while a reply plays: echo cancellation can flatten the input then.
After playback it is sent only when the input stays below the detector's dead level for ten more levels (half a second); one
live level drops it, and the page clears a shown notice at that same level (`ALIVE_RMS`).

When the on-device 2B cannot answer either, the person is told kun's code. The text is
the sentence in the person's language, then the other, then `(code)`. `--voice-eval --latency` prints the failed turns by code.

### The `now` note (Video only)
Body may also carry `now`: one line of plain English from this Mac's video ledger, for questions like "where is the intro film?":
`Open film: <title> (<brand>). Next stage: <stage>. Gate waiting: <film>: <gate>, <N> days. … <N> other films open.` The most
recently updated open film first, then at most three gates waiting (oldest first), then the count of the other open films; a
part that does not fit is dropped from the end. At most 600 bytes of UTF-8, cut on a character, one line, no paths, no script text.

It is built once, in the background, when a conversation starts in the Video department (the moment `talk::warm` runs):
`production::now_note()` reads `produce list --json` and `video-jobs.mjs gates --json` (never `produce readiness`) and the result
is kept in the conversation's `NowNote` (`converse_io.rs`, a `OnceLock`). A turn only reads it: a turn made before it is ready
carries none, and outside Video, or on a Mac with no ledger, no kun checkout or no films, nothing is built and the body is exactly
what it was before.

### The film mirror
The same Mac sends kun a summary of each film (`POST /api/machine/films`, the shape is `contract-films.ts`) so a teammate's voice on
a Mac with no ledger can answer too. `production::push_mirror()` runs on the heartbeat's tick (`network::pass`), the first one
being shortly after start, and posts only when the content hash differs from the last accepted push (kept in memory). A Mac with no
films sends nothing. Failures are debug logs only; a 404 (kun without the route) silences it for an hour.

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
