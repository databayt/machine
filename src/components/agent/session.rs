//! The transcript on disk: append-only JSONL, one record per line, resumable by id.
//! `{"t":"msg","m":<Message>}` appends a message; `{"t":"compact","m":[…]}` replaces everything so far.

use std::{
    fmt::Write as _,
    fs::{self, OpenOptions},
    io::{self, Write as _},
    path::{Path, PathBuf},
};

use serde_json::{Value, json};

use super::model::Message;

pub struct Session {
    path: PathBuf,
}

/// Ids become file names, so they are plain words.
#[must_use]
pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// `~/.kun/machine/agent/sessions`.
///
/// # Errors
/// When the home folder is unknown.
pub fn default_dir() -> io::Result<PathBuf> {
    crate::settings::machine_dir().map(|d| d.join("agent").join("sessions")).map_err(|e| io::Error::other(e.to_string()))
}

#[must_use]
pub fn new_id() -> String {
    let mut b = [0u8; 4];
    let _ = getrandom::fill(&mut b);
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let hex = b.iter().fold(String::new(), |mut s, x| {
        let _ = write!(s, "{x:02x}");
        s
    });
    format!("{secs:x}-{hex}")
}

impl Session {
    /// Opens (creating the folder) the session `id` under `dir`.
    ///
    /// # Errors
    /// On a bad id or a filesystem failure.
    pub fn open(dir: &Path, id: &str) -> io::Result<Self> {
        if !valid_id(id) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "a session id is letters, digits, - and _"));
        }
        fs::create_dir_all(dir)?;
        Ok(Self { path: dir.join(format!("{id}.jsonl")) })
    }

    fn write(&self, record: &Value) -> io::Result<()> {
        let mut f = OpenOptions::new().create(true).append(true).open(&self.path)?;
        writeln!(f, "{record}")
    }

    /// # Errors
    /// On a filesystem failure.
    pub fn append(&self, m: &Message) -> io::Result<()> {
        self.write(&json!({"t": "msg", "m": m}))
    }

    /// # Errors
    /// On a filesystem failure.
    pub fn compacted(&self, all: &[Message]) -> io::Result<()> {
        self.write(&json!({"t": "compact", "m": all}))
    }

    /// The transcript so far. A last line cut short by a crash is ignored.
    ///
    /// # Errors
    /// When the file exists but cannot be read.
    pub fn load(&self) -> io::Result<Vec<Message>> {
        let text = match fs::read_to_string(&self.path) {
            Ok(t) => t,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => return Err(e),
        };
        let mut out: Vec<Message> = Vec::new();
        for line in text.lines() {
            let Ok(v) = serde_json::from_str::<Value>(line) else { continue };
            match v.get("t").and_then(Value::as_str) {
                Some("msg") => {
                    if let Some(m) = v.get("m").and_then(|m| serde_json::from_value(m.clone()).ok()) {
                        out.push(m);
                    }
                }
                Some("compact") => {
                    if let Some(all) = v.get("m").and_then(|m| serde_json::from_value(m.clone()).ok()) {
                        out = all;
                    }
                }
                _ => {}
            }
        }
        Ok(out)
    }
}
