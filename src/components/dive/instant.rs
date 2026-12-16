//! What needs no planner: words that stop, and the few commands that mean one thing. Only a whole phrase counts, so
//! "stop the music" goes to the planner. The stop words and the shape follow freefall; the Arabic is Kun's.

use super::line::{Line, Spot};
use crate::memory::normalize::normalize;

const STOP: [&str; 14] = ["stop", "stop it", "cancel", "abort", "never mind", "quit it", "توقف", "وقف", "قف", "خلاص", "الغاء", "الغ", "بس", "كفايه"];

/// The words in their plain form: lowercase, Arabic unified, punctuation gone.
fn plain(text: &str) -> String {
    normalize(text).split(|c: char| !c.is_alphanumeric() && c != '\'').filter(|w| !w.is_empty() && *w != "please" && *w != "kun").collect::<Vec<_>>().join(" ")
}

/// Whether the whole phrase tells Kun to stop.
pub(super) fn is_stop(text: &str) -> bool {
    STOP.contains(&plain(text).as_str())
}

/// The primary shortcut key of this system.
const MOD: &str = if cfg!(target_os = "macos") { "cmd" } else { "ctrl" };

/// A command that can run at once in the app in front, when the whole phrase is one.
pub(super) fn instant(text: &str) -> Option<Line> {
    let scroll = |direction, amount| Some(Line::Scroll { direction, amount, spot: Spot::Focus });
    let press = |keys: &str| Some(Line::Press(keys.to_owned()));
    let p = plain(text);
    match p.as_str() {
        "scroll down" | "page down" | "go down" | "انزل" | "انزل تحت" | "مرر لاسفل" => scroll("down", 10),
        "scroll up" | "page up" | "go up" | "اطلع" | "اصعد" | "اطلع فوق" | "مرر لاعلي" => scroll("up", 10),
        "zoom in" | "كبر" | "تكبير" => press(&format!("{MOD}+=")),
        "zoom out" | "صغر" | "تصغير" => press(&format!("{MOD}+-")),
        "next tab" | "التبويب التالي" => press("ctrl+tab"),
        "previous tab" | "last tab" | "التبويب السابق" => press("ctrl+shift+tab"),
        "go back" | "back" | "ارجع" | "رجوع" => press(if cfg!(target_os = "macos") { "cmd+[" } else { "alt+left" }),
        "undo" | "تراجع" => press(&format!("{MOD}+z")),
        _ => open(text, &p),
    }
}

/// "open Safari", "افتح سفاري": one name, nothing after it.
fn open(text: &str, plain: &str) -> Option<Line> {
    let verb = ["open ", "افتح "].into_iter().find(|v| plain.starts_with(v))?;
    let more = [" and ", " then ", " to ", " in ", " with ", " ثم ", " في ", " علي "];
    if more.iter().any(|m| format!("{plain} ").contains(m)) || plain.split(' ').skip(1).any(|w| w.chars().count() > 2 && w.starts_with('و') && verb == "افتح ") || text.contains([',', '،', '.', '/', ':']) {
        return None;
    }
    // The name as the person said it, not its folded form.
    let words: Vec<&str> = text.split_whitespace().collect();
    let name: Vec<&str> = words.iter().skip_while(|w| !matches!(normalize(w).as_str(), "open" | "افتح")).skip(1).copied().collect();
    (1..=3).contains(&name.len()).then(|| Line::Open(name.join(" ").trim_end_matches(['!', '?', '؟']).to_owned()))
}

#[cfg(test)]
#[path = "instant_test.rs"]
mod tests;
