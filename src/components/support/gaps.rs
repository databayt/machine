//! support/gaps — the questions the knowledge base could not answer.
//!
//! The rule: a case whose raw file says triage ran (`triage` is there) and found no knowledge hit (`triage.covered` is not true and
//! `triage.kbEntry` is empty). A case with no raw file, or none yet triaged, is not a gap: we do not know. Cases group by the
//! folded start of their scrubbed text (letters and digits only, Arabic marks and hamza forms folded), so the same question asked
//! twice counts twice; the biggest group comes first. Only masked text leaves.

use std::{collections::HashMap, fs, path::Path};

use serde_json::Value;

use super::{
    channels::{arrived, masked, raw_in, scrubbed},
    help_types::Gap,
    parse::parse_cases,
    reader::epoch_of,
};

const SYMPTOM_MAX: usize = 120;
const KEY_CHARS: usize = 60;
const MAX_GAPS: usize = 50;

/// The grouping key of a question: lower case, no Arabic marks, hamza and ta marbuta folded, letters and digits only.
#[must_use]
pub(super) fn symptom_key(text: &str) -> String {
    let folded: String = text
        .chars()
        .filter(|c| !('\u{64b}'..='\u{652}').contains(c) && *c != '\u{640}' && *c != '\u{670}')
        .map(|c| match c {
            'أ' | 'إ' | 'آ' | 'ٱ' => 'ا',
            'ة' => 'ه',
            c => c,
        })
        .flat_map(char::to_lowercase)
        .collect();
    folded.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ").chars().take(KEY_CHARS).collect()
}

fn uncovered(raw: &Value) -> bool {
    let Some(t) = raw.get("triage").filter(|t| t.is_object()) else { return false };
    let covered = t.get("covered").and_then(Value::as_bool).unwrap_or(false);
    let kb = t.get("kbEntry").and_then(Value::as_str).is_some_and(|s| !s.is_empty());
    !covered && !kb
}

/// The gaps of this computer, biggest group first (ties: newest first).
#[must_use]
pub fn gaps_in(home: &Path) -> Vec<Gap> {
    let cases = fs::read_to_string(home.join(".claude/state/support/cases.json")).map(|t| parse_cases(&t).cases).unwrap_or_default();
    // key -> (gap, newest secs)
    let mut groups: HashMap<String, (Gap, u64)> = HashMap::new();
    for c in &cases {
        let Some(raw) = raw_in(home, c) else { continue };
        if !uncovered(&raw) {
            continue;
        }
        let text = scrubbed(&raw, SYMPTOM_MAX);
        let key = symptom_key(&text);
        if key.is_empty() {
            continue;
        }
        let at = arrived(Some(&raw), c);
        let secs = at.as_deref().and_then(epoch_of).unwrap_or(0);
        let entry = groups.entry(key).or_insert_with(|| (Gap { symptom: masked(&text, SYMPTOM_MAX), topic: c.topic.clone(), count: 0, last_at: None, case_id: c.id.clone() }, 0));
        entry.0.count += 1;
        if secs >= entry.1 {
            entry.1 = secs;
            entry.0.last_at = at;
            entry.0.case_id.clone_from(&c.id);
        }
    }
    let mut out: Vec<(Gap, u64)> = groups.into_values().collect();
    out.sort_by(|a, b| b.0.count.cmp(&a.0.count).then_with(|| b.1.cmp(&a.1)).then_with(|| a.0.symptom.cmp(&b.0.symptom)));
    out.into_iter().take(MAX_GAPS).map(|(g, _)| g).collect()
}
