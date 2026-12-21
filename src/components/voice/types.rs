use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, thiserror::Error)]
pub enum VoiceError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("التسجيل قصير جدًا · the recording is too short")]
    TooShort,
    #[error("لم نسمع صوتًا · no speech was heard")]
    Silence,
    #[error(
        "الصوت غير مفعّل في هذا الإصدار · voice is not built into this version (build with the `voice` feature)"
    )]
    NotBuilt,
    #[error("نموذج الصوت غير محمّل بعد · the speech model is not downloaded yet")]
    NoModel,
    #[error("model: {0}")]
    Model(String),
    #[error("download: {0}")]
    Download(String),
    #[error("whisper: {0}")]
    Whisper(String),
    #[error("speech: {0}")]
    Speak(String),
    #[error("تنزيل النموذج جارٍ بالفعل · the model is already downloading")]
    Busy,
    #[error("المسودة الحية مشغولة · a live draft is already running")]
    PartialBusy,
    #[error("المحادثة الصوتية متوقفة في قسم بياناته خاصة · live voice is off in a department that works on private data")]
    PrivateLive,
    #[error("تعذّر التحقق من خصوصية القسم، فالمحادثة الصوتية متوقفة · the department's privacy could not be checked, so live voice stays off")]
    ClassUnknown,
}

impl Serialize for VoiceError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// One sentence of the read-aloud set (`read_aloud.rs`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub(super) struct ReadLine {
    pub id: String,
    pub text: String,
    /// Written right to left.
    pub arabic: bool,
    pub recorded: bool,
}

/// The read-aloud set as the screen draws it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub(super) struct ReadSet {
    pub lines: Vec<ReadLine>,
    /// Closed for good: nothing records or changes any more.
    pub locked: bool,
    /// Where the clips are on this computer.
    pub folder: String,
}

/// What the UI needs to decide which controls to show.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub struct VoiceStatus {
    /// Whisper is compiled in.
    pub built: bool,
    /// The default model (`base`) is downloaded.
    pub model_ready: bool,
    pub model_mb: u32,
    /// Every selectable model and whether it is on disk.
    pub models: Vec<ModelStatus>,
    pub models_dir: String,
    /// The OS can speak replies.
    pub tts: bool,
    /// The Arabic voice that will be used, when the OS reports one.
    pub arabic_voice: Option<String>,
}

/// One selectable speech model.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub struct ModelStatus {
    /// `base`, `small` or `turbo`.
    pub id: String,
    pub mb: u32,
    pub ready: bool,
    pub default: bool,
}

/// One transcription.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub struct Transcript {
    pub text: String,
    /// ISO code whisper settled on (`ar`, `en`, ...).
    pub language: String,
    pub millis: u32,
    /// Decoded in the pause before the key was released (`early.rs`).
    pub early: bool,
}

/// What a streaming dictation session tells the page, each tagged with the session id. Events of a
/// session that is no longer the current one are dropped before they are sent.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case")]
#[ts(export, export_to = "voice/types.ts")]
pub enum SessionEvent {
    /// Grey live text for the piece being spoken (replaced by the next interim).
    Interim { session: u32, text: String },
    /// A finished piece; never changes afterwards.
    Final { session: u32, seq: u32, text: String },
    /// A pause ended the piece just sent.
    Endpoint { session: u32 },
    /// Input level (RMS), about 20 times a second.
    Level { session: u32, rms: f32 },
    /// Two seconds of a dead signal: the microphone gives no sound.
    SilentInput { session: u32 },
    Error { session: u32, msg: String },
    /// After `stop`: the last piece is out and nothing more will come.
    Closed { session: u32 },
}

/// One earlier turn of a conversation, as the brain is given it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub struct ChatTurn {
    /// `user` or `assistant`.
    pub role: String,
    pub text: String,
}

/// Who wrote a spoken reply.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "voice/types.ts")]
pub enum ReplySource {
    /// kun's `/api/machine/talk` (Haiku).
    Haiku,
    /// The 2B on this computer.
    Local,
    /// Nobody could answer.
    None,
}

impl ReplySource {
    /// The code the turn log keeps.
    #[must_use]
    pub const fn code(self) -> &'static str {
        match self {
            Self::Haiku => "haiku",
            Self::Local => "local",
            Self::None => "none",
        }
    }
}

/// What the app has learned of the owner's voice (`ear_who.rs`): the switch, whether a voice is known, how many
/// pieces of the voice that dictated there are of the `needed`, and how many dictation pieces are still missing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub struct VoiceIdStatus {
    pub on: bool,
    pub learned: bool,
    pub pieces: u32,
    pub needed: u32,
    pub dictate: u32,
}

/// What a live conversation (`converse.rs`) tells the page, each tagged with the session id. Contract: `CONVERSE.md`.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case")]
#[ts(export, export_to = "voice/types.ts")]
pub enum ConverseEvent {
    /// Microphone level (RMS), about 20 times a second.
    Level { session: u32, rms: f32 },
    /// Grey live words of the user's current piece.
    Interim { session: u32, text: String },
    /// The user's turn ended; the brain starts. `replaces` is an earlier turn whose words this one continues (a pause split
    /// a sentence): the page drops that turn's lines and shows this one in their place.
    UserFinal { session: u32, turn: u32, text: String, lang: String, replaces: Option<u32> },
    /// Waiting for the brain's first words.
    Thinking { session: u32, turn: u32 },
    /// Reply text as it arrives (append).
    ReplyDelta { session: u32, turn: u32, text: String },
    /// One spoken sentence: base64 of little-endian i16 mono PCM. Play in `seq` order.
    ReplyAudio { session: u32, turn: u32, seq: u32, sample_rate: u32, pcm: String },
    /// Kun's voice on the computer's own speaker, about 20 times a second while it is audible and once when it stops
    /// (machine#300). Only when Rust has the sound: then `reply_audio` carries no samples.
    Output { session: u32, playing: bool, level: f32 },
    /// No more deltas or audio for this turn.
    ReplyDone { session: u32, turn: u32, source: ReplySource },
    /// The reply of `turn` was cut off (the user spoke over it, a new turn began, or an interrupt): stop playback now
    /// and drop its queued audio. `heard` is what was heard of a reply cut short (empty: none of it); null leaves it whole.
    BargeIn { session: u32, turn: u32, heard: Option<String> },
    /// The brain asked for real work: the page sends `text` to the chat for `dept`.
    HandedOff { session: u32, turn: u32, dept: String, text: String },
    /// Two seconds of a dead microphone.
    SilentInput { session: u32 },
    /// A hint for the person, shown with the status (a better voice can be installed). Not an error; once per start.
    Notice { session: u32, text: String },
    /// Shown once; the session goes on.
    Error { session: u32, msg: String },
    /// After `stop`: nothing more will come.
    Closed { session: u32 },
}
