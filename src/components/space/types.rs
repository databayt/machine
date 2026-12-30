use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Whose space it is. It changes the words of the brief, nothing else.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "space/types.ts")]
pub enum SpaceKind {
    #[default]
    Person,
    Company,
}

/// One area of the person's work: what a department is to databayt.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(default)]
#[ts(export, export_to = "space/types.ts")]
pub struct Area {
    /// `my-<n>`, given by [`Space::validated`]. The prefix keeps an area's working folder apart from the app's own folders.
    pub id: String,
    pub name: String,
    /// What Kun should know and do in this area.
    pub about: String,
    /// Requests offered on the empty chat, in the person's words.
    pub starters: Vec<String>,
}

/// `space.json`: what the person wrote.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(default)]
#[ts(export, export_to = "space/types.ts")]
pub struct Space {
    /// Off keeps the words and gives the app back to databayt.
    pub on: bool,
    pub kind: SpaceKind,
    pub name: String,
    pub about: String,
    /// How Kun should work for them.
    pub rules: String,
    /// The one folder of files Kun may read and write, under the home folder. Empty: none.
    pub folder: String,
    pub areas: Vec<Area>,
    /// databayt's department to go back to when the space is switched off. Kept by [`super::store`], never taken from the page.
    #[ts(skip)]
    pub before: String,
}

#[derive(Debug, thiserror::Error)]
pub enum SpaceError {
    /// A stable code the page maps to words.
    #[error("{0}")]
    Invalid(&'static str),
    #[error("damaged")]
    Damaged,
    #[error("could not save it: {0}")]
    Io(String),
}

impl From<std::io::Error> for SpaceError {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e.to_string())
    }
}

impl Serialize for SpaceError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
