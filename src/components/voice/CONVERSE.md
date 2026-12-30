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

## Who has the floor (`converse_floor.rs`, machine#231)
Kun does not start talking over the person. While their piece is open, or closed with its words not back yet (up to 800 ms),
no acknowledgement is said and the reply's audio waits. Words cancel that reply (both halves are asked as one, below); a
noise with no words only delays it. Once a reply is audible, speech over it cuts it, and the history keeps only the
sentences that had started playing, ending "…" (`converse_heard.rs`).

## Only speech counts (`ear.rs`, machine#240)
The detectors measure loudness, and a key click or a fan is as loud as a word. One gate in front of both of them marks each
25 ms frame `Speech`, `Noise` or `Unjudged` (`Vad::push_marked`; dictation keeps `push`). Noise is never loud. Speech is loud
once it is over the room's level, not three times over it: with the ratio, a soft voice beside an equally loud fan kept 1
percent of its frames, without it 96. An unjudged frame follows the old rule.
- **While Kun is audible** speech keeps the ratio (`barge::marks_over_kun`): Kun's own voice from the speakers is speech, and
  at the low bar a quiet leak cut the reply. The price: a soft voice beside a loud fan has to speak up to interrupt.
- **Weak spot**: noise louder than a soft voice still hides part of it (38 to 64 percent of its frames heard).
- **One gate, run once**, in the actor's `on_pcm`. The same marks go to the actor's detector (`barge`) and, through
  `SessionHandle::feed_marked`, to the session's: their `loud()` counts (`converse_early.rs`) and piece numbers (`Vad::merged`,
  the tap's numbering) are compared, so they must see the same frames. A test pins it.
- **The model** is Silero (`ggml-silero-v6.2.0.bin`, 885 098 bytes, MIT) through whisper-rs `WhisperVadContext`, on the CPU, one
  thread. It clears its state on every call and reads 512-sample windows, so each push re-reads the last 8192 samples (16
  windows) ending at the newest frame; a frame is speech when the best window over it is at least 0.5 to start, 0.35 to stay.
  A push whose loudest frame is under the detector's absolute minimum level never runs it. About 0.8 ms per 100 ms chunk on a
  Mac (battery, debug test profile).
- **The file** downloads in the background when `voice_converse_start` finds it missing (`model::fetch`, size and sha256
  checked) and is picked up within two seconds of landing; the conversation never waits. No file, a failed load, or three
  failed calls in a row: no frame is judged and loudness decides, as before. whisper.cpp's logs go to `tracing` (the app filter keeps its errors).
- **A cut over Kun's voice** (`converse_barge.rs`): while Kun is audible, 16 loud frames (400 ms) in a near-continuous run (gaps
  up to 3 frames, `Vad::take_peak`) instead of 10 in total. Speech shorter than that still becomes a piece, and when its words
  come back `start_turn` cuts the reply, so "stop" works.
- **Echo** (`converse_echo.rs`): a final whose piece overlapped Kun's audible voice, of 3 or more words with 80 percent or more
  of them in what Kun just said and half of its neighbouring pairs in the same order, starts no turn and its early brain is dropped.
- **Measured** with `--voice-eval --ear` and `--stream` (EVAL.md). Not handled: Kun's voice from the speakers is speech to the
  gate, so a long enough echo still cuts the reply; only its words are kept from becoming a turn.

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

## Has the person finished? (`turn_judge.rs`, machine#299)
A pause of 500 ms ends the piece whatever was being said. In 84 of the 263 turns logged with a version up to 21 Dec 2026 the
reply was cut before any of it was heard, mostly because the person had only paused.
- **The judge** is Smart Turn v3.2 (BSD-2-Clause, 32 MB, 23 languages with Arabic): it hears the last 8 s of the piece and says
  how finished it sounds. It runs in `tract` beside the early decode, on the same audio, so it adds no wait: 83 ms on an M-series
  Mac in a debug build. The file downloads in the background; without it nothing changes. The 8 MB file of the same model is not
  used: `tract` gives wrong answers for it.
- **It only scores today.** The turn's row keeps `finished` (percent) and `cut` (`voice`, `words`, `more`, `tap`); `more` means
  the person had not finished. `--voice-eval --latency` prints both groups. The scores of real talks set the limit under which
  the piece is held, as a trailing "and" is now. Published accuracy: English 94.7%, Arabic 89.1%, not on Sudanese speech.
- **Cues** (`converse_cue.rs`), only when they are all that was said: "wait", "hold on", "لحظة", "استنى" quiet Kun and start no
  turn ("one minute" and "دقيقة" too, unless Kun had just asked a question); "yeah", "okay", "أيوه" over Kun's voice let it go on, unless Kun had just asked a question. A nod longer than the 400 ms
  that cut a reply by sound still cuts it: its words come back too late.

## The microphone and the speaker in Rust (`sound.rs`, machine#300)
`{"audio": "native"}` in `~/.kun/machine/voice.json` (or `KUN_VOICE_AUDIO=native` for one run) gives a conversation the
devices themselves. The default is still `page`.
- **How it starts.** After `voice_converse_start` the page calls `voice_converse_sound`. `true`: Rust has the sound, and the
  page only draws. `false` (the setting, no device, one that did not open in 4 s): the page opens its own, with its own
  messages, as before.
- **What changes on the wire.** `reply_audio` comes with an empty `pcm`; `output {playing, level}` moves the orb;
  `voice_converse_feed` and `voice_converse_playback` are not called. Mute closes the microphone.
- **Inside.** `cpal` callbacks (`sound_device.rs`) only move samples through lock-free rings (`sound_wire.rs`). The engine
  (`sound_engine.rs`) keeps the speaker 60 ms ahead (`sound_play.rs`), gives the canceller what was really played, silence
  too (`sound_clean.rs`: `sonora`, WebRTC's echo canceller and noise suppression in Rust), and passes on 50 ms at a time.
  A stop fades in 12 ms. No automatic gain: it lifted the rest of Kun's own voice by up to 15 dB.
- **Devices that change.** The system's devices are compared once a second, because WASAPI does not tell. A new headset, an
  error, or a second without samples opens them again and the sentence goes on. Meanwhile the conversation gets silence, so
  "I can't hear you" comes as it does today.
- **Only Kun's own voice is taken out.** The canceller's reference is what this conversation played: music or a video from
  another app stays in the microphone, and only the speech gate stands between it and a turn. Test in a quiet room.
- **The real room**, by hand: `KUN_ROOM_CLIPS=<folder of 16 kHz clips> cargo test --lib real_room -- --ignored --nocapture`.
  `KUN_ROOM_OVER`, `KUN_ROOM_LOUD` and `KUN_ROOM_TAPE` add a second voice, its volume, and a copy of both sides.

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
  rendered when the conversation starts. 1.5 s into a turn, with no audio of the reply ready and the turn before not acked,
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

## Language (machine#221)
A conversation has a **current language**. It starts as the page's. Before this, the page's language was forced on every
decode and on every reply, so Arabic spoken on an English page was decoded as English words (126% words wrong against
26% on the eight bench clips).

- **When it is checked.** While the person is speaking, once the open piece holds 24 000 samples (1.5 s) the listener
  runs ONE detect-only pass on it (`Transcriber::detect`, whisper's mel, one encoder pass, one decoder step; about 71 ms
  on Metal and 195 ms on the Mac's CPU, whatever the length, because whisper encodes a 30 s window). It runs on the
  session worker like a decode, between frames, never in the pause after the person stops: on a Windows laptop it is most
  of a decode. One check a piece. Drafts are off in a conversation (`interims = false`, and the draft model is neither
  loaded nor used): the check takes their place on the worker.
- **The rule** (`session_tongue.rs::decide`). Take the other language's share of `p(ar) + p(en)` (not the top of all 99
  languages, which named Indonesian for Arabic once, and not the raw probability, which was 0.33 on a clip whose share was
  0.98). At `SWITCH_AT` = 0.80 or more, switch. Under 0.5 the current language wins and is confirmed. In between, or when
  neither language was heard (the two add up to under 0.05), nothing changes and nothing is confirmed. Stage A, `base`, 8
  clips of one speaker: the own language's share was at least 0.980 on the first 1.5 s of every clip and 0.899 on the
  first second. That is thin evidence, so the threshold sits well under what was seen and the rule leans to staying.
- **Every decode of a piece** (early and final) is one pass forced to the current language as it stands when the decode
  starts. A wrong-language decode is also slow (English forced to Arabic took 1 to 2.4 s).
- **A short piece.** One that closes before 1.5 s is decoded in the current language with no check, once any language has
  been confirmed in this conversation. Until then it is checked at its close (at its early decode when it has one) if it
  holds 16 000 samples (1 s); a shorter one inherits. A piece of 1.5 s or more that was never checked while spoken is
  treated the same way.
- **The reply follows the decoder.** The language of a turn is the one its piece was decoded in (`ar` or `en`), else the
  script of its words, else the page's. The early stream asks the brain in the language of its own early decode. The tap
  keeps an early decode for the close only for the same audio in the same language.
- **A final decode that fails** falls back to the early decode of the same piece in the same language when there is one
  (most of the words, as a draft's words did before drafts were turned off). With none, the screen shows the error, and
  the line clears when the next words are heard.
- **At the start** both languages are made ready: the brief for each (`talk::warm`) and each voice. A voice that is
  missing fails quietly there. On Windows the start-up notice names every language with no installed voice, whatever the
  page's, so a turn in the other language is not a surprise: its reply stays text and the turn still ends.
- **The turn log** row keeps `lang` (the turn's language) and `page` (the page's); `--voice-eval --latency` counts the
  turns answered in another language than the page's, by pair (`ar on an en page: 3`).
- **Not handled.** A single short phrase in the other language after a confirmation is decoded in the current language
  (a piece under 1.5 s is never checked once a language is confirmed); a mixed sentence follows its first 1.5 s. A check
  at the stop is skipped: the last piece of a closing conversation is dropped anyway.

## Commands (plugin `voice`)
| Command | Args | Returns |
|---|---|---|
| `voice_converse_start` | `lang: "ar"\|"en"\|null`, `dept?`, `repo?`, `screen?`, `chat?: {role, text}[]\|null`, `privateChat`, `utcOffsetMin`, `onEvent: Channel<ConverseEvent>` | `u32` id. Starting cancels any converse or dictation session before it. See Privacy. |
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
| `interim` | `text` | grey live words of the user's current piece. Not sent by a conversation any more (drafts are off, see Language); dictation still sends them. |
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

## Every opening starts fresh (machine#230)
The history a turn carries is what was said since this opening, and nothing earlier. Nothing of a conversation is kept for the
next one; the `kun.converse.*` keys older builds kept are deleted when the voice button mounts.

## Brain: `POST /api/machine/talk` (kun)
Body `{ text, lang, history: {role,text}[] (≤20), dept?, repo?, sub?, block?, screen?, time?, chat? }`: an unset optional field is left out, never `null` (kun refuses it), machine-token auth like `/api/machine/front`.
`computer: true` goes only while Kun can use the computer (below). kun may then answer `data: {"type":"computer"}` once, with no
text (kun#632).

Answers `text/event-stream`: `data: {"type":"delta","text":"…"}`, `data: {"type":"handoff","dept":"tech","text":"…"}`,
`data: {"type":"done"}`, or one `data: {"type":"error","reason":"off|cap|billing|model_error|invalid"}`
(then the app falls back to the on-device 2B). Haiku on the front lane's key and monthly cap; replies are
spoken style: 1–3 short sentences, the person's language, no markdown, no lists.

### What a request carries about the screen (machine#223)
Three more optional fields, each LEFT OUT when unset (never `null`); an older kun ignores them and a value that does not fit is dropped by the server, never a refused turn.

| Field | Shape | When |
|---|---|---|
| `screen` | `^[A-Za-z0-9._/-]{1,64}$` (`chat`, `settings/voice`) | the page gave one that fits (checked again in Rust) |
| `time` | the person's local time to the minute with its offset, `2026-12-14T16:45+02:00` | every turn, when the page gave an offset within +-14 hours; made when the request is built |
| `chat` | `[{role: "user"\|"assistant", text}]`, oldest first | only while the rule below says so |

- **The rule** is one pure function, `validation.rs::chat_may_go(class, private_chat)`: true only when the department's data may leave
  (`may_leave`, own data) AND the page said `private_chat == Some(false)`. A private department, a class nobody could read and an
  absent answer are all false. The department's class is read once at the start (`class_for`) and kept; the rule runs on **every**
  push (the start's chat and each `voice_converse_chat`). A push that fails it clears the snapshot at once, and nothing of the chat
  goes with later turns until a push passes again. It guards only `chat`: Kun's own conversation is not refused in a private chat
  or department (the owner's rule of 2026-12-13), and `screen` and `time` always go.
- **The cap** (`converse_screen.rs::cap_chat`, applied in Rust whatever the page sent): only roles `user` and `assistant`, no blank
  text, the last 6, each text cut to 600 characters (characters, not bytes).
- **`time`** is `converse_screen.rs::local_time(unix_secs, offset_min)`, plain arithmetic (days to a civil date): no date crate.
- **The snapshot** is a `Look` (`converse_screen.rs`) shared by the conversation's actor and the command; `BrainRequest` carries
  `screen`, `time` and `chat`. The local 2B fallback ignores all three.
- **Never logged.** Nothing of the chat, the screen or the time reaches a log line or `voice-turns.jsonl` (a test pins the row).

### Product names in an Arabic reply (`say_names.rs`)
The Arabic system voices read `hogwarts` or `mkan` letter by letter or skip them. When the turn's language is `ar`, the sentence
handed to the speaker (`converse_reply.rs`, and the acknowledgements in `converse_ack.rs`) has each whole-word Latin name replaced by an
Arabic spelling of how it sounds. The table is the `SPOKEN` constant in `say_names.rs`, in one place and meant to be tuned by ear.
It touches only the spoken text: `reply_delta`, the history and everything sent to kun keep the Latin name. A name inside a longer
word (`kunafa`), a URL or a path (`https://kun.databayt.org`, `~/kun/docs`), an address or an identifier is left as written.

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

## The talk goes into the chat (machine#232)

The voice screen keeps the orb. Behind it, the open chat gets each line as it is finished: the person's words when the
turn ends, Kun's reply when it is whole. `barge_in` carries `heard`, so a reply cut short is written as far as it was
heard, and one nobody heard is left out. A sentence a pause split is replaced by the joined one.

The next typed message on Kun's own run (or Claude) takes the talk along (8 KB at most, newest first), so the agent's
session has it; web seats and other agents you pick are not told. If Kun's run falls back to another model, that model reads
it like the rest of the message (a private chat never leaves Claude).

The lines are messages marked `voice` (`chat/voice-lines-pure.ts`): no retry, never a run's reply, and never sent back to
a voice conversation. The screen is mounted by `converse-host.tsx` above the composer, because the first line turns an
empty chat into a transcript with a new composer.

Limits: closing while a reply is still playing keeps the line as generated; the ChatGPT seat writes no lines; like typed
messages, the lines are not redrawn after the app restarts, and a talk with no typed message after it is gone.

## Whose voice (machine#242): learning and scoring only

The app learns the owner's voice in the background and writes down how alike each piece of speech is. **It scores. It
never refuses, delays or changes a turn or a cut.** Refusing comes later, when scores from real conversations set the
threshold (`PROVISIONAL_THRESHOLD`, 0.48 at 3 s, is named in `ear_learn.rs` and used by nothing).

- **The pieces.** A closed piece of 3 s or more is printed once by one worker thread (`ear_who.rs`) with the speaker model
  (`ear_print.rs`, 26 MB, downloaded in the background like the speech gate's, and only while learning is on). The 3 s
  used are the loudest window of the piece: no speech marks travel with it. Shorter pieces are not used. Live pieces
  come from the actor where a piece closes (`converse_floor.rs`, with the flag that Kun was audible during it) and only
  from a chat the page says is not private; dictation pieces come from `Worker::settle` of a dictation session only.
- **Learning** (`ear_learn.rs`, pure). Pieces heard while Kun was silent are candidates (at most 64, the oldest live one
  leaves first). Average-link clustering joins groups while their cosine is at least 0.4. The owner is the
  group that dictated: at least 8 pieces from 2 conversations, at least 2 of them dictation, and twice the dictation pieces of
  everyone else together. How much a voice talks does not count, and with no dictation nobody is the owner: on recordings
  of 20 real people (`ear_who_real_test.rs`) a rule by size learned the wrong person in 171 of 180 cases where someone else
  talked more. Then every other candidate is dropped; later pieces
  join only when at least 0.65 alike the 8 founding prints (never the running mean, so it cannot drift), 24 at most.
  A dictation counts as one conversation per hold of the key.
- **The numbers.** `~/.kun/machine/voice-id.json` (mode 0600; a version, the model's sha256, the owner's prints and the
  candidates; another model starts again; a damaged file is nothing learned). `voice-scores.jsonl` has one line per piece
  scored once an owner is known: `at, v, secs, score, over_kun, source`. Never the print, the words or the audio, in a
  file or in the logs. `voice-learn.json` holds the switch (on by default; off stops learning, scoring and the download,
  and keeps the voice until Forget).
- **Forget** takes the lock the worker writes under, deletes the file and raises an epoch, so a piece in flight when it
  was pressed is dropped. The scores file is not deleted: it holds numbers, not a voice.
- **The page.** Settings has the switch and Forget (`settings/voice-id.tsx`; commands `voice_id_status`, `voice_id_set`,
  `voice_id_forget` in `actions_who.rs`). The first time the voice is known a conversation shows one `notice`: "I know your
  voice now. It stays on this computer." If it was learned from dictation, the next conversation says it.
- **Limits.** The echo of Kun's voice after its audio ends is not excluded from learning. The worker's queue holds 4 pieces
  and drops the rest. `--voice-eval --who` does not exist yet.

## A slow decode does not hold up the conversation (machine#248)
One thread listens, checks the language and decodes; while it decodes, new audio waits. So:
- **Behind, skip what is only a head start.** When the audio chunk being handled is more than 250 ms old (`BEHIND_MAX`,
  `session.rs`), the early decode is skipped, and so is the language check once the conversation's language is confirmed. The
  final decode always runs, so no words are lost; the turn only loses its early start.
- **One decode is bounded.** A single-pass decode (a conversation's pieces and the drafts) retries a doubtful segment once,
  not five times, and a segment holds at most 12 tokens a second of audio plus 16 (`engine_limit.rs`). The finished hold-Space
  dictation keeps whisper's own retries.
- **Measured** with `--voice-eval --stream --paced` on clips of Arabic and English spoken over each other, three rounds: whisper's
  six tries gave a worst wait of 1.2, 1.0 and 6.4 s; one retry with the cap 0.8, 0.9 and 1.0 s, with no word changed on the clean
  clips. Waits of over 6 s also came with no retries at all while another process used the GPU, so a busy computer is a cause
  the limit cannot remove. The turn log's `decode` and `lag` (EVAL.md) say which one a slow live turn met.

## The computer (machine#340)

`converse_doing.rs` is the rule, `doer.rs` is `dive` behind it. Everything here is off while computer use is off.

- **Whose words.** The brain only says that the turn is for the computer. `dive` gets what the person said, never a word of the
  brain's: the brain has read the chat, the notes and the brief. It starts from the real turn, never from an early stream, and
  once a turn. A phrase that starts or ends with "on my computer" (`NAMED`) goes straight there and asks no brain.
- **Stop.** While a request runs, a whole phrase that means stop ends it at once, with no brain. Closing the voice screen ends it too. Esc twice and the pill still do.
- **Yes.** Only a click on the pill is a yes. Kun says that it waits for one; a spoken "yes" is never an answer, because the
  microphone hears the whole room.
- **How it ended** is said when nobody else is talking. The result may hold what was on the screen, so only the voice says it:
  the page, the history and so kun get a fixed line ("Done, on your computer.").
- **"Now make it bold".** `dive/earlier.rs` gives the planner the person's request before this one for five minutes, never what the screen showed.
- **Before a release:** any voice in the room can start a request, and an app that was allowed stays allowed until Kun restarts.
