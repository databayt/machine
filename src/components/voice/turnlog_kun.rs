//! What kun's server said about one turn (the `timing` event of `POST /api/machine/talk`, see CONVERSE.md), as the turn
//! log keeps it: milliseconds, token counts and two fixed codes. Never a word that was said.

use serde::{Deserialize, Serialize};

use super::{MAX_MS, short_id};

/// For `skip_serializing_if`: a flag is written only when set.
#[allow(clippy::trivially_copy_pass_by_ref)]
pub(super) fn is_false(b: &bool) -> bool {
    !*b
}

/// The most tokens one count may hold: a larger value is a bug.
const MAX_TOKENS: u32 = 10_000_000;
/// The most an instance's request count or age in seconds may hold (about four months of seconds).
const MAX_COUNT: u32 = 10_000_000;

/// Every field is absent when the server did not say it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct KunTiming {
    /// The route's sign-in check.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub auth: Option<u32>,
    /// The company brief.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub brief: Option<u32>,
    /// The knowledge search.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<u32>,
    /// The two budget reserves.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ledger: Option<u32>,
    /// From calling the model to its first word.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<u32>,
    /// From the request reaching the route to the first event.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total: Option<u32>,
    /// Where the brief came from (`memory`, `shared`, ...).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    /// What the knowledge search did (`hit`, `none`, `late`, `off`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub found: Option<String>,
    /// Input tokens, not cached.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tin: Option<u32>,
    /// Input tokens read from the prompt cache.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub read: Option<u32>,
    /// Input tokens written to the prompt cache.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub write: Option<u32>,
    /// How many talk requests the instance that answered had seen, this one included: 1 is the turn that started it,
    /// and waited for it (kun#469).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub n: Option<u32>,
    /// That instance's age in seconds when the turn arrived.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub age: Option<u32>,
}

impl KunTiming {
    /// Whether the server said anything at all.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }

    /// Every ms held to ten minutes, every token count to ten million, every code a short id or gone.
    #[must_use]
    pub fn cleaned(self) -> Self {
        let ms = |v: Option<u32>| v.map(|x| x.min(MAX_MS));
        let tokens = |v: Option<u32>| v.map(|x| x.min(MAX_TOKENS));
        let count = |v: Option<u32>| v.map(|x| x.min(MAX_COUNT));
        Self {
            auth: ms(self.auth),
            brief: ms(self.brief),
            notes: ms(self.notes),
            ledger: ms(self.ledger),
            model: ms(self.model),
            total: ms(self.total),
            from: short_id(self.from),
            found: short_id(self.found),
            tin: tokens(self.tin),
            read: tokens(self.read),
            write: tokens(self.write),
            n: count(self.n),
            age: count(self.age),
        }
    }
}
