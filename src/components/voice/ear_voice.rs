//! A voice as numbers, and where a piece of speech was heard (`ear_learn.rs`).

use serde::{Deserialize, Serialize};

/// The longest voice (numbers) a file may hold.
const MAX_DIM: usize = 4096;

/// Where a piece was heard.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    /// Held-key dictation: the person at the keyboard.
    Dictation,
    /// A live conversation: anyone the microphone hears.
    Live,
}

impl Source {
    /// The word the score log keeps.
    #[must_use]
    pub const fn code(self) -> &'static str {
        match self {
            Self::Dictation => "dictation",
            Self::Live => "live",
        }
    }
}

/// A voice at length one: the cosine of two is their dot product.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(try_from = "Vec<f32>", into = "Vec<f32>")]
pub struct Voice(Vec<f32>);

impl TryFrom<Vec<f32>> for Voice {
    type Error = &'static str;

    fn try_from(raw: Vec<f32>) -> Result<Self, Self::Error> {
        Self::from_slice(&raw).ok_or("not a voice")
    }
}

impl From<Voice> for Vec<f32> {
    fn from(v: Voice) -> Self {
        v.0
    }
}

impl Voice {
    /// `raw` scaled to length one; `None` when it is empty, too long, not finite or all zero.
    #[must_use]
    pub fn from_slice(raw: &[f32]) -> Option<Self> {
        if raw.is_empty() || raw.len() > MAX_DIM || raw.iter().any(|v| !v.is_finite()) {
            return None;
        }
        let len = raw.iter().map(|v| v * v).sum::<f32>().sqrt();
        // A voice that is already at length one is kept as it is, so saving and loading it does not change a digit.
        let unit = (len - 1.0).abs() < 1e-6;
        (len.is_finite() && len > 1e-6).then(|| Self(if unit { raw.to_vec() } else { raw.iter().map(|v| v / len).collect() }))
    }

    /// How alike two voices are: about 0 for two people, towards 1 for one. Voices of different lengths are not alike.
    #[must_use]
    pub fn like(&self, other: &Self) -> f32 {
        if self.0.len() != other.0.len() {
            return 0.0;
        }
        self.0.iter().zip(&other.0).map(|(a, b)| a * b).sum()
    }

    #[must_use]
    pub fn len(&self) -> usize {
        self.0.len()
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    /// The normalised mean of voices of one length.
    pub(super) fn mean<'a>(voices: impl Iterator<Item = &'a Self>) -> Option<Self> {
        let mut sum: Vec<f32> = Vec::new();
        for v in voices {
            if sum.is_empty() {
                sum = vec![0.0; v.0.len()];
            }
            if sum.len() != v.0.len() {
                return None;
            }
            sum.iter_mut().zip(&v.0).for_each(|(s, x)| *s += x);
        }
        Self::from_slice(&sum)
    }
}
