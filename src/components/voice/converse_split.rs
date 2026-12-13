//! Cuts a reply that arrives in small deltas into sentences to voice. The ends are those of `speech.ts`'s
//! `firstSentences`: `. ! ? ؟ ۔ …` (a run of them) followed by a space. The first piece of a reply is also cut at its
//! first comma (one that leaves at least 20 characters) once the open text passes 40 characters, so the first sound comes early. Later, a sentence that is still
//! open at 120 characters is cut at its last comma.

/// A clause is cut once the open text reaches this many characters.
pub const CLAUSE_AT: usize = 120;

/// The first piece of a reply may be cut at its first comma once the open text is longer than this.
pub const FIRST_AT: usize = 40;
/// ...and only at a comma that leaves a first piece of at least this many characters ("Well," is not a piece).
pub const FIRST_MIN: usize = 20;

const ENDS: [char; 6] = ['.', '!', '?', '؟', '۔', '…'];
const COMMAS: [char; 2] = [',', '،'];

#[derive(Debug)]
pub struct Splitter {
    buf: String,
    /// No piece has been cut yet: the first comma rule still applies.
    first: bool,
}

impl Default for Splitter {
    fn default() -> Self {
        Self { buf: String::new(), first: true }
    }
}

impl Splitter {
    /// Adds text; returns the sentences it completed.
    pub fn push(&mut self, delta: &str) -> Vec<String> {
        self.buf.push_str(delta);
        let mut out = Vec::new();
        while let Some(at) = self.cut() {
            let rest = self.buf.split_off(at);
            let said = std::mem::replace(&mut self.buf, rest.trim_start().to_owned());
            if !said.trim().is_empty() {
                out.push(said.trim().to_owned());
                self.first = false;
            }
        }
        out
    }

    /// The text still open when the reply ends.
    pub fn finish(&mut self) -> Option<String> {
        let rest = std::mem::take(&mut self.buf);
        let rest = rest.trim();
        (!rest.is_empty()).then(|| rest.to_owned())
    }

    /// Where the next sentence or clause ends, as a byte index.
    fn cut(&self) -> Option<usize> {
        let chars: Vec<(usize, char)> = self.buf.char_indices().collect();
        let end = Self::sentence_end(&chars);
        if self.first && chars.len() > FIRST_AT {
            // The first piece: the first comma that is a clause end, unless a sentence ends sooner.
            let comma = (FIRST_MIN - 1..chars.len()).filter(|&k| COMMAS.contains(&chars[k].1)).find_map(|k| self.clause_end(&chars, k));
            if let Some(c) = comma {
                return Some(end.map_or(c, |e| e.min(c)));
            }
        }
        if end.is_some() || chars.len() < CLAUSE_AT {
            return end;
        }
        // The last comma that is a clause end: a space follows or the text ends there ("1,000" is not one).
        (0..chars.len()).rev().filter(|&k| COMMAS.contains(&chars[k].1)).find_map(|k| self.clause_end(&chars, k))
    }

    /// The end of the first sentence in the buffer, if one is complete.
    fn sentence_end(chars: &[(usize, char)]) -> Option<usize> {
        let mut i = 0;
        while i < chars.len() {
            if ENDS.contains(&chars[i].1) {
                let mut j = i;
                while j + 1 < chars.len() && ENDS.contains(&chars[j + 1].1) {
                    j += 1;
                }
                // The end must be followed by a space; at the end of the buffer the next delta decides.
                match chars.get(j + 1) {
                    Some((at, c)) if c.is_whitespace() => return Some(*at),
                    _ => i = j,
                }
            }
            i += 1;
        }
        None
    }

    /// Where a clause ends when the comma at char `k` is one: a space follows or the text ends there.
    fn clause_end(&self, chars: &[(usize, char)], k: usize) -> Option<usize> {
        match chars.get(k + 1) {
            Some((at, c)) if c.is_whitespace() => Some(*at),
            Some(_) => None,
            None => Some(self.buf.len()),
        }
    }
}

#[cfg(test)]
#[path = "converse_split_test.rs"]
mod tests;
