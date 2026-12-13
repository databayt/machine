//! Cuts a reply that arrives in small deltas into sentences to voice. The ends are those of `speech.ts`'s
//! `firstSentences`: `. ! ? ؟ ۔ …` (a run of them) followed by a space. A sentence that is still open at 120 characters
//! is cut at its last comma, so the first audio comes early.

/// A clause is cut once the open text reaches this many characters.
pub const CLAUSE_AT: usize = 120;

const ENDS: [char; 6] = ['.', '!', '?', '؟', '۔', '…'];
const COMMAS: [char; 2] = [',', '،'];

#[derive(Debug, Default)]
pub struct Splitter {
    buf: String,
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
        if chars.len() < CLAUSE_AT {
            return None;
        }
        // The last comma that is a clause end: a space follows or the text ends there ("1,000" is not one).
        (0..chars.len()).rev().filter(|&k| COMMAS.contains(&chars[k].1)).find_map(|k| match chars.get(k + 1) {
            Some((at, c)) if c.is_whitespace() => Some(*at),
            Some(_) => None,
            None => Some(self.buf.len()),
        })
    }
}
