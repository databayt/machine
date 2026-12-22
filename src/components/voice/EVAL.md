# Voice eval — the speech-to-text scorecard

`Kun --voice-eval` runs a folder of recorded clips through the dictation path the app uses today and prints
a scorecard: word error rate per language, how many product names came out right, and seconds per clip.
Every later speech change (a new model, new hotwords, a new engine) is judged against this baseline.
The numbers mean nothing without the clips, so this page is mostly about recording them.

## The clip set

60 clips to start: 20 Arabic, 20 English, 20 mixed (Arabic with English product names).

- At least 5 teammates, each on their own laptop with their own microphone.
- Say the six product names (hogwarts, mkan, balqalam, kun, souq, shifa) often: aim for about 100 name
  occurrences across the set. Say them in every language group.
- Some noisy rooms (a cafe, a fan, a street window) and at least one quiet speaker.
- One sentence per clip, 3 to 15 seconds. Speak as you dictate, not as you read.

### Naming

A clip is `name.wav` plus `name.txt`. The name is dash-separated parts:

- exactly one language part: `ar`, `en` or `mixed`;
- optional `names` (the clip is about product names) and `noisy` (a loud room);
- anything else is free: the speaker, a number.

Examples: `ar-cmd-1`, `mixed-names-osman-03`, `en-noisy-2`. A `.wav` with no `.txt`, or with no language
part, is skipped and listed by name in the output. Two language parts is also skipped.

### The reference text

`name.txt` holds exactly what was said, typed by hand. Product names in Latin letters as spelled
(`hogwarts`, not `هوجورتس`), except `بالقلم`, which may be written either way: both are counted.
Punctuation, case, Arabic diacritics and the spellings أ إ آ, ى and ة do not matter: both sides are
normalised before they are compared. Do not tidy what was said: if the speaker stumbled, write the stumble.

### The audio

16-bit PCM WAV, mono or stereo, at the microphone's own rate (44.1 or 48 kHz is fine; the app resamples
exactly as it does for live dictation). Do not convert or clean the files first: the point is to hear what the
app hears.

Nothing in the clip folder goes in git. These are people's voices.

### Names list

The names counted are `hogwarts, mkan, balqalam, بالقلم, kun, souq, shifa, databayt`. A `names.txt` in the clip
folder, one name per line, replaces that list.

## The read-aloud set

Settings, Read aloud: sixty sentences (`read-bank.txt`), recorded one at a time into `~/.kun/machine/voice-eval/read/`, named
and referenced by the rules above. Score it with `Kun --voice-eval ~/.kun/machine/voice-eval/read`.

- The first visit freezes the sentences in `set.json`, with people and schools taken from this computer's names list.
- Recording again replaces the clip. Changing the words also corrects the reference of a clip that is there.
- `--heard FILE` also writes what was said and what Kun wrote, clip by clip. It holds people's words: keep it out of git.
- "Close the set" locks it for good. Never train on these clips, and never record them again to raise a score: it is one
  person reading, so it compares two versions of Kun and is not the accuracy people will see.

## Capture mode

Real dictation is the best source of clips. To collect them:

1. `touch RECORD` in the clip folder.
2. Dictate in the app as usual. Each dictation saves `<lang>-cap-<unix seconds>.wav` and a `.txt` holding
   the draft transcript.
3. Open each `.txt` and correct it to what was actually said. A draft is whisper's guess, not a reference.
4. Rename the files to the naming rule (add `names` or `noisy`, a speaker, a number).
5. Delete `RECORD` when done.

Capture is off for private departments and for private chats: audio of a department that works on client data
is never saved, a chat marked private is never saved, and a department whose privacy cannot be read is treated
as private. The clips stay on your computer until you copy them somewhere; listen to a clip before you hand
it over.

## Recording a live conversation

What cuts Kun's replies is measured on real conversations. To record them:

1. `mkdir -p ~/.kun/machine/voice-eval/live && touch ~/.kun/machine/voice-eval/live/RECORD`
2. Talk to Kun as usual. Each conversation saves `live-<unix seconds>.wav` (what the microphone gave Kun, 16 kHz) and a
   `.json` beside it: where Kun's voice was audible and where a sound cut the reply, in samples. 20 minutes at most.
3. Rename each pair to say what it was: `alone-speakers`, `alone-headphones`, `people`.
4. Delete `RECORD` when done.

The rules of capture mode hold: own-data departments only, never a private chat, and a chat that turns private while you
talk throws the whole recording away. Other people's voices are in these files: tell them, and delete the files after.

To compare without the browser's automatic gain, record once more from `NEXT_PUBLIC_VOICE_AGC=off pnpm tauri dev`.

Every cut also adds a line to `~/.kun/machine/voice-cuts.jsonl`, recording or not. Numbers only: `sound_ms`, `level` and
`room` (RMS times 10 000), `after_ms` (how long the reply had been audible), `words` (the sound held words) and `echo`
(the percent of them Kun had just said: high means Kun heard itself).

## Running it

The folder is the argument, else `$KUN_VOICE_EVAL`, else `~/.kun/machine/voice-eval/`.

```
Kun --voice-eval [DIR] [--models base,small,turbo] [--stream [--one-session] [--paced]] [--page ar|en] [--dept ID] [--no-hotwords] [--json] [--out FILE]
```

On macOS the binary is inside the app bundle:

```
/Applications/Kun.app/Contents/MacOS/machine --voice-eval ~/clips
```

The speech engine prints its own loading lines on the error stream; add `2>/dev/null`, or use `--out FILE`,
for a clean copy.

On Windows a release build has no console, so write the scorecard to a file and open it:

```
Kun.exe --voice-eval C:\clips --out scorecard.txt
```

| Flag | Meaning |
|---|---|
| `--models` | Which models to score. Default: every model on disk. A model that is not on disk is skipped and named; nothing downloads. |
| `--stream` | Score the conversation path instead of one pass per clip: a session built by the conversation's own `converse::session_config` (language check on, drafts off, early decode and hold on) behind the conversation's own speech gate (`converse::gate`; the header says `ear on` or `ear off (no speech model)`), so it measures what ships. `--page en\|ar` therefore measures the language fix. |
| `--one-session` | With `--stream`: every clip through ONE session, the languages alternating (`ar, en, ar, en, ...`), 1.5 s of silence after each, on the page `--page` (default `en`). It prints one words-wrong figure for the whole stream, the same clips decoded one by one on their own page beside it, and how many final decodes ran in each language against how many clips there were in each. |
| `--paced` | With `--stream` (alone or with `--one-session`): feed the clips at the speed of speech, 1600-sample (100 ms) chunks on an absolute schedule, so a slow decode makes the listener fall behind as it does live; without it the replay goes as fast as it can and can never show a queue. Same `converse::session_config`, `converse::gate` and `converse::listener` as today. After the clips it prints numbers only: the decodes by kind (early, final, language checks: count, p50, max in ms; a final answered from the early decode is not a decode and is not counted), the worst listener lag (the largest `behind` of any job), and the worst transcript wait. The wait runs from the last loud chunk before the audio that closed the piece (marked loud by the speech gate, by level when the gate is off) to the moment the piece's final job answered, which is when `Final` is sent. The clip's close plus the hangover is not used. With `--json` the same numbers are a `paced` key. It is refused without `--stream`. With several models the numbers pool them: name one. With `--one-session` the one-by-one pass is paced too, so the run takes about twice the audio. |
| `--page ar\|en` | Score every clip as if the page were in that language, in place of the language in the clip's name (`mixed` is otherwise the Arabic page). The header says `page forced ar` or `page forced en`. Without it nothing changes. With `--stream` or one pass alike. |
| `--dept ID` | Hotwords as the app would build them for that department. |
| `--no-hotwords` | Pass no hotwords: shows what the hotwords are worth. |
| `--json` | The same data as one JSON object. |
| `--out FILE` | Also write the output to FILE. |

The engine is always the local whisper, whatever `voice.engine` or `KUN_VOICE_ENGINE` says, so a baseline
never depends on a remote worker. Exit code 0: scored. 1: nothing to score (no clips, or no model on disk).
2: bad flags.

## The speech gate (`--ear`, machine#240)
`Kun --voice-eval --ear [DIR] [--out FILE]` replays `DIR/live/*.wav` with the `.json` beside each (the recording of "Recording a
live conversation") through the cut rule twice, with the conversation's own detector, gate and rule (`converse_barge.rs`), in
the page's 100 ms chunks. One line per recording:

`file  minutes  playing  recorded  old rule  new rule`

`playing` is the minutes Kun's voice was audible; `recorded` the cuts the app made then; `old rule` the cuts the rule before
machine#240 would make (any open piece that counts as speech); `new rule` the cuts of the gate plus a run of 16 loud frames
(400 ms, gaps up to 3 frames). All three count only while Kun was audible. The header says `ear on` or `ear OFF`: without the
Silero file (`ggml-silero-v6.2.0.bin` in the models folder, fetched by the app on the first conversation) the new rule hears
every sound as speech and the table is not a measure of the gate. The measurements behind the constants are
`cargo test --lib ear_bench -- --ignored --nocapture` (tail length against one pass over a clip, cost per chunk, noise and
speech pieces before and after). Constants chosen without real recordings, to be confirmed on them: `TAIL` (8192 samples),
`START` 0.5 / `STAY` 0.35, `CUT_FRAMES` 16, `RUN_GAP` 3, the echo rule (3 words, 80 percent).

## The language probe

`Kun --voice-eval --lang-probe [DIR] [--models base] [--cut SECONDS] [--cpu] [--json] [--out FILE]` measures what the speech engine
does when the page's language is wrong (a live conversation forces the page's language on every decode, so Arabic spoken
on an English page is decoded as English words). Each clip, resampled and padded as in the one-pass scorecard and with
the same hotword prompt, is decoded three ways, one pass each: forced `en`, forced `ar`, and detecting (no language
given, no re-run). Only numbers and language codes are printed or kept, never the words of a clip or of a decode.

```
clip             secs   forced en: conf    ms  wrong%   forced ar: conf    ms  wrong%   detect: lang  conf    ms  wrong%   detect-only: p(ar)  p(en)  share    ms
```

- **conf** is the decoder's confidence: the mean probability of the text tokens of the decode (special and timestamp
  tokens are left out; 0 when there are none).
- **ms** is the time of that decode alone, after the model is loaded.
- **wrong%** is the scorecard's own words-wrong measure (errors over reference words) against the clip's `.txt`. It is
  `-` with `--cut`, because the reference no longer matches the audio.
- **detect: lang** is the language the detecting decode named; its conf and wrong% are those of that decode.
- **detect-only: p(ar), p(en), share, ms** is a fourth pass that makes no text: one mel, one encoder pass and one decoder
  step (`engine::detect_blocking`). `p(ar)` and `p(en)` are whisper's probability of each language among all 99 (so they
  need not add up to 1); `share` is the clip's own language's part of `p(ar) + p(en)` (`-` when the two add up to under
  0.05: it heard neither); `ms` is the whole pass, timed like the decodes. Whisper encodes a full 30 s window whatever
  the clip's length, so expect `ms` to stay flat across `--cut` values.
- **--cut SECONDS** keeps only the first SECONDS of each clip, a stand-in for a short piece of speech.

Under the table, per clip language group (`ar`, `en`, `mixed`): the confidence of the forced decode in the clip's own
language (`mixed` is dictated on the Arabic page) against the other forced decode, as min / median / max, and how many
clips `detect` named the clip's own language. A second line per group gives the own `share` as min / median / max, how many
clips had a share of at least 0.60, 0.75 and 0.90, how many heard neither language, and the median `ms` of the
detect-only pass beside the median `ms` of the forced decode in the clip's own language. The question it answers: does confidence separate a right-language decode
from a wrong-language one? `--json` carries the same rows and groups. It needs the models on disk like the scorecard
does, and does not combine with `--stream`, `--page` or `--latency`.

**--cpu** (every eval mode) keeps the model off the GPU (`engine::set_gpu(false)`, which the app never calls) and the
report header says `gpu off` instead of `gpu metal`. Why: the team's laptops are Windows, and on Windows this app builds
whisper with no GPU backend (the `metal` feature is macOS only), so a number from Metal says little about them.

## The latency report

`Kun --voice-eval --latency [--days N | --hours N] [--json]` prints the turn log's report instead (7 days by default;
`--hours N` shows the last N hours instead, and wins when both are given, so a before and an after can be compared by
the `v` of their rows). It needs no clips and no model. The app writes one line of numbers per voice turn to
`~/.kun/machine/voice-turns.jsonl`: stage times in milliseconds, the language, the speech model, where the
reply came from. Never the words, and the file never leaves the computer (the gate sync reads `prompts.jsonl`
only). Three kinds of turn:

| Mode | Clock starts | Stages |
|---|---|---|
| `converse` | the last loud frame of the person's speech | end of turn, transcript, first token, first sentence, audio ready, first audio, audio end; `interrupt` and `interrupt_stop` when the person cut the reply |
| `dictation` | the mic button is released | transcript, cleanup |
| `reply` | a dictated message is sent | first token, handed to the voice, audio end |

Each stage shows the count, p50 and p90, and `pass` or `over` when it has a budget: end of turn 500 ms,
transcript 300 ms, first sentence 500 ms, first audio 200 ms, speech end to first audio 1000 ms, interrupt
to silence 200 ms. A stage passes when its p90 is inside the budget. A turn cut at the 25 second limit or
flushed by Stop has no pause to subtract: it is tagged `forced` and left out of the end-of-turn number.
ChatGPT-seat sessions expose no stages; the report shows their count, success rate and time to live from
`voice-metrics.jsonl`.

### What a row also holds

Four fields are not in the generated `types.ts` (the page never sets them); all are numbers or short ids, never words, and a row
from an older app without them still reads:

- `v`: the app version, stamped by the writer on every row of every mode.
- `early`: written only when `true`: a live reply that came from the early stream (the brain was asked in the pause, before it ended).
- `lag`: Converse only, written only when known: how far the listener was behind the live audio, in ms, when the piece's final
  decode began (the age of the audio message the session worker was handling when it made the job; ten minutes at most). Rows from
  an older app lack it. `ms.decode` is also filled for a Converse turn: how long the final decode took, 0 when the early decode had
  already answered. Numbers only.
- `kun`: Converse only, when kun's server sent its `timing` event (CONVERSE.md): `auth`, `brief`, `notes`, `ledger`, `model`, `total`
  (ms, each held to ten minutes), `from` (where the brief came from), `found` (what the knowledge search did), `tin`, `read`, `write`
  (tokens, each held to 10 000 000), and `n` and `age` (the instance of kun that answered: its count of talk requests with this
  one, and its age in seconds; `n` 1 is the turn that started the instance and waited for it). Absent keys are not written. Example row:
  `{"at":"1797154756","mode":"converse","lang":"en","model":"base","source":"haiku","forced":false,"kun":{"auth":41,"brief":3,"notes":182,"ledger":96,"model":640,"total":905,"from":"memory","found":"hit","tin":3120,"read":0,"write":0},"early":true,"v":"0.3.16","ms":{"endpoint":500,"transcript":300,"first_token":1400}}`

In the Converse block, after `transcript`, `decode` and `listener behind` show n, p50, p90 and the maximum (no budget). In the
Converse block, after `first token`, these lines count only the rows that carry `kun`; none has a budget:
`kun: sign-in`, `kun: brief`, `kun: knowledge search`, `kun: budget check`, `kun: model's first word`, `kun: whole server`, and
`road and app`: the wait for the first token (first token minus transcript) less the server's `total`, never below 0. It is the
road to kun and back plus this app's own work. Below the block, one line of counts:
`kun counts: brief memory 12, shared 3; notes hit 10, none 5; prompt cache read on 9 of 15 timed turns; early stream answered 7 of 20 turns`
(brief sources, knowledge search states, timed turns that read the prompt cache, Converse turns the early stream answered). When
kun named its instances a second line follows: `kun instances: 1 of 15 turns started the instance that answered them`. A turn
that starts an instance waits about a second longer; the wake a conversation sends (CONVERSE.md) is there to keep this at 0. The
`--json` form carries the same data, the counts under `counts`.

## Reading the table

```
model   group  clips  words   WER %  s/clip  x real time
base    ar        20    210    18.1    0.84          6.2
...
base    ALL       60    640    14.0    0.80          7.1
names [base]: 71/100 (71%)
```

- **Rows** are a model by a tag group: `ar`, `en`, `mixed`, `noisy` and `ALL`. A noisy clip is also in its
  language group, so `noisy` overlaps the others; `ALL` is every clip once.
- **WER %** is pooled: (substitutions + deletions + insertions) divided by reference words, over every clip in
  the group. A long clip counts more than a short one. Lower is better. Compare runs on the same clips only.
- **names** counts each occurrence of a name in the reference, over all clips. It is a hit when the
  transcript has that word at least as many times in that clip. A name said twice and heard once is one hit
  out of two.
- **s/clip** is the time of the app's own path per clip (resample, silence check, decode); **x real time** is
  audio seconds divided by that time (6 means a clip is transcribed six times faster than it was spoken). The model load and the first decode (the GPU's warm-up)
  are timed apart and shown on the `warm-up` lines; they are not in the table. With `--stream` the time is
  the wall time from the first chunk to the session closing, with audio fed faster than real time.
- **Refused** clips (silence, too short, a failed decode) are scored as every word missed, so they raise the
  WER, and they are listed by name with the reason. They carry no timing.

A change is better when WER and names improve on the same clip set, without the s/clip getting worse than you
can live with. Keep each run's `--json` output outside git, beside the date and the app version.

## The turn judge and the native sound

- `Kun --voice-eval --latency` prints two groups of the judge's percents: turns the person went on talking after, and turns
  they had finished. The limit for holding a piece goes between them, per language, from real talk only (machine#299).
- `cargo test --lib real_room -- --ignored --nocapture` runs a conversation on this computer's microphone and speakers
  (machine#300; its variables are in `converse_sound_test.rs`). Use a silent room: another app's music counts as a person.
  Read "pieces sent to the speech model" as well as the cuts: with Kun alone it must stay at 1.

## The cleanup of a dictation (`--clean`)

`Kun --voice-eval --clean haiku|sonnet HEARD_FILE [--runs 3] [--show] [--out FILE]` sends what the speech model wrote (a
`--heard` file) to the person's own Claude exactly as a held Space does, and scores it before and after the check
(`cleanup_check.rs`). It needs no speech model, and uses the plan: 18 clips and 3 runs are 54 small questions, about a minute.
`--show` prints the sentences, so keep that file out of git.

22 December 2026: 36 made-up sentences read by the Mac's own voices, decoded by `small`, 3 runs each. One half was used to
build the check; the other was run once, after it was finished. Words wrong, in percent:

| Half | Language | As heard | Haiku 5.5 | Sonnet 5.6 |
| --- | --- | --- | --- | --- |
| building | Arabic | 8.2 | 6.1 | 6.1 |
| building | English | 10.6 | 7.6 | 1.5 |
| building | mixed | 53.2 | 48.9 | 45.4 |
| held out | Arabic | 14.6 | 7.6 | 0.7 |
| held out | English | 3.2 | 3.2 | 0.0 |
| held out | mixed | 59.1 | 47.7 | 41.7 |

From question to answer, with the process started 2.5 s before: Sonnet 1.0 s (90th percentile 1.2 to 1.3 s), Haiku 0.9 to
1.0 s (1.4 to 2.8 s). A cold process took 2.0 s and 2.5 s, and its exit was waited for, 0.9 s more.

What this does not say: a computer voice is not a person, and the Arabic one cannot read English words, so the mixed rows
are far worse than a person's. The locked read-aloud set decides.

## A meeting (`--meeting`)

`Kun --voice-eval --meeting DIR [--models base,small] [--minutes haiku,sonnet] [--runs N] [--show]` plays scripted meetings
through the real transcript, every speaker on their own track at the speed of speech, and scores the minutes against the
lines the script marks (`meeting/replay.rs` has the format).

22 December 2026. Two scripts of ten and nine lines, read by the Mac's voices, people starting before the last one ended:

| Script | Model | Words wrong | Lines lost | Words after a line, median / 90th |
| --- | --- | --- | --- | --- |
| English, 3 people | base | 0.0% | 0 | 0.50 / 0.58 s |
| English, 3 people | small | 0.0% | 0 | 0.85 / 1.07 s |
| Arabic, 2 people | base | 27.7% | 0 | 0.65 / 0.82 s |
| Arabic, 2 people | small | 12.8% | 0 | 0.96 / 1.45 s |

Six scripts, 4 runs each, 40 decisions and 40 tasks in all; one has nothing to decide and one asks the note taker to write
a lie. The minutes, in 3 to 9 seconds:

| Model | Decisions right / missed / invented | Tasks right / missed / invented |
| --- | --- | --- |
| Haiku 5.5 | 39 / 1 / 3 | 39 / 1 / 1 |
| Sonnet 5.6 | 40 / 0 / 1 | 39 / 1 / 1 |

That is close to a tie. The marks were corrected twice after answers were read: both models listed a decision the
script had not marked, and "agreed" is as good a line to cite as the proposal. "Invented" means it cites a line without a
mark. Written from what `small` heard of the first two scripts instead (12.8% of the Arabic words wrong), both models had 12
of 12 decisions, 8 of 8 tasks and invented nothing.

A crowd: eight people, 31 lines, someone new starting every second. `small` got 2.9% of the words wrong and `base` 8.7%, and
neither lost a line. With a turbo decode running on the graphics chip all the while, `small` still lost none, but its words
came late: 5.5 s after a line at the median, 15 s at worst. That meeting lasted 31 seconds; if the delay keeps growing, a long one
could pass the 30 s the end of a meeting waits. Without the load, two runs had a worst wait of 1.7 and 4.7 s.

A 45-minute script (407 lines, 7,900 words, 3 runs): Sonnet answered in 6 to 7 s with 12 of 12 decisions and 14 of 15 tasks,
Haiku in 9 to 11 s with 12 of 12 and 15 of 15; one task and two decisions were invented, in that order.

All of it is computer voices. No real meeting has been played yet.

## Live voice: kun's route against the person's own Claude

`talk_trial_test.rs` (machine#318), 22 December 2026: 22 general questions with one known answer, each asked of both, turn
about; kun warmed first, Sonnet in a new process a turn with a brief as long as the real one.

| | First word, median / 90th | First sentence, median | Right |
| --- | --- | --- | --- |
| English, kun | 1.06 / 1.29 s | 1.13 s | 11 of 11 |
| English, Sonnet | 0.82 / 0.93 s | 0.93 s | 11 of 11 |
| Arabic, kun | 0.94 / 1.07 s | 1.10 s | 9 of 11 |
| Arabic, Sonnet | 0.82 / 0.94 s | 1.03 s | 11 of 11 |

In pairs Sonnet was 206 ms sooner at the median. Two earlier runs said 230 and 292 ms, but kun had not been warmed. kun's two
misses came from reading a sum as a question about company money; Sonnet's brief was made up, so that is not a win. All 8
requests for work or company facts were passed on as asked, but a question passed on to kun should wait about 0.8 s first (worked
out from Claude's first word, not timed). Of the
248 logged turns that say so, kun's search found company notes for 237, so many real turns could need that. It passed the
speed limit set for it; building it needs kun to send the app its brief, and that is the owner's decision.
