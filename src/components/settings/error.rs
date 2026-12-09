//! What a failed load, save or check says.

use std::io;

use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum SettingsError {
    #[error("name must be at most 80 characters, without control characters")]
    BadPerson,
    #[error("department name is invalid")]
    BadDepartment,
    #[error("this machine is not authorized for that department")]
    Unauthorized,
    #[error("repository name is invalid")]
    BadRepo,
    #[error("login must be lowercase letters, digits and -")]
    BadLogin,
    #[error("sharing: pick known job kinds and 1 to 1440 idle minutes")]
    BadShare,
    #[error("could not find the home folder")]
    NoHome,
    #[error("settings.json is damaged ({0}); fix or delete it")]
    Corrupt(String),
    #[error("{0}")]
    Io(#[from] io::Error),
}

impl Serialize for SettingsError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
