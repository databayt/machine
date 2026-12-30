//! The checks on what the page sends: lengths, at least one area, and a folder that is really the person's.

use std::path::Path;

use super::types::{Area, Space, SpaceError};

pub(super) const MAX_NAME: usize = 80;
const MAX_TEXT: usize = 4000;
const MAX_AREAS: usize = 8;
const MAX_STARTERS: usize = 6;
const MAX_STARTER: usize = 400;
/// What every area's id starts with.
pub(super) const PREFIX: &str = "my-";

/// Trimmed, at most `max` characters, and no control character but a line break or a tab.
fn text(raw: &str, max: usize) -> Result<String, SpaceError> {
    let t = raw.trim().replace("\r\n", "\n");
    if t.chars().count() > max {
        return Err(SpaceError::Invalid("too_long"));
    }
    if t.chars().any(|c| c.is_control() && c != '\n' && c != '\t') {
        return Err(SpaceError::Invalid("bad_text"));
    }
    Ok(t)
}

/// [`text`] on one line.
fn line(raw: &str, max: usize) -> Result<String, SpaceError> {
    text(&raw.split_whitespace().collect::<Vec<_>>().join(" "), max)
}

fn id_number(id: &str) -> Option<u32> {
    id.strip_prefix(PREFIX)?.parse().ok()
}

/// The folder as given, when it is a real one strictly under `home`; empty stays empty.
fn folder(raw: &str, home: &Path) -> Result<String, SpaceError> {
    let raw = raw.trim();
    if raw.is_empty() {
        return Ok(String::new());
    }
    let bad = || SpaceError::Invalid("bad_folder");
    let path = Path::new(raw);
    let (real, home) = (path.canonicalize().map_err(|_| bad())?, home.canonicalize().map_err(|_| bad())?);
    if !path.is_absolute() || !real.is_dir() || real == home || !real.starts_with(&home) {
        return Err(bad());
    }
    Ok(raw.to_owned())
}

impl Space {
    /// Cleans every field and gives each new area its id. Areas and starters with no words are dropped.
    ///
    /// # Errors
    /// [`SpaceError::Invalid`] with a code: `no_name`, `no_area`, `too_many`, `too_long`, `bad_text`, `bad_folder`. A space that
    /// is off needs no name, area or folder.
    pub fn validated(self, home: &Path) -> Result<Self, SpaceError> {
        let mut areas: Vec<Area> = Vec::new();
        let mut next = self.areas.iter().filter_map(|a| id_number(&a.id)).max().unwrap_or(0);
        for a in self.areas {
            let name = line(&a.name, MAX_NAME)?;
            if name.is_empty() {
                continue;
            }
            let starters = a.starters.iter().map(|s| line(s, MAX_STARTER)).collect::<Result<Vec<_>, _>>()?;
            // An id is kept (the area's chats are filed under it) unless it is not one of ours or is taken twice.
            let id = match id_number(&a.id) {
                Some(n) if !areas.iter().any(|x| id_number(&x.id) == Some(n)) => format!("{PREFIX}{n}"),
                _ => {
                    next = next.saturating_add(1);
                    format!("{PREFIX}{next}")
                }
            };
            let starters: Vec<String> = starters.into_iter().filter(|s| !s.is_empty()).collect();
            if starters.len() > MAX_STARTERS {
                return Err(SpaceError::Invalid("too_many"));
            }
            areas.push(Area { id, name, about: text(&a.about, MAX_TEXT)?, starters });
        }
        if areas.len() > MAX_AREAS {
            return Err(SpaceError::Invalid("too_many"));
        }
        let out = Self {
            name: line(&self.name, MAX_NAME)?,
            about: text(&self.about, MAX_TEXT)?,
            rules: text(&self.rules, MAX_TEXT)?,
            folder: if self.on { folder(&self.folder, home)? } else { self.folder.trim().to_owned() },
            areas,
            ..self
        };
        if out.on && out.name.is_empty() {
            return Err(SpaceError::Invalid("no_name"));
        }
        if out.on && out.areas.is_empty() {
            return Err(SpaceError::Invalid("no_area"));
        }
        Ok(out)
    }
}
