//! The planner's language: one short command a line, each run the moment its line ends. The idea and most of the verbs
//! are freefall's (MIT, see `machine/licenses/freefall`). A line that is not exactly a command is refused, never
//! guessed, and a line that was cut off never runs.

/// The most commands one turn may run before the screen is looked at again.
pub(super) const LINES_MAX: usize = 6;
const LINE_MAX: usize = 4_000;
const TEXT_MAX: usize = 2_000;
const NAME_MAX: usize = 200;
const WAIT_MAX: u32 = 10_000;
const SCROLL_MAX: u8 = 50;

/// Where a press or a text goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Spot {
    /// A number of the list.
    Item(u32),
    /// A pixel of the picture.
    At(u32, u32),
    /// What has the keyboard focus.
    Focus,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Line {
    Open(String),
    Click { spot: Spot, button: &'static str, count: u8 },
    Type { spot: Spot, text: String },
    Press(String),
    Menu(Vec<String>),
    Scroll { direction: &'static str, amount: u8, spot: Spot },
    Wait(u32),
    /// Ask for a fresh look, with a picture.
    Look,
    /// Show only the items with this in their name.
    Find(String),
    Say(String),
    Done(String),
    /// The task cannot be finished, and why.
    Fail(String),
}

/// Reads words and quoted strings off a line.
struct Reader<'a>(&'a str);

impl Reader<'_> {
    fn word(&mut self) -> Option<String> {
        let s = self.0.trim_start();
        if s.is_empty() || s.starts_with('"') {
            return None;
        }
        let end = s.find(char::is_whitespace).unwrap_or(s.len());
        let w = s[..end].to_owned();
        self.0 = &s[end..];
        Some(w)
    }

    /// A string in double quotes, with `\"`, `\\`, `\n` and `\t`. `None` when it does not start here or never ends.
    fn quoted(&mut self) -> Option<String> {
        let s = self.0.trim_start().strip_prefix('"')?;
        let mut out = String::new();
        let mut chars = s.char_indices();
        while let Some((i, c)) = chars.next() {
            match c {
                '"' => {
                    self.0 = &s[i + 1..];
                    return Some(out);
                }
                '\\' => out.push(match chars.next()?.1 {
                    'n' => '\n',
                    't' => '\t',
                    c @ ('"' | '\\') => c,
                    _ => return None,
                }),
                c => out.push(c),
            }
        }
        None
    }

    fn end(&self) -> bool {
        self.0.trim().is_empty()
    }
}

fn spot(word: &str) -> Option<Spot> {
    if let Some(n) = word.strip_prefix('#') {
        return n.parse().ok().map(Spot::Item);
    }
    let (x, y) = word.split_once(',')?;
    Some(Spot::At(x.parse().ok()?, y.parse().ok()?))
}

fn short(text: String, max: usize) -> Option<String> {
    (!text.trim().is_empty() && text.chars().count() <= max).then_some(text)
}

fn command(text: &str) -> Option<Line> {
    let mut r = Reader(text);
    let line = match r.word()?.as_str() {
        "open" => Line::Open(short(r.quoted()?, NAME_MAX)?),
        "click" => {
            let at = spot(&r.word()?)?;
            let (button, count) = match r.word().as_deref() {
                None => ("left", 1),
                Some("right") => ("right", 1),
                Some("double") => ("left", 2),
                Some(_) => return None,
            };
            Line::Click { spot: at, button, count }
        }
        "type" => {
            let at = r.word().map_or(Some(Spot::Focus), |w| spot(&w))?;
            let text = r.quoted().filter(|t| !t.is_empty() && t.chars().count() <= TEXT_MAX)?;
            Line::Type { spot: at, text }
        }
        // One chord: the keys of a second one belong on a line of their own.
        "press" => Line::Press(short(r.word()?, 40)?),
        "menu" => {
            let mut path = vec![short(r.quoted()?, NAME_MAX)?];
            while !r.end() {
                if r.word()? != ">" {
                    return None;
                }
                path.push(short(r.quoted()?, NAME_MAX)?);
            }
            Line::Menu(path)
        }
        "scroll" => {
            let direction = ["up", "down", "left", "right"].into_iter().find(|d| r.0.trim_start().starts_with(d))?;
            r.word().filter(|w| w == direction)?;
            let (mut amount, mut at) = (5, Spot::Focus);
            while let Some(w) = r.word() {
                match w.parse::<u8>() {
                    Ok(n) if (1..=SCROLL_MAX).contains(&n) => amount = n,
                    _ => at = spot(&w)?,
                }
            }
            Line::Scroll { direction, amount, spot: at }
        }
        "wait" => Line::Wait(r.word()?.parse().ok().filter(|ms| *ms <= WAIT_MAX)?),
        "look" => Line::Look,
        "find" => Line::Find(short(r.quoted()?, NAME_MAX)?),
        "say" => Line::Say(short(r.quoted()?, TEXT_MAX)?),
        "done" => Line::Done(if r.end() { String::new() } else { r.quoted()? }),
        "fail" => Line::Fail(short(r.quoted()?, TEXT_MAX)?),
        _ => return None,
    };
    r.end().then_some(line)
}

/// One line. `Ok(None)` for an empty line or a code fence, `Err` with the line when it is not a command.
///
/// # Errors
/// The refused text, shortened.
pub(super) fn parse(text: &str) -> Result<Option<Line>, String> {
    let t = text.trim();
    if t.is_empty() || t.starts_with("```") {
        return Ok(None);
    }
    command(t).map(Some).ok_or_else(|| t.chars().take(120).collect())
}

/// Cuts a stream into lines.
#[derive(Debug, Default)]
pub(super) struct Feed(String);

impl Feed {
    /// The lines that ended with this piece.
    pub(super) fn push(&mut self, piece: &str) -> Vec<Result<Line, String>> {
        self.0.push_str(piece);
        let mut out = Vec::new();
        while let Some(i) = self.0.find('\n') {
            let line: String = self.0.drain(..=i).collect();
            out.extend(parse(&line).transpose());
        }
        if self.0.len() > LINE_MAX {
            out.push(Err("a line that is too long".to_owned()));
            self.0.clear();
        }
        out
    }

    /// The last line, which has no line break after it. Only for a turn that ended well: after a failure the rest is
    /// half a command.
    pub(super) fn finish(&mut self) -> Option<Result<Line, String>> {
        parse(&std::mem::take(&mut self.0)).transpose()
    }
}

#[cfg(test)]
#[path = "line_test.rs"]
mod tests;
