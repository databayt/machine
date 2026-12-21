use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::{fold::Folded, read::{Categories, Category}};

/// One chosen value for a slot (`insert` puts these words in the text, so they must still be there to count).
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Pick {
    #[serde(default)]
    pub slot: String,
    #[serde(default)]
    pub value: String,
}

/// A label in both languages.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Label {
    pub en: String,
    pub ar: String,
}

/// One value a slot may take, with its Arabic label when the formula has one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Choice {
    pub en: String,
    pub ar: Option<String>,
}

/// What kind of answer a slot takes, which decides where its options come from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// `where`, `target`, `repo`: a repository, or a page of the one in play.
    Place,
    /// `page`: a route of the repository in play.
    Page,
    /// `school`: an open company of the sales pipeline.
    School,
    /// A list the formula gives (`choice`).
    Choice,
    /// A list the category gives (`options`).
    List,
    /// Free text: nothing to offer.
    Text,
}

impl Kind {
    /// The name the page reads.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Place => "place",
            Self::Page => "page",
            Self::School => "school",
            Self::Choice => "choice",
            Self::List => "list",
            Self::Text => "text",
        }
    }
}

/// One detail a request may carry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Slot {
    pub id: String,
    pub required: bool,
    pub label: Label,
    pub choices: Vec<Choice>,
    /// The value the station takes when nothing is set (`default`), and the one for a repository (`default_by_repo`).
    pub default: Option<String>,
    pub default_by_repo: BTreeMap<String, String>,
    /// The app fills it from its own context (`context`): never asked.
    pub context: bool,
    /// What it counts ("the number of students": `students`): the figure beside that word in the text answers it.
    pub counts: Option<String>,
}

/// What to ask next, as the page reads it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Next {
    pub id: String,
    pub label: Label,
    pub required: bool,
    pub kind: &'static str,
}

/// The state of a request's slots.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Outcome {
    pub next: Option<Next>,
    /// The ids of the slots that are filled.
    pub filled: Vec<String>,
    /// No required slot is open.
    pub ready: bool,
}

/// The text as it was typed and as it was corrected: a word in either counts as said.
#[derive(Debug, Clone, Copy)]
pub struct Seen<'a> {
    /// The words as typed, unfolded: a figure is read here, since folding splits "1,200".
    pub text: &'a str,
    pub raw: &'a Folded,
    pub corrected: &'a Folded,
}

impl Seen<'_> {
    /// Whether the words are in the text. No words (a value that folds to nothing) are never found.
    #[must_use]
    pub fn has(&self, words: &[String]) -> bool {
        !words.is_empty() && (self.corrected.has(words) || self.raw.has(words))
    }
}

/// The kind of a slot: its own list, else what its name says, else a list some category gives for it.
#[must_use]
pub fn kind_of(id: &str, slot: Option<&Slot>, cats: &Categories) -> Kind {
    if slot.is_some_and(|s| !s.choices.is_empty()) {
        return Kind::Choice;
    }
    match id {
        "where" | "target" | "repo" => Kind::Place,
        "page" => Kind::Page,
        "school" => Kind::School,
        _ if options_of(id, None, cats).is_some() => Kind::List,
        _ => Kind::Text,
    }
}

/// The ready-made values a category lists for a requirement, English and Arabic. The matched category is read first.
#[must_use]
pub fn options_of<'a>(id: &str, prefer: Option<&'a Category>, cats: &'a Categories) -> Option<&'a (Vec<String>, Vec<String>)> {
    prefer
        .into_iter()
        .chain(&cats.categories)
        .flat_map(|c| &c.requires)
        .find(|r| r.id == id && r.options.as_ref().is_some_and(|o| !o.0.is_empty()))
        .and_then(|r| r.options.as_ref())
}
